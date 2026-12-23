-- LABORATORIO v2 · versiones, papelera, compartir, repaso y borrado de cuenta.
-- Solo añade: no borra ni reescribe ningún esquema. Se puede ejecutar más de una vez.
begin;

alter table public.schemas
  add column if not exists version     integer not null default 1,
  add column if not exists node_count  integer not null default 0,
  add column if not exists video_count integer not null default 0,
  add column if not exists share_token uuid,
  add column if not exists deleted_at  timestamptz;

create unique index if not exists schemas_share_token_idx
  on public.schemas (share_token) where share_token is not null;

-- ───────── versión, contadores y fecha: los pone siempre la base de datos ─────────
create or replace function public.schemas_before_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(new.nodes) = 'array' then
    new.node_count := jsonb_array_length(new.nodes);
    new.video_count := coalesce((
      select sum(case when jsonb_typeof(n -> 'videos') = 'array' then jsonb_array_length(n -> 'videos') else 0 end)
      from jsonb_array_elements(new.nodes) as n), 0);
  end if;
  if tg_op = 'INSERT' then
    new.version := 1;
    return new;
  end if;
  if (new.title, new.description, new.category) is distinct from (old.title, old.description, old.category)
     or new.nodes is distinct from old.nodes then
    new.version := old.version + 1;
    new.updated_at := now();
  else
    new.version := old.version;
    new.updated_at := old.updated_at;
  end if;
  return new;
end; $$;

drop trigger if exists schemas_touch_updated_at on public.schemas;
drop trigger if exists schemas_z_before_write on public.schemas;
create trigger schemas_z_before_write before insert or update on public.schemas
  for each row execute function public.schemas_before_write();

update public.schemas set title = title where node_count = 0;

-- ───────── historial: copia de lo que había antes de cambiarlo ─────────
create table if not exists public.schema_versions (
  id          bigint generated always as identity primary key,
  schema_id   uuid not null references public.schemas (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  title       text not null,
  description text not null,
  nodes       jsonb not null,
  node_count  integer not null,
  edited_at   timestamptz not null,
  saved_at    timestamptz not null default now()
);
create index if not exists schema_versions_schema_idx on public.schema_versions (schema_id, saved_at desc);
create index if not exists schema_versions_user_idx on public.schema_versions (user_id);
alter table public.schema_versions enable row level security;
drop policy if exists "versions_select_own" on public.schema_versions;
create policy "versions_select_own" on public.schema_versions
  for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.schema_versions from anon, authenticated;
grant select on public.schema_versions to authenticated;

-- Como mucho una copia cada 10 minutos, salvo que se borre mucho de golpe. Se guardan las 20 últimas.
create or replace function public.schemas_snapshot()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.version = old.version then return null; end if;
  if new.node_count > old.node_count - 5 and exists (
    select 1 from public.schema_versions v
    where v.schema_id = old.id and v.saved_at > now() - interval '10 minutes') then
    return null;
  end if;
  insert into public.schema_versions (schema_id, user_id, title, description, nodes, node_count, edited_at)
  values (old.id, old.user_id, old.title, old.description, old.nodes, old.node_count, old.updated_at);
  delete from public.schema_versions v where v.schema_id = old.id and v.id not in (
    select k.id from public.schema_versions k where k.schema_id = old.id order by k.id desc limit 20);
  return null;
end; $$;
drop trigger if exists schemas_snapshot on public.schemas;
create trigger schemas_snapshot after update on public.schemas
  for each row execute function public.schemas_snapshot();

-- ───────── repaso espaciado ─────────
create table if not exists public.reviews (
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  schema_id uuid not null references public.schemas (id) on delete cascade,
  node_id   text not null check (char_length(node_id) between 1 and 40),
  stage     smallint not null default 0 check (stage between 0 and 7),
  reps      integer not null default 0 check (reps >= 0),
  lapses    integer not null default 0 check (lapses >= 0),
  due_at    timestamptz not null default now(),
  last_at   timestamptz not null default now(),
  primary key (schema_id, node_id)
);
create index if not exists reviews_user_due_idx on public.reviews (user_id, due_at);
alter table public.reviews enable row level security;
drop policy if exists "reviews_select_own" on public.reviews;
drop policy if exists "reviews_insert_own" on public.reviews;
drop policy if exists "reviews_update_own" on public.reviews;
drop policy if exists "reviews_delete_own" on public.reviews;
create policy "reviews_select_own" on public.reviews
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "reviews_insert_own" on public.reviews
  for insert to authenticated with check ((select auth.uid()) = user_id and exists (
    select 1 from public.schemas s where s.id = schema_id and s.user_id = (select auth.uid())));
create policy "reviews_update_own" on public.reviews
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and exists (
    select 1 from public.schemas s where s.id = schema_id and s.user_id = (select auth.uid())));
create policy "reviews_delete_own" on public.reviews
  for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.reviews from anon, authenticated;
grant select, insert, update, delete on public.reviews to authenticated;

create or replace function public.enforce_review_quota()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.reviews r where r.schema_id = new.schema_id) >= 3000 then
    raise exception 'Demasiadas fichas de repaso en este esquema' using errcode = 'P0001';
  end if;
  return new;
end; $$;
drop trigger if exists reviews_quota on public.reviews;
create trigger reviews_quota before insert on public.reviews
  for each row execute function public.enforce_review_quota();

-- ───────── compartir por enlace (solo lectura) ─────────
-- Devuelve un esquema únicamente a quien conoce su enlace secreto. Nunca dice de quién es,
-- y quita las conexiones porque llevan nombres de otros esquemas privados.
create or replace function public.get_shared_schema(token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'category', s.category, 'title', s.title, 'description', s.description, 'updated_at', s.updated_at,
    'nodes', coalesce((select jsonb_agg(e.n - 'links' order by e.ord)
                       from jsonb_array_elements(s.nodes) with ordinality as e(n, ord)), '[]'::jsonb))
  from public.schemas s
  where s.share_token = token and s.deleted_at is null;
$$;

-- ───────── borrar mi cuenta (arrastra esquemas, historial y repasos) ─────────
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  delete from auth.users where id = auth.uid();
end; $$;

revoke execute on function public.schemas_before_write() from public, anon, authenticated;
revoke execute on function public.schemas_snapshot() from public, anon, authenticated;
revoke execute on function public.enforce_review_quota() from public, anon, authenticated;
revoke execute on function public.get_shared_schema(uuid) from public;
grant execute on function public.get_shared_schema(uuid) to anon, authenticated;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

commit;

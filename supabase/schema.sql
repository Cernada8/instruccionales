-- LABORATORIO · esquemas de instruccionales BJJ
-- Ejecuta este archivo en Supabase > SQL Editor.

create table if not exists public.schemas (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category    text not null check (category in ('guardia', 'pasajes', 'derribos')),
  title       text not null default 'Nuevo esquema',
  description text not null default '',
  nodes       jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Listado por categoría ordenado por última edición (y cubre el filtro RLS por user_id)
create index if not exists schemas_user_category_updated_idx
  on public.schemas (user_id, category, updated_at desc);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists schemas_touch_updated_at on public.schemas;
create trigger schemas_touch_updated_at
  before update on public.schemas
  for each row execute function public.touch_updated_at();

alter table public.schemas enable row level security;

drop policy if exists "schemas_select_own" on public.schemas;
drop policy if exists "schemas_insert_own" on public.schemas;
drop policy if exists "schemas_update_own" on public.schemas;
drop policy if exists "schemas_delete_own" on public.schemas;

create policy "schemas_select_own" on public.schemas
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "schemas_insert_own" on public.schemas
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "schemas_update_own" on public.schemas
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "schemas_delete_own" on public.schemas
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.schemas from anon;

-- ───────── Endurecimiento (aplicado el 21/12/2026) ─────────
grant select, insert, update, delete on public.schemas to authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_proc where proname = 'rls_auto_enable' and pronamespace = 'public'::regnamespace) then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;

alter table public.schemas drop constraint if exists schemas_title_len;
alter table public.schemas drop constraint if exists schemas_description_len;
alter table public.schemas drop constraint if exists schemas_nodes_is_array;
alter table public.schemas drop constraint if exists schemas_nodes_size;
alter table public.schemas
  add constraint schemas_title_len check (char_length(title) <= 300),
  add constraint schemas_description_len check (char_length(description) <= 2000),
  add constraint schemas_nodes_is_array check (jsonb_typeof(nodes) = 'array'),
  add constraint schemas_nodes_size check (pg_column_size(nodes) <= 4000000);

-- Máximo 500 esquemas por usuario (registros abiertos a amigos)
create or replace function public.enforce_schema_quota()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.schemas s where s.user_id = new.user_id) >= 500 then
    raise exception 'Has llegado al máximo de 500 esquemas' using errcode = 'P0001';
  end if;
  return new;
end; $$;
revoke execute on function public.enforce_schema_quota() from public, anon, authenticated;
drop trigger if exists schemas_enforce_quota on public.schemas;
create trigger schemas_enforce_quota before insert on public.schemas
  for each row execute function public.enforce_schema_quota();

-- El dueño y la fecha de creación no se pueden cambiar
create or replace function public.protect_schema_owner()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  return new;
end; $$;
revoke execute on function public.protect_schema_owner() from public, anon, authenticated;
drop trigger if exists schemas_protect_owner on public.schemas;
create trigger schemas_protect_owner before update on public.schemas
  for each row execute function public.protect_schema_owner();

-- ───────── Latido anti-pausa (lo llama /api/keepalive cada 5 días) ─────────
create or replace function public.ping()
returns timestamptz language sql stable security invoker set search_path = ''
as $$ select now() $$;
revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;

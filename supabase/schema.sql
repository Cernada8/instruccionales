-- KUZUSHI · esquemas de instruccionales BJJ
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

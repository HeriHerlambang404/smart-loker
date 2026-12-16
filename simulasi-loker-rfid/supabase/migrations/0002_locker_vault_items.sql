-- Migration 0002: Locker personal key flag + encrypted texts & files storage
alter table public.lockers
  add column if not exists is_personal_key boolean not null default false;

create table if not exists public.locker_vault_items (
  id text primary key,
  locker_id text not null references public.lockers(id) on delete cascade,
  kind text not null check (kind in ('TEXT', 'FILE')),
  title text not null,
  file_name text,
  mime_type text,
  size_bytes integer,
  content_encrypted text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_vault_items_locker on public.locker_vault_items (locker_id, created_at desc);

alter table public.locker_vault_items enable row level security;

drop policy if exists "Deny client access on locker_vault_items" on public.locker_vault_items;
create policy "Deny client access on locker_vault_items"
  on public.locker_vault_items for all to anon, authenticated
  using (false) with check (false);

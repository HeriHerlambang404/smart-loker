-- SmartLocker RFID/NFC Encrypted Schema for Supabase Postgres
-- All card UIDs are stored strictly as AES-256-GCM ciphertexts (uid_encrypted)
-- paired with keyed HMAC-SHA256 blind indexes (uid_hash) and non-reversible masks (uid_masked).

create table if not exists public.locker_system_state (
  id integer primary key default 1 check (id = 1),
  mode text not null default 'PUBLIC_DYNAMIC' check (mode in ('PUBLIC_DYNAMIC', 'ASSIGNED_FIXED')),
  scan_intent text not null default 'ACCESS' check (scan_intent in ('ACCESS', 'ENROLL', 'CREATE_LOCKER')),
  target_locker_id text,
  auto_close_seconds integer not null default 8 check (auto_close_seconds >= 0 and auto_close_seconds <= 60),
  last_captured_enroll_uid_encrypted text,
  last_captured_enroll_uid_hash text,
  last_captured_enroll_uid_masked text,
  last_captured_enroll_source text,
  last_captured_enroll_at timestamptz,
  last_scan_event jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.lockers (
  id text primary key,
  number integer not null,
  size text not null check (size in ('S', 'M', 'L')),
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE', 'DEPOSITING', 'OCCUPIED', 'RETRIEVING')),
  door_open boolean not null default false,
  locked boolean not null default false,
  is_personal_key boolean not null default false,
  bound_uid_encrypted text,
  bound_uid_hash text,
  bound_uid_masked text,
  bound_label text,
  occupied_at timestamptz,
  item_note text not null default '',
  assigned_uid_encrypted text,
  assigned_uid_hash text,
  assigned_uid_masked text,
  assigned_label text,
  auto_close_at timestamptz,
  last_alert_at timestamptz,
  last_event_text text,
  created_at timestamptz not null default now()
);

create table if not exists public.rfid_cards (
  id text primary key,
  uid_encrypted text not null,
  uid_hash text not null unique,
  uid_masked text not null,
  label text not null,
  owner_name text not null,
  role text not null default 'USER' check (role in ('USER', 'ADMIN')),
  card_type text not null default 'Tag NTAG / NFC',
  assigned_locker_id text references public.lockers(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.pending_create_requests (
  id text primary key default 'active' check (id = 'active'),
  request_id text not null,
  locker_id text not null,
  size text not null check (size in ('S', 'M', 'L')),
  owner_name text not null,
  card_label text not null,
  card_type text not null,
  require_card boolean not null default true,
  captured_uid_encrypted text,
  captured_uid_hash text,
  captured_uid_masked text,
  captured_source text,
  captured_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id text primary key,
  created_at timestamptz not null default now(),
  uid_encrypted text,
  uid_hash text,
  uid_masked text,
  locker_id text,
  source text not null,
  action text not null,
  success boolean not null,
  message text not null
);

create table if not exists public.locker_sync_pulse (
  id integer primary key default 1 check (id = 1),
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);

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

create index if not exists idx_lockers_bound_uid_hash on public.lockers (bound_uid_hash) where bound_uid_hash is not null;
create index if not exists idx_lockers_assigned_uid_hash on public.lockers (assigned_uid_hash) where assigned_uid_hash is not null;
create index if not exists idx_rfid_cards_locker on public.rfid_cards (assigned_locker_id) where assigned_locker_id is not null;
create index if not exists idx_activity_logs_created_at on public.activity_logs (created_at desc);
create index if not exists idx_vault_items_locker on public.locker_vault_items (locker_id, created_at desc);

-- Enable RLS on all exposed public tables
alter table public.locker_system_state enable row level security;
alter table public.lockers enable row level security;
alter table public.rfid_cards enable row level security;
alter table public.pending_create_requests enable row level security;
alter table public.activity_logs enable row level security;
alter table public.locker_sync_pulse enable row level security;
alter table public.locker_vault_items enable row level security;

-- Lock down all sensitive/encrypted tables from direct browser (anon/authenticated) access;
-- Server API routes on Vercel access them via SUPABASE_SECRET_KEY.
drop policy if exists "Deny client access on locker_system_state" on public.locker_system_state;
create policy "Deny client access on locker_system_state"
  on public.locker_system_state for all to anon, authenticated
  using (false) with check (false);

drop policy if exists "Deny client access on lockers" on public.lockers;
create policy "Deny client access on lockers"
  on public.lockers for all to anon, authenticated
  using (false) with check (false);

drop policy if exists "Deny client access on rfid_cards" on public.rfid_cards;
create policy "Deny client access on rfid_cards"
  on public.rfid_cards for all to anon, authenticated
  using (false) with check (false);

drop policy if exists "Deny client access on pending_create_requests" on public.pending_create_requests;
create policy "Deny client access on pending_create_requests"
  on public.pending_create_requests for all to anon, authenticated
  using (false) with check (false);

drop policy if exists "Deny client access on activity_logs" on public.activity_logs;
create policy "Deny client access on activity_logs"
  on public.activity_logs for all to anon, authenticated
  using (false) with check (false);

drop policy if exists "Deny client access on locker_vault_items" on public.locker_vault_items;
create policy "Deny client access on locker_vault_items"
  on public.locker_vault_items for all to anon, authenticated
  using (false) with check (false);

-- Non-sensitive Realtime sync pulse (broadcasts only version integer, zero UID/user data)
drop policy if exists "Allow public read on sync pulse" on public.locker_sync_pulse;
create policy "Allow public read on sync pulse"
  on public.locker_sync_pulse for select to anon, authenticated
  using (true);

-- Seed singleton config, pulse, and 6 starter lockers (cards are encrypted & seeded server-side)
insert into public.locker_system_state (id) values (1) on conflict (id) do nothing;
insert into public.locker_sync_pulse (id, version) values (1, 1) on conflict (id) do nothing;

insert into public.lockers (id, number, size) values
  ('L-01', 1, 'S'),
  ('L-02', 2, 'S'),
  ('L-03', 3, 'M'),
  ('L-04', 4, 'M'),
  ('L-05', 5, 'L'),
  ('L-06', 6, 'L')
on conflict (id) do nothing;

-- Enable Supabase Realtime on the safe sync pulse table
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'locker_sync_pulse'
  ) then
    alter publication supabase_realtime add table public.locker_sync_pulse;
  end if;
end $$;

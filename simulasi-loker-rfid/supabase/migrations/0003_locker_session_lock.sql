-- Per-browser unlock session isolation columns
-- Ensures only the browser session that opened/unlocked a locker can view or manage its open state & vault items.

alter table public.locker_system_state
  add column if not exists target_session_hash text;

alter table public.lockers
  add column if not exists opened_by_session_hash text;

alter table public.pending_create_requests
  add column if not exists creator_session_hash text;

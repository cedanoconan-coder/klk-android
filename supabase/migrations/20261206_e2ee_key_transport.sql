-- Private relay for Matrix-style E2EE device keys and encrypted to-device events.
-- Clients never access these tables directly; only the authenticated Edge Function
-- uses the service role after validating the Firebase user and chat membership.

create table if not exists public.e2ee_devices (
  user_id text not null check (user_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  device_id text not null check (device_id ~ '^[A-Za-z0-9._=:-]{1,128}$'),
  device_keys jsonb not null check (jsonb_typeof(device_keys) = 'object'),
  curve25519_key text not null check (length(curve25519_key) between 1 and 128),
  ed25519_key text not null check (length(ed25519_key) between 1 and 128),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (user_id, device_id)
);

create table if not exists public.e2ee_one_time_keys (
  user_id text not null,
  device_id text not null,
  key_id text not null check (key_id ~ '^signed_curve25519:[A-Za-z0-9._=:-]{1,128}$'),
  key_data jsonb not null check (jsonb_typeof(key_data) = 'object'),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  claimed_by_user_id text,
  claimed_by_device_id text,
  primary key (user_id, device_id, key_id),
  foreign key (user_id, device_id)
    references public.e2ee_devices(user_id, device_id) on delete cascade,
  check ((claimed_at is null and claimed_by_user_id is null and claimed_by_device_id is null)
    or (claimed_at is not null and claimed_by_user_id is not null and claimed_by_device_id is not null))
);

create table if not exists public.e2ee_fallback_keys (
  user_id text not null,
  device_id text not null,
  key_id text not null check (key_id ~ '^signed_curve25519:[A-Za-z0-9._=:-]{1,128}
  id uuid primary key default gen_random_uuid(),
  scope_type text not null check (scope_type in ('dm', 'group')),
  scope_id text not null check (length(scope_id) between 1 and 256),
  sender_uid text not null,
  sender_device_id text not null,
  recipient_uid text not null,
  recipient_device_id text not null,
  transaction_id text not null check (length(transaction_id) between 1 and 128),
  event_type text not null check (event_type = 'm.room.encrypted'),
  encrypted_content jsonb not null check (
    jsonb_typeof(encrypted_content) = 'object'
    and encrypted_content->>'algorithm' = 'm.olm.v1.curve25519-aes-sha2'
    and jsonb_typeof(encrypted_content->'ciphertext') = 'object'
  ),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  acknowledged_at timestamptz,
  unique (sender_uid, sender_device_id, transaction_id, recipient_uid, recipient_device_id)
);

create index if not exists e2ee_devices_active_by_user
  on public.e2ee_devices (user_id, device_id) where revoked_at is null;
create index if not exists e2ee_one_time_keys_unclaimed
  on public.e2ee_one_time_keys (user_id, device_id, created_at)
  where claimed_at is null;
create index if not exists e2ee_fallback_keys_by_device
  on public.e2ee_fallback_keys (user_id, device_id);
create index if not exists e2ee_inbox_pending_for_device
  on public.e2ee_inbox (recipient_uid, recipient_device_id, created_at)
  where acknowledged_at is null;
create index if not exists e2ee_inbox_expiration
  on public.e2ee_inbox (expires_at);

alter table public.e2ee_devices enable row level security;
alter table public.e2ee_one_time_keys enable row level security;
alter table public.e2ee_fallback_keys enable row level security;
alter table public.e2ee_inbox enable row level security;

revoke all on public.e2ee_devices from public, anon, authenticated;
revoke all on public.e2ee_one_time_keys from public, anon, authenticated;
revoke all on public.e2ee_fallback_keys from public, anon, authenticated;
revoke all on public.e2ee_inbox from public, anon, authenticated;
grant all on public.e2ee_devices to service_role;
grant all on public.e2ee_one_time_keys to service_role;
grant all on public.e2ee_fallback_keys to service_role;
grant all on public.e2ee_inbox to service_role;

create or replace function public.claim_e2ee_one_time_key(
  p_owner_uid text,
  p_device_id text,
  p_claiming_uid text,
  p_claiming_device_id text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  claimed jsonb;
begin
  with candidate as materialized (
    select k.user_id, k.device_id, k.key_id
    from public.e2ee_one_time_keys k
    join public.e2ee_devices d
      on d.user_id = k.user_id and d.device_id = k.device_id and d.revoked_at is null
    where k.user_id = p_owner_uid
      and k.device_id = p_device_id
      and k.claimed_at is null
    order by k.created_at, k.key_id
    for update of k skip locked
    limit 1
  )
  update public.e2ee_one_time_keys k
  set claimed_at = now(),
      claimed_by_user_id = p_claiming_uid,
      claimed_by_device_id = p_claiming_device_id
  from candidate c
  where k.user_id = c.user_id and k.device_id = c.device_id and k.key_id = c.key_id
  returning jsonb_build_object('key_id', k.key_id, 'key_data', k.key_data)
  into claimed;

  if claimed is not null then
    return claimed || jsonb_build_object('fallback_used', false);
  end if;

  update public.e2ee_fallback_keys f
  set used_at = coalesce(f.used_at, now())
  from public.e2ee_devices d
  where f.user_id = p_owner_uid
    and f.device_id = p_device_id
    and d.user_id = f.user_id
    and d.device_id = f.device_id
    and d.revoked_at is null
  returning jsonb_build_object('key_id', f.key_id, 'key_data', f.key_data, 'fallback_used', true)
  into claimed;

  return claimed;
end;
$$;

create or replace function public.prune_e2ee_key_transport()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $
begin
  delete from public.e2ee_inbox
  where expires_at < now()
     or acknowledged_at < now() - interval '30 days';

  delete from public.e2ee_one_time_keys
  where claimed_at < now() - interval '30 days';
end;
$;

revoke all on function public.claim_e2ee_one_time_key(text, text, text, text) from public, anon, authenticated;
revoke all on function public.prune_e2ee_key_transport() from public, anon, authenticated;
grant execute on function public.claim_e2ee_one_time_key(text, text, text, text) to service_role;
grant execute on function public.prune_e2ee_key_transport() to service_role;
),
  key_data jsonb not null check (jsonb_typeof(key_data) = 'object' and key_data->'fallback' = 'true'::jsonb),
  published_at timestamptz not null default now(),
  used_at timestamptz,
  primary key (user_id, device_id),
  foreign key (user_id, device_id)
    references public.e2ee_devices(user_id, device_id) on delete cascade
);

create table if not exists public.e2ee_inbox (
  id uuid primary key default gen_random_uuid(),
  scope_type text not null check (scope_type in ('dm', 'group')),
  scope_id text not null check (length(scope_id) between 1 and 256),
  sender_uid text not null,
  sender_device_id text not null,
  recipient_uid text not null,
  recipient_device_id text not null,
  transaction_id text not null check (length(transaction_id) between 1 and 128),
  event_type text not null check (event_type = 'm.room.encrypted'),
  encrypted_content jsonb not null check (
    jsonb_typeof(encrypted_content) = 'object'
    and encrypted_content->>'algorithm' = 'm.olm.v1.curve25519-aes-sha2'
    and jsonb_typeof(encrypted_content->'ciphertext') = 'object'
  ),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  acknowledged_at timestamptz,
  unique (sender_uid, sender_device_id, transaction_id, recipient_uid, recipient_device_id)
);

create index if not exists e2ee_devices_active_by_user
  on public.e2ee_devices (user_id, device_id) where revoked_at is null;
create index if not exists e2ee_one_time_keys_unclaimed
  on public.e2ee_one_time_keys (user_id, device_id, created_at)
  where claimed_at is null;
create index if not exists e2ee_inbox_pending_for_device
  on public.e2ee_inbox (recipient_uid, recipient_device_id, created_at)
  where acknowledged_at is null;

alter table public.e2ee_devices enable row level security;
alter table public.e2ee_one_time_keys enable row level security;
alter table public.e2ee_inbox enable row level security;

revoke all on public.e2ee_devices from public, anon, authenticated;
revoke all on public.e2ee_one_time_keys from public, anon, authenticated;
revoke all on public.e2ee_inbox from public, anon, authenticated;
grant all on public.e2ee_devices to service_role;
grant all on public.e2ee_one_time_keys to service_role;
grant all on public.e2ee_inbox to service_role;

create or replace function public.claim_e2ee_one_time_key(
  p_owner_uid text,
  p_device_id text,
  p_claiming_uid text,
  p_claiming_device_id text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  claimed jsonb;
begin
  with candidate as materialized (
    select k.user_id, k.device_id, k.key_id
    from public.e2ee_one_time_keys k
    join public.e2ee_devices d
      on d.user_id = k.user_id and d.device_id = k.device_id and d.revoked_at is null
    where k.user_id = p_owner_uid
      and k.device_id = p_device_id
      and k.claimed_at is null
    order by k.created_at, k.key_id
    for update of k skip locked
    limit 1
  )
  update public.e2ee_one_time_keys k
  set claimed_at = now(),
      claimed_by_user_id = p_claiming_uid,
      claimed_by_device_id = p_claiming_device_id
  from candidate c
  where k.user_id = c.user_id and k.device_id = c.device_id and k.key_id = c.key_id
  returning jsonb_build_object('key_id', k.key_id, 'key_data', k.key_data)
  into claimed;

  return claimed;
end;
$$;

create or replace function public.prune_e2ee_key_transport()
returns void
language sql
security definer
set search_path = pg_catalog, public
as $$
  delete from public.e2ee_inbox
  where expires_at < now()
     or acknowledged_at < now() - interval '30 days';

  delete from public.e2ee_one_time_keys
  where claimed_at < now() - interval '30 days';
$$;

revoke all on function public.claim_e2ee_one_time_key(text, text, text, text) from public, anon, authenticated;
revoke all on function public.prune_e2ee_key_transport() from public, anon, authenticated;
grant execute on function public.claim_e2ee_one_time_key(text, text, text, text) to service_role;
grant execute on function public.prune_e2ee_key_transport() to service_role;

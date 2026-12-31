-- Staging-only migration: one bounded row per Firebase user and operation.
-- No client role can read, insert, reset or consume another user's budget.
begin;
create table if not exists public.klk_request_budgets (
  user_id text not null check (user_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  operation text not null check (operation in ('media-upload', 'assistant-chat')),
  window_start timestamptz not null,
  used integer not null check (used between 1 and case operation when 'assistant-chat' then 8 else 120 end),
  primary key (user_id, operation)
);
alter table public.klk_request_budgets enable row level security;
revoke all on table public.klk_request_budgets from public, anon, authenticated;
grant select, insert, update, delete on table public.klk_request_budgets to service_role;
create index if not exists klk_request_budgets_expiry_idx on public.klk_request_budgets(window_start);

-- A single atomic INSERT/UPDATE enforces the same cap across Edge instances.
-- The server supplies the authenticated Firebase UID; clients cannot call RPC.
create or replace function public.klk_consume_request_budget(p_uid text, p_operation text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_used integer;
  v_limit integer;
begin
  if p_uid is null or p_uid !~ '^[A-Za-z0-9_-]{1,128}$'
      or p_operation is null or p_operation not in ('media-upload', 'assistant-chat') then
    return false;
  end if;
  v_limit := case p_operation when 'assistant-chat' then 8 else 120 end;
  insert into public.klk_request_budgets as b (user_id, operation, window_start, used)
  values (p_uid, p_operation, v_now, 1)
  on conflict (user_id, operation) do update
  set window_start = case when b.window_start <= v_now - interval '60 seconds' then v_now else b.window_start end,
      used = case when b.window_start <= v_now - interval '60 seconds' then 1 else b.used + 1 end
  where b.window_start <= v_now - interval '60 seconds' or b.used < v_limit
  returning used into v_used;
  return found;
end;
$$;
revoke all on function public.klk_consume_request_budget(text,text) from public, anon, authenticated;
grant execute on function public.klk_consume_request_budget(text,text) to service_role;

-- Optional maintenance job in staging; deletes only expired counters, never media.
create or replace function public.klk_prune_request_budgets()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare v_deleted integer;
begin
  delete from public.klk_request_budgets as b
    where (b.user_id,b.operation) in (
      select user_id,operation from public.klk_request_budgets
      where window_start < statement_timestamp() - interval '1 day'
      order by window_start limit 1000
    )
    and b.window_start < statement_timestamp() - interval '1 day';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
revoke all on function public.klk_prune_request_budgets() from public, anon, authenticated;
grant execute on function public.klk_prune_request_budgets() to service_role;
commit;

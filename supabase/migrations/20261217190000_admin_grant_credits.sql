-- ==============================================================================
-- Migration: Admin Credit Top-Up / Grant System
-- Safe & Idempotent (CREATE OR REPLACE, security definer, strict admin guard)
-- Uses the existing append-only public.credit_transactions ledger (no separate
-- credit_wallets table exists in this schema) and public.profiles.user_id.
-- ==============================================================================

-- 1. List user accounts with their current non-expired credit balance
create or replace function public.admin_list_user_wallets(p_search text default '')
returns table (
  user_id uuid,
  full_name text,
  email text,
  role text,
  balance integer,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_search text := trim(coalesce(p_search, ''));
  v_pattern text;
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;

  if v_search <> '' then
    v_pattern := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  select
    p.user_id,
    coalesce(p.full_name, '')::text as full_name,
    coalesce(u.email::text, '')::text as email,
    coalesce(p.role, 'student')::text as role,
    coalesce(w.balance, 0)::integer as balance,
    coalesce(w.last_tx_at, p.created_at) as updated_at
  from public.profiles p
  left join auth.users u on u.id = p.user_id
  left join (
    select
      ct.student_id,
      coalesce(sum(ct.amount), 0)::integer as balance,
      max(ct.created_at) as last_tx_at
    from public.credit_transactions ct
    where ct.expires_at is null or ct.expires_at > now()
    group by ct.student_id
  ) w on w.student_id = p.user_id
  where (
    v_search = ''
    or p.full_name ilike v_pattern escape '\'
    or coalesce(u.email::text, '') ilike v_pattern escape '\'
  )
  order by w.last_tx_at desc nulls last, p.created_at desc
  limit 50;
end;
$fn$;

revoke execute on function public.admin_list_user_wallets(text) from public, anon;
grant execute on function public.admin_list_user_wallets(text) to authenticated;

-- 2. Atomically adjust a user's credits with audit row in credit_transactions
create or replace function public.admin_adjust_user_credits(
  p_target_user_id uuid,
  p_amount integer,
  p_reason text default 'Admin credit grant'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_current_balance integer := 0;
  v_next_balance integer := 0;
  v_effective_delta integer := 0;
  v_reason text := left(coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Admin credit grant'), 200);
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;

  if p_target_user_id is null then
    raise exception 'Target user is required' using errcode = '22023';
  end if;

  if p_amount is null or p_amount = 0 or abs(p_amount) > 1000 then
    raise exception 'Amount must be a non-zero integer between -1000 and 1000' using errcode = '22023';
  end if;

  -- Lock the target user's profile row to serialize concurrent balance adjustments
  perform 1
  from public.profiles
  where user_id = p_target_user_id
  for update;

  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  select coalesce(sum(ct.amount), 0)::integer
    into v_current_balance
  from public.credit_transactions ct
  where ct.student_id = p_target_user_id
    and (ct.expires_at is null or ct.expires_at > now());

  v_next_balance := greatest(0, v_current_balance + p_amount);
  v_effective_delta := v_next_balance - v_current_balance;

  if v_effective_delta <> 0 then
    -- Match exact credit_transactions type constraint:
    -- 'bonus' for positive grants (does not inflate purchase revenue),
    -- 'expiry' for deductions (avoids misleading 'Live Zoom Session' label in history).
    insert into public.credit_transactions (student_id, amount, type, expires_at)
    values (
      p_target_user_id,
      v_effective_delta,
      case when v_effective_delta > 0 then 'bonus' else 'expiry' end,
      null
    );

    insert into public.notifications (user_id, title, title_ar, body, body_ar, kind)
    values (
      p_target_user_id,
      case when v_effective_delta > 0 then 'Credits Added' else 'Credit Balance Updated' end,
      case when v_effective_delta > 0 then 'تم تزويد رصيدك' else 'تم تحديث رصيدك' end,
      case
        when v_effective_delta > 0
          then '+' || v_effective_delta || ' credit(s) added: ' || v_reason
        else v_effective_delta || ' credit(s) adjusted: ' || v_reason
      end,
      case
        when v_effective_delta > 0
          then 'تمت إضافة ' || v_effective_delta || ' رصيد إلى حسابك: ' || v_reason
        else 'تم تعديل رصيدك بمقدار ' || v_effective_delta || ': ' || v_reason
      end,
      'credit'
    );
  end if;

  return jsonb_build_object(
    'user_id', p_target_user_id,
    'previous_balance', v_current_balance,
    'balance', v_next_balance,
    'delta', v_effective_delta
  );
end;
$fn$;

revoke execute on function public.admin_adjust_user_credits(uuid, integer, text) from public, anon;
grant execute on function public.admin_adjust_user_credits(uuid, integer, text) to authenticated;

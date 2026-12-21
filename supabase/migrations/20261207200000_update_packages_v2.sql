-- Update credit packages to profitable v2 DZD pricing plan (zero-stranded group multiples + healthy margin)
-- 1 Credit = 50 DZD | Tutor keeps full 80% (40 DZD/credit) | Platform keeps ~11.6% - 18% net after Chargily fees
-- Also raises one-time free trial cap from 5 -> 6 credits so new students can book 1 full 60-min group session (300 DZD).

update public.packages
set is_active = false
where code in ('basic', 'standard', 'premium');

insert into public.packages (code, name, name_ar, price_cents, credits, bonus_credits, gift_description, gift_description_ar, is_active)
values
  (
    'mini',
    'Mini',
    'باقة Mini',
    1000,
    20,
    0,
    'Covers 3 group sessions (60 min) + 2 credits toward next',
    'تغطي 3 حصص جماعية (60 د) · رصيد مرن للتجربة',
    true
  ),
  (
    'student',
    'Student',
    'باقة Student',
    2000,
    40,
    2,
    '+5% bonus (42 credits · exactly 7 group sessions, 0 wasted)',
    'بونص +5% (42 رصيداً · 7 حصص جماعية بالضبط بدون رصيد ضائع)',
    true
  ),
  (
    'family',
    'Family',
    'باقة Family',
    5000,
    100,
    8,
    '+8% bonus (108 credits · exactly 18 group sessions, 0 wasted)',
    'بونص +8% (108 رصيداً · 18 حصة جماعية بالضبط بدون رصيد ضائع)',
    true
  )
on conflict (code) do update
set
  name = excluded.name,
  name_ar = excluded.name_ar,
  price_cents = excluded.price_cents,
  credits = excluded.credits,
  bonus_credits = excluded.bonus_credits,
  gift_description = excluded.gift_description,
  gift_description_ar = excluded.gift_description_ar,
  is_active = true;

-- Raise free trial one-time grant cap from 5 to 6 credits (1 full 60-min group session)
create or replace function public.claim_free_trial_credits(p_amount int default 6)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_balance int := 0;
  v_grant int := greatest(1, least(coalesce(p_amount, 6), 6));
begin
  if v_uid is null then
    return jsonb_build_object('error', 'unauthenticated');
  end if;

  select coalesce(sum(amount), 0) into v_balance
  from public.credit_transactions
  where student_id = v_uid
    and (expires_at is null or expires_at > now());

  if exists (
    select 1
    from public.credit_transactions
    where student_id = v_uid
      and type = 'bonus'
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', 'already_claimed',
      'granted', 0,
      'balance', v_balance
    );
  end if;

  insert into public.credit_transactions (student_id, amount, type, expires_at)
  values (v_uid, v_grant, 'bonus', now() + interval '90 days');

  select coalesce(sum(amount), 0) into v_balance
  from public.credit_transactions
  where student_id = v_uid
    and (expires_at is null or expires_at > now());

  return jsonb_build_object(
    'ok', true,
    'granted', v_grant,
    'balance', v_balance,
    'already_sufficient', false
  );
end;
$fn$;

revoke execute on function public.claim_free_trial_credits(int) from anon, public;
grant execute on function public.claim_free_trial_credits(int) to authenticated;

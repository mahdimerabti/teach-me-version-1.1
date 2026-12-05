-- ==============================================================================
-- Launch Security Hardening Migration
-- Idempotent & Supabase SQL Editor safe (no nested DO $$ blocks).
-- Fixes:
--   1. [HIGH #1] Tutor PII protection (strip anon SELECT on email, phone, id_document_url)
--   2. [HIGH #2] room_participants host-escalation guard in enforce_participant_can_draw_guard()
--   3. [MEDIUM #5] claim_free_trial_credits() one-time bonus cap (max 5 credits)
--   4. [MEDIUM #6] Restrict public.rooms INSERT policy to approved tutors / admins
--   5. [LOW #9] Revoke anon EXECUTE on authenticated-only RPCs
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. [HIGH #1] Tutor PII Protection (anon cannot read email, phone, id_document_url)
--    In PostgreSQL, revoking column-level SELECT has no effect while table-level
--    SELECT is held. Revoke table-level SELECT from anon, then re-grant ONLY the
--    safe public columns. Keep approved_tutors_public and authenticated access intact.
-- ------------------------------------------------------------------------------
revoke select on public.tutors from anon;

grant select (
  id,
  user_id,
  name,
  name_ar,
  bio,
  bio_ar,
  subjects,
  hourly_rate,
  rating,
  review_count,
  experience_years,
  languages,
  avatar_url,
  video_url,
  is_online,
  is_live,
  active_session_url,
  active_session_subject,
  live_started_at,
  response_time,
  is_verified,
  status,
  category,
  certificates,
  identity_verified,
  created_at
) on public.tutors to anon;

grant select on public.approved_tutors_public to anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. [HIGH #2] Prevent room_participants Host Escalation & Self-Granted Drawing
--    - On INSERT: non-service/non-admin callers are forced to role = 'student'
--      and can_draw = false unless rooms.host_user_id = auth.uid().
--    - On UPDATE: role cannot be changed to 'host' unless auth.uid() IS NULL
--      (service_role / SQL Editor) or public.is_admin().
-- ------------------------------------------------------------------------------
create or replace function public.enforce_participant_can_draw_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_is_room_host boolean := false;
begin
  -- Allow SQL Editor / service_role (auth.uid() is null) and admins
  if v_uid is null or public.is_admin() then
    if new.role = 'host' then
      new.can_draw := true;
    end if;
    return new;
  end if;

  -- Check whether the caller is the authoritative host of this room
  select exists (
    select 1
    from public.rooms r
    where r.id = new.room_id
      and r.host_user_id = v_uid
  ) into v_is_room_host;

  if tg_op = 'INSERT' then
    if v_is_room_host then
      if new.role = 'host' then
        new.can_draw := true;
      end if;
    else
      new.role := 'student';
      new.can_draw := false;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.role is distinct from old.role and new.role = 'host' then
      raise exception 'Only an administrator can promote a participant to host'
        using errcode = '42501';
    end if;

    if v_is_room_host then
      if new.role = 'host' then
        new.can_draw := true;
      end if;
      return new;
    end if;

    if new.can_draw is distinct from old.can_draw then
      raise exception 'Only the session teacher can grant or revoke whiteboard drawing permission'
        using errcode = '42501';
    end if;

    return new;
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_enforce_participant_can_draw_guard on public.room_participants;
create trigger trg_enforce_participant_can_draw_guard
  before insert or update on public.room_participants
  for each row execute function public.enforce_participant_can_draw_guard();

-- ------------------------------------------------------------------------------
-- 3. [MEDIUM #5] claim_free_trial_credits() One-Time Bonus Cap (Max 5 Credits)
--    Reject if any prior 'bonus' row exists for auth.uid() in credit_transactions,
--    and cap granted amount server-side to 5.
-- ------------------------------------------------------------------------------
create or replace function public.claim_free_trial_credits(p_amount int default 5)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_balance int := 0;
  v_grant int := greatest(1, least(coalesce(p_amount, 5), 5));
begin
  if v_uid is null then
    return jsonb_build_object('error', 'unauthenticated');
  end if;

  select coalesce(sum(amount), 0) into v_balance
  from public.credit_transactions
  where student_id = v_uid
    and (expires_at is null or expires_at > now());

  -- Enforce one-time free trial bonus claim per student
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

  v_balance := v_balance + v_grant;

  insert into public.notifications (user_id, title, title_ar, body, body_ar, kind)
  values (
    v_uid,
    'Free Trial Credits Added!',
    'تمت إضافة أرصدة تجريبية مجانية!',
    'You received ' || v_grant || ' free trial credits to join live sessions.',
    'حصلت على ' || v_grant || ' أرصدة تجريبية مجانية للانضمام للحصص المباشرة.',
    'credit'
  );

  return jsonb_build_object('ok', true, 'granted', v_grant, 'balance', v_balance);
end;
$fn$;

-- ------------------------------------------------------------------------------
-- 4. [MEDIUM #6] Restrict public.rooms INSERT Policy to Approved Tutors / Admins
-- ------------------------------------------------------------------------------
drop policy if exists "Authenticated users create rooms" on public.rooms;
create policy "Authenticated users create rooms" on public.rooms
  for insert to authenticated
  with check (
    host_user_id = auth.uid()
    and (
      public.is_admin()
      or exists (
        select 1
        from public.tutors t
        where t.user_id = auth.uid()
          and lower(t.status) = 'approved'
      )
    )
  );

-- ------------------------------------------------------------------------------
-- 5. [LOW #9] Revoke anon & public EXECUTE on Authenticated-Only RPCs
--    (Note: the booking RPC in this schema is public.book_sessions(uuid, jsonb).)
-- ------------------------------------------------------------------------------
revoke execute on function public.claim_free_trial_credits(int) from public, anon;
grant execute on function public.claim_free_trial_credits(int) to authenticated;

revoke execute on function public.start_tutor_live_session(text, text) from public, anon;
grant execute on function public.start_tutor_live_session(text, text) to authenticated;

revoke execute on function public.end_tutor_live_session() from public, anon;
grant execute on function public.end_tutor_live_session() to authenticated;

revoke execute on function public.ensure_live_room(text, text, text, text) from public, anon;
grant execute on function public.ensure_live_room(text, text, text, text) to authenticated;

revoke execute on function public.set_student_draw_permission(text, uuid, boolean) from public, anon;
grant execute on function public.set_student_draw_permission(text, uuid, boolean) to authenticated;

revoke execute on function public.book_sessions(uuid, jsonb) from public, anon;
grant execute on function public.book_sessions(uuid, jsonb) to authenticated;

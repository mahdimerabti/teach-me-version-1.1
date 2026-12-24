-- ==============================================================================
-- Migration: Pilot Readiness Fixes (Schema, Booking, Timezone, Auth, Storage,
--            Live Room Ownership, Messaging RLS, and RPC Privilege Hardening)
-- 100% Idempotent & Supabase SQL Editor Safe (no nested DO blocks).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. [P0-2] Sessions Schema Fix:
--    - Ensure public.sessions.subject exists
--    - Convert public.sessions.live_room_id from uuid to text safely
-- ------------------------------------------------------------------------------
alter table public.sessions
  add column if not exists subject text;

do $do$
declare
  v_data_type text;
begin
  select data_type
    into v_data_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'sessions'
    and column_name = 'live_room_id';

  if v_data_type is not null and v_data_type <> 'text' then
    -- Drop uuid default before changing type so Postgres does not fail casting default
    alter table public.sessions
      alter column live_room_id drop default;
    alter table public.sessions
      alter column live_room_id type text using live_room_id::text;
  end if;

  if v_data_type is not null then
    alter table public.sessions
      alter column live_room_id set default gen_random_uuid()::text;
  end if;
end
$do$;

-- ------------------------------------------------------------------------------
-- 2. [P0-1] Booking Credit-Cost Fix, Conflict Exclusion & Welcome Credits:
--    - Enforce exclusion constraints across BOTH 'confirmed' and 'live' sessions
--    - Server-authoritative v_cost := 1 in book_sessions() (ignore client cost)
--    - Restore automatic 5 free trial credits in handle_new_user() for students
-- ------------------------------------------------------------------------------
alter table public.sessions drop constraint if exists sessions_no_tutor_overlap;
alter table public.sessions add constraint sessions_no_tutor_overlap
  exclude using gist (tutor_id with =, date with =, timerange(start_time, end_time) with &&)
  where (status in ('confirmed', 'live'));

alter table public.sessions drop constraint if exists sessions_no_student_overlap;
alter table public.sessions add constraint sessions_no_student_overlap
  exclude using gist (student_id with =, date with =, timerange(start_time, end_time) with &&)
  where (status in ('confirmed', 'live'));

create or replace function public.book_sessions(p_tutor_id uuid, p_slots jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_group uuid := gen_random_uuid();
  v_slot jsonb;
  v_id uuid;
  v_ids uuid[] := '{}';
  v_slot_count int;
  v_date date;
  v_start time;
  v_end time;
  v_cost int;
  v_subject text;
begin
  if v_uid is null then
    return jsonb_build_object('error', 'unauthenticated');
  end if;

  if p_slots is null or jsonb_typeof(p_slots) <> 'array' then
    return jsonb_build_object('error', 'no_slots');
  end if;

  v_slot_count := jsonb_array_length(p_slots);
  if v_slot_count = 0 then
    return jsonb_build_object('error', 'no_slots');
  end if;
  if v_slot_count > 20 then
    return jsonb_build_object('error', 'too_many_slots');
  end if;

  if not exists (
    select 1 from public.tutors t
    where t.id = p_tutor_id and lower(t.status) = 'approved'
  ) then
    return jsonb_build_object('error', 'tutor_not_available');
  end if;

  for v_slot in select * from jsonb_array_elements(p_slots) loop
    v_date := (v_slot->>'date')::date;
    v_start := (v_slot->>'start_time')::time;
    v_end := (v_slot->>'end_time')::time;
    -- Server-authoritative 1 credit per session during Free Trial (ignore client credit_cost)
    v_cost := 1;
    v_subject := left(coalesce(nullif(trim(v_slot->>'subject'), ''), 'Private lesson'), 120);

    if v_end <= v_start then
      return jsonb_build_object('error', 'invalid_time_range');
    end if;

    if exists (
      select 1
      from public.sessions s
      where s.status in ('confirmed', 'live')
        and s.date = v_date
        and (s.tutor_id = p_tutor_id or s.student_id = v_uid)
        and timerange(s.start_time, s.end_time) && timerange(v_start, v_end)
    ) then
      raise exception 'slot_conflict' using errcode = '23P01';
    end if;

    insert into public.sessions (
      booking_group_id, student_id, tutor_id, date, start_time, end_time, credit_cost, subject
    )
    values (v_group, v_uid, p_tutor_id, v_date, v_start, v_end, v_cost, v_subject)
    returning id into v_id;

    v_ids := array_append(v_ids, v_id);
  end loop;

  insert into public.notifications (user_id, title, title_ar, body, body_ar, kind)
  values (
    v_uid,
    'Booking Confirmed',
    'تم تأكيد الحجز',
    v_slot_count || ' session(s) booked successfully.',
    'تم حجز ' || v_slot_count || ' حصة بنجاح.',
    'booking'
  );

  return jsonb_build_object('booking_group_id', v_group, 'session_ids', to_jsonb(v_ids));
exception when exclusion_violation then
  return jsonb_build_object(
    'error', 'conflict',
    'detail', 'One or more selected slots overlap an existing session.'
  );
end;
$fn$;

revoke execute on function public.book_sessions(uuid, jsonb) from public, anon;
grant execute on function public.book_sessions(uuid, jsonb) to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_meta_role text;
  v_role text;
  v_name text;
  v_avatar text;
  v_phone text;
begin
  v_meta_role := lower(coalesce(new.raw_user_meta_data ->> 'role', 'student'));

  -- Never assign 'admin' automatically on signup; restrict strictly to 'tutor' | 'student'
  if v_meta_role = 'tutor' then
    v_role := 'tutor';
  else
    v_role := 'student';
  end if;

  v_name := left(
    coalesce(
      nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
      nullif(trim(coalesce(new.raw_user_meta_data ->> 'name', '')), ''),
      split_part(coalesce(new.email, 'user'), '@', 1),
      'User'
    ),
    100
  );

  v_avatar := case
    when coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture', '') ~* '^https://'
      then left(coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'), 500)
    else null
  end;

  v_phone := left(coalesce(new.raw_user_meta_data ->> 'phone', new.phone, ''), 32);

  insert into public.profiles (user_id, full_name, role, avatar_url, phone)
  values (new.id, v_name, v_role, v_avatar, nullif(v_phone, ''))
  on conflict (user_id) do update set
    full_name = case
      when coalesce(public.profiles.full_name, '') = '' then excluded.full_name
      else public.profiles.full_name
    end,
    avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url),
    phone = coalesce(public.profiles.phone, excluded.phone);

  if v_role = 'tutor' then
    insert into public.tutors (user_id, name, name_ar, email, phone, avatar_url, status, is_verified)
    values (new.id, v_name, v_name, new.email, nullif(v_phone, ''), v_avatar, 'pending', false)
    on conflict (user_id) do nothing;
  elsif v_role = 'student' then
    -- Idempotent 5 Free Trial Credits welcome grant on student signup
    if not exists (select 1 from public.credit_transactions where student_id = new.id) then
      insert into public.credit_transactions (student_id, amount, type, expires_at)
      values (new.id, 5, 'bonus', now() + interval '90 days');
    end if;
  end if;

  return new;
end;
$fn$;

-- Idempotently backfill 5 welcome credits for any existing student with zero credit history
insert into public.credit_transactions (student_id, amount, type, expires_at)
select p.user_id, 5, 'bonus', now() + interval '90 days'
from public.profiles p
where p.role = 'student'
  and not exists (
    select 1 from public.credit_transactions ct where ct.student_id = p.user_id
  );

-- ------------------------------------------------------------------------------
-- 3. [P1-2] Algeria Timezone Fix in public.join_live_session()
--    - Interpret session wall-clock date + start/end_time in 'Africa/Algiers'
-- ------------------------------------------------------------------------------
create or replace function public.join_live_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_s public.sessions%rowtype;
  v_start timestamptz;
  v_end timestamptz;
  v_balance int;
begin
  if v_uid is null then
    return jsonb_build_object('error', 'unauthenticated');
  end if;

  select s.*
    into v_s
  from public.sessions s
  join public.tutors t on t.id = s.tutor_id
  where s.id = p_session_id
    and s.student_id = v_uid
    and s.status in ('confirmed', 'live')
    and lower(t.status) = 'approved'
  for update of s;

  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;

  v_start := (v_s.date + v_s.start_time) at time zone 'Africa/Algiers';
  v_end   := (v_s.date + v_s.end_time) at time zone 'Africa/Algiers';

  if v_s.status <> 'live' and now() < v_start - interval '15 minutes' then
    return jsonb_build_object('error', 'too_early');
  end if;
  if v_s.status <> 'live' and now() > v_end then
    return jsonb_build_object('error', 'ended');
  end if;

  -- Ensure student receives initial free trial credits if they have no transactions yet
  if not exists (select 1 from public.credit_transactions where student_id = v_uid) then
    insert into public.credit_transactions (student_id, amount, type, expires_at)
    values (v_uid, 5, 'bonus', now() + interval '90 days');
  end if;

  if not exists (
    select 1 from public.credit_transactions
    where student_id = v_uid and session_id = p_session_id and type = 'spend'
  ) then
    select coalesce(sum(amount), 0)
      into v_balance
    from public.credit_transactions
    where student_id = v_uid
      and (expires_at is null or expires_at > now());

    if v_balance < v_s.credit_cost then
      return jsonb_build_object('error', 'insufficient_credits', 'balance', v_balance);
    end if;

    insert into public.credit_transactions (student_id, amount, type, session_id)
    values (v_uid, -v_s.credit_cost, 'spend', p_session_id);
  end if;

  return jsonb_build_object('room_id', v_s.live_room_id);
end;
$fn$;

-- ------------------------------------------------------------------------------
-- 4. [P0-5] Google OAuth Tutor Onboarding Fix:
--    - Allow student -> tutor role transition while strictly blocking admin
-- ------------------------------------------------------------------------------
create or replace function public.enforce_profile_role_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  if new.role = 'admin' then
    raise exception 'Only administrators can assign admin role'
      using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' and new.role is distinct from old.role then
    if not (old.role = 'student' and new.role = 'tutor') then
      raise exception 'Users cannot change their own role'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_enforce_profile_role_guard on public.profiles;
create trigger trg_enforce_profile_role_guard
  before insert or update on public.profiles
  for each row execute function public.enforce_profile_role_guard();

-- ------------------------------------------------------------------------------
-- 5. [P1-3] Tutor Self-Promotion Guard:
--    - Prevent non-admins from modifying status, is_verified, identity_verified,
--      rating, or review_count (still allowing internal review-sync trigger)
-- ------------------------------------------------------------------------------
create or replace function public.enforce_tutor_status_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.is_verified := false;
    new.identity_verified := false;
    new.rating := null;
    new.review_count := 0;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      raise exception 'Only administrators can change teacher approval status'
        using errcode = '42501';
    end if;
    if new.is_verified is distinct from old.is_verified then
      raise exception 'Only administrators can change teacher verification status'
        using errcode = '42501';
    end if;
    if new.identity_verified is distinct from old.identity_verified then
      raise exception 'Only administrators can change teacher identity verification status'
        using errcode = '42501';
    end if;
    -- Allow nested DB trigger (trg_sync_tutor_review_stats) to recompute rating/review_count
    if pg_trigger_depth() <= 1 then
      if new.rating is distinct from old.rating then
        raise exception 'Teacher rating cannot be modified directly'
          using errcode = '42501';
      end if;
      if new.review_count is distinct from old.review_count then
        raise exception 'Teacher review count cannot be modified directly'
          using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_enforce_tutor_status_guard on public.tutors;
create trigger trg_enforce_tutor_status_guard
  before insert or update on public.tutors
  for each row execute function public.enforce_tutor_status_guard();

-- ------------------------------------------------------------------------------
-- 6. [P0-7] Avatars Bucket & Storage RLS Hardening:
--    - Image-only MIME types (remove application/pdf)
--    - Public SELECT, owner-scoped INSERT, owner/admin UPDATE (with WITH CHECK) & DELETE
-- ------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

drop policy if exists "Avatars public read" on storage.objects;
drop policy if exists "Authenticated upload avatars" on storage.objects;
drop policy if exists "Owner upload avatars" on storage.objects;
drop policy if exists "Authenticated update avatars" on storage.objects;
drop policy if exists "Owner update avatars" on storage.objects;
drop policy if exists "Authenticated delete avatars" on storage.objects;
drop policy if exists "Owner delete avatars" on storage.objects;

create policy "Avatars public read" on storage.objects
  for select
  using (bucket_id = 'avatars');

create policy "Owner upload avatars" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Owner update avatars" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (
      owner = auth.uid()
      or (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  )
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

create policy "Owner delete avatars" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (
      owner = auth.uid()
      or (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

-- ------------------------------------------------------------------------------
-- 7. [P0-8] Live Room Auth & Host Hijack Fix:
--    - Remove direct client INSERT on public.room_participants (join via RPC only)
--    - Restrict is_room_host() strictly to rooms.host_user_id or public.is_admin()
--    - Restrict ensure_live_room() host assignment strictly to room/session owner or admin
-- ------------------------------------------------------------------------------
drop policy if exists "Users insert own participant record" on public.room_participants;

alter table public.rooms
  add column if not exists allowed_drawers uuid[] not null default '{}'::uuid[];

create or replace function public.is_room_host(p_room_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select
    public.is_admin()
    or exists (
      select 1
      from public.rooms r
      where r.id = p_room_id
        and r.host_user_id = auth.uid()
    );
$fn$;

revoke execute on function public.is_room_host(text) from public, anon;
grant execute on function public.is_room_host(text) to authenticated;

create or replace function public.ensure_live_room(
  p_room_id text,
  p_display_name text,
  p_role text default 'student',
  p_avatar_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_clean_room text := trim(coalesce(p_room_id, ''));
  v_existing_host uuid;
  v_is_authorized_host boolean := false;
  v_role text;
  v_can_draw boolean;
  v_safe_name text := left(coalesce(nullif(trim(p_display_name), ''), 'Participant'), 80);
  v_safe_avatar text := case
    when coalesce(p_avatar_url, '') ~* '^https://' then left(trim(p_avatar_url), 500)
    else null
  end;
begin
  if v_uid is null then
    return jsonb_build_object('error', 'unauthenticated');
  end if;

  if v_clean_room !~ '^[A-Za-z0-9_-]{3,100}$' then
    return jsonb_build_object('error', 'invalid_room_id');
  end if;

  select r.host_user_id
    into v_existing_host
  from public.rooms r
  where r.id = v_clean_room;

  if public.is_admin() then
    v_is_authorized_host := true;
  elsif v_existing_host is not null then
    -- Once a room has an authoritative host, no other tutor may hijack host role
    v_is_authorized_host := (v_existing_host = v_uid);
  elsif exists (select 1 from public.sessions s where s.live_room_id = v_clean_room) then
    select exists (
      select 1
      from public.sessions s
      join public.tutors t on t.id = s.tutor_id
      where s.live_room_id = v_clean_room
        and t.user_id = v_uid
        and lower(t.status) = 'approved'
    ) into v_is_authorized_host;
  else
    select exists (
      select 1
      from public.tutors t
      where t.active_session_url = v_clean_room
        and t.user_id = v_uid
        and lower(t.status) = 'approved'
    ) into v_is_authorized_host;
  end if;

  v_role := case
    when p_role in ('host', 'tutor') and v_is_authorized_host then 'host'
    else 'student'
  end;
  v_can_draw := (v_role = 'host');

  insert into public.rooms (id, host_user_id, student_user_id, status, allowed_drawers)
  values (
    v_clean_room,
    case when v_role = 'host' then v_uid else null end,
    case when v_role = 'student' then v_uid else null end,
    case when v_role = 'host' then 'live' else 'waiting' end,
    case when v_role = 'host' then array[v_uid] else '{}'::uuid[] end
  )
  on conflict (id) do update set
    host_user_id = coalesce(public.rooms.host_user_id, excluded.host_user_id),
    student_user_id = coalesce(public.rooms.student_user_id, excluded.student_user_id),
    status = case
      when v_role = 'host' then 'live'
      when public.rooms.status = 'ended' then 'waiting'
      else public.rooms.status
    end,
    allowed_drawers = case
      when v_role = 'host' and not (v_uid = any(coalesce(public.rooms.allowed_drawers, '{}'::uuid[])))
        then array_append(coalesce(public.rooms.allowed_drawers, '{}'::uuid[]), v_uid)
      else coalesce(public.rooms.allowed_drawers, '{}'::uuid[])
    end,
    updated_at = now();

  insert into public.room_participants (
    room_id, user_id, display_name, avatar_url, role, can_draw, is_online, joined_at, left_at, updated_at
  )
  values (
    v_clean_room, v_uid, v_safe_name, v_safe_avatar, v_role, v_can_draw, true, now(), null, now()
  )
  on conflict (room_id, user_id) do update set
    display_name = excluded.display_name,
    avatar_url = coalesce(excluded.avatar_url, public.room_participants.avatar_url),
    role = excluded.role,
    can_draw = case
      when v_role = 'host' then true
      else public.room_participants.can_draw
    end,
    is_online = true,
    left_at = null,
    updated_at = now();

  return jsonb_build_object(
    'room_id', v_clean_room,
    'role', v_role,
    'can_draw', v_can_draw,
    'status', 'ok'
  );
end;
$fn$;

revoke execute on function public.ensure_live_room(text, text, text, text) from public, anon;
grant execute on function public.ensure_live_room(text, text, text, text) to authenticated;

-- ------------------------------------------------------------------------------
-- 8. [P1-4] Messaging RLS & Immutability Hardening:
--    - Restore receiver_id participant check on messages INSERT
--    - Restrict messages UPDATE to receiver_id and forbid modifying content/metadata
-- ------------------------------------------------------------------------------
drop policy if exists "Users send messages" on public.messages;
create policy "Users send messages" on public.messages
  for insert to authenticated
  with check (
    auth.uid() = sender_id
    and char_length(content) <= 4000
    and exists (
      select 1
      from public.conversations c
      where c.id = messages.conversation_id
        and (
          (c.student_id = auth.uid() and c.tutor_id = messages.receiver_id)
          or (c.tutor_id = auth.uid() and c.student_id = messages.receiver_id)
        )
    )
  );

drop policy if exists "Users update received messages status" on public.messages;
drop policy if exists "Users update messages status" on public.messages;
create policy "Users update messages status" on public.messages
  for update to authenticated
  using (auth.uid() = receiver_id)
  with check (auth.uid() = receiver_id);

create or replace function public.enforce_message_update_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  if auth.uid() <> old.receiver_id then
    raise exception 'Only the message recipient can update read status'
      using errcode = '42501';
  end if;

  if new.content is distinct from old.content
     or new.sender_id is distinct from old.sender_id
     or new.receiver_id is distinct from old.receiver_id
     or new.conversation_id is distinct from old.conversation_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Message content and metadata cannot be modified'
      using errcode = '42501';
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_enforce_message_update_guard on public.messages;
create trigger trg_enforce_message_update_guard
  before update on public.messages
  for each row execute function public.enforce_message_update_guard();

-- ------------------------------------------------------------------------------
-- 9. [P1-6] Revoke Unrevoked Maintenance & Sensitive RPCs
--    - Switch reviews INSERT policy to can_i_review_tutor() before revoking
--      can_student_review_tutor(uuid, uuid) so eligible students can still review
-- ------------------------------------------------------------------------------
drop policy if exists "Eligible students insert own review" on public.reviews;
create policy "Eligible students insert own review" on public.reviews
  for insert to authenticated
  with check (
    student_id = auth.uid()
    and public.can_i_review_tutor(tutor_id)
  );

do $do$
begin
  revoke execute on function public.enqueue_session_reminders() from public, anon, authenticated;
  grant execute on function public.enqueue_session_reminders() to service_role;
exception when undefined_function then null;
end
$do$;

do $do$
begin
  revoke execute on function public.finalize_past_sessions() from public, anon, authenticated;
  grant execute on function public.finalize_past_sessions() to service_role;
exception when undefined_function then null;
end
$do$;

do $do$
begin
  revoke execute on function public.spend_trial_credit_for_live_join(uuid, int) from public, anon;
  grant execute on function public.spend_trial_credit_for_live_join(uuid, int) to authenticated;
exception when undefined_function then null;
end
$do$;

do $do$
begin
  revoke execute on function public.join_live_session(uuid) from public, anon;
  grant execute on function public.join_live_session(uuid) to authenticated;
exception when undefined_function then null;
end
$do$;

do $do$
begin
  revoke execute on function public.credit_balance() from public, anon;
  grant execute on function public.credit_balance() to authenticated;
exception when undefined_function then null;
end
$do$;

do $do$
begin
  revoke execute on function public.get_available_slots(uuid, date, date) from public, anon;
  grant execute on function public.get_available_slots(uuid, date, date) to authenticated;
exception when undefined_function then null;
end
$do$;

do $do$
begin
  revoke execute on function public.can_student_review_tutor(uuid, uuid) from public, anon, authenticated;
  grant execute on function public.can_student_review_tutor(uuid, uuid) to service_role;
exception when undefined_function then null;
end
$do$;

do $do$
begin
  revoke execute on function public.can_i_review_tutor(uuid) from public, anon;
  grant execute on function public.can_i_review_tutor(uuid) to authenticated;
exception when undefined_function then null;
end
$do$;

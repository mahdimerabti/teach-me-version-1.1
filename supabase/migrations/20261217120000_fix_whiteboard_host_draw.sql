-- ==============================================================================
-- Fix: Allow approved tutors to claim host & draw on unhosted / instant rooms
-- Prevents whiteboard strokes from being rejected by RLS when active_session_url
-- is a full URL or not yet updated on an ad-hoc/instant room.
-- Still blocks host hijacking once rooms.host_user_id is set.
-- ==============================================================================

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
  elsif p_role in ('host', 'tutor') then
    select (
      exists (
        select 1
        from public.sessions s
        join public.tutors t on t.id = s.tutor_id
        where s.live_room_id = v_clean_room
          and t.user_id = v_uid
          and lower(coalesce(t.status, '')) = 'approved'
      )
      or exists (
        select 1
        from public.tutors t
        where t.user_id = v_uid
          and lower(coalesce(t.status, '')) = 'approved'
      )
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

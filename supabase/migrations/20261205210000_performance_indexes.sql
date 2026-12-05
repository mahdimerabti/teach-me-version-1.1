-- ==============================================================================
-- Migration: Performance Composite & Partial Indexes (Additive & Idempotent)
-- Purpose:   Eliminate sequential scans and sort spills on hot query paths
--            identified across StudentApp, TutorDashboard, AdminDashboard,
--            messagingService, meetingService, bookingsStore, credits, and
--            send-live-push Edge Function.
-- Safety:    ZERO table, column, RLS, or policy alterations.
--            Every index uses IF NOT EXISTS and is guarded against missing
--            optional tables/columns so deployment is 100% idempotent.
-- ==============================================================================

-- 1. public.sessions — Tutor/student status+date lookups, admin feed, live room join
do $$ begin
  create index if not exists idx_sessions_tutor_status_date
    on public.sessions (tutor_id, status, date);
  create index if not exists idx_sessions_student_status_date
    on public.sessions (student_id, status, date);
  create index if not exists idx_sessions_date_desc
    on public.sessions (date desc, start_time desc);
  create index if not exists idx_sessions_live_room_id
    on public.sessions (live_room_id);
exception when undefined_table or undefined_column then null;
end $$;

-- 2. public.notifications — Student/tutor notification feed & unread badge/mark-all
do $$ begin
  create index if not exists idx_notifications_user_created
    on public.notifications (user_id, created_at desc);
  create index if not exists idx_notifications_user_unread
    on public.notifications (user_id, created_at desc)
    where is_read = false;
exception when undefined_table or undefined_column then null;
end $$;

-- 3. public.schedules — Tutor weekly availability lookup & replacement
do $$ begin
  create index if not exists idx_schedules_tutor_day
    on public.schedules (tutor_id, day_of_week, start_time);
exception when undefined_table or undefined_column then null;
end $$;

-- 4. public.questions — Tutor Q&A dashboard & student question history
do $$ begin
  create index if not exists idx_questions_tutor_created
    on public.questions (tutor_id, created_at desc);
  create index if not exists idx_questions_student_created
    on public.questions (student_id, created_at desc);
exception when undefined_table or undefined_column then null;
end $$;

-- 5. public.tutors — Admin review queue & chronological listing
do $$ begin
  create index if not exists idx_tutors_status_created
    on public.tutors (status, created_at desc);
  create index if not exists idx_tutors_created_desc
    on public.tutors (created_at desc);
exception when undefined_table or undefined_column then null;
end $$;

-- 6. public.credit_transactions — Admin ledger feed & balance expiration scan
do $$ begin
  create index if not exists idx_credit_transactions_created_desc
    on public.credit_transactions (created_at desc);
  create index if not exists idx_credit_transactions_student_expires
    on public.credit_transactions (student_id, expires_at);
exception when undefined_table or undefined_column then null;
end $$;

-- 7. public.conversations & public.messages — Inbox sort & unread-per-thread counts
do $$ begin
  create index if not exists idx_conversations_student_last_msg
    on public.conversations (student_id, last_message_at desc);
  create index if not exists idx_conversations_tutor_last_msg
    on public.conversations (tutor_id, last_message_at desc);
exception when undefined_table or undefined_column then null;
end $$;

do $$ begin
  create index if not exists idx_messages_unread_by_conv
    on public.messages (receiver_id, conversation_id)
    where is_read = false;
exception when undefined_table or undefined_column then null;
end $$;

-- 8. public.whiteboard_strokes — Active (non-undone) strokes per room
do $$ begin
  create index if not exists idx_whiteboard_strokes_room_active_created
    on public.whiteboard_strokes (room_id, created_at asc)
    where is_undone = false;
exception when undefined_table or undefined_column then null;
end $$;

-- 9. public.rooms & public.room_participants — Host lookups & RLS membership checks
do $$ begin
  create index if not exists idx_rooms_host_status
    on public.rooms (host_user_id, status);
exception when undefined_table or undefined_column then null;
end $$;

do $$ begin
  create index if not exists idx_room_participants_user_room
    on public.room_participants (user_id, room_id);
exception when undefined_table or undefined_column then null;
end $$;

-- 10. public.meeting_history — Attendance logs & user history
do $$ begin
  create index if not exists idx_meeting_history_user_joined
    on public.meeting_history (user_id, joined_at desc);
  create index if not exists idx_meeting_history_session_user
    on public.meeting_history (session_id, user_id);
exception when undefined_table or undefined_column then null;
end $$;

-- 11. public.student_follows — Reverse lookup for live-class push & notification fanout
do $$ begin
  create index if not exists idx_student_follows_tutor_id
    on public.student_follows (tutor_id)
    where tutor_id is not null;
  create index if not exists idx_student_follows_lower_subject
    on public.student_follows (lower(subject))
    where subject is not null;
exception when undefined_table or undefined_column then null;
end $$;

-- 12. public.reviews — Student review lookup & cascade performance
do $$ begin
  create index if not exists idx_reviews_student_id
    on public.reviews (student_id);
exception when undefined_table or undefined_column then null;
end $$;

-- 13. public.profiles — Fast admin role verification in RLS predicates
do $$ begin
  create index if not exists idx_profiles_admin_role
    on public.profiles (user_id)
    where role = 'admin';
exception when undefined_table or undefined_column then null;
end $$;

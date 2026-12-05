# Teach Me — Performance Audit & Load-Testing Plan

**Branch:** `web/desktop`  
**Scope:** Supabase PostgreSQL schema & migrations, Realtime channels, client services (`src/lib/*`), role dashboards (`StudentApp`, `TutorDashboard`, `AdminDashboard`), WebRTC live classroom, bundle/asset pipeline, and profiling/load-testing methodology.

---

## Executive Summary — Top Bottlenecks by Impact

| Priority | Category | Location | Impact |
| --- | --- | --- | --- |
| **P0** | Unfiltered Realtime broadcasts triggering full refetches | `src/lib/bookingsStore.ts:135-144`, `src/lib/credits.ts:170-179`, `src/components/StudentApp.tsx:299-361`, `src/components/TutorDashboard.tsx:621-627` | Every session/credit/tutor mutation broadcasts to all connected clients and triggers full table refetches (O(N) fan-out storm). |
| **P0** | Unbounded `select('*')` without pagination | `src/components/AdminDashboard.tsx:111-113`, `src/components/TutorDashboard.tsx:548-550`, `src/components/StudentApp.tsx:469-473`, `src/lib/messagingService.ts:186-190` | Linearly growing payload size & memory; admin dashboard downloads every tutor, session, and credit transaction on every focus/event. |
| **P0** | Missing composite & partial DB indexes | `supabase/migrations/20261205210000_performance_indexes.sql` | Sequential scans on `notifications`, `schedules`, `questions`, `meeting_history`, `student_follows` (reverse lookup), and partial-filtered `whiteboard_strokes` / `messages` / `sessions`. |
| **P1** | N+1 query & storage fan-out | `src/lib/messagingService.ts:143-170`, `src/lib/meetingService.ts:1253-1270` | `1 + N` HTTP requests per inbox load (unread count per thread) and up to 200 individual `createSignedUrl` calls when joining a whiteboard room. |
| **P1** | Duplicate session subscriptions & focus/screen refetch churn | `src/components/StudentApp.tsx:296-379`, `src/components/StudentApp.tsx:568-709`, `src/components/AdminDashboard.tsx:145-287` | Students subscribe to `sessions` twice (`bookingsStore` + `StudentApp`) and refetch approved tutors on every tab switch and window focus. |
| **P1** | Monolithic components & eager heavy imports | `src/components/StudentApp.tsx` (212 KB / 4,245 lines), `src/components/TutorDashboard.tsx` (125 KB), eager `LiveMeetingRoom` (96.5 KB) | Large parse/eval time; `setNowTick` every 30s (`StudentApp.tsx:574-579`) re-renders the entire 4,245-line tree. |
| **P2** | Sequential waterfalls & missing client caching | `src/lib/credits.ts:85-101`, `src/components/StudentApp.tsx:529-556`, `src/components/TutorDashboard.tsx:520-578` | Extra round-trips on cold load and zero SWR/stale-while-revalidate caching layer. |

---

## 1. N+1 Query Problem

### Findings
1. **Inbox unread counts (`src/lib/messagingService.ts:143-170`)**
   - `fetchUserConversations()` correctly batches participant profile lookups via `supabase.rpc('get_participant_profiles', { p_user_ids })` (line 131), **but then executes `Promise.all(convs.map(...))`** firing a separate `HEAD` count query against `public.messages` for every conversation (`lines 153-158`).
   - With 30 conversations, every inbox load or incoming message (`TutorDashboard.tsx:451-453`) issues **32 sequential/parallel REST requests**.
   - **Remediation:** Replace the per-conversation count loop with a single `SECURITY DEFINER` RPC (e.g., `get_unread_counts_by_conversation()`) using `SELECT conversation_id, count(*) FROM public.messages WHERE receiver_id = auth.uid() AND is_read = false GROUP BY conversation_id` backed by the new partial index `idx_messages_unread_by_conv`.

2. **Whiteboard media signed URLs (`src/lib/meetingService.ts:1253-1270`)**
   - `loadExistingWhiteboardObjects()` fetches up to 200 objects and calls `getWhiteboardMediaSignedUrl(row.storage_path)` individually inside `Promise.all(rows.map(...))` (`line 1258`).
   - For a class with 40 pasted images, every joining student fires **40 individual Storage API requests**.
   - **Remediation:** Collect all non-null `storage_path` values and issue a single `supabase.storage.from('whiteboard-media').createSignedUrls(paths, 3600)` batch call.

3. **Good existing patterns to preserve:**
   - `TutorDashboard.tsx:568-570` and `messagingService.ts:131-133` already batch profile resolution via `get_participant_profiles`.

---

## 2. Missing Database Indexes

### Existing vs. Missing Index Audit
Verified against `supabase/complete_schema.sql` and all 15 migrations in `supabase/migrations/*.sql`:

- **Already indexed (no duplicate created):**
  - `sessions`: `(student_id, date)`, `(tutor_id, date)`, plus GiST overlap exclusion constraints.
  - `credit_transactions`: `(student_id, created_at desc)`, unique `(student_id, session_id, type) where session_id is not null`.
  - `conversations`: `(student_id)`, `(tutor_id)`, unique `(student_id, tutor_id)`.
  - `messages`: `(conversation_id, created_at asc)`, `(receiver_id, is_read)`.
  - `rooms` / `room_participants` / `room_messages`: `rooms(session_id)`, `rooms(status)`, `room_participants(room_id, is_online)`, `room_messages(room_id, created_at asc)`.
  - `tutors`: unique `(user_id)`, partial `(status, is_live) where status = 'approved'`.
  - `whiteboard_strokes`: `(room_id, created_at asc)`.
  - `whiteboard_objects`: `(room_id, z_index asc, created_at asc)`.
  - `reviews`: `(tutor_id, created_at desc)`, unique `(tutor_id, student_id)`.
  - `student_follows`: `(student_id, tutor_id)`, `(student_id, lower(subject))`.
  - `push_subscriptions`: `(user_id, endpoint)`.

- **Missing hot-path indexes (added in `supabase/migrations/20261205210000_performance_indexes.sql`):**

| Table | New Index | Query Path Covered |
| --- | --- | --- |
| `sessions` | `idx_sessions_tutor_status_date (tutor_id, status, date)` | `StudentApp.tsx:469-472`, `TutorDashboard.tsx:156-159, 808-813` |
| `sessions` | `idx_sessions_student_status_date (student_id, status, date)` | Student upcoming/live/completed session filters |
| `sessions` | `idx_sessions_date_desc (date desc, start_time desc)` | `AdminDashboard.tsx:112` |
| `sessions` | `idx_sessions_live_room_id (live_room_id)` | Live room-to-session joins |
| `notifications` | `idx_notifications_user_created (user_id, created_at desc)` | `StudentApp.tsx:751-756` (previously had **0** secondary indexes) |
| `notifications` | `idx_notifications_user_unread (user_id, created_at desc) where is_read = false` | `StudentApp.tsx:819` (`markAllNotificationsRead`) & unread counts |
| `schedules` | `idx_schedules_tutor_day (tutor_id, day_of_week, start_time)` | `StudentApp.tsx:450-453`, `TutorDashboard.tsx:404, 548` (had **0** secondary indexes) |
| `questions` | `idx_questions_tutor_created (tutor_id, created_at desc)` | `TutorDashboard.tsx:550` (had **0** secondary indexes) |
| `questions` | `idx_questions_student_created (student_id, created_at desc)` | Student Q&A lookups |
| `tutors` | `idx_tutors_status_created (status, created_at desc)` & `idx_tutors_created_desc (created_at desc)` | `AdminDashboard.tsx:111` |
| `credit_transactions` | `idx_credit_transactions_created_desc (created_at desc)` & `idx_credit_transactions_student_expires (student_id, expires_at)` | `AdminDashboard.tsx:113` & `credit_balance()` RPC |
| `conversations` | `idx_conversations_student_last_msg (student_id, last_message_at desc)` & `idx_conversations_tutor_last_msg (tutor_id, last_message_at desc)` | `messagingService.ts:114-117` (eliminates sort step) |
| `messages` | `idx_messages_unread_by_conv (receiver_id, conversation_id) where is_read = false` | `messagingService.ts:153-158, 291-299` |
| `whiteboard_strokes` | `idx_whiteboard_strokes_room_active_created (room_id, created_at asc) where is_undone = false` | `meetingService.ts:1275-1281` |
| `rooms` / `room_participants` | `idx_rooms_host_status (host_user_id, status)` & `idx_room_participants_user_room (user_id, room_id)` | RLS `is_room_member()` hot path |
| `meeting_history` | `idx_meeting_history_user_joined (user_id, joined_at desc)` & `idx_meeting_history_session_user (session_id, user_id)` | `meetingService.ts:234-290` (had **0** secondary indexes) |
| `student_follows` | `idx_student_follows_tutor_id (tutor_id) where tutor_id is not null` & `idx_student_follows_lower_subject (lower(subject)) where subject is not null` | `supabase/functions/send-live-push/index.ts:101-113` |
| `reviews` | `idx_reviews_student_id (student_id)` | Student review lookups & FK cascades |
| `profiles` | `idx_profiles_admin_role (user_id) where role = 'admin'` | Admin RLS subqueries |

> **Apply command:** `supabase db push` (or run `supabase/migrations/20261205210000_performance_indexes.sql` directly in the Supabase SQL Editor). All statements are additive, idempotent `CREATE INDEX IF NOT EXISTS` with zero RLS/table mutations.

---

## 3. Missing Caching

### Findings
1. **No client-side query cache / deduplication layer:**
   - Switching between `home` and `tutors` in `StudentApp.tsx:375-379` unconditionally calls `fetchApprovedTutors()` on every navigation.
   - `window.addEventListener('focus', ...)` triggers full refetches in `StudentApp.tsx:363-367`, `TutorDashboard.tsx:630-635` (which listens to **both** `focus` AND `visibilitychange`, firing twice per tab return!), and `AdminDashboard.tsx:158-159`.
   - `bookingsStore.ts:153` and `credits.ts:190` call `fetchSessions()` / `fetchBalanceAndHistory()` at module load time AND again on `onAuthStateChange`.
2. **Stale/unbounded `localStorage` chat cache (`src/lib/messagingService.ts:199, 260-264`):**
   - Stores entire message history arrays per conversation in `localStorage` with no eviction or max-length cap, risking `QuotaExceededError` and synchronous JSON parse stalls on the main thread.
3. **Recommendations:**
   - Adopt `@tanstack/react-query` (or a lightweight TTL cache with `staleTime: 30_000`–`60_000` ms) for approved tutors, schedules, reviews, and dashboard summaries.
   - Debounce Realtime invalidations (`300–500 ms`) and remove duplicate `focus` + `visibilitychange` listeners (keep `visibilitychange` with a 30s minimum stale window).
   - Cap `localStorage` message caches to the latest 100 messages per thread with LRU eviction.
   - Set `Cache-Control: public, max-age=31536000, immutable` on hashed `/assets/*` and `/fonts/*` in Netlify/Vercel headers, and `cacheControl: '86400'` on immutable avatar uploads (`TutorDashboard.tsx:263` currently uses `3600`).

---

## 4. Synchronous / Sequential Processing (Waterfalls)

### Findings
1. **Credit balance + history waterfall (`src/lib/credits.ts:85-101`):**
   - `await supabase.rpc('credit_balance')` completes before `await supabase.from('credit_transactions').select(...)` starts. Both are independent and should run via `Promise.all`.
2. **Chat room initialization waterfall (`src/components/StudentApp.tsx:529-556`):**
   - Sequentially awaits: (1) `tutors.select('user_id')` -> (2) `getOrCreateConversation()` (which itself queries `tutors` AGAIN at `messagingService.ts:46-50`!) -> (3) `fetchMessages()` -> (4) `markMessagesAsRead()`. That is **5 sequential round-trips** before messages render.
   - **Remediation:** Pass `selectedTutor.user_id` directly, skip redundant `tutors` lookup when already a valid `user_id`, and run `markMessagesAsRead` in parallel with `subscribeToConversationMessages` after `fetchMessages` resolves.
3. **Tutor dashboard two-stage waterfall (`src/components/TutorDashboard.tsx:520-578`):**
   - Awaits `tutors` lookup -> then `Promise.all([schedules, sessions, questions])` -> then `rpc('get_participant_profiles')`. While stage 2 is parallelized, stage 3 waits for all 3 queries; creating a single `get_tutor_dashboard_bundle()` RPC collapses 5 requests into 1.
4. **Live push Edge Function (`supabase/functions/send-live-push/index.ts:101-113`):**
   - `tutorFollows` and `subjectFollows` queries run sequentially instead of `Promise.all`.
5. **Admin mutation double-refetch (`src/components/AdminDashboard.tsx:201, 257, 287`):**
   - After optimistic state update, every admin action awaits `fetchData()` (3 full-table queries), and the Realtime subscription simultaneously triggers another `fetchData()`.

---

## 5. Overfetching

### Exact Locations
| File & Line | Query | Issue & Fix |
| --- | --- | --- |
| `src/components/AdminDashboard.tsx:111-113` | `tutors.select('*')`, `sessions.select('*')`, `credit_transactions.select('*')` | **No column list, no `.limit()` / `.range()`.** Downloads all historical rows + heavy columns (`meeting_settings`, `certificates`, `bio`). Add explicit column lists + cursor/page `.range(0, 49)` and server-side KPI counts RPC. |
| `src/components/StudentApp.tsx:451-452` | `schedules.select('*').eq('tutor_id', ...)` | Select only `id, tutor_id, day_of_week, start_time, end_time, is_available`. |
| `src/components/StudentApp.tsx:469-473` | `sessions.select('*').eq('tutor_id', ...).eq('status', 'confirmed')` | **Missing `.gte('date', todayStr)`** — fetches all past confirmed sessions forever! Select only `id, tutor_id, date, start_time, end_time, status` with `.gte('date', todayStr)`. |
| `src/components/TutorDashboard.tsx:548-550` | `schedules.select('*')`, `sessions.select('*')`, `questions.select('*')` | Unbounded `sessions` and `questions` history with `select('*')`. Add explicit column projections and `.limit(100)` / date windowing for sessions. |
| `src/lib/bookingsStore.ts:76-92` & `StudentApp.tsx:584-601` | `sessions.select(...)` | No `.limit()` or date filter; also fetched twice by both `bookingsStore` and `StudentApp`. |
| `src/lib/credits.ts:88-101` | `credit_transactions.select(...)` | No `.limit()`; should default to `.limit(50)` with "Load more". |
| `src/lib/messagingService.ts:114-115, 187-190` | `conversations.select('*')`, `messages.select('*')` | Unbounded message thread fetch (`messages` has no `.limit()`). Paginate latest 50 messages (`order('created_at', { ascending: false }).limit(50)`). |
| `src/lib/meetingService.ts:290, 869` | `meeting_history.select('*, sessions(*)')`, `room_messages.select('*')` | Project only rendered columns and enforce `.limit(100)`. |

---

## 6. Connection Pool & Realtime Channel Exhaustion

### Realtime Channels Opened Per Role (Current State)
| Role | Active Channels | Filter Status | Risk |
| --- | --- | --- | --- |
| **Student** | 1. `sessions-channel` (`bookingsStore.ts:136`)<br>2. `credit-tx-channel` (`credits.ts:171`)<br>3. `realtime-tutors-approval` (`StudentApp.tsx:300`)<br>4. `student-sessions-${user.id}` (`StudentApp.tsx:638`)<br>5. `student-notifications-${user.id}` (`StudentApp.tsx:775`)<br>6. `chat-room-${convId}` (when chatting)<br>7. `room:${roomId}` (when in live class) | **3 channels are UNFILTERED** (`sessions-channel`, `credit-tx-channel`, `realtime-tutors-approval`).<br>**Duplicate** `sessions` subscription.<br>`student-notifications` tears down & reconnects on `language` toggle (`StudentApp.tsx:807`). | **5–7 channels/student.** At 500 concurrent students = 2,500–3,500 channels; unfiltered `sessions` & `tutors` events cause thundering-herd DB storms on every booking or live-status toggle. |
| **Tutor** | 1. `sessions-channel` (`bookingsStore.ts:136` if imported)<br>2. `credit-tx-channel` (`credits.ts:171` if imported)<br>3. `tutor-status-${user.id}` (`TutorDashboard.tsx:609`)<br>4. `user-inbox-${user.id}` (`messagingService.ts:343`)<br>5. `chat-room-${convId}` (when thread open)<br>6. `room:${roomId}` (when teaching live) | `tutor-status-${user.id}` listens to `public.sessions` with **NO `tutor_id` filter** (`TutorDashboard.tsx:621-627`)! | Every booking by *any* student on the platform triggers `loadTutorData()` (5 DB queries) for *every* online tutor. |
| **Admin** | 1. `admin-dashboard-realtime` (`AdminDashboard.tsx:149`) | Listens to `*` on `tutors` and `sessions` with no debounce; refetches all 3 unbounded tables on every event. | High DB CPU under concurrent bookings/signups. |

### Connection Pool & Realtime Mitigations
1. **Always filter `postgres_changes`** by `student_id=eq.${user.id}` / `tutor_id=eq.${tutorId}` / `user_id=eq.${user.id}` — never subscribe to unfiltered `public.sessions` or `public.credit_transactions`.
2. **Eliminate duplicate `sessions` subscription:** Remove the redundant channel in `StudentApp.tsx:637-708` (or consolidate into `bookingsStore.ts` with a `student_id` filter) so each student holds **≤ 2 persistent channels** outside live rooms.
3. **Fix `StudentApp.tsx:807` dependency array:** Use `languageRef.current` inside the notification callback and depend only on `[user?.id]` so switching language does not churn Realtime sockets.
4. **Supabase Connection Pooler (Supavisor):** Ensure all Edge Functions and any direct Postgres clients use Transaction mode (port `6543`) rather than Session mode (port `5432`), and monitor active connections against plan limits (`pg_stat_activity`).

---

## 7. Resource Bottlenecks (Bundle, WebRTC, Fonts/Images, CPU)

### A. JavaScript Bundle & Code Splitting
- **Prior monolithic bundle observed in `dist/assets/`:** `index-IQb4u8MZ.js` = **1,414.7 KB** uncompressed (~400 KB gzip), `index-BzRZ0i-s.css` = **133.1 KB**.
- **Current improvements in place:** `vite.config.ts:28-47` splits `vendor-react`, `vendor-supabase`, and `vendor-icons`, and `src/App.tsx:10-15` lazy-loads `StudentApp`, `TutorDashboard`, `AdminDashboard`, `TutorRegisterScreen`, `AdminOtpGate`, `SetPasswordModal`.
- **Remaining bundle bottlenecks:**
  1. `LiveMeetingRoom.tsx` (96.5 KB + `ZoomViewerWidget.tsx` 62.5 KB + `meetingService.ts` 1,697 lines) is **eagerly imported** in both `StudentApp.tsx:63` and `TutorDashboard.tsx:36`! Convert to `React.lazy(() => import('./LiveMeetingRoom'))` so users browsing tutors or schedules never download the WebRTC/whiteboard stack.
  2. `PackagesScreen.tsx` (21.1 KB) and `CreditHistoryScreen.tsx` (7.2 KB) are eagerly imported in `StudentApp.tsx:60-61`; lazy-load them behind `<Suspense>`.
  3. **Dual icon libraries:** `package.json` ships both `@phosphor-icons/react` and `lucide-react`. Standardize on one library to shrink `vendor-icons`.
  4. **Unused external Jitsi script (`index.html:84`):** `<script src="https://meet.jit.si/external_api.js" async></script>` initiates a third-party DNS/TLS/JS fetch on every cold page load even though live rooms use native WebRTC (`LiveRoomController`). Remove or dynamically inject only if Jitsi fallback is ever needed.

### B. WebRTC Topology (Mesh vs. Star vs. SFU)
- **Current implementation (`src/lib/meetingService.ts:569-620`):**
  - Uses **Full Mesh** for rooms `≤ 6` participants (`N*(N-1)/2` peer connections; at 6 users, each client encodes/uploads 5 video streams).
  - Automatically switches to **Host-Centered Star Topology** when `participantsMap.size > 6` (`meetingService.ts:569, 613`), dropping student-to-student peers and applying adaptive video bitrate (`applyAdaptiveVideoToAllPeers`).
- **Bottleneck:** In Star topology, the **Host (Tutor)** still maintains `N - 1` outbound WebRTC encodes/uploads. On typical Algerian home/4G uplinks (3–10 Mbps), a tutor's CPU and uplink saturate at **~8–12 concurrent students** even with adaptive bitrate.
- **Scale path:**
  - Short-term: Cap mesh transition at `≤ 4` participants, enforce `maxBitrate` + `scaleResolutionDownBy` per tier, and pause video tracks for off-screen tiles.
  - Medium-term (group classes > 10 students): Migrate media transport to an **SFU** (LiveKit Cloud / self-hosted LiveKit) so the tutor uploads **1 simulcast stream** regardless of class size.

### C. Render / CPU Bottlenecks
- `StudentApp.tsx:572-579`: `setInterval(() => setNowTick(Date.now()), 30_000)` triggers a full re-render of the 4,245-line `StudentApp` component every 30 seconds. Extract the countdown/live-badge timer into a small leaf component.
- `TutorDashboard.tsx:702-730`: Recomputes `totalStudents`, `completedSessions`, `totalEarnings`, `todaySessions`, and `upcomingBookings` on every render without `useMemo`.
- `AdminDashboard.tsx:295-299`: Re-filters `tutors` and `sessions` arrays on every render without `useMemo`.

### D. Images & Fonts
- **Fonts (`index.html:81-82`):** Self-hosted variable `Alexandria` WOFF2 files (Arabic + Latin) are properly preloaded (`fontpool`), avoiding Google Fonts render-blocking latency. Ensure `@font-face` uses `font-display: swap`.
- **Images:** Tutor avatars fall back to external `https://ui-avatars.com/api/...` (`StudentApp.tsx:230`, `TutorDashboard.tsx:590`) and uploaded avatars lack explicit `width`/`height`, `loading="lazy"`, and `decoding="async"`, causing CLS and unnecessary above-the-fold bandwidth.

---

## 8. Profiling & Load-Testing Plan

### A. SLO Targets
| Metric | Target (p95) | Hard Fail Threshold |
| --- | --- | --- |
| **Lighthouse Performance (Mobile 4G)** | ≥ 85 | < 70 |
| **LCP (Largest Contentful Paint)** | ≤ 2.5 s | > 4.0 s |
| **INP (Interaction to Next Paint)** | ≤ 200 ms | > 500 ms |
| **CLS (Cumulative Layout Shift)** | ≤ 0.10 | > 0.25 |
| **Initial JS Transfer (gzip)** | ≤ 200 KB | > 350 KB |
| **Supabase REST API latency (p95)** | ≤ 150 ms | > 400 ms |
| **DB Query Execution Time (`EXPLAIN ANALYZE`)** | ≤ 15 ms (Index Scan) | > 50 ms or Seq Scan on >1k rows |
| **Realtime Message Delivery (p95)** | ≤ 250 ms | > 1,000 ms |
| **Error Rate under Load (HTTP 5xx / timeout)** | < 0.5% | > 2% |

### B. Database Profiling (`EXPLAIN ANALYZE` in Supabase SQL Editor)
Run before and after applying `supabase/migrations/20261205210000_performance_indexes.sql`:

```sql
-- 1. Tutor confirmed sessions lookup (StudentApp.tsx:469)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, tutor_id, date, start_time, end_time, status
FROM public.sessions
WHERE tutor_id = '<TUTOR_UUID>' AND status = 'confirmed' AND date >= current_date
ORDER BY date ASC;

-- 2. Student notifications feed (StudentApp.tsx:751)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, title, kind, is_read, created_at
FROM public.notifications
WHERE user_id = '<USER_UUID>'
ORDER BY created_at DESC
LIMIT 30;

-- 3. Unread messages per conversation (messagingService.ts:153)
EXPLAIN (ANALYZE, BUFFERS)
SELECT conversation_id, count(*)
FROM public.messages
WHERE receiver_id = '<USER_UUID>' AND is_read = false
GROUP BY conversation_id;

-- 4. Active whiteboard strokes (meetingService.ts:1275)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, mode, color, width, points, sender_id
FROM public.whiteboard_strokes
WHERE room_id = '<ROOM_ID>' AND is_undone = false
ORDER BY created_at ASC
LIMIT 500;

-- 5. Live-class push follower lookup (send-live-push/index.ts:101)
EXPLAIN (ANALYZE, BUFFERS)
SELECT student_id
FROM public.student_follows
WHERE tutor_id = '<TUTOR_UUID>';

-- 6. Check slow queries & unused indexes (pg_stat_statements)
SELECT query, calls, round(mean_exec_time::numeric, 2) AS mean_ms, rows
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 20;
```

### C. Frontend Profiling (Lighthouse & Chrome DevTools)
```bash
# 1. Production build + inspect chunk sizes
npm run build
npx vite-bundle-visualizer

# 2. Automated Lighthouse audit against local preview (mobile throttled)
npx vite preview --port 4173 &
npx lighthouse http://localhost:4173 \
  --preset=desktop \
  --throttling-method=simulate \
  --output=html --output=json \
  --output-path=./lighthouse-report
```
- **Chrome DevTools Checklist:**
  1. **Performance panel:** Record 60s idle on `StudentApp` — verify no 30s main-thread spikes from `nowTick`.
  2. **Network panel (WS filter):** Inspect `realtime/v1/websocket` frames — confirm ≤ 2 active channels per student and zero events received for other users' `sessions` or `credit_transactions`.
  3. **Memory panel:** Take Heap Snapshots before/after entering and leaving `LiveMeetingRoom` 3 times — verify `RTCPeerConnection` and `MediaStream` objects are GC'd (`0` retained detached `<video>` elements).

### D. API & Load Testing with `k6`
Save as `k6-load-test.js` (run against staging, **never** production without rate-limit coordination):

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 50 },   // Ramp to 50 VUs
    { duration: '2m',  target: 200 },  // Sustained peak load
    { duration: '30s', target: 0 },    // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<250', 'p(99)<600'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE = __ENV.SUPABASE_URL;
const ANON = __ENV.SUPABASE_ANON_KEY;
const JWT  = __ENV.TEST_USER_JWT;
const headers = { apikey: ANON, Authorization: `Bearer ${JWT}` };

export default function () {
  // 1. Browse approved tutors
  const r1 = http.get(`${BASE}/rest/v1/approved_tutors_public?select=id,name,subjects,hourly_rate,rating,is_live&limit=30`, { headers });
  check(r1, { 'tutors 200': (r) => r.status === 200 });

  // 2. Fetch student notifications
  const r2 = http.get(`${BASE}/rest/v1/notifications?select=id,title,is_read,created_at&order=created_at.desc&limit=30`, { headers });
  check(r2, { 'notifications 200': (r) => r.status === 200 });

  // 3. Fetch student sessions
  const r3 = http.get(`${BASE}/rest/v1/sessions?select=id,tutor_id,date,start_time,status&order=date.desc&limit=30`, { headers });
  check(r3, { 'sessions 200': (r) => r.status === 200 });

  sleep(1);
}
```

Run with:
```bash
k6 run -e SUPABASE_URL=https://<ref>.supabase.co \
       -e SUPABASE_ANON_KEY=<anon_key> \
       -e TEST_USER_JWT=<staging_jwt> \
       k6-load-test.js
```

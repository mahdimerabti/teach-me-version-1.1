import { supabase } from './supabase';

export type RemoteSlot = { slot_date: string; start_time: string; end_time: string };

export type RemoteSlotInput = {
  date: string;
  start_time: string;
  end_time: string;
  credit_cost: number;
};

const SLOTS_CACHE_TTL_MS = 15_000;
const SLOTS_CACHE_MAX = 60;
type AvailableSlotsResult = Awaited<ReturnType<typeof requestAvailableSlots>>;
const availableSlotsCache = new Map<string, { value: AvailableSlotsResult; expiresAt: number }>();
const availableSlotsInflight = new Map<string, Promise<AvailableSlotsResult>>();
const slotsVersionByTutor = new Map<string, number>();
let globalSlotsVersion = 0;

function getSlotsVersion(tutorId: string): number {
  return globalSlotsVersion + (slotsVersionByTutor.get(tutorId) ?? 0);
}

function requestAvailableSlots(tutorId: string, from: string, to: string) {
  return supabase.rpc('get_available_slots', { p_tutor_id: tutorId, p_from: from, p_to: to });
}

export function invalidateAvailableSlotsCache(tutorId?: string): void {
  if (!tutorId) {
    globalSlotsVersion += 1;
    availableSlotsCache.clear();
    availableSlotsInflight.clear();
    return;
  }
  slotsVersionByTutor.set(tutorId, (slotsVersionByTutor.get(tutorId) ?? 0) + 1);
  const prefix = `${tutorId}|`;
  for (const key of Array.from(availableSlotsCache.keys())) {
    if (key.startsWith(prefix)) {
      availableSlotsCache.delete(key);
    }
  }
  for (const key of Array.from(availableSlotsInflight.keys())) {
    if (key.startsWith(prefix)) {
      availableSlotsInflight.delete(key);
    }
  }
}

export async function fetchAvailableSlots(tutorId: string, from: string, to: string) {
  const cacheKey = `${tutorId}|${from}|${to}`;
  const cached = availableSlotsCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }
  if (cached) {
    availableSlotsCache.delete(cacheKey);
  }

  const inflight = availableSlotsInflight.get(cacheKey);
  if (inflight) return inflight;

  const requestVersion = getSlotsVersion(tutorId);
  let promise: Promise<AvailableSlotsResult> | null = null;
  promise = (async () => {
    try {
      const result = await requestAvailableSlots(tutorId, from, to);
      if (!result.error && getSlotsVersion(tutorId) === requestVersion) {
        if (availableSlotsCache.size >= SLOTS_CACHE_MAX) {
          const oldestKey = availableSlotsCache.keys().next().value;
          if (oldestKey !== undefined) availableSlotsCache.delete(oldestKey);
        }
        availableSlotsCache.set(cacheKey, {
          value: result,
          expiresAt: Date.now() + SLOTS_CACHE_TTL_MS
        });
      }
      return result;
    } finally {
      if (availableSlotsInflight.get(cacheKey) === promise) {
        availableSlotsInflight.delete(cacheKey);
      }
    }
  })();

  availableSlotsInflight.set(cacheKey, promise);
  return promise;
}

export function bookSessions(tutorId: string, slots: RemoteSlotInput[]) {
  invalidateAvailableSlotsCache(tutorId);
  return supabase.rpc('book_sessions', { p_tutor_id: tutorId, p_slots: slots });
}

export function purchasePackageRemote(packageCode: string) {
  return supabase.rpc('purchase_package', { p_package_code: packageCode });
}

export function joinLiveSessionRemote(sessionId: string) {
  return supabase.rpc('join_live_session', { p_session_id: sessionId });
}

export function ensureLiveRoomRemote(
  roomId: string,
  displayName: string,
  role: 'host' | 'student',
  avatarUrl?: string
) {
  return supabase.rpc('ensure_live_room', {
    p_room_id: roomId,
    p_display_name: displayName,
    p_role: role,
    p_avatar_url: avatarUrl ?? null
  });
}

export function fetchCreditBalance() {
  return supabase.rpc('credit_balance');
}

export type AdminUserWallet = {
  user_id: string;
  full_name: string;
  email: string;
  role: string;
  balance: number;
  updated_at: string | null;
};

export type AdminAdjustCreditsResult = {
  user_id: string;
  previous_balance: number;
  balance: number;
  delta: number;
};

export function adminListUserWallets(search = '') {
  return supabase.rpc('admin_list_user_wallets', {
    p_search: search.trim(),
  }) as PromiseLike<{ data: AdminUserWallet[] | null; error: { message: string } | null }>;
}

export function adminAdjustUserCredits(
  targetUserId: string,
  amount: number,
  reason?: string
) {
  return supabase.rpc('admin_adjust_user_credits', {
    p_target_user_id: targetUserId,
    p_amount: amount,
    p_reason: reason?.trim() || 'Admin credit grant',
  }) as PromiseLike<{ data: AdminAdjustCreditsResult | null; error: { message: string } | null }>;
}

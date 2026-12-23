import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { ensureLiveRoomRemote } from './api';

export type MeetingHistoryRecord = {
  id: string;
  sessionId: string;
  tutorId: string;
  studentId: string;
  joinedAt: string;
  endedAt?: string;
  durationSeconds?: number;
  status: 'active' | 'completed' | 'cancelled';
};

export type WhiteboardStrokePoint = {
  x: number;
  y: number;
};

export type WhiteboardStrokePayload = {
  id: string;
  mode: 'draw' | 'erase';
  color: string;
  width: number;
  points: WhiteboardStrokePoint[];
  senderId: string;
};

export type WhiteboardObjectPayload = {
  id: string;
  kind: 'image' | 'text' | 'sticky';
  storagePath?: string | null;
  signedUrl?: string | null;
  textContent?: string | null;
  color?: string;
  fontSize?: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  senderId: string;
};

export type WhiteboardSyncEvent =
  | { type: 'stroke'; stroke: WhiteboardStrokePayload }
  | { type: 'stroke-update'; stroke: WhiteboardStrokePayload; ephemeral?: boolean }
  | { type: 'stroke-delete'; strokeId: string; senderId: string }
  | { type: 'undo'; strokeId: string; senderId: string }
  | { type: 'redo'; strokeId: string; senderId: string; stroke?: WhiteboardStrokePayload }
  | { type: 'clear'; senderId: string }
  | { type: 'sync-history'; strokes: WhiteboardStrokePayload[] }
  | { type: 'sync-objects'; objects: WhiteboardObjectPayload[] }
  | { type: 'object-upsert'; object: WhiteboardObjectPayload; ephemeral?: boolean }
  | { type: 'object-delete'; objectId: string; senderId: string }
  | { type: 'permission'; targetUserId: string; canDraw: boolean; senderId: string }
  | { type: 'material'; materialId: string; customImageUrl?: string; senderId: string }
  | { type: 'viewport'; scale: number; position: { x: number; y: number }; senderId: string }
  | { type: 'laser'; x: number; y: number; visible: boolean; senderName: string; senderId: string };

const STICKY_NOTE_PREFIX = '[[TM_STICKY]]';

function isStickyKindCheckError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '23514' ||
    String(error.message || '').includes('whiteboard_objects_kind_check')
  );
}

function decodeWhiteboardObjectKindAndText(
  rawKind: unknown,
  rawText: unknown
): { kind: WhiteboardObjectPayload['kind']; textContent: string } {
  const raw = String(rawText || '');
  if (rawKind === 'sticky' || raw.startsWith(STICKY_NOTE_PREFIX)) {
    return {
      kind: 'sticky',
      textContent: raw.replace(/^\[\[TM_STICKY\]\]/, '')
    };
  }
  return {
    kind: rawKind === 'text' ? 'text' : 'image',
    textContent: raw
  };
}

const WHITEBOARD_SIGNED_URL_TTL_MS = 45 * 60 * 1000; // 45 min (under 60 min signature expiry)
const WHITEBOARD_SIGNED_URL_CACHE_MAX = 500;
const whiteboardSignedUrlCache = new Map<string, { url: string; expiresAt: number }>();
const whiteboardSignedUrlInflight = new Map<string, Promise<string | null>>();

function getCachedWhiteboardSignedUrl(storagePath: string): string | null {
  const entry = whiteboardSignedUrlCache.get(storagePath);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    whiteboardSignedUrlCache.delete(storagePath);
    return null;
  }
  return entry.url;
}

function setCachedWhiteboardSignedUrl(storagePath: string, url: string): void {
  if (whiteboardSignedUrlCache.size >= WHITEBOARD_SIGNED_URL_CACHE_MAX && !whiteboardSignedUrlCache.has(storagePath)) {
    const oldestKey = whiteboardSignedUrlCache.keys().next().value;
    if (oldestKey !== undefined) {
      whiteboardSignedUrlCache.delete(oldestKey);
    }
  }
  whiteboardSignedUrlCache.set(storagePath, {
    url,
    expiresAt: Date.now() + WHITEBOARD_SIGNED_URL_TTL_MS
  });
}

/**
 * Evicts a cached or in-flight signed URL for a whiteboard-media storage path
 * so subsequent reads force a fresh re-sign (e.g., on img.onerror).
 */
export function invalidateWhiteboardMediaSignedUrl(storagePath: string): void {
  if (!storagePath) return;
  whiteboardSignedUrlCache.delete(storagePath);
  whiteboardSignedUrlInflight.delete(storagePath);
}

/**
 * Generates a short-lived signed URL for a private whiteboard-media image,
 * using an in-memory 45-min TTL cache and in-flight deduplication.
 */
export async function getWhiteboardMediaSignedUrl(storagePath: string): Promise<string | null> {
  if (!storagePath) return null;

  const cached = getCachedWhiteboardSignedUrl(storagePath);
  if (cached) return cached;

  const inflight = whiteboardSignedUrlInflight.get(storagePath);
  if (inflight) return inflight;

  const request = (async (): Promise<string | null> => {
    try {
      const { data, error } = await supabase.storage
        .from('whiteboard-media')
        .createSignedUrl(storagePath, 3600);
      if (error || !data?.signedUrl) return null;
      setCachedWhiteboardSignedUrl(storagePath, data.signedUrl);
      return data.signedUrl;
    } catch (_) {
      return null;
    } finally {
      whiteboardSignedUrlInflight.delete(storagePath);
    }
  })();

  whiteboardSignedUrlInflight.set(storagePath, request);
  return request;
}

/**
 * Batch-signs multiple whiteboard-media storage paths in a single Storage API call,
 * serving hits from the 45-min in-memory signed URL cache.
 */
export async function getWhiteboardMediaSignedUrlsBatch(
  storagePaths: string[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const missing: string[] = [];
  const seen = new Set<string>();

  for (const path of storagePaths) {
    if (!path || seen.has(path)) continue;
    seen.add(path);
    const cached = getCachedWhiteboardSignedUrl(path);
    if (cached) {
      result.set(path, cached);
    } else {
      missing.push(path);
    }
  }

  if (missing.length === 0) return result;

  try {
    const { data, error } = await supabase.storage
      .from('whiteboard-media')
      .createSignedUrls(missing, 3600);

    if (!error && Array.isArray(data)) {
      for (const item of data) {
        if (item?.path && item?.signedUrl) {
          setCachedWhiteboardSignedUrl(item.path, item.signedUrl);
          result.set(item.path, item.signedUrl);
        }
      }
      return result;
    }
  } catch (_) {
    // Fall back below if batch signing fails
  }

  // Fallback: sign individually in parallel if createSignedUrls errored
  const fallbackEntries = await Promise.all(
    missing.map(async (path) => [path, await getWhiteboardMediaSignedUrl(path)] as const)
  );
  for (const [path, url] of fallbackEntries) {
    if (url) result.set(path, url);
  }
  return result;
}

const activeRoomRegistrationPromises = new Map<string, Promise<void>>();

/**
 * Uploads an already-encoded JPEG Blob to the private `whiteboard-media` bucket
 * under `<roomId>/<uuid>.jpg` and returns its storage path + signed URL.
 */
export async function uploadWhiteboardJpegBlob(
  roomId: string,
  blob: Blob,
  width: number,
  height: number
): Promise<{ storagePath: string; signedUrl: string; width: number; height: number } | { error: string }> {
  try {
    if (blob.size <= 0) {
      return { error: 'Image data is empty' };
    }
    if (blob.size > 10 * 1024 * 1024) {
      return { error: 'Compressed image exceeds 10MB limit' };
    }

    const normalizedRoomId = generateSecureRoomName(roomId);
    const pendingReg = activeRoomRegistrationPromises.get(normalizedRoomId);
    if (pendingReg) {
      await pendingReg.catch(() => {});
    }

    const uid =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const storagePath = `${normalizedRoomId}/${uid}.jpg`;

    const { error: uploadErr } = await supabase.storage
      .from('whiteboard-media')
      .upload(storagePath, blob, {
        contentType: 'image/jpeg',
        cacheControl: '3600',
        upsert: false
      });

    if (uploadErr) {
      return { error: uploadErr.message };
    }

    const signedUrl = await getWhiteboardMediaSignedUrl(storagePath);
    if (!signedUrl) {
      return { error: 'Uploaded image could not be signed for viewing' };
    }

    return { storagePath, signedUrl, width, height };
  } catch (err: any) {
    return { error: err?.message || 'Image upload failed' };
  }
}

/**
 * Compresses and resizes an image client-side (max 1600px, JPEG 0.82)
 * and uploads it to the private `whiteboard-media` bucket under `<roomId>/<uuid>.jpg`.
 */
export async function compressAndUploadWhiteboardImage(
  roomId: string,
  file: File
): Promise<{ storagePath: string; signedUrl: string; width: number; height: number } | { error: string }> {
  let imgUrl: string | null = null;
  let canvas: HTMLCanvasElement | null = null;
  try {
    if (file.size <= 0) {
      return { error: 'Selected image file is empty' };
    }
    // Allow large phone camera photos (up to 40MB raw) and enforce the 10MB cap after JPEG compression
    if (file.size > 40 * 1024 * 1024) {
      return { error: 'Image size exceeds 40MB raw limit' };
    }
    imgUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file'));
      el.src = imgUrl!;
    });

    const MAX_DIM = 1600;
    let targetW = img.naturalWidth || 800;
    let targetH = img.naturalHeight || 600;
    if (targetW > MAX_DIM || targetH > MAX_DIM) {
      const ratio = Math.min(MAX_DIM / targetW, MAX_DIM / targetH);
      targetW = Math.round(targetW * ratio);
      targetH = Math.round(targetH * ratio);
    }

    canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { error: 'Canvas unavailable' };
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas!.toBlob(resolve, 'image/jpeg', 0.82)
    );
    if (!blob) return { error: 'Failed to compress image' };

    return await uploadWhiteboardJpegBlob(roomId, blob, targetW, targetH);
  } catch (err: any) {
    return { error: err?.message || 'Image upload failed' };
  } finally {
    if (imgUrl) {
      URL.revokeObjectURL(imgUrl);
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

export type RoomParticipantState = {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  role: 'host' | 'student';
  canDraw?: boolean;
  isMuted: boolean;
  isCameraOff: boolean;
  isHandRaised: boolean;
  isSharingScreen: boolean;
  isOnline: boolean;
  joinedAt: string;
};

export type RoomChatMessage = {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: 'host' | 'student';
  content: string;
  kind: 'text' | 'system' | 'reaction' | 'file';
  createdAt: string;
};

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

const ICE_SERVERS_CACHE_TTL_MS = 10 * 60 * 1000;
let cachedIceServers: { servers: RTCIceServer[]; expiresAt: number } | null = null;
let inflightIceServers: Promise<RTCIceServer[]> | null = null;

/**
 * Fetches dynamic TURN/STUN credentials from the `get-turn-credentials` Edge Function,
 * caches them in memory for 10 minutes, merges with Google STUN fallbacks, and
 * gracefully falls back to `ICE_SERVERS` on error or timeout.
 */
export async function fetchIceServers(forceRefresh = false): Promise<RTCIceServer[]> {
  if (!forceRefresh && cachedIceServers && Date.now() < cachedIceServers.expiresAt) {
    return cachedIceServers.servers;
  }
  if (!forceRefresh && inflightIceServers) {
    return inflightIceServers;
  }

  const request = (async (): Promise<RTCIceServer[]> => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      const invokePromise = supabase.functions.invoke('get-turn-credentials');
      const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) => {
        timeoutId = setTimeout(
          () => resolve({ data: null, error: new Error('TURN credentials request timed out') }),
          4000
        );
      });

      const { data, error } = await Promise.race([invokePromise, timeoutPromise]);
      if (!error && data && Array.isArray(data.iceServers) && data.iceServers.length > 0) {
        const dynamicServers = (data.iceServers as RTCIceServer[]).filter(
          (server) => server && (typeof server.urls === 'string' || Array.isArray(server.urls))
        );
        if (dynamicServers.length > 0) {
          const seen = new Set<string>();
          const merged: RTCIceServer[] = [];
          for (const server of [...dynamicServers, ...ICE_SERVERS]) {
            const urlsKey = Array.isArray(server.urls) ? server.urls.join(',') : server.urls;
            const dedupeKey = `${urlsKey}|${server.username || ''}`;
            if (seen.has(dedupeKey)) continue;
            seen.add(dedupeKey);
            merged.push(server);
          }
          cachedIceServers = {
            servers: merged,
            expiresAt: Date.now() + ICE_SERVERS_CACHE_TTL_MS
          };
          return merged;
        }
      }
    } catch (err) {
      console.warn('TURN credentials fetch failed, falling back to STUN:', err);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      inflightIceServers = null;
    }
    return ICE_SERVERS;
  })();

  inflightIceServers = request;
  return request;
}

/**
 * Generates a clean, deterministic room identifier seeded by the session/room ID.
 */
export function generateSecureRoomName(roomId: string): string {
  const cleanId = roomId.replace(/[^a-zA-Z0-9-]/g, '');
  if (cleanId.startsWith('teachme-classroom-')) {
    return cleanId;
  }
  return `teachme-classroom-${cleanId || 'live-session'}`;
}

/**
 * Legacy helper retained for backward compatibility.
 */
export function buildJitsiOptions({
  roomId,
  userName,
  userAvatar,
  isTutor: _isTutor,
  container,
  language
}: {
  roomId: string;
  userName: string;
  userAvatar?: string;
  isTutor: boolean;
  container: HTMLElement;
  language: 'en' | 'ar' | 'fr';
}) {
  const roomName = generateSecureRoomName(roomId);
  return {
    roomName,
    width: '100%',
    height: '100%',
    parentNode: container,
    userInfo: {
      displayName: userName,
      avatarURL: userAvatar || undefined
    },
    configOverwrite: {
      defaultLanguage: language === 'ar' ? 'ar' : language === 'fr' ? 'fr' : 'en'
    }
  };
}

/**
 * Persists a meeting session start event into Supabase database.
 */
export async function logMeetingStart(sessionId: string, userId: string, role: 'tutor' | 'student'): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from('meeting_history')
      .insert({
        session_id: sessionId,
        user_id: userId,
        role: role,
        joined_at: new Date().toISOString(),
        status: 'active'
      })
      .select('id')
      .maybeSingle();

    if (error) {
      console.warn('Notice logging meeting start to database:', error.message);
      return null;
    }
    return data?.id || null;
  } catch (err) {
    console.warn('Exception logging meeting start:', err);
    return null;
  }
}

/**
 * Updates a meeting history record upon session leave/end with duration.
 */
export async function logMeetingEnd(historyId: string | null, startTimeMs: number): Promise<void> {
  if (!historyId) return;

  try {
    const nowMs = Date.now();
    const durationSeconds = Math.max(1, Math.round((nowMs - startTimeMs) / 1000));

    const { error } = await supabase
      .from('meeting_history')
      .update({
        ended_at: new Date(nowMs).toISOString(),
        duration_seconds: durationSeconds,
        status: 'completed'
      })
      .eq('id', historyId);

    if (error) {
      console.warn('Notice updating meeting end log:', error.message);
    }
  } catch (err) {
    console.warn('Exception logging meeting end:', err);
  }
}

/**
 * Retrieves meeting history logs for a specific user.
 */
export async function fetchMeetingHistory(userId: string): Promise<any[]> {
  try {
    const { data, error } = await supabase
      .from('meeting_history')
      .select(
        'id, session_id, user_id, role, joined_at, ended_at, duration_seconds, status, sessions(id, tutor_id, subject, date, start_time, end_time, status, live_room_id)'
      )
      .eq('user_id', userId)
      .order('joined_at', { ascending: false })
      .limit(100);

    if (error) {
      console.warn('Notice fetching meeting history:', error.message);
      return [];
    }
    return data || [];
  } catch (err) {
    console.warn('Exception fetching meeting history:', err);
    return [];
  }
}

/**
 * Checks whether native browser getDisplayMedia is supported in the current runtime.
 * Note: Standard Android System WebView does not implement getDisplayMedia natively,
 * so we seamlessly provide Canvas/Whiteboard stream capture as a fallback on Android.
 */
export function isNativeDisplayMediaSupported(): boolean {
  if (typeof window !== 'undefined') {
    const win = window as unknown as {
      TeachMeDownload?: unknown;
      Capacitor?: { isNativePlatform?: () => boolean };
    };
    if (win.TeachMeDownload || win.Capacitor?.isNativePlatform?.()) {
      return false;
    }
  }
  return Boolean(
    typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getDisplayMedia === 'function' &&
      !/wv|Version\/\d+\.\d+.*Chrome\/\d+.*Mobile/i.test(navigator.userAgent)
  );
}

export type HostCommand = {
  type:
    | 'mute-all'
    | 'mute-user'
    | 'lock-mic-all'
    | 'unlock-mic-all'
    | 'lock-mic-user'
    | 'unlock-mic-user'
    | 'camera-off-all'
    | 'camera-off-user'
    | 'lock-camera-all'
    | 'unlock-camera-all'
    | 'lock-camera-user'
    | 'unlock-camera-user'
    | 'allow-screenshare-user'
    | 'revoke-screenshare-user'
    | 'revoke-screenshare-all'
    | 'lower-hand'
    | 'end-room';
  targetUserId?: string;
};

export interface RoomControllerCallbacks {
  onParticipantsChanged: (participants: RoomParticipantState[]) => void;
  onRemoteStreamChanged: (peerId: string, stream: MediaStream | null) => void;
  onChatMessage: (msg: RoomChatMessage) => void;
  onWhiteboardSync: (event: WhiteboardSyncEvent) => void;
  onDrawingPermissionsChanged?: (allowedUserIds: string[]) => void;
  onActiveModeChanged: (mode: 'video' | 'whiteboard' | 'screenshare') => void;
  onHostCommand: (command: HostCommand) => void;
  onReaction: (reaction: { id: string; emoji: string; senderName: string }) => void;
  onConnectionStateChanged: (state: 'connecting' | 'connected' | 'reconnecting' | 'disconnected') => void;
}

/**
 * Clean-Room WebRTC + Supabase Realtime Room Session Controller.
 * Handles multi-peer WebRTC signaling (SDP Offer/Answer/ICE), Online Presence,
 * In-Room Chat persistence, Host Moderation, and Server-Enforced Realtime Whiteboard synchronization.
 */
export class LiveRoomController {
  private roomId: string;
  private localUser: RoomParticipantState;
  private callbacks: RoomControllerCallbacks;
  private channel: RealtimeChannel | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private remoteStreams = new Map<string, MediaStream>();
  private participantsMap = new Map<string, RoomParticipantState>();
  private allowedDrawers = new Set<string>();
  private verifiedHostIds = new Set<string>();
  private seenStrokeIds = new Set<string>();
  private seenObjectVersions = new Map<string, string>();
  private localStream: MediaStream | null = null;
  private customVideoTrack: MediaStreamTrack | null = null;
  private isCustomVideoScreenShare = false;
  private pendingCandidates = new Map<string, RTCIceCandidateInit[]>();
  private signalQueues = new Map<string, Promise<void>>();
  private iceRestartCounts = new Map<string, number>();
  private iceRestartTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private peerOffererFlags = new Map<string, boolean>();
  private pendingRenegotiations = new Map<string, RTCOfferOptions | undefined>();
  private permissionsLoadedPromise: Promise<void> | null = null;
  private ensureRoomPromise: Promise<void> | null = null;
  private permissionsRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  private whiteboardDeleteReloadTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private onlineHandler: (() => void) | null = null;
  private iceServers: RTCIceServer[] = ICE_SERVERS;
  private hasConnectedOnce = false;
  private needsReconnectResync = false;
  private isDestroyed = false;

  constructor(
    roomId: string,
    localUser: Omit<RoomParticipantState, 'joinedAt' | 'isOnline'>,
    callbacks: RoomControllerCallbacks
  ) {
    this.roomId = generateSecureRoomName(roomId);
    const initialCanDraw = localUser.role === 'host';
    this.localUser = {
      ...localUser,
      canDraw: initialCanDraw,
      isOnline: true,
      joinedAt: new Date().toISOString()
    };
    this.callbacks = callbacks;
    if (initialCanDraw) {
      this.allowedDrawers.add(this.localUser.userId);
      this.verifiedHostIds.add(this.localUser.userId);
    }
    this.participantsMap.set(this.localUser.userId, this.localUser);
  }

  public getRoomChannelName(): string {
    return this.roomId;
  }

  public async connect(initialStream: MediaStream | null): Promise<void> {
    this.localStream = initialStream;
    this.hasConnectedOnce = false;
    this.needsReconnectResync = false;
    this.callbacks.onConnectionStateChanged('connecting');

    // 1. Register room & participant in Supabase DB concurrently with ICE server fetch
    const ensureRoomPromise = Promise.resolve(
      ensureLiveRoomRemote(
        this.roomId,
        this.localUser.displayName,
        this.localUser.role,
        this.localUser.avatarUrl
      )
    ).then(() => undefined, () => undefined);
    this.ensureRoomPromise = ensureRoomPromise;
    activeRoomRegistrationPromises.set(this.roomId, ensureRoomPromise);
    ensureRoomPromise.finally(() => {
      if (activeRoomRegistrationPromises.get(this.roomId) === ensureRoomPromise) {
        activeRoomRegistrationPromises.delete(this.roomId);
      }
    });

    this.iceServers = await fetchIceServers();
    if (this.isDestroyed) return;

    // 2. Subscribe to Supabase Realtime Channel for Presence + Broadcast Signaling + Server DB Changes
    if (this.channel) {
      try {
        supabase.removeChannel(this.channel);
      } catch (_) {}
      this.channel = null;
    }

    if (typeof window !== 'undefined') {
      if (this.onlineHandler) {
        window.removeEventListener('online', this.onlineHandler);
      }
      this.onlineHandler = () => {
        if (this.isDestroyed) return;
        this.reconnectAttempt = 0;
        this.iceRestartCounts.clear();
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        if (this.needsReconnectResync) {
          this.resubscribeChannel();
        } else {
          this.recoverDegradedPeers();
        }
      };
      window.addEventListener('online', this.onlineHandler);
    }

    const channel = supabase.channel(`room:${this.roomId}`, {
      config: {
        presence: { key: this.localUser.userId },
        broadcast: { self: false, ack: false }
      }
    });

    this.channel = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        if (this.isDestroyed) return;
        const state = channel.presenceState<RoomParticipantState>();
        const nextMap = new Map<string, RoomParticipantState>();
        nextMap.set(this.localUser.userId, {
          ...this.localUser,
          canDraw: this.isUserAllowedToDraw(this.localUser.userId)
        });

        Object.entries(state).forEach(([peerId, presences]) => {
          if (presences && presences.length > 0) {
            const latest = presences[presences.length - 1];
            nextMap.set(peerId, {
              ...latest,
              userId: peerId,
              canDraw: this.isUserAllowedToDraw(peerId),
              isOnline: true
            });
          }
        });

        this.participantsMap = nextMap;
        this.emitParticipants();
        this.emitDrawingPermissions();

        // Clean up disconnected peers or student-to-student peers when class grows > 6 (star topology)
        let peersChanged = false;
        for (const existingPeerId of Array.from(this.peers.keys())) {
          const participant = nextMap.get(existingPeerId);
          if (!participant || !this.shouldConnectToPeer(existingPeerId, participant.role)) {
            this.closePeer(existingPeerId);
            peersChanged = true;
          }
        }

        // Initiate WebRTC offer to eligible newly discovered peers using deterministic tie-breaking
        for (const [peerId, participant] of nextMap.entries()) {
          if (
            peerId !== this.localUser.userId &&
            !this.peers.has(peerId) &&
            this.shouldConnectToPeer(peerId, participant.role)
          ) {
            const shouldOffer = this.isOffererForPeer(peerId);
            this.createPeerConnection(peerId, shouldOffer);
            peersChanged = true;
          }
        }

        if (peersChanged) {
          this.applyAdaptiveVideoToAllPeers();
        }
      })
      .on('presence', { event: 'join' }, ({ key, newPresences }) => {
        if (this.isDestroyed || key === this.localUser.userId) return;
        if (newPresences && newPresences.length > 0) {
          const joined = newPresences[newPresences.length - 1] as unknown as RoomParticipantState;
          this.participantsMap.set(key, {
            ...joined,
            userId: key,
            canDraw: this.isUserAllowedToDraw(key),
            isOnline: true
          });
          this.emitParticipants();

          // If class just crossed > 6 participants, drop non-host peer connections for students
          let peersChanged = false;
          if (this.localUser.role === 'student' && this.participantsMap.size > 6) {
            for (const existingPeerId of Array.from(this.peers.keys())) {
              const p = this.participantsMap.get(existingPeerId);
              if (!this.shouldConnectToPeer(existingPeerId, p?.role)) {
                this.closePeer(existingPeerId);
                peersChanged = true;
              }
            }
          }

          // Greet newly joined eligible peer using deterministic offerer tie-breaking if not already connected
          if (!this.peers.has(key) && this.shouldConnectToPeer(key, joined.role)) {
            this.createPeerConnection(key, this.isOffererForPeer(key));
            peersChanged = true;
          }

          if (peersChanged) {
            this.applyAdaptiveVideoToAllPeers();
          }

          // Re-hydrate authoritative DB permissions so newly joined hosts are immediately recognized
          this.schedulePermissionsRefresh();
        }
      })
      .on('presence', { event: 'leave' }, ({ key, currentPresences }) => {
        if (this.isDestroyed || key === this.localUser.userId) return;
        if (currentPresences && currentPresences.length > 0) return;
        this.participantsMap.delete(key);
        const hadPeer = this.peers.has(key);
        this.closePeer(key);
        this.emitParticipants();
        if (hadPeer) {
          this.applyAdaptiveVideoToAllPeers();
        }
      })
      .on('broadcast', { event: 'webrtc-signal' }, ({ payload }) => {
        if (this.isDestroyed || !payload) return;
        const { from, to, signalType, sdp, candidate } = payload;
        if (to && to !== this.localUser.userId) return;
        this.enqueueSignal(from, signalType, sdp, candidate);
      })
      .on('broadcast', { event: 'chat-message' }, ({ payload }) => {
        if (this.isDestroyed || !payload) return;
        this.callbacks.onChatMessage(payload as RoomChatMessage);
      })
      .on('broadcast', { event: 'whiteboard-sync' }, async ({ payload }) => {
        if (this.isDestroyed || !payload) return;
        const ev = payload as WhiteboardSyncEvent;

        // Trigger authoritative DB refresh on permission broadcast instead of trusting client payload
        if (ev.type === 'permission') {
          void this.refreshPermissions();
          return;
        }

        // Reject untrusted client broadcasts for server-authoritative sync snapshots
        if (ev.type === 'sync-history' || ev.type === 'sync-objects') {
          return;
        }

        // Enforce receiver-side authorization on all mutating whiteboard events,
        // refreshing authoritative permissions once before rejecting to avoid startup races
        if (ev.type === 'stroke') {
          if (!this.isUserAllowedToDraw(ev.stroke.senderId)) {
            await this.refreshPermissions();
            if (this.isDestroyed || !this.isUserAllowedToDraw(ev.stroke.senderId)) return;
          }
          if (this.seenStrokeIds.has(ev.stroke.id)) return;
          this.markStrokeSeen(ev.stroke.id);
        } else if (ev.type === 'stroke-update') {
          if (!this.isUserAllowedToDraw(ev.stroke.senderId)) {
            await this.refreshPermissions();
            if (this.isDestroyed || !this.isUserAllowedToDraw(ev.stroke.senderId)) return;
          }
        } else if (ev.type === 'object-upsert') {
          if (!this.isUserAllowedToDraw(ev.object.senderId)) {
            await this.refreshPermissions();
            if (this.isDestroyed || !this.isUserAllowedToDraw(ev.object.senderId)) return;
          }
          if (!ev.ephemeral) {
            const sig = this.getObjectVersionSig(ev.object);
            if (this.seenObjectVersions.get(ev.object.id) === sig) return;
            this.markObjectVersionSeen(ev.object.id, sig);
          }
        } else if (
          ev.type === 'object-delete' ||
          ev.type === 'stroke-delete' ||
          ev.type === 'clear' ||
          ev.type === 'undo' ||
          ev.type === 'redo'
        ) {
          if (!this.isUserAllowedToDraw(ev.senderId)) {
            await this.refreshPermissions();
            if (this.isDestroyed || !this.isUserAllowedToDraw(ev.senderId)) return;
          }
          if (ev.type === 'clear') {
            this.seenStrokeIds.clear();
            this.seenObjectVersions.clear();
          }
        } else if (ev.type === 'viewport' || ev.type === 'material') {
          if (!ev.senderId) return;
          if (!this.verifiedHostIds.has(ev.senderId)) {
            await this.refreshPermissions();
            if (this.isDestroyed || !this.verifiedHostIds.has(ev.senderId)) return;
          }
        } else if (ev.type === 'laser') {
          if (!this.isUserAllowedToDraw(ev.senderId)) {
            await this.refreshPermissions();
            if (this.isDestroyed || !this.isUserAllowedToDraw(ev.senderId)) return;
          }
        }

        this.callbacks.onWhiteboardSync(ev);
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_participants',
          filter: `room_id=eq.${this.roomId}`
        },
        (payload: any) => {
          if (this.isDestroyed) return;
          const row = payload?.new;
          if (!row?.user_id) return;
          if (row.role === 'host') {
            this.verifiedHostIds.add(row.user_id);
          }
          const granted = Boolean(row.can_draw) || row.role === 'host';
          this.applyDrawPermissionLocal(row.user_id, granted);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'whiteboard_strokes',
          filter: `room_id=eq.${this.roomId}`
        },
        (payload: any) => {
          if (this.isDestroyed) return;
          if (payload.eventType === 'INSERT' && payload.new) {
            const row = payload.new;
            if (row.sender_id === this.localUser.userId || this.seenStrokeIds.has(row.id)) return;
            this.markStrokeSeen(row.id);
            this.callbacks.onWhiteboardSync({
              type: 'stroke',
              stroke: {
                id: row.id,
                mode: row.mode === 'erase' ? 'erase' : 'draw',
                color: row.color || '#0F172A',
                width: Number(row.width || 3),
                points: Array.isArray(row.points) ? row.points : [],
                senderId: row.sender_id
              }
            });
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            const row = payload.new;
            if (row.sender_id === this.localUser.userId) return;
            if (row.is_undone) {
              this.callbacks.onWhiteboardSync({
                type: 'undo',
                strokeId: row.id,
                senderId: row.sender_id
              });
            } else if (payload.old?.is_undone === true) {
              this.markStrokeSeen(row.id);
              this.callbacks.onWhiteboardSync({
                type: 'redo',
                strokeId: row.id,
                senderId: row.sender_id,
                stroke: {
                  id: row.id,
                  mode: row.mode === 'erase' ? 'erase' : 'draw',
                  color: row.color || '#0F172A',
                  width: Number(row.width || 3),
                  points: Array.isArray(row.points) ? row.points : [],
                  senderId: row.sender_id
                }
              });
            } else {
              this.markStrokeSeen(row.id);
              this.callbacks.onWhiteboardSync({
                type: 'stroke-update',
                stroke: {
                  id: row.id,
                  mode: row.mode === 'erase' ? 'erase' : 'draw',
                  color: row.color || '#0F172A',
                  width: Number(row.width || 3),
                  points: Array.isArray(row.points) ? row.points : [],
                  senderId: row.sender_id
                }
              });
            }
          } else if (payload.eventType === 'DELETE') {
            this.scheduleWhiteboardDeleteReload(350);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'whiteboard_objects',
          filter: `room_id=eq.${this.roomId}`
        },
        async (payload: any) => {
          if (this.isDestroyed) return;
          if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
            const row = payload.new;
            if (row.sender_id === this.localUser.userId) return;
            const signedUrl = row.storage_path ? await getWhiteboardMediaSignedUrl(row.storage_path) : null;
            if (this.isDestroyed) return;
            const { kind, textContent } = decodeWhiteboardObjectKindAndText(row.kind, row.text_content);
            const objPayload: WhiteboardObjectPayload = {
              id: row.id,
              kind,
              storagePath: row.storage_path || null,
              signedUrl,
              textContent,
              color: row.color || '#0F172A',
              fontSize: Number(row.font_size || 22),
              x: Number(row.x || 0),
              y: Number(row.y || 0),
              width: Number(row.width || 320),
              height: Number(row.height || 240),
              rotation: Number(row.rotation || 0),
              zIndex: Number(row.z_index || 1),
              senderId: row.sender_id
            };
            const sig = this.getObjectVersionSig(objPayload);
            if (this.seenObjectVersions.get(objPayload.id) === sig) return;
            this.markObjectVersionSeen(objPayload.id, sig);
            this.callbacks.onWhiteboardSync({
              type: 'object-upsert',
              object: objPayload
            });
          } else if (payload.eventType === 'DELETE' && payload.old?.id) {
            this.callbacks.onWhiteboardSync({
              type: 'object-delete',
              objectId: payload.old.id,
              senderId: payload.old.sender_id || ''
            });
          }
        }
      )
      .on('broadcast', { event: 'active-mode' }, async ({ payload }) => {
        if (this.isDestroyed || !payload?.mode || !payload.senderId) return;
        if (!this.verifiedHostIds.has(payload.senderId)) {
          await this.refreshPermissions();
          if (this.isDestroyed || !this.verifiedHostIds.has(payload.senderId)) return;
        }
        this.callbacks.onActiveModeChanged(payload.mode);
      })
      .on('broadcast', { event: 'host-command' }, async ({ payload }) => {
        if (this.isDestroyed || !payload || !payload.senderId) return;
        if (!this.verifiedHostIds.has(payload.senderId)) {
          await this.refreshPermissions();
          if (this.isDestroyed || !this.verifiedHostIds.has(payload.senderId)) return;
        }
        this.callbacks.onHostCommand(payload);
      })
      .on('broadcast', { event: 'reaction' }, ({ payload }) => {
        if (this.isDestroyed || !payload) return;
        this.callbacks.onReaction(payload);
      })
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'rooms',
          filter: `id=eq.${this.roomId}`
        },
        (payload: any) => {
          if (this.isDestroyed) return;
          if (payload?.new?.status === 'ended') {
            this.callbacks.onHostCommand({ type: 'end-room' });
          }
        }
      );

    channel.subscribe(async (status) => {
      if (this.isDestroyed) return;
      if (status === 'SUBSCRIBED') {
        const isReconnect = this.hasConnectedOnce || this.needsReconnectResync;
        this.hasConnectedOnce = true;
        this.needsReconnectResync = false;
        this.reconnectAttempt = 0;
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        this.callbacks.onConnectionStateChanged('connected');
        try {
          await channel.track(this.localUser);
        } catch (err) {
          console.warn('Presence re-track warning:', err);
        }
        if (isReconnect && !this.isDestroyed) {
          this.recoverDegradedPeers();
          this.loadInitialWhiteboardState().catch(() => {});
          this.loadExistingMessages().catch(() => {});
          this.loadActiveMode().catch(() => {});
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        if (this.isDestroyed) {
          this.callbacks.onConnectionStateChanged('disconnected');
          return;
        }
        this.needsReconnectResync = true;
        this.callbacks.onConnectionStateChanged('reconnecting');
        this.scheduleChannelReconnect();
      }
    });

    // 3. Once room & participant registration finishes, hydrate persisted state + active mode
    await ensureRoomPromise;
    if (!this.isDestroyed) {
      await Promise.all([
        this.loadInitialWhiteboardState().catch(() => {}),
        this.loadExistingMessages().catch(() => {}),
        this.loadActiveMode().catch(() => {})
      ]);
    }
  }

  private isOffererForPeer(peerId: string): boolean {
    return this.localUser.userId.localeCompare(peerId) < 0;
  }

  private shouldConnectToPeer(peerId: string, peerRole?: string): boolean {
    if (!peerId || peerId === this.localUser.userId) return false;
    if (this.localUser.role === 'host') return true;
    if (this.localUser.isSharingScreen) return true;
    const participant = this.participantsMap.get(peerId);
    const role = peerRole ?? participant?.role;
    if (role === 'host') return true;
    if (participant?.isSharingScreen) return true;
    // Small group (<= 6): allow student-to-student mesh; large class (> 6): host-centric star topology
    return this.participantsMap.size <= 6;
  }

  private async applyAdaptiveVideoParameters(pc: RTCPeerConnection, isScreenShare: boolean): Promise<void> {
    if (this.isDestroyed || pc.connectionState === 'closed') return;
    const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
    if (
      !videoSender ||
      typeof videoSender.getParameters !== 'function' ||
      typeof videoSender.setParameters !== 'function'
    ) {
      return;
    }

    const peerCount = Math.max(1, this.peers.size);
    const maxBitrate = isScreenShare
      ? peerCount <= 2
        ? 1_800_000
        : peerCount <= 6
          ? 1_100_000
          : peerCount <= 15
            ? 750_000
            : 450_000
      : peerCount <= 2
        ? 900_000
        : peerCount <= 6
          ? 550_000
          : peerCount <= 15
            ? 350_000
            : 220_000;

    try {
      const params = videoSender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = maxBitrate;
      if (isScreenShare) {
        params.encodings[0].maxFramerate = 20;
      } else {
        delete params.encodings[0].maxFramerate;
      }
      (params as RTCRtpSendParameters & { degradationPreference?: string }).degradationPreference = isScreenShare
        ? 'maintain-resolution'
        : 'balanced';
      await videoSender.setParameters(params);
    } catch (_) {
      // Fallback for browsers/WebViews that reject degradationPreference
      try {
        const fallbackParams = videoSender.getParameters();
        if (!fallbackParams.encodings || fallbackParams.encodings.length === 0) {
          fallbackParams.encodings = [{}];
        }
        fallbackParams.encodings[0].maxBitrate = maxBitrate;
        if (isScreenShare) {
          fallbackParams.encodings[0].maxFramerate = 20;
        } else {
          delete fallbackParams.encodings[0].maxFramerate;
        }
        await videoSender.setParameters(fallbackParams);
      } catch (_) {}
    }
  }

  private applyAdaptiveVideoToAllPeers(): void {
    for (const pc of this.peers.values()) {
      this.applyAdaptiveVideoParameters(pc, this.isCustomVideoScreenShare).catch(() => {});
    }
  }

  private markStrokeSeen(strokeId: string): void {
    this.seenStrokeIds.add(strokeId);
    if (this.seenStrokeIds.size > 2000) {
      const excess = this.seenStrokeIds.size - 2000;
      let removed = 0;
      for (const id of this.seenStrokeIds) {
        this.seenStrokeIds.delete(id);
        removed += 1;
        if (removed >= excess) break;
      }
    }
  }

  private getObjectVersionSig(obj: WhiteboardObjectPayload): string {
    return `${obj.kind}|${obj.x}|${obj.y}|${obj.width}|${obj.height}|${obj.rotation}|${obj.zIndex}|${obj.color || ''}|${obj.textContent || ''}|${obj.storagePath || ''}`;
  }

  private markObjectVersionSeen(objectId: string, sig: string): void {
    this.seenObjectVersions.set(objectId, sig);
    if (this.seenObjectVersions.size > 1000) {
      const firstKey = this.seenObjectVersions.keys().next().value;
      if (firstKey !== undefined) this.seenObjectVersions.delete(firstKey);
    }
  }

  private clearIceRestartTimer(peerId: string): void {
    const timer = this.iceRestartTimers.get(peerId);
    if (timer) {
      clearTimeout(timer);
      this.iceRestartTimers.delete(peerId);
    }
  }

  private scheduleChannelReconnect(): void {
    if (this.isDestroyed || this.reconnectTimer) return;
    const delayMs = Math.min(15000, 2000 * Math.pow(2, this.reconnectAttempt));
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 4);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.isDestroyed) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.scheduleChannelReconnect();
        return;
      }
      this.resubscribeChannel();
    }, delayMs);
  }

  private resubscribeChannel(): void {
    if (this.isDestroyed || !this.channel) return;
    try {
      this.channel.subscribe();
    } catch (_) {
      this.scheduleChannelReconnect();
    }
  }

  private recoverDegradedPeers(): void {
    if (this.isDestroyed) return;
    this.iceRestartCounts.clear();
    for (const [peerId, pc] of Array.from(this.peers.entries())) {
      const iceState = pc.iceConnectionState;
      const connState = pc.connectionState;
      if (
        iceState === 'failed' ||
        iceState === 'disconnected' ||
        iceState === 'closed' ||
        connState === 'failed' ||
        connState === 'disconnected' ||
        connState === 'closed'
      ) {
        if (iceState === 'closed' || connState === 'closed') {
          const participant = this.participantsMap.get(peerId);
          if (this.shouldConnectToPeer(peerId, participant?.role)) {
            const isOfferer = this.isOffererForPeer(peerId);
            this.createPeerConnection(peerId, isOfferer);
            if (!isOfferer && this.channel) {
              this.channel.send({
                type: 'broadcast',
                event: 'webrtc-signal',
                payload: {
                  from: this.localUser.userId,
                  to: peerId,
                  signalType: 'ice-restart-request'
                }
              });
            }
          }
        } else {
          this.attemptIceRestart(peerId, pc);
        }
      }
    }
  }

  private attemptIceRestart(peerId: string, pc: RTCPeerConnection): void {
    if (this.isDestroyed || this.peers.get(peerId) !== pc || pc.connectionState === 'closed') return;
    this.clearIceRestartTimer(peerId);

    // Do not burn ICE restart attempts while the device is offline; wait for 'online' event
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.callbacks.onConnectionStateChanged('reconnecting');
      return;
    }

    const attempts = this.iceRestartCounts.get(peerId) || 0;
    if (attempts >= 2) {
      this.callbacks.onRemoteStreamChanged(peerId, null);
      return;
    }

    this.iceRestartCounts.set(peerId, attempts + 1);
    const isOfferer = this.peerOffererFlags.get(peerId) ?? this.isOffererForPeer(peerId);

    const runRestart = async () => {
      // Refresh TURN credentials if cache expired (e.g., 1h+ live session) before restarting ICE
      if (!cachedIceServers || Date.now() >= cachedIceServers.expiresAt) {
        try {
          const freshServers = await fetchIceServers(true);
          if (this.isDestroyed || this.peers.get(peerId) !== pc || pc.connectionState === 'closed') return;
          this.iceServers = freshServers;
          if (typeof pc.setConfiguration === 'function') {
            pc.setConfiguration({ iceServers: freshServers, iceCandidatePoolSize: 4 });
          }
        } catch (_) {}
      }

      if (this.isDestroyed || this.peers.get(peerId) !== pc || pc.connectionState === 'closed') return;

      try {
        if (typeof pc.restartIce === 'function') {
          pc.restartIce();
        }
      } catch (_) {}

      if (isOfferer) {
        this.sendOfferToPeer(peerId, pc, {
          iceRestart: true,
          offerToReceiveAudio: true,
          offerToReceiveVideo: true
        }).catch(() => {});
      } else if (this.channel) {
        this.channel.send({
          type: 'broadcast',
          event: 'webrtc-signal',
          payload: {
            from: this.localUser.userId,
            to: peerId,
            signalType: 'ice-restart-request'
          }
        });
      }
    };

    void runRestart();
  }

  private async sendOfferToPeer(
    peerId: string,
    pc: RTCPeerConnection,
    options?: RTCOfferOptions
  ): Promise<void> {
    if (this.isDestroyed || pc.connectionState === 'closed' || this.peers.get(peerId) !== pc) return;
    if (pc.signalingState !== 'stable') {
      const existing = this.pendingRenegotiations.get(peerId);
      const mergedOptions: RTCOfferOptions | undefined =
        options?.iceRestart || existing?.iceRestart
          ? { ...(existing || {}), ...(options || {}), iceRestart: true }
          : options || existing;
      this.pendingRenegotiations.set(peerId, mergedOptions);
      return;
    }
    this.pendingRenegotiations.delete(peerId);
    try {
      const offer = await pc.createOffer(
        options ?? {
          offerToReceiveAudio: true,
          offerToReceiveVideo: true
        }
      );
      if (this.isDestroyed || this.peers.get(peerId) !== pc || pc.signalingState !== 'stable') return;
      await pc.setLocalDescription(offer);
      if (this.channel && pc.localDescription) {
        this.channel.send({
          type: 'broadcast',
          event: 'webrtc-signal',
          payload: {
            from: this.localUser.userId,
            to: peerId,
            signalType: 'offer',
            sdp: pc.localDescription
          }
        });
      }
    } catch (err) {
      console.warn('WebRTC createOffer warning:', err);
    }
  }

  private async loadExistingMessages(): Promise<void> {
    const { data, error } = await supabase
      .from('room_messages')
      .select('id, room_id, sender_id, sender_name, sender_role, content, kind, created_at')
      .eq('room_id', this.roomId)
      .order('created_at', { ascending: true })
      .limit(100);

    if (error || !data) return;
    for (const row of data) {
      this.callbacks.onChatMessage({
        id: row.id,
        roomId: row.room_id,
        senderId: row.sender_id,
        senderName: row.sender_name,
        senderRole: row.sender_role as 'host' | 'student',
        content: row.content,
        kind: row.kind as 'text' | 'system' | 'reaction' | 'file',
        createdAt: row.created_at
      });
    }
  }

  private createPeerConnection(peerId: string, isOfferer: boolean): RTCPeerConnection {
    const existing = this.peers.get(peerId);
    if (existing) {
      this.clearIceRestartTimer(peerId);
      try {
        existing.close();
      } catch (_) {}
    }

    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceCandidatePoolSize: 4
    });
    this.peers.set(peerId, pc);
    this.peerOffererFlags.set(peerId, isOfferer);
    this.iceRestartCounts.set(peerId, 0);

    // Attach local audio tracks if localStream exists; otherwise pre-add recvonly transceiver
    let hasAddedAudio = false;
    if (this.localStream) {
      const audioTracks = this.localStream.getAudioTracks().filter((t) => t.readyState === 'live');
      audioTracks.forEach((track) => {
        pc.addTrack(track, this.localStream!);
        hasAddedAudio = true;
      });
    }
    if (!hasAddedAudio && typeof pc.addTransceiver === 'function') {
      try {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      } catch (_) {}
    }

    // Attach local video track (supports customVideoTrack/screen-share even when localStream is null)
    const videoTrack =
      (this.customVideoTrack && this.customVideoTrack.readyState === 'live' ? this.customVideoTrack : null) ||
      this.localStream?.getVideoTracks().find((t) => t.readyState === 'live') ||
      null;
    if (videoTrack) {
      const videoStream = this.localStream || new MediaStream([videoTrack]);
      pc.addTrack(videoTrack, videoStream);
    } else if (typeof pc.addTransceiver === 'function') {
      try {
        pc.addTransceiver('video', { direction: 'recvonly' });
      } catch (_) {}
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && this.channel) {
        this.channel.send({
          type: 'broadcast',
          event: 'webrtc-signal',
          payload: {
            from: this.localUser.userId,
            to: peerId,
            signalType: 'candidate',
            candidate: event.candidate.toJSON()
          }
        });
      }
    };

    pc.ontrack = (event) => {
      let remoteStream = this.remoteStreams.get(peerId);
      if (!remoteStream) {
        remoteStream = event.streams[0] || new MediaStream();
        this.remoteStreams.set(peerId, remoteStream);
      }
      for (const existing of remoteStream.getTracks()) {
        if (existing.readyState === 'ended') {
          remoteStream.removeTrack(existing);
        }
      }
      const alreadyPresent = remoteStream.getTracks().some((t) => t.id === event.track.id);
      if (!alreadyPresent) {
        remoteStream.addTrack(event.track);
      }
      this.callbacks.onRemoteStreamChanged(peerId, new MediaStream(remoteStream.getTracks()));
    };

    const handleConnectionState = () => {
      if (this.isDestroyed || this.peers.get(peerId) !== pc) return;
      const connState = pc.connectionState;
      const iceState = pc.iceConnectionState;

      if (connState === 'connected' || iceState === 'connected' || iceState === 'completed') {
        this.clearIceRestartTimer(peerId);
        this.iceRestartCounts.set(peerId, 0);
        this.applyAdaptiveVideoParameters(pc, this.isCustomVideoScreenShare).catch(() => {});
        return;
      }

      if (connState === 'closed' || iceState === 'closed') {
        this.clearIceRestartTimer(peerId);
        this.callbacks.onRemoteStreamChanged(peerId, null);
        return;
      }

      if (connState === 'failed' || iceState === 'failed') {
        this.attemptIceRestart(peerId, pc);
        return;
      }

      if (connState === 'disconnected' || iceState === 'disconnected') {
        if (!this.iceRestartTimers.has(peerId)) {
          const timer = setTimeout(() => {
            this.iceRestartTimers.delete(peerId);
            if (this.isDestroyed || this.peers.get(peerId) !== pc) return;
            if (
              pc.connectionState === 'disconnected' ||
              pc.connectionState === 'failed' ||
              pc.iceConnectionState === 'disconnected' ||
              pc.iceConnectionState === 'failed'
            ) {
              this.attemptIceRestart(peerId, pc);
            }
          }, 4000);
          this.iceRestartTimers.set(peerId, timer);
        }
      }
    };

    pc.onconnectionstatechange = handleConnectionState;
    pc.oniceconnectionstatechange = handleConnectionState;
    pc.onsignalingstatechange = () => {
      if (this.isDestroyed || this.peers.get(peerId) !== pc) return;
      if (pc.signalingState === 'stable' && this.pendingRenegotiations.has(peerId)) {
        const queuedOptions = this.pendingRenegotiations.get(peerId);
        this.pendingRenegotiations.delete(peerId);
        this.sendOfferToPeer(peerId, pc, queuedOptions).catch(() => {});
      }
    };

    if (isOfferer) {
      this.sendOfferToPeer(peerId, pc).catch(() => {});
    }

    return pc;
  }

  private enqueueSignal(
    fromPeerId: string,
    signalType: 'offer' | 'answer' | 'candidate' | 'ice-restart-request',
    sdp?: RTCSessionDescriptionInit,
    candidate?: RTCIceCandidateInit
  ): void {
    const prev = this.signalQueues.get(fromPeerId) || Promise.resolve();
    const next = prev
      .then(() => {
        if (this.isDestroyed) return;
        return this.handleSignal(fromPeerId, signalType, sdp, candidate);
      })
      .catch(() => {});
    this.signalQueues.set(fromPeerId, next);
  }

  private async handleSignal(
    fromPeerId: string,
    signalType: 'offer' | 'answer' | 'candidate' | 'ice-restart-request',
    sdp?: RTCSessionDescriptionInit,
    candidate?: RTCIceCandidateInit
  ): Promise<void> {
    try {
      const knownPeer = this.participantsMap.get(fromPeerId);
      if (knownPeer && !this.shouldConnectToPeer(fromPeerId, knownPeer.role)) {
        return;
      }

      let pc = this.peers.get(fromPeerId);
      if (!pc) {
        pc = this.createPeerConnection(fromPeerId, false);
      }

      if (signalType === 'ice-restart-request') {
        if (this.isOffererForPeer(fromPeerId)) {
          if (pc.connectionState === 'closed' || pc.iceConnectionState === 'closed') {
            this.createPeerConnection(fromPeerId, true);
          } else {
            this.peerOffererFlags.set(fromPeerId, true);
            await this.sendOfferToPeer(fromPeerId, pc, {
              iceRestart: true,
              offerToReceiveAudio: true,
              offerToReceiveVideo: true
            });
          }
        }
        return;
      }

      if (signalType === 'offer' && sdp) {
        if (pc.signalingState !== 'stable') {
          const isPolite = !this.isOffererForPeer(fromPeerId);
          if (!isPolite) return;
          await pc.setLocalDescription({ type: 'rollback' });
        }
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await this.flushQueuedCandidates(fromPeerId, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        if (this.channel && pc.localDescription) {
          this.channel.send({
            type: 'broadcast',
            event: 'webrtc-signal',
            payload: {
              from: this.localUser.userId,
              to: fromPeerId,
              signalType: 'answer',
              sdp: pc.localDescription
            }
          });
        }
      } else if (signalType === 'answer' && sdp) {
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          await this.flushQueuedCandidates(fromPeerId, pc);
        }
      } else if (signalType === 'candidate' && candidate) {
        if (pc.remoteDescription && pc.remoteDescription.type) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } else {
          const queue = this.pendingCandidates.get(fromPeerId) || [];
          queue.push(candidate);
          this.pendingCandidates.set(fromPeerId, queue);
        }
      }
    } catch (err) {
      console.warn('WebRTC signal handling warning:', err);
    }
  }

  private async flushQueuedCandidates(peerId: string, pc: RTCPeerConnection): Promise<void> {
    const queue = this.pendingCandidates.get(peerId);
    if (!queue || queue.length === 0) return;
    this.pendingCandidates.delete(peerId);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (_) {}
    }
  }

  private async attachOrReplaceTrack(
    pc: RTCPeerConnection,
    kind: 'audio' | 'video',
    trackToSend: MediaStreamTrack | null
  ): Promise<boolean> {
    if (this.isDestroyed || pc.connectionState === 'closed') return false;

    const transceivers = typeof pc.getTransceivers === 'function' ? pc.getTransceivers() : [];
    const activeSender =
      pc.getSenders().find((s) => s.track?.kind === kind) ||
      transceivers.find(
        (t) =>
          t.receiver.track?.kind === kind &&
          (t.direction === 'sendrecv' || t.direction === 'sendonly')
      )?.sender;

    if (activeSender) {
      try {
        await activeSender.replaceTrack(trackToSend);
      } catch (err) {
        console.warn(`replaceTrack (${kind}) warning:`, err);
      }
      return false;
    }

    if (!trackToSend) return false;

    // Reuse an existing recvonly/inactive transceiver (e.g., created before local media was acquired)
    const dormantTransceiver = transceivers.find(
      (t) => t.receiver.track?.kind === kind && !t.sender.track
    );
    if (dormantTransceiver) {
      try {
        dormantTransceiver.direction = 'sendrecv';
        await dormantTransceiver.sender.replaceTrack(trackToSend);
        return true;
      } catch (err) {
        console.warn(`transceiver upgrade (${kind}) warning:`, err);
      }
    }

    try {
      const streamForTrack = this.localStream || new MediaStream([trackToSend]);
      pc.addTrack(trackToSend, streamForTrack);
      return true;
    } catch (err) {
      console.warn(`addTrack (${kind}) warning:`, err);
      return false;
    }
  }

  public async setLocalStream(stream: MediaStream | null): Promise<void> {
    this.localStream = stream;
    if (this.isDestroyed) return;

    const audioTrack = stream?.getAudioTracks()[0] || null;
    const videoTrack = this.customVideoTrack || stream?.getVideoTracks()[0] || null;

    await Promise.all(
      Array.from(this.peers.entries()).map(async ([peerId, pc]) => {
        const audioNeedsOffer = await this.attachOrReplaceTrack(pc, 'audio', audioTrack);
        const videoNeedsOffer = await this.attachOrReplaceTrack(pc, 'video', videoTrack);
        if (audioNeedsOffer || videoNeedsOffer) {
          await this.sendOfferToPeer(peerId, pc);
        }
        if (videoTrack) {
          await this.applyAdaptiveVideoParameters(pc, this.isCustomVideoScreenShare);
        }
      })
    );
  }

  public async replaceOutgoingAudioTrack(newAudioTrack: MediaStreamTrack | null): Promise<void> {
    if (this.isDestroyed) return;
    if (newAudioTrack) {
      if (!this.localStream) {
        this.localStream = new MediaStream([newAudioTrack]);
      } else {
        for (const existing of this.localStream.getAudioTracks()) {
          if (existing.id !== newAudioTrack.id && existing.readyState === 'ended') {
            this.localStream.removeTrack(existing);
          }
        }
        if (!this.localStream.getAudioTracks().some((t) => t.id === newAudioTrack.id)) {
          this.localStream.addTrack(newAudioTrack);
        }
      }
    }
    await Promise.all(
      Array.from(this.peers.entries()).map(async ([peerId, pc]) => {
        const needsOffer = await this.attachOrReplaceTrack(pc, 'audio', newAudioTrack);
        if (needsOffer) {
          await this.sendOfferToPeer(peerId, pc);
        }
      })
    );
  }

  public async replaceOutgoingVideoTrack(
    newVideoTrack: MediaStreamTrack | null,
    isScreenShare = false
  ): Promise<void> {
    if (newVideoTrack && !isScreenShare) {
      if (!this.localStream) {
        this.localStream = new MediaStream([newVideoTrack]);
      } else {
        for (const existing of this.localStream.getVideoTracks()) {
          if (existing.id !== newVideoTrack.id && existing.readyState === 'ended') {
            this.localStream.removeTrack(existing);
          }
        }
        if (!this.localStream.getVideoTracks().some((t) => t.id === newVideoTrack.id)) {
          this.localStream.addTrack(newVideoTrack);
        }
      }
      this.customVideoTrack = null;
    } else {
      this.customVideoTrack = newVideoTrack;
    }
    const effectiveIsScreenShare = Boolean(newVideoTrack && isScreenShare);
    this.isCustomVideoScreenShare = effectiveIsScreenShare;
    const trackToSend =
      newVideoTrack ||
      this.localStream?.getVideoTracks().find((t) => t.readyState === 'live') ||
      null;

    if (this.isDestroyed) return;

    await Promise.all(
      Array.from(this.peers.entries()).map(async ([peerId, pc]) => {
        const needsOffer = await this.attachOrReplaceTrack(pc, 'video', trackToSend);
        if (needsOffer) {
          await this.sendOfferToPeer(peerId, pc);
        }
        if (trackToSend) {
          await this.applyAdaptiveVideoParameters(pc, effectiveIsScreenShare);
        }
      })
    );
  }

  public async updateLocalState(patch: Partial<Pick<RoomParticipantState, 'isMuted' | 'isCameraOff' | 'isHandRaised' | 'isSharingScreen'>>): Promise<void> {
    this.localUser = {
      ...this.localUser,
      ...patch
    };
    this.participantsMap.set(this.localUser.userId, this.localUser);
    this.emitParticipants();

    if (this.channel) {
      try {
        await this.channel.track(this.localUser);
      } catch (_) {}
    }

    // Update participant state in DB (best effort)
    supabase
      .from('room_participants')
      .update({
        is_muted: this.localUser.isMuted,
        is_camera_off: this.localUser.isCameraOff,
        is_hand_raised: this.localUser.isHandRaised,
        is_sharing_screen: this.localUser.isSharingScreen,
        updated_at: new Date().toISOString()
      })
      .eq('room_id', this.roomId)
      .eq('user_id', this.localUser.userId)
      .then(() => {});
  }

  public async sendChatMessage(content: string, kind: 'text' | 'system' | 'reaction' | 'file' = 'text'): Promise<RoomChatMessage> {
    const message: RoomChatMessage = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `msg-${Date.now()}`,
      roomId: this.roomId,
      senderId: this.localUser.userId,
      senderName: this.localUser.displayName,
      senderRole: this.localUser.role,
      content,
      kind,
      createdAt: new Date().toISOString()
    };

    if (this.channel) {
      this.channel.send({
        type: 'broadcast',
        event: 'chat-message',
        payload: message
      });
    }

    // Persist to Supabase DB (non-blocking)
    supabase
      .from('room_messages')
      .insert({
        id: message.id,
        room_id: this.roomId,
        sender_id: this.localUser.userId,
        sender_name: this.localUser.displayName,
        sender_role: this.localUser.role,
        content: message.content,
        kind: message.kind
      })
      .then(() => {});

    return message;
  }

  public isUserAllowedToDraw(userId: string): boolean {
    if (!userId) return false;
    return this.allowedDrawers.has(userId) || this.verifiedHostIds.has(userId);
  }

  private applyDrawPermissionLocal(targetUserId: string, canDraw: boolean): void {
    const existing = this.participantsMap.get(targetUserId);
    const effective = this.verifiedHostIds.has(targetUserId) ? true : Boolean(canDraw);

    if (effective) {
      this.allowedDrawers.add(targetUserId);
    } else {
      this.allowedDrawers.delete(targetUserId);
    }

    if (targetUserId === this.localUser.userId) {
      this.localUser = { ...this.localUser, canDraw: effective };
    }

    if (existing) {
      this.participantsMap.set(targetUserId, { ...existing, canDraw: effective });
    }

    this.emitParticipants();
    this.emitDrawingPermissions();
  }

  private emitDrawingPermissions(): void {
    this.callbacks.onDrawingPermissionsChanged?.(Array.from(this.allowedDrawers));
  }

  private schedulePermissionsRefresh(delayMs = 250): void {
    if (this.isDestroyed) return;
    if (this.permissionsRefreshTimer) {
      clearTimeout(this.permissionsRefreshTimer);
    }
    this.permissionsRefreshTimer = setTimeout(() => {
      this.permissionsRefreshTimer = null;
      if (!this.isDestroyed) {
        void this.refreshPermissions();
      }
    }, delayMs);
  }

  private async refreshPermissions(): Promise<void> {
    if (this.isDestroyed) return;
    if (this.permissionsLoadedPromise) {
      return this.permissionsLoadedPromise;
    }

    const run = (async () => {
      try {
        const { data: partRows } = await supabase
          .from('room_participants')
          .select('user_id, role, can_draw')
          .eq('room_id', this.roomId);

        if (partRows && !this.isDestroyed) {
          for (const row of partRows) {
            if (row.role === 'host') {
              this.verifiedHostIds.add(row.user_id);
            }
            const allowed = row.role === 'host' || Boolean(row.can_draw);
            if (allowed) {
              this.allowedDrawers.add(row.user_id);
            } else {
              this.allowedDrawers.delete(row.user_id);
            }
            const existing = this.participantsMap.get(row.user_id);
            if (existing) {
              this.participantsMap.set(row.user_id, { ...existing, canDraw: allowed });
            }
            if (row.user_id === this.localUser.userId) {
              this.localUser = { ...this.localUser, canDraw: allowed };
            }
          }
          this.emitParticipants();
          this.emitDrawingPermissions();
        }
      } catch (_) {
        // Keep existing authoritative state on transient DB errors
      } finally {
        this.permissionsLoadedPromise = null;
      }
    })();

    this.permissionsLoadedPromise = run;
    return run;
  }

  private async loadActiveMode(): Promise<void> {
    const { data, error } = await supabase
      .from('rooms')
      .select('status, active_mode')
      .eq('id', this.roomId)
      .maybeSingle();

    if (error || !data || this.isDestroyed) return;
    if (data.status === 'ended') {
      this.callbacks.onHostCommand({ type: 'end-room' });
      return;
    }
    if (data.active_mode === 'whiteboard' || data.active_mode === 'screenshare') {
      this.callbacks.onActiveModeChanged(data.active_mode);
    }
  }

  private scheduleWhiteboardDeleteReload(delayMs = 350): void {
    if (this.isDestroyed) return;
    if (this.whiteboardDeleteReloadTimer) {
      clearTimeout(this.whiteboardDeleteReloadTimer);
    }
    this.whiteboardDeleteReloadTimer = setTimeout(() => {
      this.whiteboardDeleteReloadTimer = null;
      if (!this.isDestroyed) {
        this.loadExistingWhiteboardStrokes().catch(() => {});
      }
    }, delayMs);
  }

  private async loadInitialWhiteboardState(): Promise<void> {
    // Hydrate drawing permissions, strokes, and objects in parallel (no sequential waterfall)
    await Promise.all([
      this.refreshPermissions(),
      this.loadExistingWhiteboardStrokes(),
      this.loadExistingWhiteboardObjects()
    ]);
  }

  private async loadExistingWhiteboardObjects(): Promise<void> {
    const { data: rows, error } = await supabase
      .from('whiteboard_objects')
      .select('id, kind, storage_path, text_content, color, font_size, x, y, width, height, rotation, z_index, sender_id')
      .eq('room_id', this.roomId)
      .order('z_index', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(200);

    if (error || !rows || this.isDestroyed) return;

    const storagePaths = rows
      .map((row: any) => row.storage_path)
      .filter((p: unknown): p is string => typeof p === 'string' && p.length > 0);
    const signedUrlMap = await getWhiteboardMediaSignedUrlsBatch(storagePaths);
    if (this.isDestroyed) return;

    const objects: WhiteboardObjectPayload[] = rows.map((row: any) => {
      const { kind, textContent } = decodeWhiteboardObjectKindAndText(row.kind, row.text_content);
      return {
        id: row.id,
        kind,
        storagePath: row.storage_path || null,
        signedUrl: row.storage_path ? signedUrlMap.get(row.storage_path) ?? null : null,
        textContent,
        color: row.color || '#0F172A',
        fontSize: Number(row.font_size || 22),
        x: Number(row.x || 0),
        y: Number(row.y || 0),
        width: Number(row.width || 320),
        height: Number(row.height || 240),
        rotation: Number(row.rotation || 0),
        zIndex: Number(row.z_index || 1),
        senderId: row.sender_id
      };
    });
    this.callbacks.onWhiteboardSync({ type: 'sync-objects', objects });
  }

  private async loadExistingWhiteboardStrokes(): Promise<void> {
    const { data: strokeRows, error } = await supabase
      .from('whiteboard_strokes')
      .select('id, mode, color, width, points, sender_id')
      .eq('room_id', this.roomId)
      .eq('is_undone', false)
      .order('created_at', { ascending: false })
      .limit(1500);

    if (error || !strokeRows || this.isDestroyed) return;
    const strokes: WhiteboardStrokePayload[] = [...strokeRows].reverse().map((row: any) => {
      this.markStrokeSeen(row.id);
      return {
        id: row.id,
        mode: row.mode === 'erase' ? 'erase' : 'draw',
        color: row.color || '#0F172A',
        width: Number(row.width || 3),
        points: Array.isArray(row.points) ? row.points : [],
        senderId: row.sender_id
      };
    });
    this.callbacks.onWhiteboardSync({ type: 'sync-history', strokes });
  }

  public async setStudentDrawPermission(targetUserId: string, canDraw: boolean): Promise<{ ok: boolean; error?: string }> {
    if (this.localUser.role !== 'host') {
      return { ok: false, error: 'forbidden' };
    }

    const { data, error } = await supabase.rpc('set_student_draw_permission', {
      p_room_id: this.roomId,
      p_target_user_id: targetUserId,
      p_can_draw: canDraw
    });

    if (error || (data as any)?.error) {
      return { ok: false, error: error?.message || (data as any)?.error };
    }

    this.applyDrawPermissionLocal(targetUserId, canDraw);

    if (this.channel) {
      this.channel.send({
        type: 'broadcast',
        event: 'whiteboard-sync',
        payload: {
          type: 'permission',
          targetUserId,
          canDraw,
          senderId: this.localUser.userId
        }
      });
    }

    return { ok: true };
  }

  public async broadcastWhiteboardEvent(event: WhiteboardSyncEvent): Promise<boolean> {
    if (event.type === 'viewport' || event.type === 'material') {
      if (this.localUser.role !== 'host') {
        return false;
      }
    } else if (event.type === 'laser') {
      if (!this.isUserAllowedToDraw(this.localUser.userId)) {
        return false;
      }
    }

    // Reject unauthorized mutating whiteboard actions before persisting or broadcasting
    if (
      event.type === 'stroke' ||
      event.type === 'stroke-update' ||
      event.type === 'stroke-delete' ||
      event.type === 'clear' ||
      event.type === 'undo' ||
      event.type === 'redo' ||
      event.type === 'object-upsert' ||
      event.type === 'object-delete'
    ) {
      if (!this.isUserAllowedToDraw(this.localUser.userId)) {
        return false;
      }

      if (this.ensureRoomPromise) {
        await this.ensureRoomPromise;
      }

      if (event.type === 'stroke') {
        this.markStrokeSeen(event.stroke.id);
        const { error } = await supabase.from('whiteboard_strokes').insert({
          id: event.stroke.id,
          room_id: this.roomId,
          sender_id: this.localUser.userId,
          mode: event.stroke.mode,
          color: event.stroke.color,
          width: event.stroke.width,
          points: event.stroke.points,
          is_undone: false
        });
        if (error) {
          console.warn('Whiteboard stroke DB insert warning:', error.message);
        }
      } else if (event.type === 'stroke-update' && !event.ephemeral) {
        const { error } = await supabase
          .from('whiteboard_strokes')
          .update({
            points: event.stroke.points,
            color: event.stroke.color,
            width: event.stroke.width
          })
          .eq('id', event.stroke.id)
          .eq('room_id', this.roomId);
        if (error) {
          console.warn('Whiteboard stroke update DB warning:', error.message);
        }
      } else if (event.type === 'stroke-delete') {
        const { error } = await supabase
          .from('whiteboard_strokes')
          .delete()
          .eq('id', event.strokeId)
          .eq('room_id', this.roomId);
        if (error) {
          console.warn('Whiteboard stroke delete DB warning:', error.message);
        }
      } else if (event.type === 'object-upsert' && !event.ephemeral) {
        const obj = event.object;
        const baseRow = {
          id: obj.id,
          room_id: this.roomId,
          sender_id: this.localUser.userId,
          kind: obj.kind,
          storage_path: obj.storagePath || null,
          text_content: obj.textContent || null,
          color: obj.color || '#0F172A',
          font_size: obj.fontSize || 22,
          x: obj.x,
          y: obj.y,
          width: obj.width,
          height: obj.height,
          rotation: obj.rotation || 0,
          z_index: obj.zIndex || 1,
          updated_at: new Date().toISOString()
        };
        let { error } = await supabase
          .from('whiteboard_objects')
          .upsert(baseRow, { onConflict: 'id' });
        if (error && obj.kind === 'sticky' && isStickyKindCheckError(error)) {
          const fallback = await supabase.from('whiteboard_objects').upsert(
            {
              ...baseRow,
              kind: 'text',
              text_content: `${STICKY_NOTE_PREFIX}${obj.textContent || ''}`
            },
            { onConflict: 'id' }
          );
          error = fallback.error;
        }
        if (error) {
          console.warn('Whiteboard object upsert rejected by server RLS:', error.message);
          return false;
        }
      } else if (event.type === 'object-delete') {
        const { error } = await supabase
          .from('whiteboard_objects')
          .delete()
          .eq('id', event.objectId)
          .eq('room_id', this.roomId);
        if (error) {
          console.warn('Whiteboard object delete rejected by server RLS:', error.message);
          return false;
        }
      } else if (event.type === 'undo') {
        const { error } = await supabase
          .from('whiteboard_strokes')
          .update({ is_undone: true })
          .eq('id', event.strokeId)
          .eq('room_id', this.roomId);
        if (error) {
          console.warn('Whiteboard undo rejected by server RLS:', error.message);
          return false;
        }
      } else if (event.type === 'redo') {
        const { error } = await supabase
          .from('whiteboard_strokes')
          .update({ is_undone: false })
          .eq('id', event.strokeId)
          .eq('room_id', this.roomId);
        if (error) {
          console.warn('Whiteboard redo rejected by server RLS:', error.message);
          return false;
        }
      } else if (event.type === 'clear') {
        const [{ error }, { error: objErr }] = await Promise.all([
          supabase.from('whiteboard_strokes').delete().eq('room_id', this.roomId),
          supabase.from('whiteboard_objects').delete().eq('room_id', this.roomId)
        ]);
        if (error || objErr) {
          console.warn('Whiteboard clear rejected by server RLS:', error?.message || objErr?.message);
          return false;
        }
        this.seenStrokeIds.clear();
      }
    }

    if (this.channel) {
      this.channel.send({
        type: 'broadcast',
        event: 'whiteboard-sync',
        payload: event
      });
    }
    return true;
  }

  public broadcastActiveMode(mode: 'video' | 'whiteboard' | 'screenshare'): void {
    if (!this.channel || this.localUser.role !== 'host') return;
    this.verifiedHostIds.add(this.localUser.userId);
    this.channel.send({
      type: 'broadcast',
      event: 'active-mode',
      payload: { mode, senderId: this.localUser.userId }
    });

    supabase
      .from('rooms')
      .update({ active_mode: mode, updated_at: new Date().toISOString() })
      .eq('id', this.roomId)
      .then(() => {});
  }

  public broadcastHostCommand(command: HostCommand): void {
    if (!this.channel || this.localUser.role !== 'host') return;
    this.verifiedHostIds.add(this.localUser.userId);
    this.channel.send({
      type: 'broadcast',
      event: 'host-command',
      payload: { ...command, senderId: this.localUser.userId }
    });
  }

  public async endRoomForAll(): Promise<void> {
    if (this.localUser.role === 'host') {
      this.verifiedHostIds.add(this.localUser.userId);
      const tasks: Promise<unknown>[] = [
        Promise.resolve(
          supabase
            .from('rooms')
            .update({
              status: 'ended',
              updated_at: new Date().toISOString()
            })
            .eq('id', this.roomId)
        )
      ];
      if (this.channel) {
        tasks.push(
          Promise.resolve(
            this.channel.send({
              type: 'broadcast',
              event: 'host-command',
              payload: { type: 'end-room', senderId: this.localUser.userId }
            })
          )
        );
      }
      await Promise.allSettled(tasks);

      // Wait 220ms so the Realtime WebSocket frame flushes reliably to all connected students
      await new Promise((resolve) => setTimeout(resolve, 220));
    }

    await this.disconnect();
  }

  public sendReaction(emoji: string): void {
    if (!this.channel) return;
    const reaction = {
      id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      emoji,
      senderName: this.localUser.displayName
    };
    this.channel.send({
      type: 'broadcast',
      event: 'reaction',
      payload: reaction
    });
    this.callbacks.onReaction(reaction);
  }

  private closePeer(peerId: string): void {
    this.clearIceRestartTimer(peerId);
    const pc = this.peers.get(peerId);
    if (pc) {
      try {
        pc.close();
      } catch (_) {}
      this.peers.delete(peerId);
    }
    this.remoteStreams.delete(peerId);
    this.pendingCandidates.delete(peerId);
    this.signalQueues.delete(peerId);
    this.iceRestartCounts.delete(peerId);
    this.peerOffererFlags.delete(peerId);
    this.pendingRenegotiations.delete(peerId);
    this.callbacks.onRemoteStreamChanged(peerId, null);
  }

  private emitParticipants(): void {
    const list = Array.from(this.participantsMap.values()).sort((a, b) => {
      if (a.role === 'host' && b.role !== 'host') return -1;
      if (b.role === 'host' && a.role !== 'host') return 1;
      return a.displayName.localeCompare(b.displayName);
    });
    this.callbacks.onParticipantsChanged(list);
  }

  public async disconnect(): Promise<void> {
    this.isDestroyed = true;
    if (this.permissionsRefreshTimer) {
      clearTimeout(this.permissionsRefreshTimer);
      this.permissionsRefreshTimer = null;
    }
    if (this.whiteboardDeleteReloadTimer) {
      clearTimeout(this.whiteboardDeleteReloadTimer);
      this.whiteboardDeleteReloadTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (typeof window !== 'undefined' && this.onlineHandler) {
      window.removeEventListener('online', this.onlineHandler);
      this.onlineHandler = null;
    }
    this.permissionsLoadedPromise = null;
    this.hasConnectedOnce = false;
    this.needsReconnectResync = false;
    for (const timer of this.iceRestartTimers.values()) {
      clearTimeout(timer);
    }
    this.iceRestartTimers.clear();

    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }

    this.peers.clear();
    this.remoteStreams.clear();
    this.signalQueues.clear();
    this.seenObjectVersions.clear();
    this.pendingCandidates.clear();
    this.iceRestartCounts.clear();
    this.peerOffererFlags.clear();
    this.pendingRenegotiations.clear();
    this.participantsMap.clear();
    this.allowedDrawers.clear();
    this.verifiedHostIds.clear();
    this.seenStrokeIds.clear();
    this.customVideoTrack = null;
    this.isCustomVideoScreenShare = false;

    if (this.channel) {
      try {
        await this.channel.untrack();
        await supabase.removeChannel(this.channel);
      } catch (_) {}
      this.channel = null;
    }

    supabase
      .from('room_participants')
      .update({
        is_online: false,
        left_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .eq('room_id', this.roomId)
      .eq('user_id', this.localUser.userId)
      .then(() => {});
  }
}

import { useEffect, useRef, useState, useCallback } from 'react';
import { makeT } from '../i18n';
import {
  Award,
  Camera,
  CameraOff,
  Check,
  Circle,
  Copy,
  Hand,
  Heart,
  Lightbulb,
  Loader2,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PenTool,
  PhoneOff,
  Pin,
  RefreshCw,
  Send,
  ShieldCheck,
  Smile,
  Sparkles,
  Square,
  ThumbsUp,
  Users,
  Video,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { CornersIn, CornersOut, Screencast } from '@phosphor-icons/react';
import ZoomViewerWidget from './ZoomViewerWidget';
import { sanitizeExternalUrl } from '../lib/security';
import { useBackHandler } from '../lib/backNavigation';
import {
  isSessionRecordingSupported,
  startSessionRecorder,
  type SessionRecorderHandle
} from '../lib/sessionRecorder';
import { saveBlobToDevice } from '../lib/fileExport';
import {
  LiveRoomController,
  isNativeDisplayMediaSupported,
  logMeetingEnd,
  logMeetingStart,
  type RoomChatMessage,
  type RoomParticipantState,
  type WhiteboardObjectPayload,
  type WhiteboardStrokePayload,
  type WhiteboardSyncEvent
} from '../lib/meetingService';

interface AndroidLiveBridge {
  setLiveAudioMode?: (active: boolean, speakerOn: boolean) => void;
  isNativeScreenShareSupported?: () => boolean;
  startNativeScreenShare?: () => void;
  stopNativeScreenShare?: () => void;
}

function getAndroidLiveBridge(): AndroidLiveBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { TeachMeDownload?: AndroidLiveBridge }).TeachMeDownload;
  return bridge || null;
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name || '';
  return name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError';
}

function withMediaTimeout(
  promise: Promise<MediaStream>,
  timeoutMs = 25000
): Promise<MediaStream> {
  let timedOut = false;
  let timerId: number | undefined;
  return new Promise<MediaStream>((resolve, reject) => {
    timerId = window.setTimeout(() => {
      timedOut = true;
      reject(new Error('Media acquisition timed out'));
    }, timeoutMs);

    promise.then(
      (stream) => {
        if (timerId !== undefined) window.clearTimeout(timerId);
        if (timedOut) {
          // Stop tracks if hardware resolves after timeout to prevent camera/mic lock leaks
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        resolve(stream);
      },
      (err) => {
        if (timerId !== undefined) window.clearTimeout(timerId);
        if (!timedOut) reject(err);
      }
    );
  });
}

interface Props {
  roomId: string;
  userName: string;
  userAvatar?: string;
  userId?: string;
  isTutor: boolean;
  language: 'en' | 'ar' | 'fr';
  onClose: () => void;
}

const REACTION_ITEMS = [
  { id: 'thumbs-up', label: 'Thumbs Up', Icon: ThumbsUp, color: 'text-[#2563EB]' },
  { id: 'heart', label: 'Heart', Icon: Heart, color: 'text-rose-500' },
  { id: 'sparkles', label: 'Great', Icon: Sparkles, color: 'text-[#F59E0B]' },
  { id: 'lightbulb', label: 'Idea', Icon: Lightbulb, color: 'text-amber-600' },
  { id: 'award', label: 'Bravo', Icon: Award, color: 'text-sky-600' },
  { id: 'hand', label: 'Hand', Icon: Hand, color: 'text-emerald-600' }
] as const;

function renderReactionIcon(key: string) {
  const found = REACTION_ITEMS.find((item) => item.id === key);
  const Icon = found ? found.Icon : Sparkles;
  const color = found ? found.color : 'text-blue-600';
  return <Icon className={`w-4 h-4 ${color}`} />;
}

function VideoStreamTile({
  stream,
  muted: _muted = true,
  mirror = false,
  participant,
  isLocal = false,
  isPinned = false,
  isFullscreen = false,
  compact = false,
  className = '',
  onTogglePin,
  onToggleFullscreen,
  language
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  participant: RoomParticipantState;
  isLocal?: boolean;
  isPinned?: boolean;
  isFullscreen?: boolean;
  compact?: boolean;
  className?: string;
  onTogglePin?: () => void;
  onToggleFullscreen?: () => void;
  language: 'en' | 'ar' | 'fr';
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const t = makeT(language);

  const hasLiveVideo = Boolean(
    stream &&
      stream.getVideoTracks().some((tr) => tr.readyState === 'live') &&
      (!participant.isCameraOff || participant.isSharingScreen)
  );

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (stream) {
      el.play().catch(() => {});
    }
  }, [stream, hasLiveVideo, participant.isCameraOff, participant.isSharingScreen]);

  const initials = (participant.displayName || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      className={`relative w-full h-full ${
        isFullscreen
          ? 'bg-slate-950 rounded-none border-0'
          : compact
          ? 'min-h-0 bg-slate-900 rounded-xl border border-white/10 shadow-sm'
          : 'min-h-[160px] bg-slate-900 rounded-2xl border border-white/10 shadow-sm'
      } overflow-hidden group flex items-center justify-center ${className}`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={true}
        data-tm-record-video={hasLiveVideo && !isFullscreen ? 'true' : undefined}
        className={`absolute inset-0 w-full h-full ${
          isFullscreen || participant.isSharingScreen
            ? 'object-contain bg-slate-950'
            : 'object-cover lg:object-contain lg:bg-slate-950'
        } ${mirror && !participant.isSharingScreen ? '-scale-x-100' : ''} ${
          hasLiveVideo ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {!hasLiveVideo && (
        <div
          className={`relative z-10 flex flex-col items-center justify-center text-center ${
            compact ? 'gap-1 p-1.5' : 'gap-2.5 p-4'
          }`}
        >
          {(() => {
            const safeAvatarUrl = sanitizeExternalUrl(participant.avatarUrl);
            const avatarSize = compact
              ? 'w-9 h-9 sm:w-11 sm:h-11 text-xs sm:text-sm'
              : 'w-16 h-16 sm:w-20 sm:h-20 text-xl sm:text-2xl';
            return safeAvatarUrl ? (
              <img
                src={safeAvatarUrl}
                alt={participant.displayName}
                className={`${avatarSize} rounded-full object-cover border-2 border-white/25 shadow-md`}
              />
            ) : (
              <div
                className={`${avatarSize} rounded-full bg-[#2563EB] flex items-center justify-center font-bold text-white shadow-md border-2 border-white/20`}
              >
                {initials}
              </div>
            );
          })()}
          {!compact && (
            <span className="text-xs text-slate-300 font-medium">
              {participant.isCameraOff
                ? t('Camera is off', 'الكاميرا مغلقة', 'Caméra désactivée')
                : t('Audio connected', 'متصل صوتياً', 'Audio connecté')}
            </span>
          )}
        </div>
      )}

      {/* Top Badges & Stage Actions */}
      <div
        className={`absolute flex items-center justify-between gap-1.5 pointer-events-none ${
          compact ? 'top-1.5 inset-x-1.5' : 'top-2.5 inset-x-2.5'
        }`}
      >
        <div className="flex items-center gap-1 flex-wrap">
          <span
            className={`rounded-full font-bold uppercase tracking-wider backdrop-blur-md border ${
              compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-0.5 text-[10px]'
            } ${
              participant.role === 'host'
                ? 'bg-blue-600/90 text-white border-blue-400/40'
                : 'bg-slate-900/75 text-slate-100 border-white/15'
            }`}
          >
            {participant.role === 'host'
              ? t('Teacher', 'الأستاذ', 'Professeur')
              : t('Student', 'طالب', 'Étudiant')}
          </span>

          {participant.isSharingScreen && !compact && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-600/90 text-white flex items-center gap-1 shadow">
              <Monitor className="w-3 h-3" /> {t('Sharing', 'مشاركة الشاشة', 'Partage')}
            </span>
          )}

          {participant.isHandRaised && (
            <span
              className={`rounded-full font-bold bg-amber-400 text-slate-950 flex items-center gap-1 shadow ${
                compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'
              }`}
            >
              <Hand className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
              {!compact && t('Hand Raised', 'يرفع يده', 'Main levée')}
            </span>
          )}
        </div>

        {!isFullscreen && (onToggleFullscreen || onTogglePin) && (
          <div className="flex items-center gap-1.5 pointer-events-auto">
            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                className={`${
                  compact
                    ? 'min-h-[24px] min-w-[24px] p-1 rounded-lg text-[10px]'
                    : 'min-h-[32px] px-2.5 py-1.5 rounded-xl text-[11px]'
                } text-white border transition-[transform,background-color,opacity] duration-150 active:scale-95 flex items-center justify-center gap-1.5 font-bold shadow-md ${
                  participant.isSharingScreen
                    ? 'bg-[#2563EB] hover:bg-[#1D4ED8] border-blue-300/40 opacity-100'
                    : 'bg-slate-900/75 hover:bg-[#2563EB] border-white/15 opacity-95 group-hover:opacity-100'
                }`}
                title={t('Expand Fullscreen', 'تكبير الشاشة بالكامل', 'Plein écran')}
                aria-label={t('Expand Fullscreen', 'تكبير الشاشة بالكامل', 'Plein écran')}
              >
                <CornersOut weight="bold" className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0`} />
                {!compact && (participant.isSharingScreen || isPinned) && (
                  <span className="hidden sm:inline whitespace-nowrap">
                    {t('Fullscreen', 'تكبير', 'Plein écran')}
                  </span>
                )}
              </button>
            )}

            {onTogglePin && (
              <button
                type="button"
                onClick={onTogglePin}
                className="min-h-[32px] min-w-[32px] p-1.5 rounded-xl bg-slate-900/75 hover:bg-blue-600 text-white border border-white/15 transition-[transform,background-color,opacity] duration-150 active:scale-95 opacity-90 group-hover:opacity-100 flex items-center justify-center"
                title={isPinned ? t('Unpin Video', 'إلغاء التثبيت', 'Désépingler') : t('Pin Video', 'تثبيت الفيديو', 'Épingler')}
                aria-label={isPinned ? t('Unpin Video', 'إلغاء التثبيت', 'Désépingler') : t('Pin Video', 'تثبيت الفيديو', 'Épingler')}
              >
                <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-current text-blue-300' : ''}`} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom Name & Mic Bar */}
      <div
        className={`absolute flex items-center justify-between pointer-events-none ${
          compact ? 'bottom-1.5 inset-x-1.5' : 'bottom-2.5 inset-x-2.5'
        }`}
      >
        <div
          className={`flex items-center bg-slate-950/75 backdrop-blur-md border border-white/10 max-w-[90%] ${
            compact ? 'gap-1 px-1.5 py-0.5 rounded-lg' : 'gap-2 px-2.5 py-1 rounded-xl'
          }`}
        >
          {participant.isMuted ? (
            <MicOff className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-rose-400 flex-shrink-0`} />
          ) : (
            <Mic className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-emerald-400 flex-shrink-0`} />
          )}
          <span className={`${compact ? 'text-[10px]' : 'text-xs'} font-semibold text-white truncate`}>
            {participant.displayName} {isLocal ? `(${t('You', 'أنت', 'Vous')})` : ''}
          </span>
        </div>
      </div>
    </div>
  );
}

function RemoteAudioPlayer({
  peerId,
  stream,
  onAudioBlocked,
  onRegisterAudioEl
}: {
  peerId: string;
  stream: MediaStream;
  onAudioBlocked: () => void;
  onRegisterAudioEl: (peerId: string, el: HTMLAudioElement | null) => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const el = audioRef.current;
    onRegisterAudioEl(peerId, el);
    return () => {
      onRegisterAudioEl(peerId, null);
    };
  }, [peerId, onRegisterAudioEl]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = false;
    el.volume = 1;

    // Avoid reassigning srcObject when the live audio track IDs are unchanged (prevents AbortError dropouts)
    const prevStream = el.srcObject as MediaStream | null;
    const prevAudioIds = prevStream ? prevStream.getAudioTracks().map((t) => t.id).sort().join(',') : '';
    const nextAudioIds = stream.getAudioTracks().map((t) => t.id).sort().join(',');
    if (!prevStream || prevAudioIds !== nextAudioIds) {
      el.srcObject = stream;
    }

    let cancelled = false;
    let retryTimer: number | undefined;
    const tryPlay = () => {
      if (cancelled) return;
      el.play().catch((err: unknown) => {
        if (cancelled) return;
        const errName = err && typeof err === 'object' ? (err as { name?: string }).name : '';
        if (errName === 'NotAllowedError') {
          onAudioBlocked();
        } else if (errName === 'AbortError') {
          retryTimer = window.setTimeout(() => {
            if (!cancelled) {
              el.play().catch(() => {});
            }
          }, 180);
        }
      });
    };
    tryPlay();
    stream.addEventListener?.('addtrack', tryPlay);
    return () => {
      cancelled = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      stream.removeEventListener?.('addtrack', tryPlay);
    };
  }, [stream, onAudioBlocked]);

  return <audio ref={audioRef} autoPlay playsInline />;
}

export default function LiveMeetingRoom({
  roomId,
  userName,
  userAvatar,
  userId,
  isTutor,
  language,
  onClose
}: Props) {
  const t = makeT(language);

  const [localUserId] = useState(
    () => userId || `guest-${Math.random().toString(36).slice(2, 10)}`
  );

  const [activeTab, setActiveTab] = useState<'video' | 'zoom-tool'>('video');
  const [sidePanel, setSidePanel] = useState<'none' | 'chat' | 'participants'>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'chat' : 'none'
  );
  const [connectionState, setConnectionState] = useState<
    'connecting' | 'connected' | 'reconnecting' | 'disconnected'
  >('connecting');
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  // Local media controls state
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [isSharingScreen, setIsSharingScreen] = useState(false);
  const [isStreamingCanvas, setIsStreamingCanvas] = useState(false);
  const [pinnedUserId, setPinnedUserId] = useState<string | null>(null);
  const [isStageFullscreen, setIsStageFullscreen] = useState(false);
  const [showReactionsMenu, setShowReactionsMenu] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [copiedRoomId, setCopiedRoomId] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Teacher-controlled Permissions & Moderation State
  const [allowedDrawers, setAllowedDrawers] = useState<string[]>(() =>
    isTutor ? [localUserId] : []
  );
  const [togglingDrawUserId, setTogglingDrawUserId] = useState<string | null>(null);
  const [permissionToast, setPermissionToast] = useState<string | null>(null);
  const prevStudentCanDrawRef = useRef<boolean>(isTutor);

  // Student-side host locks (enforced when teacher locks mic/camera)
  const [isMicLockedByHost, setIsMicLockedByHost] = useState(false);
  const [isCameraLockedByHost, setIsCameraLockedByHost] = useState(false);
  const isMicLockedByHostRef = useRef(false);
  const isCameraLockedByHostRef = useRef(false);
  useEffect(() => {
    isMicLockedByHostRef.current = isMicLockedByHost;
  }, [isMicLockedByHost]);
  useEffect(() => {
    isCameraLockedByHostRef.current = isCameraLockedByHost;
  }, [isCameraLockedByHost]);
  const [canShareScreen, setCanShareScreen] = useState<boolean>(isTutor);

  // Teacher-side moderation tracking
  const [allMicsLocked, setAllMicsLocked] = useState(false);
  const [allCamerasLocked, setAllCamerasLocked] = useState(false);
  const [lockedMicUsers, setLockedMicUsers] = useState<string[]>([]);
  const [lockedCameraUsers, setLockedCameraUsers] = useState<string[]>([]);
  const [allowedScreenShareUsers, setAllowedScreenShareUsers] = useState<string[]>([]);

  const showToast = useCallback((msg: string) => {
    setPermissionToast(msg);
    window.setTimeout(() => {
      setPermissionToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  // Streams & Participants
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const remoteStreamsRef = useRef<Record<string, MediaStream>>({});
  useEffect(() => {
    remoteStreamsRef.current = remoteStreams;
  }, [remoteStreams]);

  // Full Session Recording state (Web & Android)
  const [isRecordingSession, setIsRecordingSession] = useState(false);
  const [isSavingRecording, setIsSavingRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingNotice, setRecordingNotice] = useState<string | null>(null);
  const sessionRecorderRef = useRef<SessionRecorderHandle | null>(null);
  const [participants, setParticipants] = useState<RoomParticipantState[]>([]);
  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [whiteboardStrokes, setWhiteboardStrokes] = useState<WhiteboardStrokePayload[]>([]);
  const [whiteboardObjects, setWhiteboardObjects] = useState<WhiteboardObjectPayload[]>([]);
  const whiteboardRedoRef = useRef<WhiteboardStrokePayload[]>([]);
  const whiteboardListenersRef = useRef<Set<(ev: WhiteboardSyncEvent) => void>>(new Set());

  const registerWhiteboardSyncHandler = useCallback(
    (fn: (ev: WhiteboardSyncEvent) => void) => {
      whiteboardListenersRef.current.add(fn);
      return () => {
        whiteboardListenersRef.current.delete(fn);
      };
    },
    []
  );

  const applyWhiteboardEventToState = useCallback((event: WhiteboardSyncEvent) => {
    if (event.type === 'sync-history') {
      setWhiteboardStrokes((prev) => {
        const incoming = event.strokes || [];
        if (prev.length === 0) return incoming;
        const incIds = new Set(incoming.map((s) => s.id));
        const localOnly = prev.filter((s) => !incIds.has(s.id));
        return localOnly.length > 0 ? [...incoming, ...localOnly] : incoming;
      });
      whiteboardRedoRef.current = [];
    } else if (event.type === 'sync-objects') {
      setWhiteboardObjects((prev) => {
        const incoming = event.objects || [];
        if (prev.length === 0) return incoming;
        const incIds = new Set(incoming.map((o) => o.id));
        const localOnly = prev.filter((o) => !incIds.has(o.id));
        return localOnly.length > 0 ? [...incoming, ...localOnly] : incoming;
      });
    } else if (event.type === 'stroke') {
      setWhiteboardStrokes((prev) =>
        prev.some((s) => s.id === event.stroke.id) ? prev : [...prev, event.stroke]
      );
    } else if (event.type === 'stroke-update') {
      setWhiteboardStrokes((prev) => {
        const idx = prev.findIndex((s) => s.id === event.stroke.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = event.stroke;
          return next;
        }
        return [...prev, event.stroke];
      });
    } else if (event.type === 'stroke-delete') {
      setWhiteboardStrokes((prev) => prev.filter((s) => s.id !== event.strokeId));
    } else if (event.type === 'undo') {
      setWhiteboardStrokes((prev) => {
        const removed = prev.find((s) => s.id === event.strokeId);
        if (removed && !whiteboardRedoRef.current.some((s) => s.id === removed.id)) {
          whiteboardRedoRef.current = [...whiteboardRedoRef.current, removed];
        }
        return prev.filter((s) => s.id !== event.strokeId);
      });
    } else if (event.type === 'redo') {
      const restored =
        (event as { stroke?: WhiteboardStrokePayload }).stroke ||
        whiteboardRedoRef.current.find((s) => s.id === event.strokeId);
      if (restored) {
        whiteboardRedoRef.current = whiteboardRedoRef.current.filter(
          (s) => s.id !== event.strokeId
        );
        setWhiteboardStrokes((prev) =>
          prev.some((s) => s.id === restored.id) ? prev : [...prev, restored]
        );
      }
    } else if (event.type === 'clear') {
      setWhiteboardStrokes([]);
      setWhiteboardObjects([]);
      whiteboardRedoRef.current = [];
    } else if (event.type === 'object-upsert') {
      setWhiteboardObjects((prev) => {
        const idx = prev.findIndex((o) => o.id === event.object.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = event.object;
          return next;
        }
        return [...prev, event.object];
      });
    } else if (event.type === 'object-delete') {
      setWhiteboardObjects((prev) => prev.filter((o) => o.id !== event.objectId));
    }
  }, []);
  const [floatingReactions, setFloatingReactions] = useState<
    Array<{ id: string; emoji: string; senderName: string }>
  >([]);

  const controllerRef = useRef<LiveRoomController | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const nativeScreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isNativeAndroidSharingRef = useRef<boolean>(false);
  const canvasStreamRef = useRef<MediaStream | null>(null);
  const pendingCanvasStreamRef = useRef<boolean>(false);
  const isFlippingCameraRef = useRef<boolean>(false);
  const remoteAudioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const stopAndSaveSessionRecordingRef = useRef<() => Promise<void>>(async () => {});
  const startTimeMsRef = useRef<number>(Date.now());
  const historyIdRef = useRef<string | null>(null);
  const sidePanelRef = useRef<'none' | 'chat' | 'participants'>(sidePanel);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const rootContainerRef = useRef<HTMLDivElement>(null);
  const wasNativeFullscreenRef = useRef<boolean>(false);
  const prevSharerIdRef = useRef<string | null>(null);
  const isSharingScreenRef = useRef<boolean>(false);
  const stopScreenSharingRef = useRef<() => Promise<void>>(async () => {});
  const isLeavingRef = useRef<boolean>(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    isSharingScreenRef.current = isSharingScreen;
  }, [isSharingScreen]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const handleRegisterAudioEl = useCallback(
    (peerId: string, el: HTMLAudioElement | null) => {
      if (el) {
        remoteAudioElsRef.current.set(peerId, el);
      } else {
        remoteAudioElsRef.current.delete(peerId);
      }
    },
    []
  );

  const handleAudioBlocked = useCallback(() => {
    setAudioBlocked(true);
  }, []);

  const handleUnblockAudio = useCallback(() => {
    setAudioBlocked(false);
    remoteAudioElsRef.current.forEach((el) => {
      el.play().catch((err: unknown) => {
        if (err && typeof err === 'object' && (err as { name?: string }).name === 'NotAllowedError') {
          setAudioBlocked(true);
        }
      });
    });
  }, []);

  // Keep screen awake during live class (Web Wake Lock API + Android native bridge)
  useEffect(() => {
    let active = true;
    let wakeLockSentinel: { release: () => Promise<void> } | null = null;
    const nav =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & {
            wakeLock?: {
              request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
            };
          })
        : null;
    const androidBridge =
      typeof window !== 'undefined'
        ? (
            window as unknown as {
              TeachMeDownload?: { setKeepScreenOn?: (keep: boolean) => void };
            }
          ).TeachMeDownload
        : undefined;

    const requestWakeLock = async () => {
      if (!active || !nav?.wakeLock?.request) return;
      try {
        wakeLockSentinel = await nav.wakeLock.request('screen');
        if (!active && wakeLockSentinel) {
          wakeLockSentinel.release().catch(() => {});
          wakeLockSentinel = null;
        }
      } catch (_) {
        // Wake lock unsupported or denied in current context
      }
    };

    try {
      androidBridge?.setKeepScreenOn?.(true);
    } catch (_) {}
    void requestWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (wakeLockSentinel) {
        wakeLockSentinel.release().catch(() => {});
        wakeLockSentinel = null;
      }
      try {
        androidBridge?.setKeepScreenOn?.(false);
      } catch (_) {}
    };
  }, []);

  // Cleanly stop/release active session recorder if component unmounts unexpectedly
  useEffect(() => {
    return () => {
      const activeRec = sessionRecorderRef.current;
      if (activeRec) {
        sessionRecorderRef.current = null;
        activeRec.stop().catch(() => {});
      }
    };
  }, []);

  // Close leave confirmation modal on Escape key
  useEffect(() => {
    if (!showLeaveConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setShowLeaveConfirm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLeaveConfirm]);

  const stopAllMediaTracks = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((tr) => tr.stop());
      screenStreamRef.current = null;
    }
    if (canvasStreamRef.current) {
      canvasStreamRef.current.getTracks().forEach((tr) => tr.stop());
      canvasStreamRef.current = null;
    }
  }, []);

  const replaceOutgoingVideoTrack = useCallback(
    async (track: MediaStreamTrack | null, isScreenShare = false) => {
      const fn = controllerRef.current?.replaceOutgoingVideoTrack as
        | ((t: MediaStreamTrack | null, isScreen?: boolean) => Promise<void>)
        | undefined;
      if (fn) {
        await fn.call(controllerRef.current, track, isScreenShare);
      }
    },
    []
  );

  const enterStageFullscreen = useCallback((targetUserId: string) => {
    setPinnedUserId(targetUserId);
    setIsStageFullscreen(true);
    const el = rootContainerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    try {
      if (el?.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      } else if (el?.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      }
    } catch (_) {
      // Graceful fallback to CSS fixed inset-0 fullscreen (Android WebView / iOS)
    }
  }, []);

  const exitStageFullscreen = useCallback(() => {
    setIsStageFullscreen(false);
    wasNativeFullscreenRef.current = false;
    try {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      if (doc.fullscreenElement && doc.exitFullscreen) {
        doc.exitFullscreen().catch(() => {});
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        doc.webkitExitFullscreen();
      }
    } catch (_) {}
  }, []);

  // Sync Escape key & native fullscreenchange when exiting Cinema Fullscreen Mode
  useEffect(() => {
    if (!isStageFullscreen) return;

    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    wasNativeFullscreenRef.current = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        exitStageFullscreen();
      }
    };

    const handleFullscreenChange = () => {
      const activeEl = doc.fullscreenElement || doc.webkitFullscreenElement;
      if (activeEl) {
        wasNativeFullscreenRef.current = true;
      } else if (wasNativeFullscreenRef.current) {
        wasNativeFullscreenRef.current = false;
        setIsStageFullscreen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, [isStageFullscreen, exitStageFullscreen]);

  const localCanDraw = isTutor || allowedDrawers.includes(localUserId);

  // Notify student smoothly when their whiteboard drawing access changes in real time
  useEffect(() => {
    if (isTutor) return;
    if (prevStudentCanDrawRef.current !== localCanDraw) {
      prevStudentCanDrawRef.current = localCanDraw;
      setPermissionToast(
        localCanDraw
          ? t(
              'The teacher allowed you to draw on the whiteboard.',
              'سمح لك الأستاذ بالرسم على السبورة.',
              'Le professeur vous a autorisé à dessiner.'
            )
          : t(
              'Whiteboard drawing access was revoked (view-only).',
              'تم إلغاء صلاحية الرسم على السبورة (للعرض فقط).',
              'L\'accès au dessin a été retiré (lecture seule).'
            )
      );
      const timer = window.setTimeout(() => setPermissionToast(null), 3500);
      return () => window.clearTimeout(timer);
    }
  }, [localCanDraw, isTutor, language]);

  useEffect(() => {
    sidePanelRef.current = sidePanel;
    if (sidePanel === 'chat') {
      setUnreadCount(0);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  }, [sidePanel]);

  // Call duration timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startTimeMsRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  // Acquire camera + microphone with fast mobile constraints, 25s timeout & 5-step fallback
  const acquireMediaStream = useCallback(
    async (preferredFacing: 'user' | 'environment'): Promise<MediaStream | null> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setMediaNotice(
          t(
            'Camera/Microphone API unavailable in this browser context.',
            'واجهة الكاميرا والميكروفون غير متاحة في هذا المتصفح.'
          )
        );
        return null;
      }

      // Attempt 1: Fast mobile-friendly audio + video constraints
      try {
        const stream = await withMediaTimeout(
          navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true
            },
            video: {
              facingMode: preferredFacing,
              width: { ideal: 640, max: 1280 },
              height: { ideal: 480, max: 720 },
              frameRate: { ideal: 24, max: 30 }
            }
          }),
          25000
        );
        setMediaNotice(null);
        return stream;
      } catch (err1) {
        if (isPermissionDeniedError(err1)) {
          setMediaNotice(
            t(
              'Camera & microphone permission denied. Tap the mic or camera icon after granting permission in device settings.',
              'تم رفض صلاحية الكاميرا والميكروفون. فعّل الصلاحية من إعدادات الجهاز ثم اضغط على زر الميكروفون أو الكاميرا.'
            )
          );
          return null;
        }
        // Attempt 2: Generic constraints fallback (handles OverconstrainedError)
        try {
          const fallbackStream = await withMediaTimeout(
            navigator.mediaDevices.getUserMedia({ audio: true, video: true }),
            25000
          );
          setMediaNotice(null);
          return fallbackStream;
        } catch (err2) {
          if (isPermissionDeniedError(err2)) {
            setMediaNotice(
              t(
                'Camera & microphone permission denied. Grant permission in settings to speak.',
                'تم رفض صلاحية الكاميرا والميكروفون. يرجى منح الصلاحية من إعدادات الجهاز للتحدث.'
              )
            );
            return null;
          }
          // Attempt 3: Audio-only fallback (camera busy/denied)
          try {
            const audioOnlyStream = await withMediaTimeout(
              navigator.mediaDevices.getUserMedia({
                audio: {
                  echoCancellation: true,
                  noiseSuppression: true
                },
                video: false
              }),
              25000
            );
            setMediaNotice(
              t(
                'Joined with microphone only (camera unavailable).',
                'تم الانضمام بالميكروفون فقط (الكاميرا غير متاحة).'
              )
            );
            return audioOnlyStream;
          } catch (_err3) {
            // Attempt 4: Video-only fallback (microphone busy/denied)
            try {
              const videoOnlyStream = await withMediaTimeout(
                navigator.mediaDevices.getUserMedia({ audio: false, video: true }),
                25000
              );
              setMediaNotice(
                t(
                  'Joined with camera only (microphone unavailable).',
                  'تم الانضمام بالكاميرا فقط (الميكروفون غير متاح).'
                )
              );
              return videoOnlyStream;
            } catch (_err4) {
              // Attempt 5: View/listen-only mode
              setMediaNotice(
                t(
                  'Joined in view/listen mode. Grant Camera & Mic permissions to speak.',
                  'تم الدخول بوضع المشاهدة والاستماع. يرجى منح صلاحية الكاميرا والميكروفون للتحدث.'
                )
              );
              return null;
            }
          }
        }
      }
    },
    [language]
  );

  // Initialize room session & WebRTC signaling
  useEffect(() => {
    let mounted = true;
    startTimeMsRef.current = Date.now();
    try {
      getAndroidLiveBridge()?.setLiveAudioMode?.(true, true);
    } catch (_) {}

    if (userId) {
      logMeetingStart(roomId, userId, isTutor ? 'tutor' : 'student')
        .then((id) => {
          historyIdRef.current = id;
        })
        .catch(() => {});
    }

    const controller = new LiveRoomController(
      roomId,
      {
        userId: localUserId,
        displayName: userName || (isTutor ? 'Tutor' : 'Student'),
        avatarUrl: userAvatar,
        role: isTutor ? 'host' : 'student',
        canDraw: isTutor,
        isMuted: false,
        isCameraOff: false,
        isHandRaised: false,
        isSharingScreen: false
      },
      {
        onParticipantsChanged: (list) => {
          if (!mounted) return;
          setParticipants(list);
        },
        onDrawingPermissionsChanged: (allowedIds) => {
          if (!mounted) return;
          setAllowedDrawers(allowedIds);
        },
        onRemoteStreamChanged: (peerId, stream) => {
          if (!mounted) return;
          setRemoteStreams((prev) => {
            const next = { ...prev };
            if (stream) {
              next[peerId] = stream;
            } else {
              delete next[peerId];
            }
            return next;
          });
        },
        onChatMessage: (msg) => {
          if (!mounted) return;
          setMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev;
            const capped = prev.length >= 250 ? prev.slice(-249) : prev;
            return [...capped, msg];
          });
          if (sidePanelRef.current !== 'chat' && msg.senderId !== localUserId) {
            setUnreadCount((c) => c + 1);
          }
          setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
        },
        onWhiteboardSync: (event) => {
          if (!mounted) return;
          applyWhiteboardEventToState(event);
          whiteboardListenersRef.current.forEach((fn) => {
            try {
              fn(event);
            } catch (_) {}
          });
        },
        onActiveModeChanged: (mode) => {
          if (!mounted) return;
          if (mode === 'whiteboard') {
            setActiveTab('zoom-tool');
          } else {
            setActiveTab('video');
          }
        },
        onHostCommand: (cmd) => {
          if (!mounted) return;
          // Teacher commands apply to students only (host can never be kicked or locked out by a broadcast)
          if (isTutor) return;

          if (cmd.type === 'end-room') {
            if (isLeavingRef.current) return;
            isLeavingRef.current = true;
            setShowLeaveConfirm(false);
            exitStageFullscreen();
            showToast(
              t(
                'Session ended by tutor.',
                'انتهت الحصة من طرف الأستاذ.',
                'La séance a été terminée par le professeur.'
              )
            );
            window.setTimeout(async () => {
              try {
                if (sessionRecorderRef.current) {
                  await stopAndSaveSessionRecordingRef.current();
                }
                if (historyIdRef.current) {
                  await logMeetingEnd(historyIdRef.current, startTimeMsRef.current);
                }
                await controllerRef.current?.disconnect();
              } finally {
                stopAllMediaTracks();
                onCloseRef.current();
              }
            }, 900);
            return;
          }

          if (
            cmd.type === 'mute-all' ||
            (cmd.type === 'mute-user' && cmd.targetUserId === localUserId) ||
            cmd.type === 'lock-mic-all' ||
            (cmd.type === 'lock-mic-user' && cmd.targetUserId === localUserId)
          ) {
            if (localStreamRef.current) {
              localStreamRef.current.getAudioTracks().forEach((tr) => {
                tr.enabled = false;
              });
            }
            setIsMuted(true);
            controller.updateLocalState({ isMuted: true });
            if (cmd.type === 'lock-mic-all' || cmd.type === 'lock-mic-user') {
              isMicLockedByHostRef.current = true;
              setIsMicLockedByHost(true);
              showToast(t('Teacher locked your microphone.', 'أقفل الأستاذ الميكروفون مؤقتاً.', 'Le professeur a verrouillé votre micro.'));
            } else {
              showToast(t('Teacher muted your microphone.', 'قام الأستاذ بكتم الميكروفون.', 'Le professeur a coupé votre micro.'));
            }
          } else if (
            cmd.type === 'unlock-mic-all' ||
            (cmd.type === 'unlock-mic-user' && cmd.targetUserId === localUserId)
          ) {
            isMicLockedByHostRef.current = false;
            setIsMicLockedByHost(false);
            showToast(t('Teacher unlocked your microphone.', 'سمح الأستاذ بفتح الميكروفون.', 'Micro déverrouillé par le professeur.'));
          } else if (
            cmd.type === 'camera-off-all' ||
            (cmd.type === 'camera-off-user' && cmd.targetUserId === localUserId) ||
            cmd.type === 'lock-camera-all' ||
            (cmd.type === 'lock-camera-user' && cmd.targetUserId === localUserId)
          ) {
            if (localStreamRef.current) {
              localStreamRef.current.getVideoTracks().forEach((tr) => {
                tr.enabled = false;
              });
            }
            setIsCameraOff(true);
            controller.updateLocalState({ isCameraOff: true });
            if (cmd.type === 'lock-camera-all' || cmd.type === 'lock-camera-user') {
              isCameraLockedByHostRef.current = true;
              setIsCameraLockedByHost(true);
              showToast(t('Teacher disabled and locked your camera.', 'أقفل الأستاذ الكاميرا مؤقتاً.', 'Le professeur a verrouillé votre caméra.'));
            } else {
              showToast(t('Teacher turned off your camera.', 'أغلق الأستاذ الكاميرا.', 'Le professeur a désactivé votre caméra.'));
            }
          } else if (
            cmd.type === 'unlock-camera-all' ||
            (cmd.type === 'unlock-camera-user' && cmd.targetUserId === localUserId)
          ) {
            isCameraLockedByHostRef.current = false;
            setIsCameraLockedByHost(false);
            showToast(t('Teacher unlocked your camera.', 'سمح الأستاذ بفتح الكاميرا.', 'Caméra déverrouillée par le professeur.'));
          } else if (cmd.type === 'allow-screenshare-user' && cmd.targetUserId === localUserId) {
            setCanShareScreen(true);
            showToast(
              t(
                'Teacher enabled screen sharing for you.',
                'منحك الأستاذ صلاحية مشاركة الشاشة.',
                "Le professeur vous a autorisé à partager l'écran."
              )
            );
          } else if (
            cmd.type === 'revoke-screenshare-all' ||
            (cmd.type === 'revoke-screenshare-user' && cmd.targetUserId === localUserId)
          ) {
            setCanShareScreen(false);
            if (isSharingScreenRef.current || screenStreamRef.current) {
              stopScreenSharingRef.current();
            }
            showToast(
              t(
                'Screen sharing permission revoked by teacher.',
                'تم سحب صلاحية مشاركة الشاشة من طرف الأستاذ.',
                "Autorisation de partage d'écran retirée."
              )
            );
          } else if (cmd.type === 'lower-hand' && cmd.targetUserId === localUserId) {
            setIsHandRaised(false);
            controller.updateLocalState({ isHandRaised: false });
          }
        },
        onReaction: (rx) => {
          if (!mounted) return;
          setFloatingReactions((prev) => [...prev, rx]);
          setTimeout(() => {
            setFloatingReactions((prev) => prev.filter((item) => item.id !== rx.id));
          }, 3200);
        },
        onConnectionStateChanged: (st) => {
          if (!mounted) return;
          setConnectionState(st);
        }
      }
    );

    controllerRef.current = controller;

    // Instant session entry: connect Realtime, chat, whiteboard & signaling immediately without waiting for camera hardware
    controller.connect(null);

    // Acquire local camera/mic in parallel and attach tracks as soon as hardware is ready
    acquireMediaStream('user').then((stream) => {
      if (!mounted || isLeavingRef.current) {
        stream?.getTracks().forEach((tr) => tr.stop());
        return;
      }
      if (isMicLockedByHostRef.current) {
        stream?.getAudioTracks().forEach((tr) => {
          tr.enabled = false;
        });
      }
      if (isCameraLockedByHostRef.current) {
        stream?.getVideoTracks().forEach((tr) => {
          tr.enabled = false;
        });
      }
      // If user already acquired a live stream manually (via toggleMute/toggleCamera), don't clobber it
      if (localStreamRef.current && localStreamRef.current.getTracks().some((tr) => tr.readyState === 'live')) {
        stream?.getTracks().forEach((tr) => tr.stop());
        return;
      }
      localStreamRef.current = stream;
      setLocalStream(stream);
      const hasAudio =
        !isMicLockedByHostRef.current &&
        Boolean(stream?.getAudioTracks().some((tr) => tr.readyState === 'live'));
      const hasVideo =
        !isCameraLockedByHostRef.current &&
        Boolean(stream?.getVideoTracks().some((tr) => tr.readyState === 'live'));
      setIsMuted(!hasAudio);
      setIsCameraOff(!hasVideo);
      (controller as any).setLocalStream?.(stream);
      controller.updateLocalState({ isMuted: !hasAudio, isCameraOff: !hasVideo });
    });

    return () => {
      mounted = false;
      try {
        if (isNativeAndroidSharingRef.current) {
          isNativeAndroidSharingRef.current = false;
          getAndroidLiveBridge()?.stopNativeScreenShare?.();
        }
        const win = window as unknown as Record<string, unknown>;
        delete win.__tmOnNativeScreenFrame;
        delete win.__tmOnNativeScreenState;
        if (nativeScreenCanvasRef.current) {
          nativeScreenCanvasRef.current.width = 0;
          nativeScreenCanvasRef.current.height = 0;
          nativeScreenCanvasRef.current = null;
        }
        getAndroidLiveBridge()?.setLiveAudioMode?.(false, false);
      } catch (_) {}
      controller.disconnect();
      stopAllMediaTracks();
    };
  }, [roomId, localUserId]);

  const toggleMute = async () => {
    if (!isTutor && isMicLockedByHost && isMuted) {
      showToast(t('Microphone is locked by the teacher.', 'الميكروفون مقفل من طرف الأستاذ.', 'Micro verrouillé par le professeur.'));
      return;
    }
    const nextMuted = !isMuted;
    if (nextMuted) {
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((track) => {
          track.enabled = false;
        });
      }
      setIsMuted(true);
      controllerRef.current?.updateLocalState({ isMuted: true });
      return;
    }

    // Unmuting: reuse existing live audio track if present, otherwise actively request microphone
    const hasLiveAudio = Boolean(
      localStreamRef.current?.getAudioTracks().some((tr) => tr.readyState === 'live')
    );
    if (hasLiveAudio && localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        if (track.readyState === 'live') track.enabled = true;
      });
      setIsMuted(false);
      controllerRef.current?.updateLocalState({ isMuted: false });
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      showToast(
        t(
          'Microphone unavailable in this browser.',
          'الميكروفون غير متاح في هذا المتصفح.',
          'Microphone indisponible dans ce navigateur.'
        )
      );
      setIsMuted(true);
      return;
    }

    try {
      let micStream: MediaStream;
      try {
        micStream = await withMediaTimeout(
          navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true
            }
          }),
          25000
        );
      } catch (errConstraints) {
        if (isPermissionDeniedError(errConstraints)) throw errConstraints;
        micStream = await withMediaTimeout(
          navigator.mediaDevices.getUserMedia({ audio: true }),
          25000
        );
      }
      if (isLeavingRef.current) {
        micStream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      const newAudioTrack = micStream.getAudioTracks().find((tr) => tr.readyState === 'live');
      if (!newAudioTrack) {
        micStream.getTracks().forEach((tr) => tr.stop());
        throw new Error('No live audio track');
      }
      const existingVideoTracks = localStreamRef.current
        ? localStreamRef.current.getVideoTracks().filter((tr) => tr.readyState === 'live')
        : [];
      localStreamRef.current?.getAudioTracks().forEach((tr) => tr.stop());
      const freshStream = new MediaStream([...existingVideoTracks, newAudioTrack]);
      localStreamRef.current = freshStream;
      setLocalStream(freshStream);
      await (controllerRef.current as any)?.replaceOutgoingAudioTrack?.(newAudioTrack);
      setIsMuted(false);
      setMediaNotice(null);
      controllerRef.current?.updateLocalState({ isMuted: false });
    } catch (_) {
      showToast(
        t(
          'Could not access microphone. Please check permissions.',
          'تعذر تشغيل الميكروفون. يرجى التحقق من الصلاحيات.',
          "Impossible d'accéder au microphone. Vérifiez les autorisations."
        )
      );
      setIsMuted(true);
      controllerRef.current?.updateLocalState({ isMuted: true });
    }
  };

  const toggleCamera = async () => {
    if (!isTutor && isCameraLockedByHost && isCameraOff) {
      showToast(t('Camera is locked by the teacher.', 'الكاميرا مقفلة من طرف الأستاذ.', 'Caméra verrouillée par le professeur.'));
      return;
    }
    const nextCamOff = !isCameraOff;
    if (nextCamOff) {
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((track) => {
          track.enabled = false;
        });
      }
      setIsCameraOff(true);
      controllerRef.current?.updateLocalState({ isCameraOff: true });
      return;
    }

    // Turning camera ON: reuse existing live video track if present, otherwise actively request camera
    const hasLiveVideo = Boolean(
      localStreamRef.current?.getVideoTracks().some((tr) => tr.readyState === 'live')
    );
    if (hasLiveVideo && localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((track) => {
        if (track.readyState === 'live') track.enabled = true;
      });
      setIsCameraOff(false);
      controllerRef.current?.updateLocalState({ isCameraOff: false });
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      showToast(
        t(
          'Camera unavailable in this browser.',
          'الكاميرا غير متاحة في هذا المتصفح.',
          'Caméra indisponible dans ce navigateur.'
        )
      );
      setIsCameraOff(true);
      return;
    }

    try {
      let camStream: MediaStream;
      try {
        camStream = await withMediaTimeout(
          navigator.mediaDevices.getUserMedia({
            video: {
              facingMode,
              width: { ideal: 640, max: 1280 },
              height: { ideal: 480, max: 720 }
            }
          }),
          25000
        );
      } catch (_errConstraints) {
        camStream = await withMediaTimeout(
          navigator.mediaDevices.getUserMedia({ video: true }),
          25000
        );
      }
      if (isLeavingRef.current) {
        camStream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      const newVideoTrack = camStream.getVideoTracks().find((tr) => tr.readyState === 'live');
      if (!newVideoTrack) {
        camStream.getTracks().forEach((tr) => tr.stop());
        throw new Error('No live video track');
      }
      const existingAudioTracks = localStreamRef.current
        ? localStreamRef.current.getAudioTracks().filter((tr) => tr.readyState === 'live')
        : [];
      localStreamRef.current?.getVideoTracks().forEach((tr) => tr.stop());
      const freshStream = new MediaStream([...existingAudioTracks, newVideoTrack]);
      localStreamRef.current = freshStream;
      setLocalStream(freshStream);
      await replaceOutgoingVideoTrack(newVideoTrack, false);
      setIsCameraOff(false);
      setMediaNotice(null);
      controllerRef.current?.updateLocalState({ isCameraOff: false });
    } catch (_) {
      showToast(
        t(
          'Could not access camera. Please check camera permissions.',
          'تعذر تشغيل الكاميرا. يرجى التحقق من صلاحيات الكاميرا.',
          "Impossible d'accéder à la caméra. Vérifiez les autorisations."
        )
      );
      setIsCameraOff(true);
      controllerRef.current?.updateLocalState({ isCameraOff: true });
    }
  };

  const flipCamera = async () => {
    if (!isTutor && isCameraLockedByHost) {
      showToast(t('Camera is locked by the teacher.', 'الكاميرا مقفلة من طرف الأستاذ.', 'Caméra verrouillée par le professeur.'));
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    if (isFlippingCameraRef.current) return;
    isFlippingCameraRef.current = true;

    // Stop screen share first if active so camera track cleanly becomes the outgoing video
    if (isSharingScreenRef.current || screenStreamRef.current) {
      await stopScreenSharingRef.current();
    }

    const prevFacing = facingMode;
    const nextFacing = prevFacing === 'user' ? 'environment' : 'user';
    const audioTracks = localStreamRef.current
      ? localStreamRef.current.getAudioTracks().filter((tr) => tr.readyState === 'live')
      : [];
    const currentDeviceId = localStreamRef.current?.getVideoTracks()[0]?.getSettings?.()?.deviceId;

    // Android Camera2 HAL requires detaching and stopping the active lens + brief settle delay before opening the opposite lens
    await replaceOutgoingVideoTrack(null, false).catch(() => {});
    localStreamRef.current?.getVideoTracks().forEach((tr) => tr.stop());
    await new Promise((resolve) => window.setTimeout(resolve, 200));

    try {
      let newStream: MediaStream | null = null;
      const tryAcquire = async (videoConstraint: MediaTrackConstraints | boolean): Promise<MediaStream | null> => {
        try {
          return await withMediaTimeout(
            navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: false }),
            20000
          );
        } catch (err) {
          if (isPermissionDeniedError(err)) throw err;
          return null;
        }
      };

      // Tier 1: Exact facingMode with mobile-friendly dimensions, then bare exact facingMode
      newStream =
        (await tryAcquire({
          facingMode: { exact: nextFacing },
          width: { ideal: 640, max: 1280 },
          height: { ideal: 480, max: 720 }
        })) || (await tryAcquire({ facingMode: { exact: nextFacing } }));

      // Tier 2: Enumerate videoinput devices and pick matching rear/front label or alternate deviceId
      if (!newStream && navigator.mediaDevices.enumerateDevices) {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = devices.filter((d) => d.kind === 'videoinput' && d.deviceId);
          const rearPattern = /back|rear|environment|world|خلفي/i;
          const frontPattern = /front|user|selfie|face|أمامي/i;
          const targetPattern = nextFacing === 'environment' ? rearPattern : frontPattern;
          const candidate =
            videoInputs.find((d) => d.deviceId !== currentDeviceId && targetPattern.test(d.label || '')) ||
            videoInputs.find((d) => d.deviceId !== currentDeviceId);
          if (candidate) {
            newStream =
              (await tryAcquire({
                deviceId: { exact: candidate.deviceId },
                width: { ideal: 640, max: 1280 },
                height: { ideal: 480, max: 720 }
              })) || (await tryAcquire({ deviceId: { exact: candidate.deviceId } }));
          }
        } catch (_) {}
      }

      // Tier 3: Non-exact facingMode hint fallback
      if (!newStream) {
        newStream = await tryAcquire({ facingMode: nextFacing });
      }

      if (!newStream) {
        throw new Error('No camera stream returned');
      }

      if (isLeavingRef.current) {
        newStream.getTracks().forEach((tr) => tr.stop());
        return;
      }

      const newVideoTrack = newStream.getVideoTracks().find((tr) => tr.readyState === 'live');
      if (!newVideoTrack) {
        newStream.getTracks().forEach((tr) => tr.stop());
        throw new Error('No live video track');
      }
      // Always create a fresh MediaStream reference so VideoStreamTile re-binds srcObject on Android WebView/Safari
      const freshStream = new MediaStream([...audioTracks, newVideoTrack]);
      localStreamRef.current = freshStream;
      setLocalStream(freshStream);
      setFacingMode(nextFacing);
      setIsCameraOff(false);
      await replaceOutgoingVideoTrack(newVideoTrack, false);
      controllerRef.current?.updateLocalState({ isCameraOff: false });
    } catch (_) {
      // Switching failed: re-acquire previous camera lens and notify user
      try {
        let restoredStream: MediaStream;
        try {
          restoredStream = await withMediaTimeout(
            navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: prevFacing,
                width: { ideal: 640, max: 1280 },
                height: { ideal: 480, max: 720 }
              },
              audio: false
            }),
            25000
          );
        } catch (_prevConstraintsErr) {
          restoredStream = await withMediaTimeout(
            navigator.mediaDevices.getUserMedia({ video: true, audio: false }),
            25000
          );
        }
        const restoredTrack = restoredStream.getVideoTracks().find((tr) => tr.readyState === 'live');
        if (restoredTrack) {
          const restoredMediaStream = new MediaStream([...audioTracks, restoredTrack]);
          localStreamRef.current = restoredMediaStream;
          setLocalStream(restoredMediaStream);
          setIsCameraOff(false);
          await replaceOutgoingVideoTrack(restoredTrack, false);
          controllerRef.current?.updateLocalState({ isCameraOff: false });
        } else {
          restoredStream.getTracks().forEach((tr) => tr.stop());
          throw new Error('Could not restore camera');
        }
      } catch (_restoreErr) {
        const audioOnlyStream = audioTracks.length > 0 ? new MediaStream(audioTracks) : null;
        localStreamRef.current = audioOnlyStream;
        setLocalStream(audioOnlyStream);
        setIsCameraOff(true);
        await replaceOutgoingVideoTrack(null, false);
        controllerRef.current?.updateLocalState({ isCameraOff: true });
      }
      showToast(
        t(
          'Could not switch camera on this device.',
          'تعذر تبديل الكاميرا على هذا الجهاز.',
          'Impossible de changer de caméra sur cet appareil.'
        )
      );
    } finally {
      isFlippingCameraRef.current = false;
    }
  };

  const stopScreenSharing = useCallback(async () => {
    pendingCanvasStreamRef.current = false;
    if (isNativeAndroidSharingRef.current) {
      isNativeAndroidSharingRef.current = false;
      try {
        getAndroidLiveBridge()?.stopNativeScreenShare?.();
      } catch (_) {}
    }
    const win = window as unknown as Record<string, unknown>;
    delete win.__tmOnNativeScreenFrame;
    delete win.__tmOnNativeScreenState;
    if (nativeScreenCanvasRef.current) {
      nativeScreenCanvasRef.current.width = 0;
      nativeScreenCanvasRef.current.height = 0;
      nativeScreenCanvasRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((tr) => tr.stop());
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    setIsSharingScreen(false);
    setIsStreamingCanvas(false);
    await replaceOutgoingVideoTrack(null, false);
    controllerRef.current?.updateLocalState({ isSharingScreen: false });
  }, [replaceOutgoingVideoTrack]);

  useEffect(() => {
    stopScreenSharingRef.current = stopScreenSharing;
  }, [stopScreenSharing]);

  const startCanvasBoardStream = useCallback(async () => {
    setActiveTab('zoom-tool');
    if (isTutor) {
      controllerRef.current?.broadcastActiveMode('whiteboard');
    }

    const cStream = canvasStreamRef.current;
    const videoTrack = cStream?.getVideoTracks().find((tr) => tr.readyState === 'live') || null;
    if (!videoTrack) {
      pendingCanvasStreamRef.current = true;
      return;
    }
    pendingCanvasStreamRef.current = false;
    if ('contentHint' in videoTrack) {
      videoTrack.contentHint = 'detail';
    }
    setIsSharingScreen(true);
    setIsStreamingCanvas(true);
    await replaceOutgoingVideoTrack(videoTrack, true);
    controllerRef.current?.updateLocalState({ isSharingScreen: true });
  }, [isTutor, replaceOutgoingVideoTrack]);

  const startNativeAndroidScreenShare = useCallback(() => {
    const bridge = getAndroidLiveBridge();
    if (!bridge?.startNativeScreenShare) return false;

    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1280;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return false;
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    nativeScreenCanvasRef.current = canvas;
    isNativeAndroidSharingRef.current = true;

    let decodingFrame = false;
    const win = window as unknown as {
      __tmOnNativeScreenFrame?: (dataUrl: string, w: number, h: number) => void;
      __tmOnNativeScreenState?: (state: string) => void;
    };

    win.__tmOnNativeScreenFrame = (dataUrl: string, w: number, h: number) => {
      if (!isNativeAndroidSharingRef.current || decodingFrame || !nativeScreenCanvasRef.current) return;
      decodingFrame = true;
      const img = new Image();
      img.onload = () => {
        decodingFrame = false;
        const c = nativeScreenCanvasRef.current;
        if (!c || !isNativeAndroidSharingRef.current) return;
        const targetW = w > 0 ? w : img.naturalWidth || 720;
        const targetH = h > 0 ? h : img.naturalHeight || 1280;
        if (c.width !== targetW || c.height !== targetH) {
          c.width = targetW;
          c.height = targetH;
        }
        const drawCtx = c.getContext('2d', { alpha: false });
        drawCtx?.drawImage(img, 0, 0, targetW, targetH);
      };
      img.onerror = () => {
        decodingFrame = false;
      };
      img.src = dataUrl;
    };

    win.__tmOnNativeScreenState = (state: string) => {
      if (state === 'started') {
        const c = nativeScreenCanvasRef.current;
        if (!c || typeof c.captureStream !== 'function') {
          void stopScreenSharingRef.current();
          return;
        }
        const captured = c.captureStream(12);
        const track = captured.getVideoTracks()[0];
        if (!track) {
          captured.getTracks().forEach((tr) => tr.stop());
          void stopScreenSharingRef.current();
          return;
        }
        if ('contentHint' in track) {
          track.contentHint = 'detail';
        }
        screenStreamRef.current = captured;
        setScreenStream(captured);
        setIsSharingScreen(true);
        track.onended = () => {
          void stopScreenSharingRef.current();
        };
        void replaceOutgoingVideoTrack(track, true);
        controllerRef.current?.updateLocalState({ isSharingScreen: true });
        if (isTutor) {
          controllerRef.current?.broadcastActiveMode('screenshare');
        }
      } else if (state === 'stopped') {
        if (isNativeAndroidSharingRef.current || isSharingScreenRef.current) {
          void stopScreenSharingRef.current();
        }
      } else if (state === 'denied') {
        isNativeAndroidSharingRef.current = false;
        void stopScreenSharingRef.current();
        showToast(
          t(
            'Screen sharing permission was denied.',
            'تم رفض إذن مشاركة الشاشة.',
            "Autorisation de partage d'écran refusée."
          )
        );
      } else if (state === 'error') {
        isNativeAndroidSharingRef.current = false;
        void stopScreenSharingRef.current();
        showToast(
          t(
            'Could not start screen sharing on this device.',
            'تعذر بدء مشاركة الشاشة على هذا الجهاز.',
            "Impossible de démarrer le partage d'écran."
          )
        );
      }
    };

    try {
      bridge.startNativeScreenShare();
      return true;
    } catch (_) {
      isNativeAndroidSharingRef.current = false;
      void stopScreenSharingRef.current();
      return false;
    }
  }, [isTutor, replaceOutgoingVideoTrack, showToast, t]);

  const toggleScreenShare = async () => {
    if (isSharingScreen) {
      await stopScreenSharing();
      return;
    }

    if (!isTutor && !canShareScreen) {
      showToast(
        t(
          'Screen sharing requires teacher permission.',
          'مشاركة الشاشة تتطلب إذن الأستاذ أولاً.',
          "Le partage d'écran nécessite l'autorisation du professeur."
        )
      );
      return;
    }

    // 1. Native Android MediaProjection screen sharing (Teacher/Mobile APK)
    const bridge = getAndroidLiveBridge();
    if (bridge?.isNativeScreenShareSupported?.()) {
      startNativeAndroidScreenShare();
      return;
    }

    // 2. Standard Web getDisplayMedia screen sharing
    if (isNativeDisplayMediaSupported()) {
      try {
        let displayStream: MediaStream;
        try {
          displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              width: { ideal: 1920, max: 1920 },
              height: { ideal: 1080, max: 1080 },
              frameRate: { ideal: 15, max: 20 }
            },
            audio: false
          });
        } catch (errConstraints: any) {
          if (errConstraints?.name === 'NotAllowedError' || errConstraints?.name === 'AbortError') {
            return;
          }
          displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: false
          });
        }
        const screenTrack = displayStream.getVideoTracks()[0];
        if (!screenTrack) {
          displayStream.getTracks().forEach((tr) => tr.stop());
          throw new Error('No screen track');
        }
        if ('contentHint' in screenTrack) {
          screenTrack.contentHint = 'detail';
        }
        screenStreamRef.current = displayStream;
        setScreenStream(displayStream);
        setIsSharingScreen(true);
        screenTrack.onended = () => {
          void stopScreenSharingRef.current();
        };
        await replaceOutgoingVideoTrack(screenTrack, true);
        controllerRef.current?.updateLocalState({ isSharingScreen: true });
        if (isTutor) {
          controllerRef.current?.broadcastActiveMode('screenshare');
        }
        return;
      } catch (err: any) {
        if (err?.name === 'NotAllowedError' || err?.name === 'AbortError') {
          return;
        }
        showToast(
          t(
            'Could not start screen sharing. Please check browser permissions.',
            'تعذر بدء مشاركة الشاشة. يرجى التحقق من صلاحيات المتصفح.',
            "Impossible de démarrer le partage d'écran. Vérifiez les autorisations."
          )
        );
        return;
      }
    }

    // 3. Unsupported browser context (e.g., iOS mobile browser)
    showToast(
      t(
        'Screen sharing is not supported in this browser. Use the Whiteboard tab to present.',
        'مشاركة الشاشة غير مدعومة في هذا المتصفح. يمكنك استخدام السبورة للشرح.',
        "Le partage d'écran n'est pas pris en charge ici. Utilisez le tableau blanc."
      )
    );
  };

  const toggleRaiseHand = () => {
    const nextHand = !isHandRaised;
    setIsHandRaised(nextHand);
    controllerRef.current?.updateLocalState({ isHandRaised: nextHand });
    if (nextHand) {
      controllerRef.current?.sendReaction('hand');
    }
  };

  const handleBroadcastWhiteboardEvent = useCallback(
    (ev: WhiteboardSyncEvent) => {
      applyWhiteboardEventToState(ev);
      return controllerRef.current?.broadcastWhiteboardEvent(ev);
    },
    [applyWhiteboardEventToState]
  );

  const handleCanvasStreamReady = useCallback(
    (cStream: MediaStream | null) => {
      canvasStreamRef.current = cStream;
      if (cStream && pendingCanvasStreamRef.current) {
        pendingCanvasStreamRef.current = false;
        const videoTrack = cStream.getVideoTracks().find((tr) => tr.readyState === 'live') || null;
        if (videoTrack) {
          if ('contentHint' in videoTrack) {
            videoTrack.contentHint = 'detail';
          }
          setIsSharingScreen(true);
          setIsStreamingCanvas(true);
          void replaceOutgoingVideoTrack(videoTrack, true);
          controllerRef.current?.updateLocalState({ isSharingScreen: true });
        }
      }
    },
    [replaceOutgoingVideoTrack]
  );

  const handleToggleStudentDraw = async (studentId: string, currentlyAllowed: boolean) => {
    if (!isTutor || !controllerRef.current) return;
    setTogglingDrawUserId(studentId);
    try {
      const res = await controllerRef.current.setStudentDrawPermission(studentId, !currentlyAllowed);
      if (res?.ok !== false) {
        showToast(
          !currentlyAllowed
            ? t('Whiteboard writing enabled for student.', 'تم منح الطالب صلاحية الكتابة على السبورة.', 'Écriture autorisée sur le tableau.')
            : t('Whiteboard writing revoked.', 'تم سحب صلاحية الكتابة من الطالب.', 'Accès au dessin retiré.')
        );
      } else {
        showToast(t('Could not update whiteboard permission.', 'تعذر تحديث صلاحية السبورة.', 'Impossible de mettre à jour.'));
      }
    } finally {
      setTogglingDrawUserId(null);
    }
  };

  const handleRevokeAllDrawers = async () => {
    if (!isTutor || !controllerRef.current) return;
    const studentDrawers = remoteParticipants
      .filter((p) => p.role !== 'host' && (allowedDrawers.includes(p.userId) || p.canDraw))
      .map((p) => p.userId);
    for (const id of studentDrawers) {
      await controllerRef.current.setStudentDrawPermission(id, false);
    }
    showToast(t('Whiteboard locked to teacher only.', 'تم قصر الكتابة على الأستاذ فقط.', 'Tableau réservé au professeur.'));
  };

  const handleToggleLockAllMics = () => {
    if (!isTutor || !controllerRef.current) return;
    const nextLocked = !allMicsLocked;
    setAllMicsLocked(nextLocked);
    if (nextLocked) {
      setLockedMicUsers(remoteParticipants.filter((p) => p.role !== 'host').map((p) => p.userId));
      controllerRef.current.broadcastHostCommand({ type: 'lock-mic-all' });
      showToast(t('All student microphones muted & locked.', 'تم كتم وإقفال الميكروفون لجميع الطلاب.', 'Tous les micros sont verrouillés.'));
    } else {
      setLockedMicUsers([]);
      controllerRef.current.broadcastHostCommand({ type: 'unlock-mic-all' });
      showToast(t('Student microphones unlocked.', 'تم فتح صلاحية الميكروفون للطلاب.', 'Micros déverrouillés.'));
    }
  };

  const handleToggleLockAllCameras = () => {
    if (!isTutor || !controllerRef.current) return;
    const nextLocked = !allCamerasLocked;
    setAllCamerasLocked(nextLocked);
    if (nextLocked) {
      setLockedCameraUsers(remoteParticipants.filter((p) => p.role !== 'host').map((p) => p.userId));
      controllerRef.current.broadcastHostCommand({ type: 'lock-camera-all' });
      showToast(t('All student cameras disabled & locked.', 'تم إيقاف وإقفال الكاميرا لجميع الطلاب.', 'Toutes les caméras sont verrouillées.'));
    } else {
      setLockedCameraUsers([]);
      controllerRef.current.broadcastHostCommand({ type: 'unlock-camera-all' });
      showToast(t('Student cameras unlocked.', 'تم فتح صلاحية الكاميرا للطلاب.', 'Caméras déverrouillées.'));
    }
  };

  const handleToggleUserMicLock = (targetUserId: string) => {
    if (!isTutor || !controllerRef.current) return;
    const isLocked = lockedMicUsers.includes(targetUserId);
    if (isLocked) {
      setAllMicsLocked(false);
      setLockedMicUsers((prev) => prev.filter((id) => id !== targetUserId));
      controllerRef.current.broadcastHostCommand({ type: 'unlock-mic-user', targetUserId });
    } else {
      setLockedMicUsers((prev) => (prev.includes(targetUserId) ? prev : [...prev, targetUserId]));
      controllerRef.current.broadcastHostCommand({ type: 'lock-mic-user', targetUserId });
    }
  };

  const handleToggleUserCameraLock = (targetUserId: string) => {
    if (!isTutor || !controllerRef.current) return;
    const isLocked = lockedCameraUsers.includes(targetUserId);
    if (isLocked) {
      setAllCamerasLocked(false);
      setLockedCameraUsers((prev) => prev.filter((id) => id !== targetUserId));
      controllerRef.current.broadcastHostCommand({ type: 'unlock-camera-user', targetUserId });
    } else {
      setLockedCameraUsers((prev) => (prev.includes(targetUserId) ? prev : [...prev, targetUserId]));
      controllerRef.current.broadcastHostCommand({ type: 'lock-camera-user', targetUserId });
    }
  };

  const handleToggleUserScreenShare = (targetUserId: string) => {
    if (!isTutor || !controllerRef.current) return;
    const isAllowed = allowedScreenShareUsers.includes(targetUserId);
    if (isAllowed) {
      setAllowedScreenShareUsers((prev) => prev.filter((id) => id !== targetUserId));
      controllerRef.current.broadcastHostCommand({ type: 'revoke-screenshare-user', targetUserId });
      showToast(
        t(
          'Screen sharing revoked for student.',
          'تم سحب صلاحية مشاركة الشاشة من الطالب.',
          "Partage d'écran retiré pour l'étudiant."
        )
      );
    } else {
      setAllowedScreenShareUsers((prev) => (prev.includes(targetUserId) ? prev : [...prev, targetUserId]));
      controllerRef.current.broadcastHostCommand({ type: 'allow-screenshare-user', targetUserId });
      showToast(
        t(
          'Screen sharing enabled for student.',
          'تم منح الطالب صلاحية مشاركة الشاشة.',
          "Partage d'écran autorisé pour l'étudiant."
        )
      );
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || !controllerRef.current) return;
    setChatInput('');
    const sent = await controllerRef.current.sendChatMessage(trimmed, 'text');
    setMessages((prev) => {
      if (prev.some((m) => m.id === sent.id)) return prev;
      const capped = prev.length >= 250 ? prev.slice(-249) : prev;
      return [...capped, sent];
    });
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  const showRecordingToast = useCallback((msg: string) => {
    setRecordingNotice(msg);
    window.setTimeout(() => {
      setRecordingNotice((cur) => (cur === msg ? null : cur));
    }, 4000);
  }, []);

  const stopAndSaveSessionRecording = useCallback(async () => {
    const handle = sessionRecorderRef.current;
    if (!handle) return;
    sessionRecorderRef.current = null;
    setIsRecordingSession(false);
    setIsSavingRecording(true);
    try {
      const output = await handle.stop();
      if (!output) {
        showRecordingToast(
          t('Recording was too short to save.', 'التسجيل قصير جداً للحفظ.', 'Enregistrement trop court.')
        );
        return;
      }
      const res = await saveBlobToDevice(output.blob, output.fileName, output.mimeType);
      if (res.ok) {
        showRecordingToast(
          t(
            'Full session recording saved!',
            'تم حفظ تسجيل الحصة الكامل للمراجعة!',
            'Enregistrement de la séance sauvegardé !'
          )
        );
      } else if (res.method !== 'cancelled') {
        showRecordingToast(
          t(
            'Could not save session recording.',
            'تعذر حفظ تسجيل الحصة.',
            "Impossible d'enregistrer la séance."
          )
        );
      }
    } finally {
      setIsSavingRecording(false);
      setRecordingSeconds(0);
    }
  }, [showRecordingToast, t]);

  useEffect(() => {
    stopAndSaveSessionRecordingRef.current = stopAndSaveSessionRecording;
  }, [stopAndSaveSessionRecording]);

  const toggleSessionRecording = useCallback(async () => {
    if (isSavingRecording) return;
    if (sessionRecorderRef.current) {
      await stopAndSaveSessionRecording();
      return;
    }
    if (!isSessionRecordingSupported()) {
      showRecordingToast(
        t(
          'Session recording is not supported on this browser.',
          'تسجيل الحصة غير مدعوم على هذا المتصفح.',
          'Enregistrement non pris en charge.'
        )
      );
      return;
    }

    const handle = startSessionRecorder({
      sessionTitle: roomId ? `Teach Me • ${roomId}` : 'Teach Me Live Session',
      getAudioStreams: () => {
        const list: MediaStream[] = [];
        if (localStreamRef.current) list.push(localStreamRef.current);
        if (screenStreamRef.current) list.push(screenStreamRef.current);
        Object.values(remoteStreamsRef.current).forEach((s) => {
          if (s) list.push(s);
        });
        return list;
      },
      getWhiteboardCanvas: () => {
        const canvases = Array.from(
          document.querySelectorAll<HTMLCanvasElement>('[data-tm-whiteboard-canvas="true"]')
        );
        for (const el of canvases) {
          if (!el.isConnected || el.width <= 0 || el.height <= 0) continue;
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) return el;
        }
        return null;
      },
      getStageVideos: () => {
        const videos = Array.from(
          document.querySelectorAll<HTMLVideoElement>('video[data-tm-record-video="true"]')
        );
        return videos.filter((v) => {
          if (!v.isConnected || v.readyState < 2 || v.videoWidth <= 0) return false;
          const rect = v.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });
      },
      onTick: (sec) => setRecordingSeconds(sec),
      onError: (errMsg) => showRecordingToast(errMsg)
    });

    if (handle) {
      sessionRecorderRef.current = handle;
      setRecordingSeconds(0);
      setIsRecordingSession(true);
      showRecordingToast(
        t(
          'Recording started (Video + Whiteboard + Audio)',
          'بدأ تسجيل الحصة (الصوت + السبورة + الفيديو)',
          'Enregistrement démarré'
        )
      );
    }
  }, [isSavingRecording, roomId, showRecordingToast, stopAndSaveSessionRecording, t]);

  const handleEndRoomForAll = useCallback(async () => {
    if (isLeavingRef.current) return;
    isLeavingRef.current = true;
    setShowLeaveConfirm(false);
    if (sessionRecorderRef.current) {
      await stopAndSaveSessionRecording();
    }
    exitStageFullscreen();
    try {
      if (historyIdRef.current) {
        await logMeetingEnd(historyIdRef.current, startTimeMsRef.current);
      }
      const ctrl = controllerRef.current as
        | (LiveRoomController & { endRoomForAll?: () => Promise<void> })
        | null;
      if (ctrl?.endRoomForAll) {
        await ctrl.endRoomForAll();
      } else if (ctrl) {
        ctrl.broadcastHostCommand({ type: 'end-room' });
        await new Promise((resolve) => window.setTimeout(resolve, 200));
        await ctrl.disconnect();
      }
    } finally {
      stopAllMediaTracks();
      onCloseRef.current();
    }
  }, [exitStageFullscreen, stopAllMediaTracks, stopAndSaveSessionRecording]);

  const handleLeaveLocally = useCallback(async () => {
    if (isLeavingRef.current) return;
    isLeavingRef.current = true;
    setShowLeaveConfirm(false);
    if (sessionRecorderRef.current) {
      await stopAndSaveSessionRecording();
    }
    exitStageFullscreen();
    try {
      if (historyIdRef.current) {
        await logMeetingEnd(historyIdRef.current, startTimeMsRef.current);
      }
      await controllerRef.current?.disconnect();
    } finally {
      stopAllMediaTracks();
      onCloseRef.current();
    }
  }, [exitStageFullscreen, stopAllMediaTracks, stopAndSaveSessionRecording]);

  // Android hardware Back opens safe confirmation dialog instead of abruptly leaving/ending
  useBackHandler(() => {
    if (showLeaveConfirm) {
      setShowLeaveConfirm(false);
      return true;
    }
    if (isStageFullscreen) {
      exitStageFullscreen();
      return true;
    }
    setShowLeaveConfirm(true);
    return true;
  }, true);

  // Warn before accidental refresh/close — never end the room for students on page refresh
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isLeavingRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const copyRoomCode = () => {
    const shareUrl =
      typeof window !== 'undefined' && window.location?.origin
        ? `${window.location.origin}/?room=${encodeURIComponent(roomId)}`
        : roomId;
    navigator.clipboard?.writeText(shareUrl).catch(() => {
      navigator.clipboard?.writeText(roomId).catch(() => {});
    });
    setCopiedRoomId(true);
    setTimeout(() => setCopiedRoomId(false), 2000);
  };

  const localParticipant: RoomParticipantState = {
    userId: localUserId,
    displayName: userName || (isTutor ? 'Tutor' : 'Student'),
    avatarUrl: userAvatar,
    role: isTutor ? 'host' : 'student',
    canDraw: localCanDraw,
    isMuted,
    isCameraOff,
    isHandRaised,
    isSharingScreen,
    isOnline: true,
    joinedAt: ''
  };

  const remoteParticipants = participants.filter((p) => p.userId !== localUserId);
  const studentParticipants = remoteParticipants.filter((p) => p.role !== 'host');
  const allParticipants = [localParticipant, ...remoteParticipants];
  const pinnedParticipant = allParticipants.find((p) => p.userId === pinnedUserId) || null;
  const isDarkTheme = typeof document !== 'undefined' && document.body.classList.contains('theme-dark');

  // Auto-pin active remote screen sharer (prioritizing host) so students immediately see screen share large
  useEffect(() => {
    const activeSharer =
      remoteParticipants.find((p) => p.role === 'host' && p.isSharingScreen) ||
      remoteParticipants.find((p) => p.isSharingScreen) ||
      null;
    const activeSharerId = activeSharer?.userId || null;

    if (activeSharerId && activeSharerId !== prevSharerIdRef.current) {
      setPinnedUserId(activeSharerId);
      setActiveTab('video');
    } else if (!activeSharerId && prevSharerIdRef.current) {
      const stoppedId = prevSharerIdRef.current;
      setPinnedUserId((prev) => (prev === stoppedId ? null : prev));
    }
    prevSharerIdRef.current = activeSharerId;
  }, [remoteParticipants]);

  // Exit fullscreen gracefully if the pinned participant leaves the room
  useEffect(() => {
    if (isStageFullscreen && !pinnedParticipant) {
      exitStageFullscreen();
    }
  }, [isStageFullscreen, pinnedParticipant, exitStageFullscreen]);

  const showCinemaFullscreen = isStageFullscreen && Boolean(pinnedParticipant);

  return (
    <div
      ref={rootContainerRef}
      className="fixed inset-0 z-50 flex flex-col tm-canvas font-sans antialiased w-screen h-[100dvh] overflow-hidden"
    >
      {/* Persistent Remote Audio Elements — never unmounted on Video/Whiteboard/Pin/Fullscreen switches */}
      <div className="sr-only" aria-hidden="true">
        {Object.entries(remoteStreams).map(([peerId, stream]) => (
          <RemoteAudioPlayer
            key={peerId}
            peerId={peerId}
            stream={stream}
            onAudioBlocked={handleAudioBlocked}
            onRegisterAudioEl={handleRegisterAudioEl}
          />
        ))}
      </div>

      {/* Floating Vector Reactions */}
      {!showCinemaFullscreen && (
        <div className="fixed bottom-24 start-4 sm:start-6 z-50 flex flex-col-reverse gap-2 pointer-events-none">
          {floatingReactions.map((rx) => (
            <div
              key={rx.id}
              className="flex items-center gap-2 tm-surface border tm-border px-3 py-1.5 rounded-full shadow-lg tm-reaction-float"
            >
              {renderReactionIcon(rx.emoji)}
              <span className="text-xs font-bold tm-ink">{rx.senderName}</span>
            </div>
          ))}
        </div>
      )}

      {/* Unified Non-Overlapping Stacked Toasts */}
      {(permissionToast || recordingNotice) && (
        <div className="fixed top-16 sm:top-20 inset-x-4 z-50 flex flex-col items-center gap-2 pointer-events-none">
          {permissionToast && (
            <div className="tm-glass-bar backdrop-blur-md border tm-border tm-ink px-4 py-2 rounded-full shadow-lg flex items-center gap-2 text-xs font-bold max-w-full animate-slide-down">
              <ShieldCheck className="w-4 h-4 text-[#2563EB] flex-shrink-0" />
              <span className="truncate">{permissionToast}</span>
            </div>
          )}
          {recordingNotice && (
            <div className="tm-glass-bar backdrop-blur-md border tm-border tm-ink px-4 py-2 rounded-full shadow-lg flex items-center gap-2 text-xs font-bold max-w-full animate-slide-down">
              <Check className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
              <span className="truncate">{recordingNotice}</span>
            </div>
          )}
        </div>
      )}

      {/* Cinema Fullscreen Mode Overlay — keeps normal stage, remote audio & whiteboard mounted underneath */}
      {showCinemaFullscreen && pinnedParticipant && (
        <div className="fixed inset-0 z-[60] bg-slate-950 flex items-center justify-center w-screen h-[100dvh] animate-fade-in">
          <VideoStreamTile
            stream={
              pinnedParticipant.userId === localUserId
                ? screenStream || localStream
                : remoteStreams[pinnedParticipant.userId] || null
            }
            muted={true}
            mirror={pinnedParticipant.userId === localUserId && facingMode === 'user'}
            participant={pinnedParticipant}
            isLocal={pinnedParticipant.userId === localUserId}
            isPinned={true}
            isFullscreen={true}
            language={language}
          />
          <div className="fixed top-4 end-4 pt-[env(safe-area-inset-top)] z-[70] flex items-center gap-2">
            <button
              type="button"
              onClick={exitStageFullscreen}
              className="min-h-[42px] px-3.5 py-2 rounded-full bg-slate-900/85 hover:bg-slate-800 active:scale-95 text-white border border-white/20 backdrop-blur-md shadow-xl flex items-center gap-2 text-xs font-bold transition-[transform,background-color,border-color,color] duration-150"
              title={t('Exit Fullscreen', 'تصغير الشاشة', 'Quitter le plein écran')}
              aria-label={t('Exit Fullscreen', 'تصغير الشاشة', 'Quitter le plein écran')}
            >
              <CornersIn weight="bold" className="w-4 h-4 text-blue-400 shrink-0" />
              <span>{t('Exit Fullscreen', 'تصغير', 'Réduire')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Top Header Bar — Official Logo, Single-Row Mobile Header, Option B Tokens */}
      <header className="shrink-0 tm-glass-bar backdrop-blur-md border-b tm-border px-2.5 sm:px-4 md:px-6 pt-[calc(0.55rem+env(safe-area-inset-top))] pb-2.5 lg:py-2.5 flex flex-nowrap items-center justify-between gap-1.5 sm:gap-3 z-30">
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
          <img
            src={isDarkTheme ? '/brand/teach-me-symbol-white.svg' : '/brand/teach-me-symbol.svg'}
            alt="Teach Me"
            className="h-6 w-6 sm:hidden block shrink-0"
          />
          <img
            src={isDarkTheme ? '/brand/teach-me-horizontal-reversed.svg' : '/brand/teach-me-horizontal.svg'}
            alt="Teach Me"
            className="hidden sm:inline h-7 w-auto shrink-0"
          />
          <span className="inline-flex items-center gap-1 sm:gap-1.5 text-[11px] font-bold tabular-nums tm-surface-subtle tm-ink border tm-border px-2 sm:px-2.5 py-1 rounded-full shrink-0">
            <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 ${connectionState === 'connected' ? 'bg-emerald-500' : 'bg-[#F59E0B] animate-pulse'}`} />
            {formatDuration(elapsedSeconds)}
          </span>
          <button
            type="button"
            onClick={copyRoomCode}
            aria-label={t('Copy Invite Link', 'نسخ رابط القاعة', 'Copier le lien')}
            className="flex items-center justify-center gap-1.5 text-[11px] tm-surface-subtle tm-ink border tm-border w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1 rounded-full font-semibold transition-[transform,opacity] duration-150 hover:opacity-85 active:scale-95 shrink-0"
            title={t('Copy Invite Link', 'نسخ رابط القاعة', 'Copier le lien')}
          >
            {copiedRoomId ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="hidden sm:inline text-emerald-600 dark:text-emerald-400 font-bold">{t('Copied', 'تم النسخ', 'Copié')}</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 tm-ink-muted shrink-0" />
                <span className="hidden sm:inline font-mono tm-ink-muted">{roomId.slice(0, 10)}</span>
              </>
            )}
          </button>
        </div>

        {/* Clean Segmented Workspace Switcher (Video | Whiteboard) */}
        <div className="flex items-center gap-0.5 sm:gap-1 tm-surface-subtle border tm-border p-0.5 sm:p-1 rounded-full shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('video');
              if (isTutor) controllerRef.current?.broadcastActiveMode('video');
            }}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-full text-xs font-bold leading-none flex items-center gap-1 sm:gap-1.5 transition-[transform,background-color,color] duration-150 active:scale-95 whitespace-nowrap shrink-0 ${
              activeTab === 'video'
                ? 'bg-[#2563EB] text-white shadow-sm'
                : 'tm-ink-muted hover:opacity-80'
            }`}
          >
            <Video className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Video', 'الفيديو', 'Vidéo')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('zoom-tool');
              if (isTutor) controllerRef.current?.broadcastActiveMode('whiteboard');
            }}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-full text-xs font-bold leading-none flex items-center gap-1 sm:gap-1.5 transition-[transform,background-color,color] duration-150 active:scale-95 whitespace-nowrap shrink-0 ${
              activeTab === 'zoom-tool'
                ? 'bg-[#2563EB] text-white shadow-sm'
                : 'tm-ink-muted hover:opacity-80'
            }`}
          >
            <PenTool className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Whiteboard', 'السبورة', 'Tableau blanc')}</span>
          </button>
        </div>

        {/* Role & Participant Count */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold tm-surface-subtle tm-ink border tm-border px-3 py-1 rounded-full tabular-nums">
            <Users className="w-3.5 h-3.5 tm-brand-text" />
            {allParticipants.length}
          </span>
          <span className="text-xs px-3 py-1 rounded-full font-bold tm-surface-subtle tm-brand-text border tm-border">
            {isTutor ? t('Teacher', 'الأستاذ', 'Professeur') : t('Student', 'الطالب', 'Étudiant')}
          </span>
        </div>
      </header>

      {/* Autoplay-Blocked Audio Unblock Banner */}
      {audioBlocked && (
        <div className="bg-[#2563EB] text-white px-4 py-2 flex items-center justify-center z-[65] shadow-md animate-slide-down">
          <button
            type="button"
            onClick={handleUnblockAudio}
            className="min-h-[36px] px-4 py-1.5 rounded-full bg-white text-[#2563EB] hover:bg-blue-50 active:scale-95 text-xs font-extrabold flex items-center gap-2 shadow-sm transition-transform"
          >
            <Volume2 className="w-4 h-4 shrink-0" />
            <span>
              {t(
                'Tap to enable classroom audio',
                'اضغط لتفعيل صوت الحصة',
                'Appuyez pour activer le son'
              )}
            </span>
          </button>
        </div>
      )}

      {/* Optional Media Permission Notice Banner */}
      {mediaNotice && (
        <div className="bg-amber-500/12 border-b border-amber-500/30 px-4 py-1.5 flex items-center justify-between text-amber-700 dark:text-amber-300 text-xs font-medium z-20 animate-slide-down">
          <span>{mediaNotice}</span>
          <button
            type="button"
            onClick={() => setMediaNotice(null)}
            className="text-amber-700 dark:text-amber-300 hover:opacity-75 p-0.5 rounded-full transition-opacity"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Stage + Optional Side Drawer */}
      <div className="flex-1 flex lg:flex-row overflow-hidden relative min-h-0">
        {/* Stage Area */}
        <div className="flex-1 lg:flex-1 lg:min-w-0 flex flex-col overflow-hidden relative min-h-0 p-2 sm:p-4 lg:p-5">
          {activeTab === 'video' ? (
            <div className="flex-1 flex flex-col gap-3 min-h-0">
              {pinnedParticipant ? (
                <div className="flex-1 flex flex-col lg:flex-row gap-3 lg:gap-4 min-h-0">
                  <div className="flex-1 min-h-[240px] lg:min-w-0 lg:flex lg:items-center lg:justify-center">
                    <div className="w-full h-full lg:h-auto lg:w-full lg:max-w-[calc((100dvh-11rem)*16/9)] lg:max-h-full lg:aspect-video">
                      <VideoStreamTile
                        stream={
                          pinnedParticipant.userId === localUserId
                            ? screenStream || localStream
                            : remoteStreams[pinnedParticipant.userId] || null
                        }
                        muted={true}
                        mirror={
                          pinnedParticipant.userId === localUserId && facingMode === 'user'
                        }
                        participant={pinnedParticipant}
                        isLocal={pinnedParticipant.userId === localUserId}
                        isPinned={true}
                        onTogglePin={() => setPinnedUserId(null)}
                        onToggleFullscreen={() => enterStageFullscreen(pinnedParticipant.userId)}
                        language={language}
                      />
                    </div>
                  </div>
                  <div className="flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-y-auto lg:w-56 xl:w-64 lg:shrink-0 h-36 lg:h-full">
                    {allParticipants
                      .filter((p) => p.userId !== pinnedParticipant.userId)
                      .map((p) => (
                        <div key={p.userId} className="w-48 lg:w-full h-full lg:h-auto lg:aspect-video flex-shrink-0">
                          <VideoStreamTile
                            stream={
                              p.userId === localUserId
                                ? screenStream || localStream
                                : remoteStreams[p.userId] || null
                            }
                            muted={true}
                            mirror={p.userId === localUserId && facingMode === 'user'}
                            participant={p}
                            isLocal={p.userId === localUserId}
                            isPinned={false}
                            onTogglePin={() => setPinnedUserId(p.userId)}
                            onToggleFullscreen={() => enterStageFullscreen(p.userId)}
                            language={language}
                          />
                        </div>
                      ))}
                  </div>
                </div>
              ) : (
                <div
                  className={`flex-1 grid gap-3 lg:gap-4 min-h-0 lg:content-center lg:items-center lg:overflow-y-auto ${
                    remoteParticipants.length === 0
                      ? 'grid-cols-1 md:grid-cols-2'
                      : remoteParticipants.length === 1
                      ? 'grid-cols-1 md:grid-cols-2'
                      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3'
                  }`}
                >
                  {/* Local Video Tile */}
                  <VideoStreamTile
                    stream={screenStream || localStream}
                    muted={true}
                    mirror={facingMode === 'user' && !screenStream}
                    participant={localParticipant}
                    isLocal={true}
                    className="lg:h-auto lg:aspect-video lg:max-h-[calc(100dvh-11rem)] lg:self-center"
                    onTogglePin={() => setPinnedUserId(localUserId)}
                    onToggleFullscreen={() => enterStageFullscreen(localUserId)}
                    language={language}
                  />

                  {/* Remote Participant Tiles */}
                  {remoteParticipants.map((remote) => (
                    <VideoStreamTile
                      key={remote.userId}
                      stream={remoteStreams[remote.userId] || null}
                      muted={true}
                      mirror={false}
                      participant={remote}
                      isLocal={false}
                      className="lg:h-auto lg:aspect-video lg:max-h-[calc(100dvh-11rem)] lg:self-center"
                      onTogglePin={() => setPinnedUserId(remote.userId)}
                      onToggleFullscreen={() => enterStageFullscreen(remote.userId)}
                      language={language}
                    />
                  ))}

                  {/* Theme-Aware Waiting Card when Alone */}
                  {remoteParticipants.length === 0 && (
                    <div className="tm-surface rounded-[24px] border tm-border p-6 flex flex-col items-center justify-center text-center gap-4 lg:aspect-video lg:h-auto lg:max-h-[calc(100dvh-11rem)] lg:self-center">
                      <div className="w-14 h-14 rounded-2xl tm-icon-well flex items-center justify-center">
                        <Users className="w-7 h-7" />
                      </div>
                      <div className="space-y-1.5 max-w-sm">
                        <h3 className="text-base font-bold tm-ink">
                          {isTutor
                            ? t('Waiting for students to join...', 'بانتظار انضمام الطلاب إلى الحصة...', 'En attente des étudiants...')
                            : t('Waiting for teacher to join...', 'بانتظار انضمام الأستاذ إلى الحصة...', 'En attente du professeur...')}
                        </h3>
                        <p className="text-xs tm-ink-muted leading-relaxed">
                          {t(
                            'Your camera, microphone, and interactive whiteboard are ready. Audio and video connect automatically once another participant enters.',
                            'الكاميرا والميكروفون والسبورة التفاعلية جاهزة. سيتم الربط الصوتي والمرئي تلقائياً بمجرد دخول الطرف الآخر.'
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('zoom-tool');
                            if (isTutor) controllerRef.current?.broadcastActiveMode('whiteboard');
                          }}
                          className="px-4 py-2.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-[transform,background-color] duration-150 active:scale-95"
                        >
                          <PenTool className="w-4 h-4" />
                          <span>{t('Open Whiteboard', 'فتح السبورة التفاعلية', 'Ouvrir le tableau')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={copyRoomCode}
                          className="px-3.5 py-2.5 rounded-full tm-surface-subtle tm-ink text-xs font-semibold flex items-center gap-1.5 border tm-border transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-95"
                        >
                          <Copy className="w-3.5 h-3.5 tm-ink-muted" />
                          <span>{t('Copy Invite Link', 'نسخ رابط الغرفة', 'Copier le lien')}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Synced Whiteboard Mode with Teacher Quick-Authorize Bar + Clean PiP Strip */
            <div className="flex-1 flex flex-col gap-2.5 min-h-0 relative">
              {isTutor && (
                <div className="shrink-0 tm-surface border tm-border rounded-2xl px-3 py-2 flex items-center justify-between gap-2 overflow-x-auto">
                  <div className="flex items-center gap-2 shrink-0">
                    <PenTool className="w-3.5 h-3.5 tm-brand-text shrink-0" />
                    <span className="text-[11px] font-bold tm-ink whitespace-nowrap">
                      {t('Board access:', 'صلاحية الكتابة:', 'Accès tableau :')}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-1 overflow-x-auto">
                    {studentParticipants.length === 0 ? (
                      <span className="text-[11px] tm-ink-muted whitespace-nowrap">
                        {t('Waiting for students to authorize', 'بانتظار دخول الطلاب لمنحهم صلاحية الكتابة', 'En attente des élèves')}
                      </span>
                    ) : (
                      studentParticipants.map((st) => {
                        const canStudentWrite = allowedDrawers.includes(st.userId) || Boolean(st.canDraw);
                        return (
                          <button
                            key={st.userId}
                            type="button"
                            disabled={togglingDrawUserId === st.userId}
                            onClick={() => handleToggleStudentDraw(st.userId, canStudentWrite)}
                            className={`h-7 px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-[transform,background-color,border-color,color] duration-150 shrink-0 active:scale-95 disabled:opacity-50 ${
                              canStudentWrite
                                ? 'bg-[#2563EB] text-white shadow-xs'
                                : 'tm-surface-subtle tm-ink border tm-border'
                            }`}
                          >
                            <PenTool className="w-3 h-3" />
                            <span>{st.displayName}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSidePanel('participants')}
                    className="h-7 px-2.5 rounded-full tm-surface-subtle tm-brand-text border tm-border text-[11px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1 active:scale-95"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{t('Controls', 'الصلاحيات', 'Contrôles')}</span>
                  </button>
                </div>
              )}

              <div className="flex-1 flex flex-col lg:flex-row gap-3 lg:gap-4 min-h-0 relative">
                <div className="flex-1 min-h-0 h-full lg:min-w-0">
                  <ZoomViewerWidget
                    roomId={roomId}
                    language={language}
                    isEmbedded={true}
                    currentUserId={localUserId}
                    currentUserName={localParticipant.displayName}
                    canDraw={localCanDraw}
                    isTutor={isTutor}
                    onBroadcastEvent={handleBroadcastWhiteboardEvent}
                    initialStrokes={whiteboardStrokes}
                    initialObjects={whiteboardObjects}
                    registerSyncHandler={registerWhiteboardSyncHandler}
                    onCanvasStreamReady={handleCanvasStreamReady}
                    isStreamingCanvas={isStreamingCanvas}
                    onToggleStreamCanvas={() => {
                      if (isStreamingCanvas) {
                        stopScreenSharing();
                      } else if (!isTutor && !canShareScreen) {
                        showToast(
                          t(
                            'Screen sharing requires teacher permission.',
                            'مشاركة الشاشة تتطلب إذن الأستاذ أولاً.',
                            "Le partage d'écran nécessite l'autorisation du professeur."
                          )
                        );
                      } else {
                        startCanvasBoardStream();
                      }
                    }}
                  />
                </div>

                {/* Picture-in-Picture Cameras (compact on phones so infinite whiteboard gets max space) */}
                <div className="flex lg:flex-col gap-2 h-20 sm:h-28 lg:h-full lg:w-56 xl:w-60 overflow-x-auto lg:overflow-y-auto flex-shrink-0">
                  <div className="w-32 sm:w-44 lg:w-full h-full lg:h-auto lg:aspect-video flex-shrink-0">
                    <VideoStreamTile
                      stream={localStream}
                      muted={true}
                      mirror={facingMode === 'user'}
                      participant={localParticipant}
                      isLocal={true}
                      compact={true}
                      onToggleFullscreen={() => enterStageFullscreen(localUserId)}
                      language={language}
                    />
                  </div>
                  {remoteParticipants.map((remote) => (
                    <div key={remote.userId} className="w-40 sm:w-44 lg:w-full h-full lg:h-auto lg:aspect-video flex-shrink-0">
                      <VideoStreamTile
                        stream={remoteStreams[remote.userId] || null}
                        muted={true}
                        participant={remote}
                        isLocal={false}
                        compact={true}
                        onToggleFullscreen={() => enterStageFullscreen(remote.userId)}
                        language={language}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Collapsible Side Drawer: Participants & Full Teacher Permissions OR Live Chat */}
        {sidePanel !== 'none' && (
          <>
            <div
              onClick={() => setSidePanel('none')}
              aria-hidden="true"
              className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px] z-20 sm:hidden animate-fade-in"
            />
            <aside className="w-full sm:w-80 md:w-96 lg:w-[340px] xl:w-[360px] lg:shrink-0 lg:static lg:inset-auto lg:h-full lg:border-s lg:shadow-none tm-surface border-s tm-border flex flex-col h-full z-30 absolute sm:relative inset-y-0 end-0 shadow-xl animate-drawer-in">
            <div className="px-4 py-3 border-b tm-border flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 tm-surface-subtle border tm-border p-1 rounded-full">
                <button
                  type="button"
                  onClick={() => setSidePanel('participants')}
                  className={`h-8 px-3 rounded-full text-xs font-bold flex items-center gap-1.5 transition-[transform,background-color,border-color,color] duration-150 ${
                    sidePanel === 'participants'
                      ? 'bg-[#2563EB] text-white shadow-xs'
                      : 'tm-ink-muted'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    {t('Participants', 'المشاركون', 'Participants')} ({allParticipants.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSidePanel('chat')}
                  className={`h-8 px-3 rounded-full text-xs font-bold flex items-center gap-1.5 transition-[transform,background-color,border-color,color] duration-150 ${
                    sidePanel === 'chat'
                      ? 'bg-[#2563EB] text-white shadow-xs'
                      : 'tm-ink-muted'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{t('Chat', 'الدردشة', 'Chat')}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSidePanel('none')}
                className="w-9 h-9 rounded-full tm-surface-subtle border tm-border tm-ink flex items-center justify-center active:scale-95 transition-transform"
                aria-label={t('Close panel', 'إغلاق')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sidePanel === 'participants' ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {isTutor && (
                  <div className="tm-surface-subtle border tm-border rounded-[20px] p-3.5 space-y-3 text-start">
                    <div className="flex items-center gap-2 tm-ink text-xs font-extrabold">
                      <ShieldCheck className="w-4 h-4 tm-brand-text shrink-0" />
                      <span>{t('Teacher Classroom Controls', 'صلاحيات وتحكم الأستاذ', 'Contrôles professeur')}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleToggleLockAllMics}
                        className={`h-9 px-3 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 border transition-[transform,background-color,border-color,color] duration-150 active:scale-95 ${
                          allMicsLocked
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'tm-surface tm-ink tm-border'
                        }`}
                      >
                        {allMicsLocked ? <Lock className="w-3.5 h-3.5 shrink-0" /> : <VolumeX className="w-3.5 h-3.5 text-rose-500 shrink-0" />}
                        <span className="truncate">
                          {allMicsLocked
                            ? t('Unlock Mics', 'فتح المايك للكل', 'Déverrouiller micros')
                            : t('Lock All Mics', 'قفل المايك للكل', 'Verrouiller micros')}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleLockAllCameras}
                        className={`h-9 px-3 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 border transition-[transform,background-color,border-color,color] duration-150 active:scale-95 ${
                          allCamerasLocked
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'tm-surface tm-ink tm-border'
                        }`}
                      >
                        {allCamerasLocked ? <Lock className="w-3.5 h-3.5 shrink-0" /> : <CameraOff className="w-3.5 h-3.5 text-rose-500 shrink-0" />}
                        <span className="truncate">
                          {allCamerasLocked
                            ? t('Unlock Cams', 'فتح الكاميرا للكل', 'Déverrouiller caméras')
                            : t('Lock All Cams', 'قفل الكاميرا للكل', 'Verrouiller caméras')}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleRevokeAllDrawers}
                        className="h-9 px-3 tm-surface tm-ink border tm-border rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                      >
                        <PenTool className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                        <span className="truncate">{t('Lock Board', 'قفل السبورة للكل', 'Verrouiller tableau')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('zoom-tool');
                          controllerRef.current?.broadcastActiveMode('whiteboard');
                        }}
                        className="h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                      >
                        <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t('Open Board', 'فتح السبورة للكل', 'Ouvrir tableau')}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5">
                  {allParticipants.map((p) => {
                    const isStudent = p.role !== 'host';
                    const studentCanDraw = !isStudent || allowedDrawers.includes(p.userId) || Boolean(p.canDraw);
                    const userMicLocked = lockedMicUsers.includes(p.userId);
                    const userCamLocked = lockedCameraUsers.includes(p.userId);
                    const userCanShareScreen = allowedScreenShareUsers.includes(p.userId);

                    return (
                      <div
                        key={p.userId}
                        className="tm-surface-subtle border tm-border p-3.5 rounded-[18px] space-y-3 text-start"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-[#2563EB] flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                              {p.displayName.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold tm-ink truncate">
                                {p.displayName}{' '}
                                {p.userId === localUserId ? `(${t('You', 'أنت', 'Vous')})` : ''}
                              </p>
                              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                <span className="text-[10.5px] tm-ink-muted font-medium">
                                  {p.role === 'host'
                                    ? t('Teacher', 'الأستاذ', 'Professeur')
                                    : t('Student', 'الطالب', 'Étudiant')}
                                </span>
                                {isStudent && studentCanDraw && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-[#2563EB]/12 tm-brand-text px-2 py-0.5 rounded-full">
                                    <PenTool className="w-2.5 h-2.5" />
                                    {t('Board access', 'يكتب على السبورة', 'Peut dessiner')}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {p.isHandRaised && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isTutor) {
                                    controllerRef.current?.broadcastHostCommand({
                                      type: 'lower-hand',
                                      targetUserId: p.userId
                                    });
                                  }
                                }}
                                className="p-1.5 bg-[#F59E0B]/20 text-[#F59E0B] rounded-lg tm-pressable"
                                title={isTutor ? t('Lower Hand', 'إنزال اليد') : ''}
                              >
                                <Hand className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {p.isMuted ? (
                              <MicOff className="w-4 h-4 text-rose-500" />
                            ) : (
                              <Mic className="w-4 h-4 text-emerald-500" />
                            )}
                            {p.isCameraOff ? (
                              <CameraOff className="w-4 h-4 tm-ink-muted" />
                            ) : (
                              <Camera className="w-4 h-4 tm-brand-text" />
                            )}
                          </div>
                        </div>

                        {/* Teacher-only Per-Student Full Controls (Mic Lock · Camera Lock · Whiteboard Pen · Screen Share) */}
                        {isTutor && isStudent && p.userId !== localUserId && (
                          <div className="pt-2.5 border-t tm-border grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleToggleUserMicLock(p.userId)}
                              className={`h-8 px-2 rounded-xl text-[10.5px] font-bold flex items-center justify-center gap-1 border transition-[transform,background-color,border-color,color] duration-150 active:scale-95 ${
                                userMicLocked
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : 'tm-surface tm-ink tm-border'
                              }`}
                            >
                              {userMicLocked ? <Lock className="w-3 h-3 shrink-0" /> : <MicOff className="w-3 h-3 text-rose-500 shrink-0" />}
                              <span className="truncate">{userMicLocked ? t('Unlock', 'فتح المايك', 'Ouvrir') : t('Lock Mic', 'قفل المايك', 'Micro')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleUserCameraLock(p.userId)}
                              className={`h-8 px-2 rounded-xl text-[10.5px] font-bold flex items-center justify-center gap-1 border transition-[transform,background-color,border-color,color] duration-150 active:scale-95 ${
                                userCamLocked
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : 'tm-surface tm-ink tm-border'
                              }`}
                            >
                              {userCamLocked ? <Lock className="w-3 h-3 shrink-0" /> : <CameraOff className="w-3 h-3 text-rose-500 shrink-0" />}
                              <span className="truncate">{userCamLocked ? t('Unlock', 'فتح الكام', 'Ouvrir') : t('Lock Cam', 'قفل الكام', 'Caméra')}</span>
                            </button>

                            <button
                              type="button"
                              disabled={togglingDrawUserId === p.userId}
                              onClick={() => handleToggleStudentDraw(p.userId, studentCanDraw)}
                              className={`h-8 px-2 rounded-xl text-[10.5px] font-bold flex items-center justify-center gap-1 border transition-[transform,background-color,border-color,color] duration-150 active:scale-95 disabled:opacity-50 ${
                                studentCanDraw
                                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                  : 'tm-surface tm-ink tm-border'
                              }`}
                            >
                              <PenTool className="w-3 h-3 shrink-0" />
                              <span className="truncate">{studentCanDraw ? t('Revoke', 'سحب القلم', 'Retirer') : t('Board', 'السبورة', 'Tableau')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleUserScreenShare(p.userId)}
                              className={`h-8 px-2 rounded-xl text-[10.5px] font-bold flex items-center justify-center gap-1 border transition-[transform,background-color,border-color,color] duration-150 active:scale-95 ${
                                userCanShareScreen
                                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                  : 'tm-surface tm-ink tm-border'
                              }`}
                              title={
                                userCanShareScreen
                                  ? t('Revoke screen share', 'سحب مشاركة الشاشة', "Retirer le partage d'écran")
                                  : t('Allow screen share', 'السماح بمشاركة الشاشة', "Autoriser le partage d'écran")
                              }
                            >
                              <Screencast weight="bold" className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">
                                {userCanShareScreen
                                  ? t('Revoke Share', 'سحب الشاشة', 'Retirer écran')
                                  : t('Screen Share', 'مشاركة الشاشة', 'Partage écran')}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* In-Room Live Chat */
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto p-4 space-y-3 tm-canvas">
                  {messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center tm-ink-muted text-xs gap-2">
                      <MessageSquare className="w-8 h-8 opacity-40" />
                      <p>{t('No messages yet. Say hello!', 'لا توجد رسائل بعد. ابدأ المحادثة!', 'Aucun message.')}</p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isMe = msg.senderId === localUserId;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                        >
                          <span className="text-[10.5px] tm-ink-muted mb-0.5 px-1 tabular-nums">
                            {msg.senderName} ·{' '}
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                          <div
                            className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed text-start ${
                              isMe
                                ? 'bg-[#2563EB] text-white rounded-ee-sm'
                                : 'tm-surface tm-ink border tm-border rounded-es-sm'
                            }`}
                          >
                            {msg.content}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={handleSendChat}
                  className="p-3 border-t tm-border tm-surface flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={t('Type a message...', 'اكتب رسالة في الغرفة...', 'Écrivez un message...')}
                    className="flex-1 h-10 tm-surface-subtle border tm-border focus:border-[#2563EB] rounded-full px-4 text-[16px] lg:text-xs tm-ink placeholder:text-[var(--tm-ink-muted)] outline-none transition-colors"
                  />
                  <button
                    type="submit"
                    aria-label={t('Send', 'إرسال', 'Envoyer')}
                    className="w-10 h-10 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-full flex items-center justify-center shrink-0 active:scale-95 transition-transform"
                  >
                    <Send className={`w-4 h-4 ${language === 'ar' ? '-scale-x-100' : ''}`} />
                  </button>
                </form>
              </div>
            )}
            </aside>
          </>
        )}
      </div>

      {/* Bottom Control Bar (100dvh safe-area, 44px touch targets, Lock indicators when locked by host) */}
      <footer className="relative shrink-0 tm-glass-bar backdrop-blur-md border-t tm-border z-30 select-none">
        {/* Reactions Popover rendered outside scrollable inner row so overflow-x-auto never clips it */}
        {showReactionsMenu && (
          <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 tm-glass-bar backdrop-blur-md border tm-border rounded-full shadow-lg px-2 py-1.5 flex items-center gap-1 z-50 animate-scale-in origin-bottom">
            {REACTION_ITEMS.map(({ id, label, Icon, color }) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                onClick={() => {
                  controllerRef.current?.sendReaction(id);
                  setShowReactionsMenu(false);
                }}
                className="w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-[transform,background-color] duration-150 active:scale-95 flex items-center justify-center"
              >
                <Icon className={`w-4 h-4 ${color}`} />
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between lg:justify-center gap-1.5 sm:gap-2.5 lg:gap-4 px-2.5 sm:px-4 lg:px-6 pt-2.5 lg:py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] overflow-x-auto lg:overflow-visible">
          {/* Left: Audio & Video Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={
                !isTutor && isMicLockedByHost
                  ? t('Microphone locked', 'الميكروفون مقفل', 'Micro verrouillé')
                  : isMuted
                  ? t('Unmute', 'إلغاء الكتم', 'Activer le micro')
                  : t('Mute', 'كتم الصوت', 'Couper le micro')
              }
              className={`relative min-h-[44px] min-w-[44px] px-2.5 sm:px-3 lg:px-3.5 py-2 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-[transform,background-color,color] duration-150 active:scale-95 border ${
                isMuted
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                  : 'tm-surface-subtle tm-ink tm-border hover:opacity-90'
              }`}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-emerald-500" />}
              {!isTutor && isMicLockedByHost && (
                <Lock className="w-3 h-3 text-rose-500" />
              )}
              <span className="hidden md:inline">
                {!isTutor && isMicLockedByHost
                  ? t('Locked', 'مقفل', 'Verrouillé')
                  : isMuted
                  ? t('Unmute', 'إلغاء الكتم', 'Activer')
                  : t('Mute', 'كتم الصوت', 'Muet')}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleCamera}
              aria-label={
                !isTutor && isCameraLockedByHost
                  ? t('Camera locked', 'الكاميرا مقفلة', 'Caméra verrouillée')
                  : isCameraOff
                  ? t('Start Video', 'تشغيل الكاميرا', 'Activer la caméra')
                  : t('Stop Video', 'إيقاف الكاميرا', 'Arrêter la caméra')
              }
              className={`relative min-h-[44px] min-w-[44px] px-2.5 sm:px-3 lg:px-3.5 py-2 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-[transform,background-color,color] duration-150 active:scale-95 border ${
                isCameraOff
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                  : 'tm-surface-subtle tm-ink tm-border hover:opacity-90'
              }`}
            >
              {isCameraOff ? (
                <CameraOff className="w-4 h-4" />
              ) : (
                <Camera className="w-4 h-4 tm-brand-text" />
              )}
              {!isTutor && isCameraLockedByHost && (
                <Lock className="w-3 h-3 text-rose-500" />
              )}
              <span className="hidden md:inline">
                {!isTutor && isCameraLockedByHost
                  ? t('Locked', 'مقفلة', 'Verrouillée')
                  : isCameraOff
                  ? t('Start Video', 'تشغيل الكاميرا', 'Activer vidéo')
                  : t('Stop Video', 'إيقاف الكاميرا', 'Arrêter vidéo')}
              </span>
            </button>

            <button
              type="button"
              onClick={flipCamera}
              aria-label={t('Switch Front/Back Camera', 'تبديل الكاميرا', 'Changer de caméra')}
              className="min-h-[44px] min-w-[44px] p-2 rounded-full tm-surface-subtle tm-ink border tm-border hover:opacity-90 transition-[transform,background-color,color] duration-150 active:scale-95 flex items-center justify-center"
              title={t('Switch Front/Back Camera', 'تبديل الكاميرا', 'Changer de caméra')}
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          {/* Desktop Subtle Group Divider */}
          <div className="hidden lg:block h-6 w-px bg-[var(--tm-border)] shrink-0" aria-hidden="true" />

          {/* Center: Screen Share, Record Session, Raise Hand, Vector Reactions, Participants, Chat */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={() => void toggleSessionRecording()}
              disabled={isSavingRecording}
              aria-label={
                isRecordingSession
                  ? t('Stop and Save Recording', 'إيقاف وحفظ التسجيل', "Arrêter et sauvegarder")
                  : t('Record Full Session', 'تسجيل الحصة للمراجعة', 'Enregistrer la séance')
              }
              title={
                isRecordingSession
                  ? t('Stop and Save Recording', 'إيقاف وحفظ التسجيل', "Arrêter et sauvegarder")
                  : t('Record Full Session', 'تسجيل الحصة للمراجعة', 'Enregistrer la séance')
              }
              className={`min-h-[44px] min-w-[44px] px-2.5 sm:px-3 lg:px-3.5 py-2 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-[transform,background-color,color] duration-150 active:scale-95 border ${
                isRecordingSession
                  ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                  : 'tm-surface-subtle tm-ink tm-border hover:opacity-90'
              }`}
            >
              {isSavingRecording ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isRecordingSession ? (
                <Square className="w-3.5 h-3.5 fill-current animate-pulse" />
              ) : (
                <Circle className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
              )}
              {isSavingRecording ? (
                <span className="tabular-nums hidden sm:inline">
                  {t('Saving...', 'جاري الحفظ...', 'Sauvegarde...')}
                </span>
              ) : isRecordingSession ? (
                <span className="tabular-nums">
                  {`${String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:${String(
                    recordingSeconds % 60
                  ).padStart(2, '0')}`}
                </span>
              ) : (
                <span className="hidden sm:inline">
                  {t('Record', 'تسجيل', 'Enreg.')}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleScreenShare}
              aria-label={
                isSharingScreen
                  ? t('Stop Share', 'إيقاف المشاركة', 'Arrêter le partage')
                  : t('Share Screen or Whiteboard', 'مشاركة الشاشة أو السبورة', "Partager l'écran")
              }
              className={`min-h-[44px] min-w-[44px] px-2.5 sm:px-3 lg:px-3.5 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-[transform,background-color,color] duration-150 active:scale-95 border ${
                isSharingScreen
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                  : !isTutor && !canShareScreen
                  ? 'tm-surface-subtle tm-ink-muted tm-border opacity-50 cursor-not-allowed'
                  : 'tm-surface-subtle tm-ink tm-border hover:opacity-90'
              }`}
              title={
                !isTutor && !canShareScreen
                  ? t(
                      'Screen sharing requires teacher permission.',
                      'مشاركة الشاشة تتطلب إذن الأستاذ أولاً.',
                      "Le partage d'écran nécessite l'autorisation du professeur."
                    )
                  : t('Share Screen or Whiteboard', 'مشاركة الشاشة أو السبورة')
              }
            >
              {isSharingScreen ? (
                <MonitorOff className="w-4 h-4" />
              ) : (
                <Monitor className={`w-4 h-4 ${!isTutor && !canShareScreen ? 'tm-ink-muted' : 'tm-brand-text'}`} />
              )}
              {!isTutor && !canShareScreen && (
                <Lock className="w-3 h-3 tm-ink-muted" />
              )}
              <span className="hidden sm:inline">
                {isSharingScreen
                  ? t('Stop Share', 'إيقاف المشاركة', 'Arrêter')
                  : t('Share', 'مشاركة', 'Partager')}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleRaiseHand}
              aria-label={isHandRaised ? t('Lower Hand', 'إنزال اليد', 'Baisser la main') : t('Raise Hand', 'رفع اليد', 'Lever la main')}
              className={`min-h-[44px] min-w-[44px] px-2.5 sm:px-3 lg:px-3.5 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-[transform,background-color,color] duration-150 active:scale-95 border ${
                isHandRaised
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                  : 'tm-surface-subtle tm-ink tm-border hover:opacity-90'
              }`}
              title={t('Raise Hand', 'رفع اليد', 'Lever la main')}
            >
              <Hand className="w-4 h-4" />
              <span className="hidden lg:inline">
                {isHandRaised ? t('Lower Hand', 'إنزال اليد') : t('Raise Hand', 'رفع اليد')}
              </span>
            </button>

            {/* Vector Reactions Trigger */}
            <button
              type="button"
              onClick={() => setShowReactionsMenu((prev) => !prev)}
              aria-label={t('Reactions', 'تفاعلات', 'Réactions')}
              aria-expanded={showReactionsMenu}
              className={`min-h-[44px] min-w-[44px] p-2 rounded-full border transition-[transform,background-color,color] duration-150 active:scale-95 flex items-center justify-center ${
                showReactionsMenu
                  ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-sm'
                  : 'tm-surface-subtle tm-ink tm-border hover:opacity-90'
              }`}
              title={t('Reactions', 'تفاعلات', 'Réactions')}
            >
              <Smile className={`w-4 h-4 ${showReactionsMenu ? 'text-white' : 'tm-brand-text'}`} />
            </button>

            <button
              type="button"
              onClick={() =>
                setSidePanel((prev) => (prev === 'participants' ? 'none' : 'participants'))
              }
              aria-label={t('Participants', 'المشاركون', 'Participants')}
              className={`min-h-[44px] min-w-[44px] px-2.5 sm:px-3 lg:px-3.5 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-[transform,background-color,color] duration-150 active:scale-95 border ${
                sidePanel === 'participants'
                  ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-sm'
                  : 'tm-surface-subtle tm-ink tm-border hover:opacity-90'
              }`}
            >
              <Users className="w-4 h-4" />
              <span className="text-[11px] tabular-nums">{allParticipants.length}</span>
            </button>

            <button
              type="button"
              onClick={() => setSidePanel((prev) => (prev === 'chat' ? 'none' : 'chat'))}
              aria-label={t('Chat', 'الدردشة', 'Chat')}
              className={`relative min-h-[44px] min-w-[44px] px-2.5 sm:px-3 lg:px-3.5 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-[transform,background-color,color] duration-150 active:scale-95 border ${
                sidePanel === 'chat'
                  ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-sm'
                  : 'tm-surface-subtle tm-ink tm-border hover:opacity-90'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span className="hidden md:inline">{t('Chat', 'الدردشة', 'Chat')}</span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 bg-[#2563EB] text-white text-[10px] font-bold rounded-full leading-none">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>

          {/* Desktop Subtle Group Divider */}
          <div className="hidden lg:block h-6 w-px bg-[var(--tm-border)] shrink-0" aria-hidden="true" />

          {/* Right: Leave / End Meeting */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {isTutor && (
              <button
                type="button"
                onClick={() => setShowLeaveConfirm(true)}
                className="hidden sm:flex min-h-[44px] items-center gap-1.5 px-3 py-2 bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-semibold rounded-full text-xs transition-[transform,background-color,color] duration-150 active:scale-95"
                title={t('End session for all participants', 'إنهاء الحصة للجميع', 'Terminer pour tous')}
              >
                <span>{t('End for All', 'إنهاء للجميع', 'Terminer')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLeaveConfirm(true)}
              aria-label={isTutor ? t('Leave or end class', 'مغادرة أو إنهاء الحصة', 'Quitter ou terminer') : t('Leave', 'مغادرة', 'Quitter')}
              className="min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-full text-xs transition-[transform,background-color,color] duration-150 active:scale-95 shadow-sm"
            >
              <PhoneOff className="w-4 h-4" />
              <span className="hidden sm:inline">{t('Leave', 'مغادرة', 'Quitter')}</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Safe Leave / End-Class Confirmation Modal */}
      {showLeaveConfirm && (
        <div
          className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setShowLeaveConfirm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tm-leave-confirm-title"
            className="w-full max-w-sm tm-surface border tm-border rounded-[24px] p-5 shadow-2xl space-y-4 text-start animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 id="tm-leave-confirm-title" className="text-base font-extrabold tm-ink">
                  {isTutor
                    ? t('Leave or end class?', 'مغادرة أم إنهاء الحصة؟', 'Quitter ou terminer le cours ?')
                    : t('Leave classroom?', 'مغادرة القاعة الدراسية؟', 'Quitter la salle ?')}
                </h2>
                <p className="text-xs tm-ink-muted leading-relaxed">
                  {isTutor
                    ? t(
                        'Leaving keeps the classroom open so you can rejoin later. Ending closes the class for everyone.',
                        'المغادرة تُبقي القاعة مفتوحة لتتمكن من العودة لاحقاً. الإنهاء يغلق الحصة للجميع.',
                        'Quitter laisse la salle ouverte pour revenir plus tard. Terminer ferme le cours pour tous.'
                      )
                    : t(
                        'You can rejoin anytime while the class is still live.',
                        'يمكنك العودة في أي وقت طالما أن الحصة ما زالت جارية.',
                        'Vous pourrez revenir tant que le cours est en direct.'
                      )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLeaveConfirm(false)}
                aria-label={t('Cancel', 'إلغاء', 'Annuler')}
                className="w-8 h-8 rounded-full tm-surface-subtle border tm-border tm-ink flex items-center justify-center shrink-0 active:scale-95 transition-transform"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isTutor ? (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => void handleLeaveLocally()}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl tm-surface-subtle border tm-border tm-ink hover:opacity-90 text-xs font-bold transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98]"
                >
                  {t('Leave & rejoin later', 'مغادرة والعودة لاحقاً', 'Quitter et revenir plus tard')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleEndRoomForAll()}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98]"
                >
                  {t('End class for everyone', 'إنهاء الحصة للجميع', 'Terminer le cours pour tous')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowLeaveConfirm(false)}
                  className="w-full min-h-[40px] px-4 py-2 rounded-2xl text-xs font-semibold tm-ink-muted hover:opacity-80 transition-opacity"
                >
                  {t('Cancel', 'إلغاء', 'Annuler')}
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLeaveConfirm(false)}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-2xl tm-surface-subtle border tm-border tm-ink hover:opacity-90 text-xs font-bold transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98]"
                >
                  {t('Stay', 'البقاء', 'Rester')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleLeaveLocally()}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98]"
                >
                  {t('Leave classroom', 'مغادرة القاعة', 'Quitter la salle')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

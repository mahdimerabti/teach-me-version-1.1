/**
 * Full Live Session Recorder for both Web (Desktop/Mobile) and Android Capacitor WebView.
 * Captures the live whiteboard canvas OR active video streams + mixes local & remote audio tracks
 * into a standard downloadable WebM/MP4 recording for later review.
 */

export interface SessionRecordingOutput {
  blob: Blob;
  fileName: string;
  mimeType: string;
  durationSec: number;
}

export interface SessionRecorderHandle {
  stop: () => Promise<SessionRecordingOutput | null>;
  isSupported: boolean;
}

export interface StartSessionRecorderOptions {
  getAudioStreams: () => MediaStream[];
  getWhiteboardCanvas: () => HTMLCanvasElement | null;
  getStageVideos: () => HTMLVideoElement[];
  sessionTitle?: string;
  onTick?: (elapsedSec: number) => void;
  onError?: (message: string) => void;
}

function pickBestRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm',
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=h264,aac',
    'video/mp4'
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // continue
    }
  }
  return '';
}

function formatClock(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function drawCoverOrContain(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  dstX: number,
  dstY: number,
  dstW: number,
  dstH: number,
  mode: 'contain' | 'cover'
) {
  if (srcW <= 0 || srcH <= 0) return;
  const scale =
    mode === 'contain'
      ? Math.min(dstW / srcW, dstH / srcH)
      : Math.max(dstW / srcW, dstH / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  const x = dstX + (dstW - w) / 2;
  const y = dstY + (dstH - h) / 2;
  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(dstX, dstY, dstW, dstH);
    ctx.clip();
    ctx.drawImage(source, x, y, w, h);
  } catch {
    // Ignore transient frame decode or WebView drawImage errors
  } finally {
    ctx.restore();
  }
}

function isVideoVisible(video: HTMLVideoElement): boolean {
  if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return false;
  }
  if (video.hidden) return false;
  if (video.isConnected && typeof window !== 'undefined') {
    try {
      const style = window.getComputedStyle(video);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        parseFloat(style.opacity || '1') === 0
      ) {
        return false;
      }
      const rect = video.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return false;
      }
    } catch {
      // Fall through if computed style or layout rect is unavailable
    }
  }
  return true;
}

function selectStageVideos(getStageVideos: () => HTMLVideoElement[]): HTMLVideoElement[] {
  const domTagged =
    typeof document !== 'undefined'
      ? Array.from(document.querySelectorAll<HTMLVideoElement>('video[data-tm-record-video="true"]')).filter(
          isVideoVisible
        )
      : [];

  let candidates: HTMLVideoElement[];
  if (domTagged.length > 0) {
    candidates = domTagged;
  } else {
    const rawVisible = getStageVideos().filter(isVideoVisible);
    const rawTagged = rawVisible.filter((v) => v.getAttribute('data-tm-record-video') === 'true');
    candidates = rawTagged.length > 0 ? rawTagged : rawVisible;
  }

  // Deduplicate videos backed by the same MediaStream (e.g. duplicate fullscreen clone)
  const seenStreams = new Set<MediaProvider>();
  const unique: HTMLVideoElement[] = [];
  for (const video of candidates) {
    if (video.srcObject) {
      if (seenStreams.has(video.srcObject)) continue;
      seenStreams.add(video.srcObject);
    }
    unique.push(video);
  }
  return unique;
}

export function isSessionRecordingSupported(): boolean {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return false;
  const testCanvas = document.createElement('canvas');
  return typeof testCanvas.captureStream === 'function';
}

export function startSessionRecorder(
  options: StartSessionRecorderOptions
): SessionRecorderHandle | null {
  if (!isSessionRecordingSupported()) {
    options.onError?.('Recording is not supported on this device.');
    return null;
  }

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const width = isMobile ? 960 : 1280;
  const height = isMobile ? 540 : 720;
  const fps = isMobile ? 12 : 15;
  const videoBitsPerSecond = isMobile ? 450_000 : 850_000;
  const audioBitsPerSecond = isMobile ? 64_000 : 96_000;
  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const ctx = compCanvas.getContext('2d');
  if (!ctx) return null;

  // Keep mobile/desktop screen awake during full-lesson recordings (60-120 min)
  let wakeLockSentinel: { release: () => Promise<void> } | null = null;
  const releaseWakeLock = () => {
    const s = wakeLockSentinel;
    wakeLockSentinel = null;
    if (s) s.release().catch(() => {});
  };
  const requestWakeLock = async () => {
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeLockSentinel = await nav.wakeLock.request('screen');
      }
    } catch {
      // Wake Lock not supported or blocked
    }
  };
  void requestWakeLock();
  const handleVisibility = () => {
    if (!stopped && document.visibilityState === 'visible') {
      void requestWakeLock();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }

  // Audio mixer (combines local mic + all remote participants' audio dynamically)
  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  const connectedTrackIds = new Set<string>();
  const connectedNodes: AudioNode[] = [];

  const attachLiveAudioTracks = () => {
    if (!audioCtx || !audioDest) return;
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    const streams = options.getAudioStreams();
    for (const stream of streams) {
      if (!stream) continue;
      const audioTracks = stream.getAudioTracks();
      for (const track of audioTracks) {
        if (track.readyState !== 'live' || connectedTrackIds.has(track.id)) continue;
        try {
          const singleStream = new MediaStream([track]);
          const src = audioCtx.createMediaStreamSource(singleStream);
          src.connect(audioDest);
          connectedTrackIds.add(track.id);
          connectedNodes.push(src);
        } catch {
          // ignore unattachable track
        }
      }
    }
  };

  try {
    const AudioCtxCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtxCtor) {
      audioCtx = new AudioCtxCtor();
      audioDest = audioCtx.createMediaStreamDestination();
      // Keep audio stream alive even during silence so MediaRecorder stays synchronized
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      const osc = audioCtx.createOscillator();
      osc.connect(silentGain);
      silentGain.connect(audioDest);
      osc.start();
      connectedNodes.push(osc, silentGain);
      attachLiveAudioTracks();
    }
  } catch {
    audioCtx = null;
    audioDest = null;
  }

  const startMs = Date.now();
  let stopped = false;

  const drawFrame = () => {
    if (stopped) return;
    const elapsedSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));

    // Background
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, width, height);

    const wbCanvas = options.getWhiteboardCanvas();
    const videos = selectStageVideos(options.getStageVideos);

    if (wbCanvas && wbCanvas.width > 0 && wbCanvas.height > 0) {
      // Whiteboard full-frame + small speaker PiP in bottom-right
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      drawCoverOrContain(ctx, wbCanvas, wbCanvas.width, wbCanvas.height, 0, 0, width, height, 'contain');

      if (videos.length > 0) {
        const pipW = isMobile ? 192 : 240;
        const pipH = isMobile ? 108 : 136;
        const pipX = width - pipW - 18;
        const pipY = height - pipH - 18;
        ctx.save();
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.fillRect(pipX, pipY, pipW, pipH);
        drawCoverOrContain(
          ctx,
          videos[0],
          videos[0].videoWidth,
          videos[0].videoHeight,
          pipX,
          pipY,
          pipW,
          pipH,
          'cover'
        );
        ctx.strokeRect(pipX, pipY, pipW, pipH);
        ctx.restore();
      }
    } else if (videos.length === 1) {
      drawCoverOrContain(
        ctx,
        videos[0],
        videos[0].videoWidth,
        videos[0].videoHeight,
        0,
        0,
        width,
        height,
        'contain'
      );
    } else if (videos.length > 1) {
      // Clean 2-up or 2x2 grid for multiple cameras
      const maxTiles = Math.min(4, videos.length);
      const cols = 2;
      const rows = maxTiles > 2 ? 2 : 1;
      const tileW = width / cols;
      const tileH = height / rows;
      for (let i = 0; i < maxTiles; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        drawCoverOrContain(
          ctx,
          videos[i],
          videos[i].videoWidth,
          videos[i].videoHeight,
          col * tileW + 4,
          row * tileH + 4,
          tileW - 8,
          tileH - 8,
          'cover'
        );
      }
    } else {
      // Audio-only live class placeholder
      ctx.fillStyle = '#091747';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 32px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(options.sessionTitle || 'Teach Me Live Session', width / 2, height / 2 - 16);
      ctx.fillStyle = '#93C5FD';
      ctx.font = '500 18px Inter, system-ui, sans-serif';
      ctx.fillText(`Recording Audio • ${formatClock(elapsedSec)}`, width / 2, height / 2 + 24);
    }

    // Subtle REC badge + clock in top-left (expands cleanly for HH:MM:SS)
    const clockText = `Teach Me  ${formatClock(elapsedSec)}`;
    const badgeW = elapsedSec >= 3600 ? 174 : 152;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(16, 14, badgeW, 32);
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(32, 30, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(clockText, 44, 30);
    ctx.restore();
  };

  drawFrame();
  const frameInterval = window.setInterval(drawFrame, Math.round(1000 / fps));
  const tickInterval = window.setInterval(() => {
    if (stopped) return;
    attachLiveAudioTracks();
    options.onTick?.(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
  }, 1000);

  const canvasStream = compCanvas.captureStream(fps);
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  if (audioDest) {
    combinedTracks.push(...audioDest.stream.getAudioTracks());
  }
  const combinedStream = new MediaStream(combinedTracks);

  const mimeType = pickBestRecorderMimeType();
  const chunks: Blob[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(
      combinedStream,
      mimeType
        ? { mimeType, videoBitsPerSecond, audioBitsPerSecond }
        : { videoBitsPerSecond, audioBitsPerSecond }
    );
  } catch {
    window.clearInterval(frameInterval);
    window.clearInterval(tickInterval);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    releaseWakeLock();
    canvasStream.getTracks().forEach((t) => t.stop());
    audioCtx?.close().catch(() => {});
    options.onError?.('Unable to initialize session recorder.');
    return null;
  }

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const cleanupResources = () => {
    window.clearInterval(frameInterval);
    window.clearInterval(tickInterval);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    releaseWakeLock();
    canvasStream.getTracks().forEach((t) => t.stop());
    connectedNodes.forEach((n) => {
      try {
        n.disconnect();
      } catch {
        // ignore
      }
    });
    audioCtx?.close().catch(() => {});
  };

  recorder.onerror = () => {
    if (stopped) return;
    stopped = true;
    cleanupResources();
    options.onError?.('Recording stopped due to a device encoder error.');
  };

  // 5-second timeslice reduces chunk count 5x for reliable 60-120 min full-lesson recordings
  const TIMESLICE_MS = 5000;
  if (audioCtx && audioCtx.state === 'suspended') {
    void (async () => {
      if (audioCtx && audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      if (stopped || recorder.state !== 'inactive') return;
      try {
        recorder.start(TIMESLICE_MS);
      } catch {
        stopped = true;
        cleanupResources();
        options.onError?.('Could not start recording on this device.');
      }
    })();
  } else {
    try {
      recorder.start(TIMESLICE_MS);
    } catch {
      stopped = true;
      cleanupResources();
      options.onError?.('Could not start recording on this device.');
      return null;
    }
  }

  const stop = (): Promise<SessionRecordingOutput | null> => {
    if (stopped) return Promise.resolve(null);
    stopped = true;
    window.clearInterval(frameInterval);
    window.clearInterval(tickInterval);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    releaseWakeLock();

    return new Promise((resolve) => {
      const cleanup = () => {
        canvasStream.getTracks().forEach((t) => t.stop());
        connectedNodes.forEach((n) => {
          try {
            n.disconnect();
          } catch {
            // ignore
          }
        });
        audioCtx?.close().catch(() => {});
      };

      const finalize = () => {
        cleanup();
        const finalMime = recorder.mimeType || mimeType || 'video/webm';
        const blob = new Blob(chunks, { type: finalMime });
        if (blob.size === 0) {
          resolve(null);
          return;
        }
        const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
        const durationSec = Math.max(1, Math.round((Date.now() - startMs) / 1000));
        resolve({
          blob,
          fileName: `teachme-session-${stamp}.${ext}`,
          mimeType: finalMime,
          durationSec
        });
      };

      if (recorder.state === 'inactive') {
        finalize();
        return;
      }

      recorder.onstop = finalize;
      recorder.onerror = () => {
        cleanup();
        resolve(null);
      };
      try {
        recorder.stop();
      } catch {
        finalize();
      }
    });
  };

  return { stop, isSupported: true };
}

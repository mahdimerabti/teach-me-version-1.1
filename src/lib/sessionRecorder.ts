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
  const m = Math.floor(sec / 60);
  const s = sec % 60;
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
  ctx.beginPath();
  ctx.rect(dstX, dstY, dstW, dstH);
  ctx.clip();
  ctx.drawImage(source, x, y, w, h);
  ctx.restore();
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

  const width = 1280;
  const height = 720;
  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const ctx = compCanvas.getContext('2d');
  if (!ctx) return null;

  // Audio mixer (combines local mic + all remote participants' audio dynamically)
  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  const connectedTrackIds = new Set<string>();
  const connectedNodes: AudioNode[] = [];

  const attachLiveAudioTracks = () => {
    if (!audioCtx || !audioDest) return;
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
    const videos = options
      .getStageVideos()
      .filter((v) => v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0);

    if (wbCanvas && wbCanvas.width > 0 && wbCanvas.height > 0) {
      // Whiteboard full-frame + small speaker PiP in bottom-right
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      drawCoverOrContain(ctx, wbCanvas, wbCanvas.width, wbCanvas.height, 0, 0, width, height, 'contain');

      if (videos.length > 0) {
        const pipW = 240;
        const pipH = 136;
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

    // Subtle REC badge + clock in top-left
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(16, 14, 152, 32);
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(32, 30, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Teach Me  ${formatClock(elapsedSec)}`, 44, 30);
    ctx.restore();
  };

  drawFrame();
  const frameInterval = window.setInterval(drawFrame, Math.round(1000 / 15));
  const tickInterval = window.setInterval(() => {
    if (stopped) return;
    attachLiveAudioTracks();
    options.onTick?.(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
  }, 1000);

  const canvasStream = compCanvas.captureStream(15);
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
        ? { mimeType, videoBitsPerSecond: 1_400_000, audioBitsPerSecond: 96_000 }
        : { videoBitsPerSecond: 1_400_000, audioBitsPerSecond: 96_000 }
    );
  } catch {
    window.clearInterval(frameInterval);
    window.clearInterval(tickInterval);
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

  recorder.start(1000);

  const stop = (): Promise<SessionRecordingOutput | null> => {
    if (stopped) return Promise.resolve(null);
    stopped = true;
    window.clearInterval(frameInterval);
    window.clearInterval(tickInterval);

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

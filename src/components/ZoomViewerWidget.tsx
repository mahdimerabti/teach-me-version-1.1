import { useState, useRef, useEffect, useCallback, type ReactNode } from 'react';
import { makeT } from '../i18n';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  Eraser,
  Trash2,
  PenTool,
  Highlighter,
  Shapes,
  StickyNote,
  Crosshair,
  Undo2,
  Redo2,
  Palette,
  Eye,
  Radio,
  AlertTriangle,
  Hand,
  MousePointer2,
  ImagePlus,
  Type,
  RotateCw,
  ArrowUp,
  ArrowDown,
  SlidersHorizontal,
  Loader2,
  Check,
  X,
  Pencil,
  Grid3x3,
  Download,
  FileImage,
  Printer,
  Users,
  Navigation,
  Minus,
  MoveUpRight,
  Square,
  Circle,
  Triangle,
  Sparkles,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Copy,
  Lock,
  Unlock,
  FileText,
  ChevronLeft,
  ChevronRight,
  Plus,
  CheckSquare
} from 'lucide-react';
import {
  compressAndUploadWhiteboardImage,
  uploadWhiteboardJpegBlob,
  getWhiteboardMediaSignedUrl,
  invalidateWhiteboardMediaSignedUrl,
  type WhiteboardObjectPayload,
  type WhiteboardStrokePayload,
  type WhiteboardStrokePoint,
  type WhiteboardSyncEvent
} from '../lib/meetingService';
import {
  HIGHLIGHTER_COLORS,
  STICKY_COLORS,
  BOARD_FONTS,
  getStickyPalette,
  isHighlighterColor,
  encodeStrokeColor,
  decodeStrokeColor,
  getStrokeZIndex,
  encodeObjectColorAndFont,
  decodeObjectColorAndFont,
  isObjectLocked,
  setObjectLocked,
  isStrokeLocked,
  setStrokeLocked,
  getPageIndexForX,
  getStrokePageIndex,
  getObjectPageIndex,
  getPageOriginX,
  generateShapePoints,
  stabilizeStrokePoint,
  beautifyStrokePoints,
  getStrokeBounds,
  hitTestStroke,
  transformStrokePoints,
  drawStudyBackground,
  drawStickyNoteObject,
  drawLaserPointer,
  renderBoardToDataUrl,
  type ShapeKind,
  type StudyBackground,
  type LaserTrailPoint,
  type PenStyle,
  type BoardFontKey,
  type BoardTextAlign
} from '../lib/whiteboardTools';
import {
  dataUrlToBlob,
  imageDataUrlToPdfBlob,
  imageDataUrlsToMultiPagePdfBlob,
  saveBlobToDevice
} from '../lib/fileExport';
import { renderPdfFileToPageImages } from '../lib/pdfImport';

interface Props {
  roomId?: string;
  language: 'en' | 'ar' | 'fr';
  onClose?: () => void;
  isEmbedded?: boolean;
  currentUserId?: string;
  currentUserName?: string;
  canDraw?: boolean;
  isTutor?: boolean;
  onBroadcastEvent?: (event: WhiteboardSyncEvent) => Promise<boolean> | void;
  incomingSyncEvent?: WhiteboardSyncEvent | null;
  incomingEvent?: WhiteboardSyncEvent | null;
  initialStrokes?: WhiteboardStrokePayload[];
  initialObjects?: WhiteboardObjectPayload[];
  registerSyncHandler?: (handler: (ev: WhiteboardSyncEvent) => void) => () => void;
  onCanvasStreamReady?: (stream: MediaStream | null) => void;
  isStreamingCanvas?: boolean;
  onToggleStreamCanvas?: () => void;
}

type ToolMode =
  | 'select'
  | 'hand'
  | 'draw'
  | 'highlight'
  | 'shape'
  | 'sticky'
  | 'text'
  | 'erase'
  | 'laser';

type PopoverKind = 'none' | 'color' | 'size' | 'shape' | 'bg' | 'export';

interface EditingOverlayState {
  id?: string;
  kind: 'text' | 'sticky';
  worldX: number;
  worldY: number;
  width?: number;
  height?: number;
  color?: string;
  fontSize?: number;
  value: string;
}

const PRESET_COLORS = [
  { hex: '#091747', label: 'Ink Navy' },
  { hex: '#2563EB', label: 'Primary Blue' },
  { hex: '#DC2626', label: 'Crimson Red' },
  { hex: '#059669', label: 'Emerald Green' },
  { hex: '#F59E0B', label: 'Amber' },
  { hex: '#0EA5E9', label: 'Sky Blue' },
  { hex: '#DB2777', label: 'Rose' },
  { hex: '#0D9488', label: 'Teal' }
];

const HIGHLIGHTER_SWATCHES = [
  { color: HIGHLIGHTER_COLORS[0], preview: '#FACC15', label: 'Yellow Highlighter' },
  { color: HIGHLIGHTER_COLORS[1], preview: '#60A5FA', label: 'Blue Highlighter' },
  { color: HIGHLIGHTER_COLORS[2], preview: '#34D399', label: 'Green Highlighter' },
  { color: HIGHLIGHTER_COLORS[3], preview: '#F472B6', label: 'Pink Highlighter' },
  { color: HIGHLIGHTER_COLORS[4], preview: '#FB923C', label: 'Orange Highlighter' }
];

const PEN_SIZE_PRESETS = [2, 5, 10, 16];
const HIGHLIGHTER_SIZE_PRESETS = [12, 20, 28, 40];
const ERASER_SIZE_PRESETS = [12, 22, 34, 48];
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 4.0;
const STICKY_DEFAULT_W = 220;
const STICKY_DEFAULT_H = 170;

const PILL_CHROME =
  'bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-[0_2px_10px_rgba(15,23,42,0.06),0_1px_2px_rgba(15,23,42,0.04)] rounded-xl';
const TOOL_ACTIVE = 'bg-[#EFF6FF] text-[#2563EB] ring-1 ring-[#2563EB]/25';
const TOOL_IDLE = 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900';
const BTN_PRESS =
  'transition-[transform,background-color,color,border-color] duration-150 ease-out active:scale-[0.95]';

function genId(prefix: string): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

function isStudyBackground(val: string): val is StudyBackground {
  return val === 'plain' || val === 'dots' || val === 'grid' || val === 'lined';
}

function traceSmoothPath(ctx: CanvasRenderingContext2D, pts: WhiteboardStrokePoint[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

function drawSmoothStroke(ctx: CanvasRenderingContext2D, stroke: WhiteboardStrokePayload) {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  try {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'source-over';

    const isErase = stroke.mode === 'erase';
    const decoded = isErase
      ? { color: '#FFFFFF', style: 'smooth' as PenStyle }
      : decodeStrokeColor(stroke.color);
    const w = Math.max(1, stroke.width);

    ctx.strokeStyle = decoded.color;
    ctx.fillStyle = decoded.color;
    ctx.lineWidth = w;

    if (pts.length === 1) {
      if (decoded.style === 'pencil') ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, w / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (decoded.style === 'calligraphy') {
      const nibAngle = Math.PI / 4;
      let prevMidX = pts[0].x;
      let prevMidY = pts[0].y;
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const dirFactor = 0.42 + 0.88 * Math.abs(Math.sin(angle - nibAngle));
        const velFactor = Math.max(0.75, Math.min(1.12, 1.08 - dist * 0.008));
        ctx.lineWidth = Math.max(1, w * dirFactor * velFactor);

        const nextMidX = i < pts.length - 1 ? (p0.x + p1.x) / 2 : p1.x;
        const nextMidY = i < pts.length - 1 ? (p0.y + p1.y) / 2 : p1.y;
        ctx.beginPath();
        ctx.moveTo(prevMidX, prevMidY);
        ctx.quadraticCurveTo(p0.x, p0.y, nextMidX, nextMidY);
        ctx.stroke();
        prevMidX = nextMidX;
        prevMidY = nextMidY;
      }
      return;
    }

    if (decoded.style === 'pencil') {
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = Math.max(1, w * 0.9);
      traceSmoothPath(ctx, pts);
      ctx.stroke();

      const off = Math.max(0.6, w * 0.16);
      ctx.translate(off, off * 0.7);
      ctx.globalAlpha = 0.34;
      ctx.lineWidth = Math.max(1, w * 0.55);
      traceSmoothPath(ctx, pts);
      ctx.stroke();
      return;
    }

    if (decoded.style === 'dashed') {
      ctx.setLineDash([Math.max(6, w * 2.4), Math.max(5, w * 1.8)]);
      traceSmoothPath(ctx, pts);
      ctx.stroke();
      return;
    }

    if (decoded.style === 'filled') {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      return;
    }

    traceSmoothPath(ctx, pts);
    ctx.stroke();
  } finally {
    ctx.setLineDash([]);
    ctx.restore();
  }
}

export default function ZoomViewerWidget({
  roomId = 'default-room',
  language,
  onClose,
  isEmbedded = false,
  currentUserId = 'local-user',
  currentUserName,
  canDraw = false,
  isTutor = false,
  onBroadcastEvent,
  incomingSyncEvent,
  incomingEvent,
  initialStrokes,
  initialObjects,
  registerSyncHandler,
  onCanvasStreamReady,
  isStreamingCanvas = false,
  onToggleStreamCanvas
}: Props) {
  const t = makeT(language);

  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const compositeCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const pdfImportAbortRef = useRef<AbortController | null>(null);
  const customColorInputRef = useRef<HTMLInputElement>(null);

  // Active tool & styling
  const [tool, setTool] = useState<ToolMode>(canDraw ? 'draw' : 'hand');
  const [penColor, setPenColor] = useState('#091747');
  const [penWidth, setPenWidth] = useState(4);
  const [penStyle, setPenStyle] = useState<PenStyle>('smooth');
  const [smartDraw, setSmartDraw] = useState(true);
  const [boardFont, setBoardFont] = useState<BoardFontKey>('sans');
  const [highlighterColor, setHighlighterColor] = useState<string>(HIGHLIGHTER_COLORS[0]);
  const [highlighterWidth, setHighlighterWidth] = useState(20);
  const [eraserWidth, setEraserWidth] = useState(22);
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rect');
  const [stickyColor, setStickyColor] = useState<string>(STICKY_COLORS[0]);
  const [bgMode, setBgMode] = useState<StudyBackground>('dots');
  const [openPopover, setOpenPopover] = useState<PopoverKind>('none');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [importingPdfProgress, setImportingPdfProgress] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Multi-page / Slides state (each page occupies PAGE_STRIDE_X horizontal world space)
  const [currentPage, setCurrentPage] = useState(0);
  const currentPageRef = useRef(0);
  const [explicitPageCount, setExplicitPageCount] = useState(1);
  const pageCamerasRef = useRef<Map<number, { x: number; y: number; zoom: number }>>(new Map());

  // Miro "Bring Everyone" / Knowunity "Follow Teacher" state
  const [followTeacher, setFollowTeacher] = useState(true);
  const [hasTeacherViewport, setHasTeacherViewport] = useState(false);
  const [viewportSyncNotice, setViewportSyncNotice] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  // Infinite camera state: world -> screen: sx = wx * zoom + x
  const [camera, setCamera] = useState({ x: 0, y: 0, zoom: 1 });
  const cameraRef = useRef(camera);
  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  const bgModeRef = useRef<StudyBackground>(bgMode);
  useEffect(() => {
    bgModeRef.current = bgMode;
  }, [bgMode]);

  const followTeacherRef = useRef(followTeacher);
  useEffect(() => {
    followTeacherRef.current = followTeacher;
  }, [followTeacher]);

  const lastTeacherViewportRef = useRef<{
    scale?: number;
    position?: { x: number; y: number };
    centerX?: number;
    centerY?: number;
    worldW?: number;
    worldH?: number;
  } | null>(null);
  const viewportNoticeTimerRef = useRef<number | null>(null);
  const activeHandleCleanupRef = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      activeHandleCleanupRef.current?.();
    },
    []
  );

  // Board content state
  const [strokes, setStrokes] = useState<WhiteboardStrokePayload[]>(() => initialStrokes ?? []);
  const [redoStack, setRedoStack] = useState<WhiteboardStrokePayload[]>([]);
  const [objects, setObjects] = useState<WhiteboardObjectPayload[]>(() => initialObjects ?? []);
  const maxPageFromContent = (() => {
    let maxP = 0;
    for (const o of objects) {
      const p = getObjectPageIndex(o);
      if (p > maxP) maxP = p;
    }
    for (const s of strokes) {
      const p = getStrokePageIndex(s);
      if (p > maxP) maxP = p;
    }
    return maxP;
  })();
  const totalPages = Math.max(explicitPageCount, currentPage + 1, maxPageFromContent + 1);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [multiSelection, setMultiSelection] = useState<{
    objectIds: string[];
    strokeIds: string[];
  }>({ objectIds: [], strokeIds: [] });
  const [marqueeRect, setMarqueeRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const clipboardRef = useRef<{
    objects: WhiteboardObjectPayload[];
    strokes: WhiteboardStrokePayload[];
    pasteCount: number;
  } | null>(null);
  const [editingText, setEditingText] = useState<EditingOverlayState | null>(null);
  const textEditorRef = useRef<HTMLTextAreaElement | null>(null);
  const editingTextRef = useRef<EditingOverlayState | null>(null);
  useEffect(() => {
    editingTextRef.current = editingText;
    if (editingText) {
      const id = requestAnimationFrame(() => {
        const el = textEditorRef.current;
        if (el) {
          el.focus();
          const len = el.value.length;
          try {
            el.setSelectionRange(len, len);
          } catch (_) {}
        }
      });
      return () => cancelAnimationFrame(id);
    }
  }, [editingText?.id, editingText?.kind, Boolean(editingText)]);

  const strokesRef = useRef<WhiteboardStrokePayload[]>(strokes);
  const redoStackRef = useRef<WhiteboardStrokePayload[]>(redoStack);
  const objectsRef = useRef<WhiteboardObjectPayload[]>(objects);
  const isMountedRef = useRef(true);
  const retriedStoragePathsRef = useRef<Set<string>>(new Set());
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const activeStrokeRef = useRef<WhiteboardStrokePayload | null>(null);
  const previewShapeRef = useRef<WhiteboardStrokePayload | null>(null);
  const shapeStartWorldRef = useRef<WhiteboardStrokePoint | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const spacePressedRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const laserRafIdRef = useRef<number | null>(null);
  const lastEphemeralBroadcastRef = useRef<number>(0);
  const lastLaserBroadcastRef = useRef<number>(0);
  const lastLaserPointRef = useRef<WhiteboardStrokePoint | null>(null);
  const isLaserActiveRef = useRef(false);

  // Active laser trails keyed by senderId
  const laserTrailsRef = useRef<
    Map<string, { senderName: string; points: LaserTrailPoint[] }>
  >(new Map());

  // Multi-touch pan / pinch tracking
  const touchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    camX: number;
    camY: number;
    camZoom: number;
  } | null>(null);

  // Single-pointer pan / object manipulation tracking
  const dragActionRef = useRef<
    | null
    | { kind: 'pan'; startX: number; startY: number; camX: number; camY: number }
    | {
        kind: 'move-obj';
        objId: string;
        startWorldX: number;
        startWorldY: number;
        origX: number;
        origY: number;
      }
    | {
        kind: 'move-stroke';
        strokeId: string;
        startWorldX: number;
        startWorldY: number;
        origPoints: WhiteboardStrokePoint[];
      }
    | {
        kind: 'resize-obj';
        objId: string;
        startWorldX: number;
        startWorldY: number;
        origW: number;
        origH: number;
        aspect: number;
      }
    | {
        kind: 'rotate-obj';
        objId: string;
        centerX: number;
        centerY: number;
        startAngle: number;
        origRot: number;
      }
    | {
        kind: 'marquee';
        startWorldX: number;
        startWorldY: number;
      }
    | {
        kind: 'move-group';
        startWorldX: number;
        startWorldY: number;
        origObjects: Array<{ id: string; x: number; y: number }>;
        origStrokes: Array<{ id: string; points: WhiteboardStrokePoint[] }>;
      }
  >(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (laserRafIdRef.current !== null) {
        window.cancelAnimationFrame(laserRafIdRef.current);
        laserRafIdRef.current = null;
      }
      if (viewportNoticeTimerRef.current !== null) {
        window.clearTimeout(viewportNoticeTimerRef.current);
        viewportNoticeTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  useEffect(() => {
    redoStackRef.current = redoStack;
  }, [redoStack]);

  useEffect(() => {
    objectsRef.current = objects;
  }, [objects]);

  useEffect(() => {
    if (initialStrokes && initialStrokes.length > 0 && strokesRef.current.length === 0) {
      strokesRef.current = initialStrokes;
      setStrokes(initialStrokes);
    }
  }, [initialStrokes]);

  useEffect(() => {
    if (initialObjects && initialObjects.length > 0 && objectsRef.current.length === 0) {
      objectsRef.current = initialObjects;
      setObjects(initialObjects);
    }
  }, [initialObjects]);

  // Switch to hand tool if drawing permission is revoked, and auto-switch to draw when granted
  const prevCanDrawRef = useRef(canDraw);
  useEffect(() => {
    const wasCanDraw = prevCanDrawRef.current;
    prevCanDrawRef.current = canDraw;

    if (!canDraw) {
      if (activeStrokeRef.current) {
        activeStrokeRef.current = null;
        activePointerIdRef.current = null;
      }
      previewShapeRef.current = null;
      shapeStartWorldRef.current = null;
      isLaserActiveRef.current = false;
      setSelectedObjectId(null);
      setSelectedStrokeId(null);
      setMultiSelection({ objectIds: [], strokeIds: [] });
      setMarqueeRect(null);
      setEditingText(null);
      setOpenPopover('none');
      setTool('hand');
    } else if ((!wasCanDraw && !isTutor) || isTutor) {
      setTool((cur) => (cur === 'hand' ? 'draw' : cur));
    }
  }, [canDraw, isTutor]);

  const disableFollowOnManualNav = useCallback(() => {
    if (!isTutor && followTeacherRef.current) {
      followTeacherRef.current = false;
      setFollowTeacher(false);
    }
  }, [isTutor]);

  const screenToWorld = useCallback((clientX: number, clientY: number): WhiteboardStrokePoint => {
    const canvas = canvasRef.current;
    const cam = cameraRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: Math.round(((sx - cam.x) / cam.zoom) * 10) / 10,
      y: Math.round(((sy - cam.y) / cam.zoom) * 10) / 10
    };
  }, []);

  const drawObjectOnCtx = useCallback(
    (ctx: CanvasRenderingContext2D, obj: WhiteboardObjectPayload) => {
      if (obj.kind === 'sticky') {
        drawStickyNoteObject(ctx, obj);
        return;
      }

      ctx.save();
      const cx = obj.x + obj.width / 2;
      const cy = obj.y + obj.height / 2;
      ctx.translate(cx, cy);
      if (obj.rotation) {
        ctx.rotate((obj.rotation * Math.PI) / 180);
      }

      if (obj.kind === 'image') {
        const url = obj.signedUrl || '';
        const cached = url ? imageCacheRef.current.get(url) : undefined;
        if (cached && cached.complete && cached.naturalWidth > 0) {
          ctx.drawImage(cached, -obj.width / 2, -obj.height / 2, obj.width, obj.height);
        } else {
          ctx.fillStyle = '#F8FAFC';
          ctx.strokeStyle = '#CBD5E1';
          ctx.lineWidth = 1.5;
          ctx.fillRect(-obj.width / 2, -obj.height / 2, obj.width, obj.height);
          ctx.strokeRect(-obj.width / 2, -obj.height / 2, obj.width, obj.height);
        }
      } else if (obj.kind === 'text' && obj.textContent) {
        const fontSize = obj.fontSize || 22;
        const text = String(obj.textContent);
        const isRtl = /[\u0600-\u06FF]/.test(text);
        const { color, cssFamily, bold, italic, align } = decodeObjectColorAndFont(obj.color);
        const weight = bold ? '700' : '500';
        const italicPrefix = italic ? 'italic ' : '';
        ctx.font = `${italicPrefix}${weight} ${fontSize}px ${cssFamily}`;
        ctx.fillStyle = color || '#091747';
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        if ('direction' in ctx) {
          ctx.direction = isRtl ? 'rtl' : 'ltr';
        }
        const lines = text.split('\n');
        const lineHeight = fontSize * 1.35;
        const startY = -((lines.length - 1) * lineHeight) / 2;
        const drawX =
          align === 'left'
            ? -obj.width / 2 + 12
            : align === 'right'
            ? obj.width / 2 - 12
            : 0;
        lines.forEach((line, idx) => {
          ctx.fillText(line, drawX, startY + idx * lineHeight);
        });
      }
      ctx.restore();
    },
    []
  );

  const redrawCanvas = useCallback((): boolean => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width));
    const cssH = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const cam = cameraRef.current;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Knowunity study paper background (plain / dots / math grid / lined)
    drawStudyBackground(ctx, bgModeRef.current, cssW, cssH, cam);

    // Apply infinite world transform
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.zoom, cam.zoom);

    // 1. Unified z-order rendering across objects (images, sticky notes, text) and strokes/shapes
    type CanvasLayerItem =
      | { kind: 'obj'; z: number; idx: number; obj: WhiteboardObjectPayload }
      | { kind: 'stroke'; z: number; idx: number; stroke: WhiteboardStrokePayload };
    const layerItems: CanvasLayerItem[] = [];
    const curObjects = objectsRef.current;
    const allStrokes = strokesRef.current;
    const activePage = currentPageRef.current;
    for (let i = 0; i < curObjects.length; i++) {
      if (getObjectPageIndex(curObjects[i]) !== activePage) continue;
      layerItems.push({ kind: 'obj', z: curObjects[i].zIndex ?? 1, idx: i, obj: curObjects[i] });
    }
    for (let i = 0; i < allStrokes.length; i++) {
      if (getStrokePageIndex(allStrokes[i]) !== activePage) continue;
      layerItems.push({
        kind: 'stroke',
        z: getStrokeZIndex(allStrokes[i]),
        idx: i,
        stroke: allStrokes[i]
      });
    }
    layerItems.sort(
      (a, b) => a.z - b.z || (a.kind === b.kind ? a.idx - b.idx : a.kind === 'obj' ? -1 : 1)
    );
    for (let i = 0; i < layerItems.length; i++) {
      const item = layerItems[i];
      if (item.kind === 'obj') {
        drawObjectOnCtx(ctx, item.obj);
      } else {
        drawSmoothStroke(ctx, item.stroke);
      }
    }

    // 2. Render in-progress active stroke or shape preview on top
    if (activeStrokeRef.current) {
      drawSmoothStroke(ctx, activeStrokeRef.current);
    }
    if (previewShapeRef.current) {
      drawSmoothStroke(ctx, previewShapeRef.current);
    }

    // 4. Render active laser pointer trails (ephemeral, never persisted)
    let hasActiveLaser = false;
    if (laserTrailsRef.current.size > 0) {
      const nowMs = Date.now();
      for (const [senderId, trail] of Array.from(laserTrailsRef.current.entries())) {
        const stillVisible = drawLaserPointer(ctx, trail.points, trail.senderName, nowMs, cam.zoom);
        if (stillVisible) {
          hasActiveLaser = true;
        } else {
          laserTrailsRef.current.delete(senderId);
        }
      }
    }

    ctx.restore();

    // Update hidden WebRTC composite stream canvas if active
    const comp = compositeCanvasRef.current;
    if (comp) {
      const cctx = comp.getContext('2d');
      if (cctx) {
        cctx.save();
        cctx.fillStyle = '#FFFFFF';
        cctx.fillRect(0, 0, comp.width, comp.height);
        cctx.drawImage(canvas, 0, 0, comp.width, comp.height);
        cctx.restore();
      }
    }

    return hasActiveLaser;
  }, [drawObjectOnCtx]);

  const scheduleRedraw = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      redrawCanvas();
    });
  }, [redrawCanvas]);

  // Dedicated RAF loop that runs ONLY while at least one laser trail is visible (0 idle CPU)
  const ensureLaserLoop = useCallback(() => {
    if (laserRafIdRef.current !== null) return;
    const tick = () => {
      laserRafIdRef.current = null;
      if (!isMountedRef.current) return;
      const stillActive = redrawCanvas();
      if (stillActive) {
        laserRafIdRef.current = window.requestAnimationFrame(tick);
      }
    };
    laserRafIdRef.current = window.requestAnimationFrame(tick);
  }, [redrawCanvas]);

  // Lazy-load image elements only for currentPage ± 1 and evict distant/removed entries to bound RAM
  useEffect(() => {
    const activeSignedUrls = new Set<string>();
    objects.forEach((obj) => {
      if (obj.kind !== 'image') return;
      const objPage = getObjectPageIndex(obj);
      if (Math.abs(objPage - currentPage) > 1) return;

      if (obj.signedUrl) {
        const signedUrl = obj.signedUrl;
        activeSignedUrls.add(signedUrl);
        if (!imageCacheRef.current.has(signedUrl)) {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            if (isMountedRef.current) scheduleRedraw();
          };
          img.onerror = () => {
            imageCacheRef.current.delete(signedUrl);
            const storagePath = obj.storagePath;
            if (!storagePath || retriedStoragePathsRef.current.has(storagePath)) return;
            retriedStoragePathsRef.current.add(storagePath);
            invalidateWhiteboardMediaSignedUrl(storagePath);
            getWhiteboardMediaSignedUrl(storagePath).then((freshUrl) => {
              if (!isMountedRef.current || !freshUrl || freshUrl === signedUrl) return;
              setObjects((prev) => {
                const next = prev.map((item) =>
                  item.id === obj.id || (item.storagePath && item.storagePath === storagePath)
                    ? { ...item, signedUrl: freshUrl }
                    : item
                );
                objectsRef.current = next;
                return next;
              });
            });
          };
          img.src = signedUrl;
          imageCacheRef.current.set(signedUrl, img);
        }
      } else if (obj.storagePath) {
        const storagePath = obj.storagePath;
        getWhiteboardMediaSignedUrl(storagePath).then((url) => {
          if (!isMountedRef.current || !url) return;
          setObjects((prev) => {
            const next = prev.map((item) =>
              item.id === obj.id ? { ...item, signedUrl: url } : item
            );
            objectsRef.current = next;
            return next;
          });
        });
      }
    });

    // Evict cached images outside currentPage ± 1 (keep at most 12 entries)
    for (const [cachedUrl, cachedImg] of Array.from(imageCacheRef.current.entries())) {
      if (!activeSignedUrls.has(cachedUrl)) {
        cachedImg.onload = null;
        cachedImg.onerror = null;
        cachedImg.src = '';
        imageCacheRef.current.delete(cachedUrl);
      }
    }
  }, [objects, currentPage, scheduleRedraw]);

  // Abort any in-flight PDF import and release cached images on unmount
  useEffect(() => {
    return () => {
      pdfImportAbortRef.current?.abort();
      pdfImportAbortRef.current = null;
      for (const img of imageCacheRef.current.values()) {
        img.onload = null;
        img.onerror = null;
        img.src = '';
      }
      imageCacheRef.current.clear();
    };
  }, []);

  // ResizeObserver keeps infinite canvas sharp on phone rotation / window resize
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') {
      scheduleRedraw();
      return;
    }
    const ro = new ResizeObserver(() => scheduleRedraw());
    ro.observe(stage);
    return () => ro.disconnect();
  }, [scheduleRedraw]);

  useEffect(() => {
    scheduleRedraw();
  }, [strokes, objects, camera, bgMode, currentPage, scheduleRedraw]);

  // Expose WebRTC board stream
  useEffect(() => {
    if (!onCanvasStreamReady || !compositeCanvasRef.current) return;
    let stream: MediaStream | null = null;
    try {
      const comp = compositeCanvasRef.current;
      if (typeof comp.captureStream === 'function') {
        stream = comp.captureStream(20);
        onCanvasStreamReady(stream);
      }
    } catch (_) {
      onCanvasStreamReady(null);
    }
    return () => {
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
      }
      onCanvasStreamReady(null);
    };
  }, [onCanvasStreamReady]);

  const computeCameraFromViewportEvent = useCallback(
    (vp: {
      scale?: number;
      position?: { x: number; y: number };
      centerX?: number;
      centerY?: number;
      worldW?: number;
      worldH?: number;
    }) => {
      const worldW = Number(vp.worldW);
      const worldH = Number(vp.worldH);
      const centerX = Number(vp.centerX);
      const centerY = Number(vp.centerY);
      const rect = stageRef.current?.getBoundingClientRect();
      const stageW = rect?.width || 0;
      const stageH = rect?.height || 0;

      if (
        Number.isFinite(worldW) &&
        Number.isFinite(worldH) &&
        worldW > 0 &&
        worldH > 0 &&
        Number.isFinite(centerX) &&
        Number.isFinite(centerY) &&
        stageW > 0 &&
        stageH > 0
      ) {
        const fitZoom = Math.min(
          MAX_ZOOM,
          Math.max(MIN_ZOOM, Math.min(stageW / worldW, stageH / worldH))
        );
        return {
          zoom: Number(fitZoom.toFixed(3)),
          x: stageW / 2 - centerX * fitZoom,
          y: stageH / 2 - centerY * fitZoom
        };
      }

      return {
        zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(vp.scale) || 1)),
        x: Number(vp.position?.x) || 0,
        y: Number(vp.position?.y) || 0
      };
    },
    []
  );

  // Apply incoming realtime whiteboard events losslessly
  const applySyncEvent = useCallback(
    (ev: WhiteboardSyncEvent) => {
      if (ev.type === 'sync-history') {
        const incomingIds = new Set(ev.strokes.map((s) => s.id));
        const localOnly = strokesRef.current.filter((s) => !incomingIds.has(s.id));
        const merged = localOnly.length > 0 ? [...ev.strokes, ...localOnly] : ev.strokes;
        strokesRef.current = merged;
        redoStackRef.current = [];
        setStrokes(merged);
        setRedoStack([]);
      } else if (ev.type === 'sync-objects') {
        setObjects((prev) => {
          const prevById = new Map(prev.map((o) => [o.id, o]));
          const incIds = new Set(ev.objects.map((o) => o.id));
          const mergedRemote = ev.objects.map((inc) => {
            const existing = prevById.get(inc.id);
            if (
              existing &&
              existing.storagePath &&
              existing.storagePath === inc.storagePath &&
              existing.signedUrl
            ) {
              return { ...inc, signedUrl: existing.signedUrl };
            }
            return inc;
          });
          const localOnly = prev.filter((o) => !incIds.has(o.id));
          const next = localOnly.length > 0 ? [...mergedRemote, ...localOnly] : mergedRemote;
          objectsRef.current = next;
          return next;
        });
      } else if (ev.type === 'stroke') {
        const incoming = ev.stroke;
        setStrokes((prev) => {
          if (prev.some((s) => s.id === incoming.id)) return prev;
          const next = [...prev, incoming];
          strokesRef.current = next;
          return next;
        });
      } else if (ev.type === 'stroke-update') {
        const incoming = ev.stroke;
        setStrokes((prev) => {
          const exists = prev.some((s) => s.id === incoming.id);
          const next = exists
            ? prev.map((s) => (s.id === incoming.id ? incoming : s))
            : [...prev, incoming];
          strokesRef.current = next;
          return next;
        });
      } else if (ev.type === 'stroke-delete') {
        setStrokes((prev) => {
          const next = prev.filter((s) => s.id !== ev.strokeId);
          strokesRef.current = next;
          return next;
        });
        setSelectedStrokeId((cur) => (cur === ev.strokeId ? null : cur));
      } else if (ev.type === 'object-upsert') {
        const inc = ev.object;
        setObjects((prev) => {
          const existing = prev.find((o) => o.id === inc.id);
          if (!existing) {
            const next = [...prev, inc];
            objectsRef.current = next;
            return next;
          }
          const sameStoragePath =
            Boolean(existing.storagePath) && existing.storagePath === inc.storagePath;
          const merged: WhiteboardObjectPayload = {
            ...existing,
            ...inc,
            signedUrl: sameStoragePath
              ? existing.signedUrl || inc.signedUrl
              : inc.signedUrl || existing.signedUrl
          };
          const next = prev.map((o) => (o.id === inc.id ? merged : o));
          objectsRef.current = next;
          return next;
        });
      } else if (ev.type === 'object-delete') {
        setObjects((prev) => {
          const next = prev.filter((o) => o.id !== ev.objectId);
          objectsRef.current = next;
          return next;
        });
        setSelectedObjectId((cur) => (cur === ev.objectId ? null : cur));
      } else if (ev.type === 'undo') {
        const targetId = ev.strokeId;
        const found = strokesRef.current.find((s) => s.id === targetId);
        if (found) {
          const nextStrokes = strokesRef.current.filter((s) => s.id !== targetId);
          strokesRef.current = nextStrokes;
          setStrokes(nextStrokes);
          setRedoStack((r) => {
            if (r.some((x) => x.id === found.id)) return r;
            const nextRedo = [...r, found];
            redoStackRef.current = nextRedo;
            return nextRedo;
          });
        }
      } else if (ev.type === 'redo') {
        const targetId = ev.strokeId;
        const evStroke =
          'stroke' in ev ? (ev as { stroke?: WhiteboardStrokePayload }).stroke : undefined;
        const fromRedo = redoStackRef.current.find((s) => s.id === targetId);
        const restored = evStroke || fromRedo;
        if (restored) {
          setStrokes((s) => {
            if (s.some((x) => x.id === restored.id)) return s;
            const next = [...s, restored];
            strokesRef.current = next;
            return next;
          });
          if (fromRedo) {
            setRedoStack((r) => {
              const next = r.filter((x) => x.id !== targetId);
              redoStackRef.current = next;
              return next;
            });
          }
        }
      } else if (ev.type === 'clear') {
        strokesRef.current = [];
        redoStackRef.current = [];
        objectsRef.current = [];
        setStrokes([]);
        setRedoStack([]);
        setObjects([]);
        setSelectedObjectId(null);
        setSelectedStrokeId(null);
        setMultiSelection({ objectIds: [], strokeIds: [] });
        currentPageRef.current = 0;
        setCurrentPage(0);
        setExplicitPageCount(1);
        pageCamerasRef.current.clear();
        setCamera({ x: 0, y: 0, zoom: 1 });
      } else if (ev.type === 'material') {
        if (isStudyBackground(ev.materialId)) {
          bgModeRef.current = ev.materialId;
          setBgMode(ev.materialId);
        }
      } else if (ev.type === 'viewport') {
        if (!isTutor && ev.senderId !== currentUserId) {
          const vp = ev as {
            scale?: number;
            position?: { x: number; y: number };
            centerX?: number;
            centerY?: number;
            worldW?: number;
            worldH?: number;
          };
          lastTeacherViewportRef.current = vp;
          setHasTeacherViewport(true);
          if (followTeacherRef.current) {
            const nextCam = computeCameraFromViewportEvent(vp);
            const teacherWorldX = Number.isFinite(Number(vp.centerX))
              ? Number(vp.centerX)
              : -nextCam.x / Math.max(0.05, nextCam.zoom);
            const teacherPage = getPageIndexForX(teacherWorldX);
            if (teacherPage !== currentPageRef.current) {
              pageCamerasRef.current.set(currentPageRef.current, cameraRef.current);
              currentPageRef.current = teacherPage;
              setCurrentPage(teacherPage);
              setExplicitPageCount((c) => Math.max(c, teacherPage + 1));
              setSelectedObjectId(null);
              setSelectedStrokeId(null);
              setMultiSelection({ objectIds: [], strokeIds: [] });
              setMarqueeRect(null);
              setEditingText(null);
            }
            cameraRef.current = nextCam;
            setCamera(nextCam);
          }
        }
      } else if (ev.type === 'laser') {
        if (ev.senderId === currentUserId) return;
        if (ev.visible) {
          const existing = laserTrailsRef.current.get(ev.senderId);
          const pt: LaserTrailPoint = { x: ev.x, y: ev.y, ts: Date.now() };
          const pts = existing ? [...existing.points.slice(-39), pt] : [pt];
          laserTrailsRef.current.set(ev.senderId, {
            senderName: ev.senderName || 'Participant',
            points: pts
          });
          ensureLaserLoop();
        }
      }
    },
    [currentUserId, isTutor, ensureLaserLoop, computeCameraFromViewportEvent]
  );

  useEffect(() => {
    if (!registerSyncHandler) return;
    return registerSyncHandler(applySyncEvent);
  }, [registerSyncHandler, applySyncEvent]);

  useEffect(() => {
    if (registerSyncHandler || !incomingSyncEvent) return;
    applySyncEvent(incomingSyncEvent);
  }, [registerSyncHandler, incomingSyncEvent, applySyncEvent]);

  useEffect(() => {
    if (!incomingEvent) return;
    applySyncEvent(incomingEvent);
  }, [incomingEvent, applySyncEvent]);

  const handleUndo = useCallback(() => {
    if (!canDraw) return;
    const currentStrokes = strokesRef.current;
    if (currentStrokes.length === 0) return;
    const last = currentStrokes[currentStrokes.length - 1];
    const nextStrokes = currentStrokes.slice(0, -1);
    const nextRedo = redoStackRef.current.some((x) => x.id === last.id)
      ? redoStackRef.current
      : [...redoStackRef.current, last];
    strokesRef.current = nextStrokes;
    redoStackRef.current = nextRedo;
    setStrokes(nextStrokes);
    setRedoStack(nextRedo);
    onBroadcastEvent?.({ type: 'undo', strokeId: last.id, senderId: currentUserId });
  }, [canDraw, currentUserId, onBroadcastEvent]);

  const handleRedo = useCallback(() => {
    if (!canDraw) return;
    const currentRedo = redoStackRef.current;
    if (currentRedo.length === 0) return;
    const restored = currentRedo[currentRedo.length - 1];
    const nextRedo = currentRedo.slice(0, -1);
    const nextStrokes = strokesRef.current.some((x) => x.id === restored.id)
      ? strokesRef.current
      : [...strokesRef.current, restored];
    redoStackRef.current = nextRedo;
    strokesRef.current = nextStrokes;
    setRedoStack(nextRedo);
    setStrokes(nextStrokes);
    onBroadcastEvent?.({
      type: 'redo',
      strokeId: restored.id,
      senderId: currentUserId,
      stroke: restored
    } as WhiteboardSyncEvent);
  }, [canDraw, currentUserId, onBroadcastEvent]);

  const handleDeleteObject = useCallback(
    (objId: string) => {
      if (!canDraw) return;
      setObjects((prev) => {
        const next = prev.filter((o) => o.id !== objId);
        objectsRef.current = next;
        return next;
      });
      setSelectedObjectId(null);
      onBroadcastEvent?.({ type: 'object-delete', objectId: objId, senderId: currentUserId });
    },
    [canDraw, currentUserId, onBroadcastEvent]
  );

  const commitObjectUpdate = useCallback(
    (updated: WhiteboardObjectPayload, ephemeral = false) => {
      if (!canDraw) return;
      if (ephemeral) {
        const now = Date.now();
        if (now - lastEphemeralBroadcastRef.current < 100) return;
        lastEphemeralBroadcastRef.current = now;
      }
      onBroadcastEvent?.({ type: 'object-upsert', object: updated, ephemeral });
    },
    [canDraw, onBroadcastEvent]
  );

  const commitStrokeUpdate = useCallback(
    (updated: WhiteboardStrokePayload, ephemeral = false) => {
      if (!canDraw) return;
      if (ephemeral) {
        const now = Date.now();
        if (now - lastEphemeralBroadcastRef.current < 100) return;
        lastEphemeralBroadcastRef.current = now;
      }
      onBroadcastEvent?.({ type: 'stroke-update', stroke: updated, ephemeral });
    },
    [canDraw, onBroadcastEvent]
  );

  const handleDeleteStroke = useCallback(
    (strokeId: string) => {
      if (!canDraw) return;
      setStrokes((prev) => {
        const next = prev.filter((s) => s.id !== strokeId);
        strokesRef.current = next;
        return next;
      });
      setSelectedStrokeId(null);
      onBroadcastEvent?.({ type: 'stroke-delete', strokeId, senderId: currentUserId });
    },
    [canDraw, currentUserId, onBroadcastEvent]
  );

  const showBoardNotice = useCallback((msg: string) => {
    setViewportSyncNotice(msg);
    if (viewportNoticeTimerRef.current) window.clearTimeout(viewportNoticeTimerRef.current);
    viewportNoticeTimerRef.current = window.setTimeout(() => setViewportSyncNotice(null), 1600);
  }, []);

  const handleToggleLockObject = useCallback(
    (obj: WhiteboardObjectPayload) => {
      if (!canDraw) return;
      const updated: WhiteboardObjectPayload = {
        ...obj,
        color: setObjectLocked(obj.color, !isObjectLocked(obj))
      };
      setObjects((prev) => {
        const next = prev.map((o) => (o.id === obj.id ? updated : o));
        objectsRef.current = next;
        return next;
      });
      commitObjectUpdate(updated, false);
    },
    [canDraw, commitObjectUpdate]
  );

  const handleToggleLockStroke = useCallback(
    (stroke: WhiteboardStrokePayload) => {
      if (!canDraw) return;
      const updated: WhiteboardStrokePayload = {
        ...stroke,
        color: setStrokeLocked(stroke.color, !isStrokeLocked(stroke))
      };
      setStrokes((prev) => {
        const next = prev.map((s) => (s.id === stroke.id ? updated : s));
        strokesRef.current = next;
        return next;
      });
      commitStrokeUpdate(updated, false);
    },
    [canDraw, commitStrokeUpdate]
  );

  const goToPage = useCallback(
    (nextPage: number, broadcast = true) => {
      const target = Math.max(0, Math.floor(nextPage));
      pageCamerasRef.current.set(currentPageRef.current, cameraRef.current);
      setSelectedObjectId(null);
      setSelectedStrokeId(null);
      setMultiSelection({ objectIds: [], strokeIds: [] });
      setEditingText(null);
      setOpenPopover('none');

      currentPageRef.current = target;
      setCurrentPage(target);
      setExplicitPageCount((c) => Math.max(c, target + 1));

      const nextCam = pageCamerasRef.current.get(target) || {
        x: -getPageOriginX(target),
        y: 0,
        zoom: 1
      };
      cameraRef.current = nextCam;
      setCamera(nextCam);

      if (broadcast && isTutor) {
        const rect = stageRef.current?.getBoundingClientRect();
        const stageW = rect?.width || 0;
        const stageH = rect?.height || 0;
        const worldBox =
          stageW > 0 && stageH > 0 && nextCam.zoom > 0
            ? {
                centerX: (stageW / 2 - nextCam.x) / nextCam.zoom,
                centerY: (stageH / 2 - nextCam.y) / nextCam.zoom,
                worldW: stageW / nextCam.zoom,
                worldH: stageH / nextCam.zoom
              }
            : { centerX: getPageOriginX(target) + 400, centerY: 300 };
        onBroadcastEvent?.({
          type: 'viewport',
          scale: nextCam.zoom,
          position: { x: nextCam.x, y: nextCam.y },
          ...worldBox,
          senderId: currentUserId
        } as WhiteboardSyncEvent);
      } else if (broadcast && !isTutor) {
        disableFollowOnManualNav();
      }
    },
    [isTutor, currentUserId, onBroadcastEvent, disableFollowOnManualNav]
  );

  const handleSelectAll = useCallback(() => {
    if (!canDraw) return;
    const page = currentPageRef.current;
    const objIds = objectsRef.current
      .filter((o) => getObjectPageIndex(o) === page && !isObjectLocked(o))
      .map((o) => o.id);
    const strokeIds = strokesRef.current
      .filter((s) => s.mode !== 'erase' && getStrokePageIndex(s) === page && !isStrokeLocked(s))
      .map((s) => s.id);

    if (objIds.length + strokeIds.length === 0) {
      showBoardNotice(
        t(
          'Nothing unlocked on this page',
          'لا توجد عناصر غير مقفلة في هذه الصفحة',
          'Aucun élément déverrouillé'
        )
      );
      return;
    }

    setOpenPopover('none');
    setTool('select');
    if (objIds.length === 1 && strokeIds.length === 0) {
      setSelectedObjectId(objIds[0]);
      setSelectedStrokeId(null);
      setMultiSelection({ objectIds: [], strokeIds: [] });
    } else if (strokeIds.length === 1 && objIds.length === 0) {
      setSelectedStrokeId(strokeIds[0]);
      setSelectedObjectId(null);
      setMultiSelection({ objectIds: [], strokeIds: [] });
    } else {
      setSelectedObjectId(null);
      setSelectedStrokeId(null);
      setMultiSelection({ objectIds: objIds, strokeIds: strokeIds });
    }
  }, [canDraw, showBoardNotice, t]);

  const cloneAndInsertItems = useCallback(
    (
      srcObjects: WhiteboardObjectPayload[],
      srcStrokes: WhiteboardStrokePayload[],
      offset: number
    ) => {
      const unlockedObjs = srcObjects.filter((o) => !isObjectLocked(o));
      const unlockedSts = srcStrokes.filter((s) => s.mode !== 'erase' && !isStrokeLocked(s));
      if (!canDraw || (unlockedObjs.length === 0 && unlockedSts.length === 0)) return;
      const targetOriginX = getPageOriginX(currentPageRef.current);
      const newObjects: WhiteboardObjectPayload[] = unlockedObjs.map((o) => {
        const shiftX = targetOriginX - getPageOriginX(getObjectPageIndex(o));
        return {
          ...o,
          id: genId('obj'),
          x: Math.round(o.x + shiftX + offset),
          y: Math.round(o.y + offset),
          zIndex: (o.zIndex ?? 1) + 1,
          senderId: currentUserId
        };
      });
      const newStrokes: WhiteboardStrokePayload[] = unlockedSts.map((s) => {
        const shiftX = targetOriginX - getPageOriginX(getStrokePageIndex(s));
        return {
          ...s,
          id: genId('st'),
          points: transformStrokePoints(s.points, shiftX + offset, offset),
          senderId: currentUserId
        };
      });

      if (newObjects.length > 0) {
        const nextObjects = [...objectsRef.current, ...newObjects];
        objectsRef.current = nextObjects;
        setObjects(nextObjects);
        newObjects.forEach((obj) => {
          onBroadcastEvent?.({ type: 'object-upsert', object: obj, ephemeral: false });
        });
      }
      if (newStrokes.length > 0) {
        const nextStrokes = [...strokesRef.current, ...newStrokes];
        strokesRef.current = nextStrokes;
        redoStackRef.current = [];
        setStrokes(nextStrokes);
        setRedoStack([]);
        newStrokes.forEach((st) => {
          void onBroadcastEvent?.({ type: 'stroke', stroke: st });
        });
      }

      if (newObjects.length === 1 && newStrokes.length === 0) {
        setSelectedObjectId(newObjects[0].id);
        setSelectedStrokeId(null);
        setMultiSelection({ objectIds: [], strokeIds: [] });
      } else if (newStrokes.length === 1 && newObjects.length === 0) {
        setSelectedStrokeId(newStrokes[0].id);
        setSelectedObjectId(null);
        setMultiSelection({ objectIds: [], strokeIds: [] });
      } else {
        setSelectedObjectId(null);
        setSelectedStrokeId(null);
        setMultiSelection({
          objectIds: newObjects.map((o) => o.id),
          strokeIds: newStrokes.map((s) => s.id)
        });
      }
    },
    [canDraw, currentUserId, onBroadcastEvent]
  );

  const getCurrentSelectedItems = useCallback(() => {
    const selObjs: WhiteboardObjectPayload[] = [];
    const selSts: WhiteboardStrokePayload[] = [];
    if (selectedObjectId) {
      const o = objectsRef.current.find((x) => x.id === selectedObjectId);
      if (o) selObjs.push(o);
    }
    if (selectedStrokeId) {
      const s = strokesRef.current.find((x) => x.id === selectedStrokeId);
      if (s) selSts.push(s);
    }
    if (multiSelection.objectIds.length > 0) {
      const ids = new Set(multiSelection.objectIds);
      objectsRef.current.forEach((o) => {
        if (ids.has(o.id) && !selObjs.some((x) => x.id === o.id)) selObjs.push(o);
      });
    }
    if (multiSelection.strokeIds.length > 0) {
      const ids = new Set(multiSelection.strokeIds);
      strokesRef.current.forEach((s) => {
        if (ids.has(s.id) && !selSts.some((x) => x.id === s.id)) selSts.push(s);
      });
    }
    return { selObjs, selSts };
  }, [selectedObjectId, selectedStrokeId, multiSelection]);

  const handleCopySelection = useCallback(() => {
    if (!canDraw) return false;
    const { selObjs, selSts } = getCurrentSelectedItems();
    const copyObjs = selObjs.filter((o) => !isObjectLocked(o));
    const copySts = selSts.filter((s) => s.mode !== 'erase' && !isStrokeLocked(s));
    if (copyObjs.length === 0 && copySts.length === 0) return false;
    clipboardRef.current = {
      objects: copyObjs.map((o) => ({ ...o })),
      strokes: copySts.map((s) => ({ ...s, points: s.points.map((p) => ({ x: p.x, y: p.y })) })),
      pasteCount: 0
    };
    showBoardNotice(t('Copied', 'تم النسخ', 'Copié'));
    return true;
  }, [canDraw, getCurrentSelectedItems, showBoardNotice, t]);

  const handlePasteSelection = useCallback(() => {
    if (!canDraw || !clipboardRef.current) return false;
    clipboardRef.current.pasteCount += 1;
    const offset = 28 * clipboardRef.current.pasteCount;
    cloneAndInsertItems(clipboardRef.current.objects, clipboardRef.current.strokes, offset);
    return true;
  }, [canDraw, cloneAndInsertItems]);

  const handleDuplicateSelection = useCallback(() => {
    if (!canDraw) return;
    const { selObjs, selSts } = getCurrentSelectedItems();
    if (selObjs.length === 0 && selSts.length === 0) return;
    cloneAndInsertItems(selObjs, selSts, 28);
  }, [canDraw, getCurrentSelectedItems, cloneAndInsertItems]);

  const handleDeleteMultiSelection = useCallback(() => {
    if (!canDraw) return;
    const objIds = multiSelection.objectIds.filter((id) => {
      const o = objectsRef.current.find((x) => x.id === id);
      return Boolean(o && !isObjectLocked(o));
    });
    const strokeIds = multiSelection.strokeIds.filter((id) => {
      const s = strokesRef.current.find((x) => x.id === id);
      return Boolean(s && !isStrokeLocked(s));
    });
    if (objIds.length === 0 && strokeIds.length === 0) {
      setMultiSelection({ objectIds: [], strokeIds: [] });
      return;
    }
    if (objIds.length > 0) {
      const idSet = new Set(objIds);
      setObjects((prev) => {
        const next = prev.filter((o) => !idSet.has(o.id));
        objectsRef.current = next;
        return next;
      });
      objIds.forEach((id) =>
        onBroadcastEvent?.({ type: 'object-delete', objectId: id, senderId: currentUserId })
      );
    }
    if (strokeIds.length > 0) {
      const idSet = new Set(strokeIds);
      setStrokes((prev) => {
        const next = prev.filter((s) => !idSet.has(s.id));
        strokesRef.current = next;
        return next;
      });
      strokeIds.forEach((id) =>
        onBroadcastEvent?.({ type: 'stroke-delete', strokeId: id, senderId: currentUserId })
      );
    }
    setMultiSelection({ objectIds: [], strokeIds: [] });
  }, [canDraw, multiSelection, currentUserId, onBroadcastEvent]);

  const openEditorForObject = useCallback((obj: WhiteboardObjectPayload) => {
    if (isObjectLocked(obj)) return;
    if (obj.kind !== 'text' && obj.kind !== 'sticky') return;
    setSelectedObjectId(obj.id);
    setEditingText({
      id: obj.id,
      kind: obj.kind,
      worldX: obj.x,
      worldY: obj.y,
      width: obj.width,
      height: obj.height,
      color: obj.color,
      fontSize: obj.fontSize,
      value: obj.textContent || ''
    });
  }, []);

  const insertImageFile = useCallback(
    async (file: File, dropClientX?: number, dropClientY?: number) => {
      if (!canDraw) return;
      const lowerName = (file.name || '').toLowerCase();
      const looksLikeImage =
        !file.type ||
        file.type === 'application/octet-stream' ||
        file.type.startsWith('image/') ||
        /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(lowerName);
      if (!looksLikeImage) {
        setUploadError(
          t(
            'Please select a valid image file.',
            'يرجى اختيار ملف صورة صالح.',
            'Veuillez sélectionner une image valide.'
          )
        );
        return;
      }
      setUploadingImage(true);
      setUploadError(null);
      try {
        const result = await compressAndUploadWhiteboardImage(roomId, file);
        if ('error' in result) {
          setUploadError(result.error);
          return;
        }
        const stageRect = stageRef.current?.getBoundingClientRect();
        const centerClientX =
          dropClientX ?? (stageRect ? stageRect.left + stageRect.width / 2 : 300);
        const centerClientY =
          dropClientY ?? (stageRect ? stageRect.top + stageRect.height / 2 : 240);
        const worldCenter = screenToWorld(centerClientX, centerClientY);

        const maxDisplayW = 380;
        const aspect = Math.max(1, result.width) / Math.max(1, result.height);
        const w = Math.max(16, Math.round(Math.min(maxDisplayW, result.width)));
        const h = Math.max(16, Math.round(w / aspect));
        const maxZ = objectsRef.current.reduce((m, o) => Math.max(m, o.zIndex || 1), 0);

        const newObj: WhiteboardObjectPayload = {
          id: genId('img'),
          kind: 'image',
          storagePath: result.storagePath,
          signedUrl: result.signedUrl,
          x: Math.round(worldCenter.x - w / 2),
          y: Math.round(worldCenter.y - h / 2),
          width: w,
          height: h,
          rotation: 0,
          zIndex: Math.max(10, maxZ + 2),
          senderId: currentUserId
        };

        setObjects((prev) => [...prev, newObj]);
        setSelectedObjectId(newObj.id);
        setTool('select');

        const ok = await Promise.resolve(
          onBroadcastEvent?.({ type: 'object-upsert', object: newObj })
        );
        if (ok === false) {
          setObjects((prev) => prev.filter((o) => o.id !== newObj.id));
          setUploadError(
            t('Permission denied to add image.', 'لا تملك صلاحية إضافة صور.', 'Autorisation refusée.')
          );
        }
      } catch (err: any) {
        if (isMountedRef.current) {
          setUploadError(
            err?.message ||
              t('Failed to attach image.', 'تعذر إرفاق الصورة.', "Échec de l'envoi de l'image.")
          );
        }
      } finally {
        if (isMountedRef.current) setUploadingImage(false);
      }
    },
    [canDraw, roomId, screenToWorld, currentUserId, onBroadcastEvent, t]
  );

  const handleImportPdfFile = useCallback(
    async (file: File) => {
      if (!canDraw) return;
      pdfImportAbortRef.current?.abort();
      const abortController = new AbortController();
      pdfImportAbortRef.current = abortController;
      setImportingPdfProgress('...');
      setUploadError(null);

      const curPage = currentPageRef.current;
      const curPageHasContent =
        objectsRef.current.some((o) => getObjectPageIndex(o) === curPage) ||
        strokesRef.current.some((s) => getStrokePageIndex(s) === curPage);

      let maxExistingPage = Math.max(explicitPageCount - 1, curPage);
      for (const o of objectsRef.current) {
        const p = getObjectPageIndex(o);
        if (p > maxExistingPage) maxExistingPage = p;
      }
      for (const s of strokesRef.current) {
        const p = getStrokePageIndex(s);
        if (p > maxExistingPage) maxExistingPage = p;
      }
      const startPage = curPageHasContent ? maxExistingPage + 1 : curPage;

      let importedCount = 0;
      let totalToImport = 0;
      let firstError: string | null = null;
      let permissionDenied = false;

      const uploadAndInsertPage = async (
        renderedPage: { blob: Blob; width: number; height: number },
        idx: number,
        total: number
      ) => {
        if (!isMountedRef.current || abortController.signal.aborted || permissionDenied) return;
        const uploaded = await uploadWhiteboardJpegBlob(
          roomId,
          renderedPage.blob,
          renderedPage.width,
          renderedPage.height
        );
        if (!isMountedRef.current || abortController.signal.aborted) return;
        if ('error' in uploaded) {
          if (!firstError) firstError = uploaded.error;
          return;
        }

        const targetPage = startPage + idx;
        const originX = getPageOriginX(targetPage);
        const maxW = 760;
        const aspect = Math.max(1, renderedPage.width) / Math.max(1, renderedPage.height);
        const w = Math.max(16, Math.round(Math.min(maxW, renderedPage.width)));
        const h = Math.max(16, Math.round(w / aspect));

        const newObj: WhiteboardObjectPayload = {
          id: genId('pdf'),
          kind: 'image',
          storagePath: uploaded.storagePath,
          signedUrl: uploaded.signedUrl,
          color: setObjectLocked(undefined, true),
          x: originX + 40,
          y: 40,
          width: w,
          height: h,
          rotation: 0,
          zIndex: 1,
          senderId: currentUserId
        };

        const nextObjs = [...objectsRef.current, newObj];
        objectsRef.current = nextObjs;
        setObjects(nextObjs);

        const ok = await Promise.resolve(
          onBroadcastEvent?.({ type: 'object-upsert', object: newObj })
        );
        if (ok === false) {
          permissionDenied = true;
          const rolledBack = objectsRef.current.filter((o) => o.id !== newObj.id);
          objectsRef.current = rolledBack;
          setObjects(rolledBack);
          setUploadError(
            t(
              'Permission denied to import PDF.',
              'لا تملك صلاحية استيراد PDF.',
              'Autorisation refusée.'
            )
          );
          abortController.abort();
          return;
        }

        importedCount += 1;
        setExplicitPageCount((c) => Math.max(c, targetPage + 1));
        if (idx === 0) {
          // Show Page 1 immediately without waiting for pages 2..N
          goToPage(startPage, true);
        }
        if (isMountedRef.current) {
          setImportingPdfProgress(`${importedCount}/${total}`);
        }
      };

      const MAX_UPLOAD_CONCURRENCY = 3;
      const inFlightUploads = new Set<Promise<void>>();

      try {
        const result = await renderPdfFileToPageImages(file, {
          maxPages: 15,
          maxWidthPx: 1400,
          signal: abortController.signal,
          onProgress: (cur, tot) => {
            totalToImport = tot;
            if (isMountedRef.current && importedCount === 0) {
              setImportingPdfProgress(`${cur}/${tot}`);
            }
          },
          onPageRendered: async (renderedPage, idx, total) => {
            totalToImport = total;
            if (idx === 0) {
              // Upload and display Page 1 immediately before rendering pages 2..N
              await uploadAndInsertPage(renderedPage, 0, total);
              return;
            }
            const task = uploadAndInsertPage(renderedPage, idx, total).finally(() => {
              inFlightUploads.delete(task);
            });
            inFlightUploads.add(task);
            if (inFlightUploads.size >= MAX_UPLOAD_CONCURRENCY) {
              await Promise.race(inFlightUploads);
            }
          }
        });

        await Promise.allSettled(Array.from(inFlightUploads));

        if (!isMountedRef.current || abortController.signal.aborted) return;
        if (firstError) {
          setUploadError(firstError);
        }
        if (importedCount > 0) {
          setExplicitPageCount((c) => Math.max(c, startPage + Math.max(importedCount, totalToImport)));
          if (result.truncated) {
            showBoardNotice(
              t(
                `Imported first ${importedCount} of ${result.totalPagesInPdf} PDF pages (15-page limit)`,
                `تم استيراد أول ${importedCount} من أصل ${result.totalPagesInPdf} صفحة (الحد الأقصى 15 صفحة)`,
                `${importedCount} premières pages sur ${result.totalPagesInPdf} importées (limite 15)`
              )
            );
          } else {
            showBoardNotice(
              t(
                `Imported ${importedCount} PDF page${importedCount > 1 ? 's' : ''}`,
                `تم استيراد ${importedCount} صفحات PDF`,
                `${importedCount} page${importedCount > 1 ? 's' : ''} PDF importée${importedCount > 1 ? 's' : ''}`
              )
            );
          }
        }
      } catch (err: any) {
        await Promise.allSettled(Array.from(inFlightUploads));
        if (err?.name === 'AbortError') return;
        if (isMountedRef.current) {
          setUploadError(
            err?.message ||
              t('Failed to import PDF.', 'تعذر استيراد ملف PDF.', "Échec de l'import PDF.")
          );
        }
      } finally {
        if (pdfImportAbortRef.current === abortController) {
          pdfImportAbortRef.current = null;
        }
        if (isMountedRef.current) setImportingPdfProgress(null);
        if (pdfInputRef.current) pdfInputRef.current.value = '';
      }
    },
    [
      canDraw,
      roomId,
      currentUserId,
      explicitPageCount,
      onBroadcastEvent,
      goToPage,
      showBoardNotice,
      t
    ]
  );

  // Desktop keyboard shortcuts (ignored when focus is in INPUT/TEXTAREA)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editingTextRef.current) return;
      const target = e.target as HTMLElement | null;
      const targetTag = target?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || target?.isContentEditable) return;

      const key = e.key.toLowerCase();

      if (e.code === 'Space') {
        spacePressedRef.current = true;
      } else if (e.key === 'Escape') {
        setOpenPopover('none');
        setSelectedObjectId(null);
        setSelectedStrokeId(null);
        setMultiSelection({ objectIds: [], strokeIds: [] });
      } else if (canDraw && (e.ctrlKey || e.metaKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (canDraw && (e.ctrlKey || e.metaKey) && key === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (canDraw && (e.ctrlKey || e.metaKey) && key === 'a') {
        e.preventDefault();
        handleSelectAll();
      } else if (canDraw && (e.ctrlKey || e.metaKey) && key === 'c') {
        if (handleCopySelection()) e.preventDefault();
      } else if (canDraw && (e.ctrlKey || e.metaKey) && key === 'd') {
        e.preventDefault();
        handleDuplicateSelection();
      } else if (
        canDraw &&
        (e.key === 'Delete' || e.key === 'Backspace') &&
        (multiSelection.objectIds.length > 0 || multiSelection.strokeIds.length > 0)
      ) {
        e.preventDefault();
        handleDeleteMultiSelection();
      } else if (canDraw && (e.key === 'Delete' || e.key === 'Backspace') && selectedObjectId) {
        const selObj = objectsRef.current.find((o) => o.id === selectedObjectId);
        if (selObj && !isObjectLocked(selObj)) {
          e.preventDefault();
          handleDeleteObject(selectedObjectId);
        }
      } else if (canDraw && (e.key === 'Delete' || e.key === 'Backspace') && selectedStrokeId) {
        const selSt = strokesRef.current.find((s) => s.id === selectedStrokeId);
        if (selSt && !isStrokeLocked(selSt)) {
          e.preventDefault();
          handleDeleteStroke(selectedStrokeId);
        }
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (key === 'h') {
          setOpenPopover('none');
          setTool('hand');
        } else if (canDraw) {
          if (key === 'v') {
            setOpenPopover('none');
            setTool('select');
          } else if (key === 'p') {
            setOpenPopover('none');
            setTool('draw');
          } else if (key === 'm') {
            setOpenPopover('none');
            setTool('highlight');
          } else if (key === 's') {
            setOpenPopover('none');
            setTool('shape');
          } else if (key === 'n') {
            setOpenPopover('none');
            setTool('sticky');
          } else if (key === 't') {
            setOpenPopover('none');
            setTool('text');
          } else if (key === 'e') {
            setOpenPopover('none');
            setTool('erase');
          } else if (key === 'l') {
            setOpenPopover('none');
            setTool('laser');
          }
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spacePressedRef.current = false;
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!canDraw || editingTextRef.current) return;
      const target = e.target as HTMLElement | null;
      const targetTag = target?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || target?.isContentEditable) return;
      const items = e.clipboardData?.items;
      if (items) {
        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              void insertImageFile(file);
              return;
            }
          }
        }
      }
      if (clipboardRef.current) {
        e.preventDefault();
        handlePasteSelection();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('paste', onPaste);
    };
  }, [
    canDraw,
    handleUndo,
    handleRedo,
    handleSelectAll,
    handleCopySelection,
    handlePasteSelection,
    handleDuplicateSelection,
    handleDeleteMultiSelection,
    multiSelection,
    selectedObjectId,
    selectedStrokeId,
    handleDeleteObject,
    handleDeleteStroke,
    insertImageFile
  ]);

  const zoomAtPoint = useCallback(
    (nextZoom: number, clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;

      disableFollowOnManualNav();
      setCamera((prev) => {
        const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
        const worldX = (sx - prev.x) / prev.zoom;
        const worldY = (sy - prev.y) / prev.zoom;
        return {
          zoom: Number(clamped.toFixed(3)),
          x: sx - worldX * clamped,
          y: sy - worldY * clamped
        };
      });
    },
    [disableFollowOnManualNav]
  );

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    zoomAtPoint(cameraRef.current.zoom * factor, e.clientX, e.clientY);
  };

  const handleFitToContent = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    disableFollowOnManualNav();
    const rect = stage.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    const activePage = currentPageRef.current;
    for (const s of strokesRef.current) {
      if (getStrokePageIndex(s) !== activePage) continue;
      for (const pt of s.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
    for (const o of objectsRef.current) {
      if (getObjectPageIndex(o) !== activePage) continue;
      if (o.x < minX) minX = o.x;
      if (o.y < minY) minY = o.y;
      if (o.x + o.width > maxX) maxX = o.x + o.width;
      if (o.y + o.height > maxY) maxY = o.y + o.height;
    }

    if (!isFinite(minX) || !isFinite(minY)) {
      setCamera({ x: -getPageOriginX(activePage), y: 0, zoom: 1 });
      return;
    }

    const pad = 48;
    const contentW = Math.max(80, maxX - minX);
    const contentH = Math.max(80, maxY - minY);
    const zoom = Math.min(
      2,
      Math.max(MIN_ZOOM, Math.min((w - pad * 2) / contentW, (h - pad * 2) / contentH))
    );
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    setCamera({
      zoom: Number(zoom.toFixed(3)),
      x: w / 2 - centerX * zoom,
      y: h / 2 - centerY * zoom
    });
  }, [disableFollowOnManualNav]);

  const handleChangeBackground = (nextBg: StudyBackground) => {
    bgModeRef.current = nextBg;
    setBgMode(nextBg);
    setOpenPopover('none');
    if (isTutor) {
      onBroadcastEvent?.({
        type: 'material',
        materialId: nextBg,
        senderId: currentUserId
      });
    }
  };

  const handleBringEveryoneToMe = () => {
    if (!isTutor) return;
    const cam = cameraRef.current;
    const rect = stageRef.current?.getBoundingClientRect();
    const stageW = rect?.width || 0;
    const stageH = rect?.height || 0;
    const worldBox =
      stageW > 0 && stageH > 0 && cam.zoom > 0
        ? {
            centerX: (stageW / 2 - cam.x) / cam.zoom,
            centerY: (stageH / 2 - cam.y) / cam.zoom,
            worldW: stageW / cam.zoom,
            worldH: stageH / cam.zoom
          }
        : {};
    onBroadcastEvent?.({
      type: 'viewport',
      scale: cam.zoom,
      position: { x: cam.x, y: cam.y },
      ...worldBox,
      senderId: currentUserId
    } as WhiteboardSyncEvent);
    setViewportSyncNotice(
      t('Brought everyone to your view', 'تمت مزامنة عرض الجميع', 'Tout le monde suit votre vue')
    );
    if (viewportNoticeTimerRef.current !== null) {
      window.clearTimeout(viewportNoticeTimerRef.current);
    }
    viewportNoticeTimerRef.current = window.setTimeout(() => {
      if (isMountedRef.current) setViewportSyncNotice(null);
      viewportNoticeTimerRef.current = null;
    }, 2200);
  };

  const handleSnapFollowTeacher = () => {
    const target = lastTeacherViewportRef.current;
    followTeacherRef.current = true;
    setFollowTeacher(true);
    if (target) {
      const nextCam = computeCameraFromViewportEvent(target);
      const teacherWorldX = Number.isFinite(Number(target.centerX))
        ? Number(target.centerX)
        : -nextCam.x / Math.max(0.05, nextCam.zoom);
      const teacherPage = getPageIndexForX(teacherWorldX);
      if (teacherPage !== currentPageRef.current) {
        pageCamerasRef.current.set(currentPageRef.current, cameraRef.current);
        currentPageRef.current = teacherPage;
        setCurrentPage(teacherPage);
        setExplicitPageCount((c) => Math.max(c, teacherPage + 1));
        setSelectedObjectId(null);
        setSelectedStrokeId(null);
        setMultiSelection({ objectIds: [], strokeIds: [] });
        setMarqueeRect(null);
        setEditingText(null);
      }
      cameraRef.current = nextCam;
      setCamera(nextCam);
    }
  };

  const showExportToast = (msg: string) => {
    setExportNotice(msg);
    window.setTimeout(() => {
      setExportNotice((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  const handleExportBoard = async (format: 'png' | 'pdf') => {
    setOpenPopover('none');
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
      if (format === 'png') {
        const dataUrl = renderBoardToDataUrl({
          strokes: strokesRef.current,
          objects: objectsRef.current,
          imageCache: imageCacheRef.current,
          bg: bgModeRef.current,
          drawStroke: drawSmoothStroke,
          drawTextObj: drawObjectOnCtx,
          pageIndex: currentPageRef.current
        });
        if (!dataUrl) {
          showExportToast(
            t('Nothing to export yet.', 'لا يوجد محتوى للتصدير حالياً.', 'Rien à exporter.')
          );
          return;
        }
        const pngBlob = dataUrlToBlob(dataUrl);
        const res = await saveBlobToDevice(
          pngBlob,
          `teachme-whiteboard-${stamp}.png`,
          'image/png'
        );
        if (res.ok) {
          showExportToast(
            t(
              'Whiteboard image saved!',
              'تم حفظ صورة السبورة بنجاح',
              'Image du tableau enregistrée !'
            )
          );
        } else if (res.method !== 'cancelled') {
          showExportToast(
            t('Failed to save image.', 'تعذر حفظ الصورة.', "Échec de l'enregistrement.")
          );
        }
      } else {
        let pdfBlob: Blob | null = null;
        if (totalPages > 1) {
          const jpegUrls: string[] = [];
          for (let p = 0; p < totalPages; p++) {
            const pageJpeg = renderBoardToDataUrl({
              strokes: strokesRef.current,
              objects: objectsRef.current,
              imageCache: imageCacheRef.current,
              bg: bgModeRef.current,
              drawStroke: drawSmoothStroke,
              drawTextObj: drawObjectOnCtx,
              pageIndex: p,
              mimeType: 'image/jpeg',
              quality: 0.9
            });
            if (pageJpeg) jpegUrls.push(pageJpeg);
          }
          if (jpegUrls.length > 0) {
            pdfBlob = imageDataUrlsToMultiPagePdfBlob(jpegUrls);
          }
        } else {
          const dataUrl = renderBoardToDataUrl({
            strokes: strokesRef.current,
            objects: objectsRef.current,
            imageCache: imageCacheRef.current,
            bg: bgModeRef.current,
            drawStroke: drawSmoothStroke,
            drawTextObj: drawObjectOnCtx,
            pageIndex: 0
          });
          if (dataUrl) {
            pdfBlob = await imageDataUrlToPdfBlob(dataUrl);
          }
        }
        if (!pdfBlob) {
          showExportToast(
            t('Failed to generate PDF.', 'تعذر إنشاء ملف PDF.', 'Échec de génération du PDF.')
          );
          return;
        }
        const res = await saveBlobToDevice(
          pdfBlob,
          `teachme-whiteboard-${stamp}.pdf`,
          'application/pdf'
        );
        if (res.ok) {
          showExportToast(
            t('Whiteboard PDF saved!', 'تم حفظ ملف PDF بنجاح', 'PDF du tableau enregistré !')
          );
        } else if (res.method !== 'cancelled') {
          showExportToast(
            t('Failed to save PDF.', 'تعذر حفظ ملف PDF.', "Échec de l'enregistrement du PDF.")
          );
        }
      }
    } catch {
      showExportToast(
        t('Export failed. Please try again.', 'حدث خطأ أثناء التصدير.', "Échec de l'export.")
      );
    }
  };

  const hitTestObject = (worldX: number, worldY: number): WhiteboardObjectPayload | null => {
    const activePage = currentPageRef.current;
    const sorted = objectsRef.current
      .filter((o) => getObjectPageIndex(o) === activePage)
      .sort((a, b) => (b.zIndex || 1) - (a.zIndex || 1));
    for (const o of sorted) {
      if (worldX >= o.x && worldX <= o.x + o.width && worldY >= o.y && worldY <= o.y + o.height) {
        return o;
      }
    }
    return null;
  };

  const getBoardZBounds = (excludeId?: string): { minZ: number; maxZ: number } => {
    let minZ = Infinity;
    let maxZ = 0;
    for (const o of objectsRef.current) {
      if (o.id === excludeId) continue;
      const z = o.zIndex ?? 1;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    for (const s of strokesRef.current) {
      if (s.id === excludeId || s.mode === 'erase' || isHighlighterColor(s.color)) continue;
      const z = getStrokeZIndex(s);
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    return {
      minZ: Number.isFinite(minZ) ? minZ : 10,
      maxZ: Math.max(10, maxZ)
    };
  };

  const hitTestTopStroke = (worldX: number, worldY: number): WhiteboardStrokePayload | null => {
    const zoom = cameraRef.current.zoom;
    const activePage = currentPageRef.current;
    const sorted = strokesRef.current
      .filter((s) => getStrokePageIndex(s) === activePage)
      .map((s, idx) => ({ s, z: getStrokeZIndex(s), idx }))
      .sort((a, b) => b.z - a.z || b.idx - a.idx);
    for (const item of sorted) {
      if (hitTestStroke(item.s, worldX, worldY, zoom)) {
        return item.s;
      }
    }
    return null;
  };

  const pushLocalLaserPoint = (worldPt: WhiteboardStrokePoint, forceBroadcast = false) => {
    const senderName = currentUserName || (isTutor ? 'Teacher' : 'Student');
    const now = Date.now();
    const existing = laserTrailsRef.current.get(currentUserId);
    const pts = existing ? [...existing.points.slice(-39), { ...worldPt, ts: now }] : [{ ...worldPt, ts: now }];
    laserTrailsRef.current.set(currentUserId, { senderName, points: pts });
    lastLaserPointRef.current = worldPt;
    ensureLaserLoop();

    if (forceBroadcast || now - lastLaserBroadcastRef.current >= 100) {
      lastLaserBroadcastRef.current = now;
      onBroadcastEvent?.({
        type: 'laser',
        x: worldPt.x,
        y: worldPt.y,
        visible: true,
        senderName,
        senderId: currentUserId
      });
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canDraw || tool !== 'select') return;
    const worldPt = screenToWorld(e.clientX, e.clientY);
    const hit = hitTestObject(worldPt.x, worldPt.y);
    if (hit && (hit.kind === 'text' || hit.kind === 'sticky')) {
      openEditorForObject(hit);
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setOpenPopover('none');

    // Clicking canvas outside an open text editor commits it (Miro behavior)
    if (editingTextRef.current) {
      void handleCommitText();
      return;
    }

    // Open text editor without preventDefault / pointerCapture so <textarea> gets instant focus
    if (
      tool === 'text' &&
      canDraw &&
      !spacePressedRef.current &&
      !(e.pointerType === 'mouse' && e.button !== 0)
    ) {
      const worldPt = screenToWorld(e.clientX, e.clientY);
      setSelectedObjectId(null);
      setSelectedStrokeId(null);
      setEditingText({
        kind: 'text',
        worldX: worldPt.x,
        worldY: worldPt.y,
        fontSize: Math.max(18, Math.min(40, penWidth * 4 + 14)),
        color: encodeObjectColorAndFont(penColor, {
          font: boardFont,
          bold: false,
          italic: false,
          align: 'center'
        }),
        value: ''
      });
      return;
    }

    e.preventDefault();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (_) {}

    // Track multi-touch pointers for 2-finger pan + pinch zoom
    if (e.pointerType === 'touch') {
      touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPointersRef.current.size === 2) {
        // Cancel any in-progress single-finger stroke / shape / laser
        activeStrokeRef.current = null;
        previewShapeRef.current = null;
        shapeStartWorldRef.current = null;
        isLaserActiveRef.current = false;
        dragActionRef.current = null;
        disableFollowOnManualNav();
        const pts = Array.from(touchPointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        pinchStartRef.current = {
          dist,
          midX,
          midY,
          camX: cameraRef.current.x,
          camY: cameraRef.current.y,
          camZoom: cameraRef.current.zoom
        };
        scheduleRedraw();
        return;
      }
    }

    const isPanGesture =
      tool === 'hand' ||
      !canDraw ||
      spacePressedRef.current ||
      (e.pointerType === 'mouse' && e.button === 1);

    if (isPanGesture) {
      disableFollowOnManualNav();
      activePointerIdRef.current = e.pointerId;
      dragActionRef.current = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        camX: cameraRef.current.x,
        camY: cameraRef.current.y
      };
      return;
    }

    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const worldPt = screenToWorld(e.clientX, e.clientY);

    if (tool === 'text') {
      setSelectedObjectId(null);
      setEditingText({
        kind: 'text',
        worldX: worldPt.x,
        worldY: worldPt.y,
        color: encodeObjectColorAndFont(penColor, boardFont),
        value: ''
      });
      return;
    }

    if (tool === 'sticky') {
      const maxZ = objectsRef.current.reduce((m, o) => Math.max(m, o.zIndex || 1), 0);
      const encodedStickyColor = encodeObjectColorAndFont(stickyColor, boardFont);
      const newSticky: WhiteboardObjectPayload = {
        id: genId('stk'),
        kind: 'sticky',
        textContent: '',
        color: encodedStickyColor,
        fontSize: 18,
        x: Math.round(worldPt.x - STICKY_DEFAULT_W / 2),
        y: Math.round(worldPt.y - STICKY_DEFAULT_H / 2),
        width: STICKY_DEFAULT_W,
        height: STICKY_DEFAULT_H,
        rotation: 0,
        zIndex: Math.max(10, maxZ + 2),
        senderId: currentUserId
      };
      const nextObjects = [...objectsRef.current, newSticky];
      objectsRef.current = nextObjects;
      setObjects(nextObjects);
      setSelectedObjectId(newSticky.id);
      setEditingText({
        id: newSticky.id,
        kind: 'sticky',
        worldX: newSticky.x,
        worldY: newSticky.y,
        width: newSticky.width,
        height: newSticky.height,
        color: newSticky.color,
        fontSize: newSticky.fontSize,
        value: ''
      });
      void Promise.resolve(onBroadcastEvent?.({ type: 'object-upsert', object: newSticky }));
      return;
    }

    if (tool === 'laser') {
      setSelectedObjectId(null);
      activePointerIdRef.current = e.pointerId;
      isLaserActiveRef.current = true;
      pushLocalLaserPoint(worldPt, true);
      return;
    }

    if (tool === 'shape') {
      setSelectedObjectId(null);
      setSelectedStrokeId(null);
      activePointerIdRef.current = e.pointerId;
      shapeStartWorldRef.current = worldPt;
      const nextZ = getBoardZBounds().maxZ + 1;
      previewShapeRef.current = {
        id: 'preview-shape',
        mode: 'draw',
        color: encodeStrokeColor(
          penColor,
          shapeKind === 'filled-rect' ? 'filled' : 'smooth',
          nextZ
        ),
        width: penWidth,
        points: [worldPt],
        senderId: currentUserId
      };
      scheduleRedraw();
      return;
    }

    if (tool === 'select') {
      // 0. If dragging inside an active multi-selection box, move the entire group together
      if (multiSelection.objectIds.length > 0 || multiSelection.strokeIds.length > 0) {
        const objIdSet = new Set(multiSelection.objectIds);
        const stIdSet = new Set(multiSelection.strokeIds);
        const selObjs = objectsRef.current.filter((o) => objIdSet.has(o.id));
        const selSts = strokesRef.current.filter((s) => stIdSet.has(s.id));
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        selObjs.forEach((o) => {
          minX = Math.min(minX, o.x);
          minY = Math.min(minY, o.y);
          maxX = Math.max(maxX, o.x + o.width);
          maxY = Math.max(maxY, o.y + o.height);
        });
        selSts.forEach((s) => {
          const b = getStrokeBounds(s.points, s.width);
          if (b) {
            minX = Math.min(minX, b.x);
            minY = Math.min(minY, b.y);
            maxX = Math.max(maxX, b.x + b.width);
            maxY = Math.max(maxY, b.y + b.height);
          }
        });
        if (
          Number.isFinite(minX) &&
          worldPt.x >= minX &&
          worldPt.x <= maxX &&
          worldPt.y >= minY &&
          worldPt.y <= maxY
        ) {
          activePointerIdRef.current = e.pointerId;
          dragActionRef.current = {
            kind: 'move-group',
            startWorldX: worldPt.x,
            startWorldY: worldPt.y,
            origObjects: selObjs.map((o) => ({ id: o.id, x: o.x, y: o.y })),
            origStrokes: selSts.map((s) => ({
              id: s.id,
              points: s.points.map((p) => ({ x: p.x, y: p.y }))
            }))
          };
          return;
        }
      }

      const hitObj = hitTestObject(worldPt.x, worldPt.y);
      const hitStroke = hitTestTopStroke(worldPt.x, worldPt.y);
      const objZ = hitObj ? (hitObj.zIndex ?? 1) : -Infinity;
      const hitStrokeIsHighlighter = Boolean(hitStroke && isHighlighterColor(hitStroke.color));
      const strokeZ = hitStroke ? getStrokeZIndex(hitStroke) : -Infinity;
      const hitObjLocked = isObjectLocked(hitObj);
      const hitStrokeLocked = isStrokeLocked(hitStroke);

      // 1. If both overlap, pick whichever is visually on top — let unlocked annotations win over locked backgrounds
      if (
        hitObj &&
        !(hitObjLocked && hitStroke && !hitStrokeLocked) &&
        (hitStrokeIsHighlighter || objZ >= strokeZ)
      ) {
        setSelectedObjectId(hitObj.id);
        setSelectedStrokeId(null);
        setMultiSelection({ objectIds: [], strokeIds: [] });
        if (!hitObjLocked) {
          activePointerIdRef.current = e.pointerId;
          dragActionRef.current = {
            kind: 'move-obj',
            objId: hitObj.id,
            startWorldX: worldPt.x,
            startWorldY: worldPt.y,
            origX: hitObj.x,
            origY: hitObj.y
          };
        }
        return;
      }

      // 2. Dragging inside an already-selected stroke's bounding box (e.g. inside a circle/rect)
      if (selectedStrokeId && (!hitStroke || hitStroke.id === selectedStrokeId)) {
        const curSel = strokesRef.current.find((s) => s.id === selectedStrokeId);
        const curBounds = curSel ? getStrokeBounds(curSel.points, curSel.width) : null;
        if (
          curSel &&
          !isStrokeLocked(curSel) &&
          curBounds &&
          worldPt.x >= curBounds.x &&
          worldPt.x <= curBounds.x + curBounds.width &&
          worldPt.y >= curBounds.y &&
          worldPt.y <= curBounds.y + curBounds.height
        ) {
          activePointerIdRef.current = e.pointerId;
          dragActionRef.current = {
            kind: 'move-stroke',
            strokeId: curSel.id,
            startWorldX: worldPt.x,
            startWorldY: worldPt.y,
            origPoints: curSel.points.map((p) => ({ x: p.x, y: p.y }))
          };
          return;
        }
      }

      // 3. Any drawn stroke or shape (pen, highlighter, line, arrow, rect, filled-rect, ellipse, triangle)
      if (hitStroke) {
        setSelectedStrokeId(hitStroke.id);
        setSelectedObjectId(null);
        setMultiSelection({ objectIds: [], strokeIds: [] });
        if (!hitStrokeLocked) {
          activePointerIdRef.current = e.pointerId;
          dragActionRef.current = {
            kind: 'move-stroke',
            strokeId: hitStroke.id,
            startWorldX: worldPt.x,
            startWorldY: worldPt.y,
            origPoints: hitStroke.points.map((p) => ({ x: p.x, y: p.y }))
          };
        }
        return;
      }

      // 4. Fallback object underneath
      if (hitObj) {
        setSelectedObjectId(hitObj.id);
        setSelectedStrokeId(null);
        setMultiSelection({ objectIds: [], strokeIds: [] });
        if (!hitObjLocked) {
          activePointerIdRef.current = e.pointerId;
          dragActionRef.current = {
            kind: 'move-obj',
            objId: hitObj.id,
            startWorldX: worldPt.x,
            startWorldY: worldPt.y,
            origX: hitObj.x,
            origY: hitObj.y
          };
        }
        return;
      }

      // 5. Drag on empty canvas starts marquee box selection
      setSelectedObjectId(null);
      setSelectedStrokeId(null);
      setMultiSelection({ objectIds: [], strokeIds: [] });
      activePointerIdRef.current = e.pointerId;
      dragActionRef.current = {
        kind: 'marquee',
        startWorldX: worldPt.x,
        startWorldY: worldPt.y
      };
      setMarqueeRect({ x: worldPt.x, y: worldPt.y, width: 0, height: 0 });
      return;
    }

    // Pen, Highlighter, or Eraser stroke
    setSelectedObjectId(null);
    setSelectedStrokeId(null);
    setMultiSelection({ objectIds: [], strokeIds: [] });
    activePointerIdRef.current = e.pointerId;
    const isHighlight = tool === 'highlight';
    const isErase = tool === 'erase';
    activeStrokeRef.current = {
      id: genId('st'),
      mode: isErase ? 'erase' : 'draw',
      color: isErase
        ? '#FFFFFF'
        : isHighlight
        ? highlighterColor
        : encodeStrokeColor(penColor, penStyle),
      width: isErase ? eraserWidth : isHighlight ? highlighterWidth : penWidth,
      points: [worldPt],
      senderId: currentUserId
    };
    scheduleRedraw();
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch' && touchPointersRef.current.has(e.pointerId)) {
      touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPointersRef.current.size === 2 && pinchStartRef.current && canvasRef.current) {
        e.preventDefault();
        const pts = Array.from(touchPointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const rect = canvasRef.current.getBoundingClientRect();
        const start = pinchStartRef.current;

        const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, start.camZoom * (dist / start.dist)));
        const startLocalX = start.midX - rect.left;
        const startLocalY = start.midY - rect.top;
        const curLocalX = midX - rect.left;
        const curLocalY = midY - rect.top;

        const worldMidX = (startLocalX - start.camX) / start.camZoom;
        const worldMidY = (startLocalY - start.camY) / start.camZoom;

        setCamera({
          zoom: Number(nextZoom.toFixed(3)),
          x: curLocalX - worldMidX * nextZoom,
          y: curLocalY - worldMidY * nextZoom
        });
        return;
      }
    }

    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;

    const drag = dragActionRef.current;
    if (drag) {
      e.preventDefault();
      if (drag.kind === 'pan') {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        setCamera((prev) => ({ ...prev, x: drag.camX + dx, y: drag.camY + dy }));
      } else if (drag.kind === 'move-obj') {
        const pt = screenToWorld(e.clientX, e.clientY);
        const nx = Math.round(drag.origX + (pt.x - drag.startWorldX));
        const ny = Math.round(drag.origY + (pt.y - drag.startWorldY));
        const current = objectsRef.current.find((o) => o.id === drag.objId);
        if (current) {
          const moved: WhiteboardObjectPayload = { ...current, x: nx, y: ny };
          const nextObjects = objectsRef.current.map((o) => (o.id === drag.objId ? moved : o));
          objectsRef.current = nextObjects;
          setObjects(nextObjects);
          commitObjectUpdate(moved, true);
        }
      } else if (drag.kind === 'move-stroke') {
        const pt = screenToWorld(e.clientX, e.clientY);
        const dx = pt.x - drag.startWorldX;
        const dy = pt.y - drag.startWorldY;
        const current = strokesRef.current.find((s) => s.id === drag.strokeId);
        if (current) {
          const moved: WhiteboardStrokePayload = {
            ...current,
            points: transformStrokePoints(drag.origPoints, dx, dy)
          };
          const nextStrokes = strokesRef.current.map((s) => (s.id === drag.strokeId ? moved : s));
          strokesRef.current = nextStrokes;
          setStrokes(nextStrokes);
          commitStrokeUpdate(moved, true);
        }
      } else if (drag.kind === 'marquee') {
        const pt = screenToWorld(e.clientX, e.clientY);
        const rx = Math.min(drag.startWorldX, pt.x);
        const ry = Math.min(drag.startWorldY, pt.y);
        setMarqueeRect({
          x: rx,
          y: ry,
          width: Math.abs(pt.x - drag.startWorldX),
          height: Math.abs(pt.y - drag.startWorldY)
        });
      } else if (drag.kind === 'move-group') {
        const pt = screenToWorld(e.clientX, e.clientY);
        const dx = pt.x - drag.startWorldX;
        const dy = pt.y - drag.startWorldY;
        if (drag.origObjects.length > 0) {
          const origObjMap = new Map(drag.origObjects.map((o) => [o.id, o]));
          const nextObjects = objectsRef.current.map((o) => {
            const orig = origObjMap.get(o.id);
            if (!orig) return o;
            return { ...o, x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) };
          });
          objectsRef.current = nextObjects;
          setObjects(nextObjects);
        }
        if (drag.origStrokes.length > 0) {
          const origStMap = new Map(drag.origStrokes.map((s) => [s.id, s]));
          const nextStrokes = strokesRef.current.map((s) => {
            const orig = origStMap.get(s.id);
            if (!orig) return s;
            return { ...s, points: transformStrokePoints(orig.points, dx, dy) };
          });
          strokesRef.current = nextStrokes;
          setStrokes(nextStrokes);
        }
      }
      return;
    }

    if (isLaserActiveRef.current && canDraw) {
      e.preventDefault();
      const pt = screenToWorld(e.clientX, e.clientY);
      pushLocalLaserPoint(pt, false);
      return;
    }

    if (previewShapeRef.current && shapeStartWorldRef.current && canDraw) {
      e.preventDefault();
      const cur = screenToWorld(e.clientX, e.clientY);
      previewShapeRef.current = {
        ...previewShapeRef.current,
        points: generateShapePoints(shapeKind, shapeStartWorldRef.current, cur)
      };
      scheduleRedraw();
      return;
    }

    if (!canDraw || !activeStrokeRef.current) return;
    e.preventDefault();

    const nativeEvt = e.nativeEvent as PointerEvent;
    const coalesced =
      typeof nativeEvt.getCoalescedEvents === 'function'
        ? nativeEvt.getCoalescedEvents()
        : [nativeEvt];
    const stroke = activeStrokeRef.current;
    const shouldStabilize = stroke.mode === 'draw' && !isHighlighterColor(stroke.color);
    const pts = stroke.points;
    let added = false;
    const minDist = 1.5 / Math.max(0.4, cameraRef.current.zoom);
    for (const ev of coalesced) {
      const worldPt = screenToWorld(ev.clientX, ev.clientY);
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(worldPt.x - last.x, worldPt.y - last.y) >= minDist) {
        pts.push(last && shouldStabilize ? stabilizeStrokePoint(last, worldPt, 0.55) : worldPt);
        added = true;
      }
    }
    if (added) scheduleRedraw();
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') {
      touchPointersRef.current.delete(e.pointerId);
      if (touchPointersRef.current.size < 2) {
        pinchStartRef.current = null;
      }
    }

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch (_) {}

    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    activePointerIdRef.current = null;

    if (isLaserActiveRef.current) {
      isLaserActiveRef.current = false;
      const lastPt = lastLaserPointRef.current || screenToWorld(e.clientX, e.clientY);
      onBroadcastEvent?.({
        type: 'laser',
        x: lastPt.x,
        y: lastPt.y,
        visible: false,
        senderName: currentUserName || (isTutor ? 'Teacher' : 'Student'),
        senderId: currentUserId
      });
      return;
    }

    const drag = dragActionRef.current;
    dragActionRef.current = null;
    if (drag && drag.kind === 'move-obj') {
      const finalObj = objectsRef.current.find((o) => o.id === drag.objId);
      if (finalObj) commitObjectUpdate(finalObj, false);
      return;
    }
    if (drag && drag.kind === 'move-stroke') {
      const finalStroke = strokesRef.current.find((s) => s.id === drag.strokeId);
      if (finalStroke) commitStrokeUpdate(finalStroke, false);
      return;
    }
    if (drag && drag.kind === 'marquee') {
      const pt = screenToWorld(e.clientX, e.clientY);
      const rx1 = Math.min(drag.startWorldX, pt.x);
      const ry1 = Math.min(drag.startWorldY, pt.y);
      const rx2 = Math.max(drag.startWorldX, pt.x);
      const ry2 = Math.max(drag.startWorldY, pt.y);
      setMarqueeRect(null);
      if (rx2 - rx1 >= 6 || ry2 - ry1 >= 6) {
        const activePage = currentPageRef.current;
        const matchedObjIds = objectsRef.current
          .filter(
            (o) =>
              getObjectPageIndex(o) === activePage &&
              !isObjectLocked(o) &&
              o.x <= rx2 &&
              o.x + o.width >= rx1 &&
              o.y <= ry2 &&
              o.y + o.height >= ry1
          )
          .map((o) => o.id);
        const matchedStrokeIds = strokesRef.current
          .filter((s) => {
            if (s.mode === 'erase' || getStrokePageIndex(s) !== activePage || isStrokeLocked(s)) {
              return false;
            }
            const b = getStrokeBounds(s.points, s.width);
            return Boolean(
              b && b.x <= rx2 && b.x + b.width >= rx1 && b.y <= ry2 && b.y + b.height >= ry1
            );
          })
          .map((s) => s.id);
        if (matchedObjIds.length === 1 && matchedStrokeIds.length === 0) {
          setSelectedObjectId(matchedObjIds[0]);
        } else if (matchedStrokeIds.length === 1 && matchedObjIds.length === 0) {
          setSelectedStrokeId(matchedStrokeIds[0]);
        } else if (matchedObjIds.length + matchedStrokeIds.length > 0) {
          setMultiSelection({ objectIds: matchedObjIds, strokeIds: matchedStrokeIds });
        }
      }
      return;
    }
    if (drag && drag.kind === 'move-group') {
      drag.origObjects.forEach((orig) => {
        const finalObj = objectsRef.current.find((o) => o.id === orig.id);
        if (finalObj) commitObjectUpdate(finalObj, false);
      });
      drag.origStrokes.forEach((orig) => {
        const finalSt = strokesRef.current.find((s) => s.id === orig.id);
        if (finalSt) commitStrokeUpdate(finalSt, false);
      });
      return;
    }

    if (previewShapeRef.current && shapeStartWorldRef.current) {
      const startPt = shapeStartWorldRef.current;
      const endPt = screenToWorld(e.clientX, e.clientY);
      const draft = previewShapeRef.current;
      previewShapeRef.current = null;
      shapeStartWorldRef.current = null;

      if (!canDraw || Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y) < 3) {
        scheduleRedraw();
        return;
      }

      const finishedShape: WhiteboardStrokePayload = {
        id: genId('shp'),
        mode: 'draw',
        color: draft.color,
        width: draft.width,
        points: generateShapePoints(shapeKind, startPt, endPt),
        senderId: currentUserId
      };
      const nextStrokes = [...strokesRef.current, finishedShape];
      strokesRef.current = nextStrokes;
      redoStackRef.current = [];
      setStrokes(nextStrokes);
      setRedoStack([]);
      void onBroadcastEvent?.({ type: 'stroke', stroke: finishedShape });
      return;
    }

    if (!activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;

    if (!canDraw || finished.points.length === 0) {
      scheduleRedraw();
      return;
    }

    const finalStroke: WhiteboardStrokePayload =
      finished.mode === 'draw' && !isHighlighterColor(finished.color)
        ? {
            ...finished,
            points: beautifyStrokePoints(finished.points, {
              enableShapeSnap: smartDraw,
              zoom: cameraRef.current.zoom
            })
          }
        : finished;

    const nextStrokes = [...strokesRef.current, finalStroke];
    strokesRef.current = nextStrokes;
    redoStackRef.current = [];
    setStrokes(nextStrokes);
    setRedoStack([]);
    void onBroadcastEvent?.({ type: 'stroke', stroke: finalStroke });
  };

  // Resize / Rotate overlay handle pointer handlers (for selected image/text/sticky)
  const startObjectHandleDrag = (
    e: React.PointerEvent,
    obj: WhiteboardObjectPayload,
    mode: 'resize-obj' | 'rotate-obj'
  ) => {
    if (!canDraw || isObjectLocked(obj)) return;
    e.stopPropagation();
    e.preventDefault();
    activeHandleCleanupRef.current?.();
    const startPt = screenToWorld(e.clientX, e.clientY);
    const cx = obj.x + obj.width / 2;
    const cy = obj.y + obj.height / 2;

    const onMove = (ev: PointerEvent) => {
      const cur = screenToWorld(ev.clientX, ev.clientY);
      const current = objectsRef.current.find((o) => o.id === obj.id);
      if (!current) return;

      let updated: WhiteboardObjectPayload;
      if (mode === 'resize-obj') {
        if (obj.kind === 'sticky') {
          const nextW = Math.max(120, Math.round(obj.width + (cur.x - startPt.x)));
          const nextH = Math.max(96, Math.round(obj.height + (cur.y - startPt.y)));
          updated = { ...current, width: nextW, height: nextH };
        } else {
          const aspect = obj.width / Math.max(1, obj.height);
          const dx = cur.x - startPt.x;
          const dy = cur.y - startPt.y;
          const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy * aspect;
          let nextW = Math.max(48, Math.round(obj.width + delta));
          let nextH = Math.max(24, Math.round(nextW / aspect));
          let nextFontSize = obj.fontSize;

          if (obj.kind === 'text') {
            const baseFontSize = obj.fontSize || 22;
            const rawScale = nextW / Math.max(1, obj.width);
            const clampedFontSize = Math.max(
              10,
              Math.min(160, Math.round(baseFontSize * rawScale))
            );
            const effectiveScale = clampedFontSize / Math.max(1, baseFontSize);
            nextFontSize = clampedFontSize;
            nextW = Math.max(48, Math.round(obj.width * effectiveScale));
            nextH = Math.max(24, Math.round(obj.height * effectiveScale));
          }

          updated = {
            ...current,
            width: nextW,
            height: nextH,
            ...(current.kind === 'text' ? { fontSize: nextFontSize } : {})
          };
        }
      } else {
        const startAngle = Math.atan2(startPt.y - cy, startPt.x - cx);
        const curAngle = Math.atan2(cur.y - cy, cur.x - cx);
        const deltaDeg = ((curAngle - startAngle) * 180) / Math.PI;
        const nextRot = Math.round(obj.rotation + deltaDeg);
        updated = { ...current, rotation: nextRot };
      }

      const nextObjects = objectsRef.current.map((o) => (o.id === obj.id ? updated : o));
      objectsRef.current = nextObjects;
      setObjects(nextObjects);
      commitObjectUpdate(updated, true);
    };

    const onUp = () => {
      cleanup();
      const finalObj = objectsRef.current.find((o) => o.id === obj.id);
      if (finalObj) commitObjectUpdate(finalObj, false);
    };

    function cleanup() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (activeHandleCleanupRef.current === cleanup) {
        activeHandleCleanupRef.current = null;
      }
    }

    activeHandleCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startStrokeResizeDrag = (
    e: React.PointerEvent,
    stroke: WhiteboardStrokePayload,
    bounds: { x: number; y: number; width: number; height: number },
    handle: 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se' = 'se'
  ) => {
    if (!canDraw || isStrokeLocked(stroke)) return;
    e.stopPropagation();
    e.preventDefault();
    activeHandleCleanupRef.current?.();
    const startPt = screenToWorld(e.clientX, e.clientY);
    const origPoints = stroke.points.map((p) => ({ x: p.x, y: p.y }));
    const origW = Math.max(20, bounds.width);
    const origH = Math.max(20, bounds.height);
    const origRight = bounds.x + origW;
    const origBottom = bounds.y + origH;

    const resizeLeft = handle === 'w' || handle === 'nw' || handle === 'sw';
    const resizeRight = handle === 'e' || handle === 'ne' || handle === 'se';
    const resizeTop = handle === 'n' || handle === 'nw' || handle === 'ne';
    const resizeBottom = handle === 's' || handle === 'sw' || handle === 'se';

    const anchorX = resizeLeft ? origRight : bounds.x;
    const anchorY = resizeTop ? origBottom : bounds.y;

    const onMove = (ev: PointerEvent) => {
      const cur = screenToWorld(ev.clientX, ev.clientY);
      const current = strokesRef.current.find((s) => s.id === stroke.id);
      if (!current) return;
      const dx = cur.x - startPt.x;
      const dy = cur.y - startPt.y;

      let scaleX = 1;
      let scaleY = 1;
      if (resizeRight) {
        scaleX = Math.max(0.15, (origW + dx) / origW);
      } else if (resizeLeft) {
        scaleX = Math.max(0.15, (origW - dx) / origW);
      }
      if (resizeBottom) {
        scaleY = Math.max(0.15, (origH + dy) / origH);
      } else if (resizeTop) {
        scaleY = Math.max(0.15, (origH - dy) / origH);
      }

      const updated: WhiteboardStrokePayload = {
        ...current,
        points: transformStrokePoints(origPoints, 0, 0, scaleX, scaleY, anchorX, anchorY)
      };
      const nextStrokes = strokesRef.current.map((s) => (s.id === stroke.id ? updated : s));
      strokesRef.current = nextStrokes;
      setStrokes(nextStrokes);
      commitStrokeUpdate(updated, true);
    };

    const onUp = () => {
      cleanup();
      const finalStroke = strokesRef.current.find((s) => s.id === stroke.id);
      if (finalStroke) commitStrokeUpdate(finalStroke, false);
    };

    function cleanup() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (activeHandleCleanupRef.current === cleanup) {
        activeHandleCleanupRef.current = null;
      }
    }

    activeHandleCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const measureTextBox = useCallback(
    (
      text: string,
      fontSize: number,
      cssFamily: string,
      bold = false,
      italic = false
    ): { width: number; height: number } => {
      const lines = (text || '').split('\n');
      const lineHeight = Math.round(fontSize * 1.35);
      const ctx = canvasRef.current?.getContext('2d');
      let maxLineWidth = 0;
      if (ctx) {
        ctx.save();
        ctx.font = `${italic ? 'italic ' : ''}${bold ? '700' : '500'} ${fontSize}px ${cssFamily}`;
        if ('direction' in ctx) {
          ctx.direction = /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr';
        }
        for (const line of lines) {
          const w = ctx.measureText(line).width;
          if (w > maxLineWidth) maxLineWidth = w;
        }
        ctx.restore();
      } else {
        const longest = Math.max(...lines.map((l) => l.length), 1);
        maxLineWidth = longest * fontSize * 0.62;
      }
      return {
        width: Math.max(84, Math.round(maxLineWidth + 32)),
        height: Math.max(44, Math.round(lines.length * lineHeight + 20))
      };
    },
    []
  );

  const adjustObjectLayer = (obj: WhiteboardObjectPayload, delta: 1 | -1) => {
    if (!canDraw) return;
    const all = objectsRef.current;
    const { minZ, maxZ } = getBoardZBounds(obj.id);
    if (delta === 1) {
      const updated: WhiteboardObjectPayload = { ...obj, zIndex: maxZ + 1 };
      const next = all.map((o) => (o.id === obj.id ? updated : o));
      objectsRef.current = next;
      setObjects(next);
      commitObjectUpdate(updated, false);
      return;
    }

    const targetZ = minZ - 1;
    if (targetZ >= 1) {
      const updated: WhiteboardObjectPayload = { ...obj, zIndex: targetZ };
      const next = all.map((o) => (o.id === obj.id ? updated : o));
      objectsRef.current = next;
      setObjects(next);
      commitObjectUpdate(updated, false);
      return;
    }

    // Shift other objects & strokes up so the selected object drops strictly beneath all of them at zIndex 1
    const changedObjs: WhiteboardObjectPayload[] = [];
    const nextObjs = all.map((o) => {
      if (o.id === obj.id) {
        const lowered: WhiteboardObjectPayload = { ...o, zIndex: 1 };
        changedObjs.push(lowered);
        return lowered;
      }
      const bumped: WhiteboardObjectPayload = { ...o, zIndex: (o.zIndex ?? 1) + 2 };
      changedObjs.push(bumped);
      return bumped;
    });
    objectsRef.current = nextObjs;
    setObjects(nextObjs);
    changedObjs.forEach((item) => commitObjectUpdate(item, false));

    const changedStrokes: WhiteboardStrokePayload[] = [];
    const nextStrokes = strokesRef.current.map((s) => {
      if (s.mode === 'erase') return s;
      const curZ = getStrokeZIndex(s);
      if (curZ <= 2) {
        const dec = decodeStrokeColor(s.color);
        const bumped: WhiteboardStrokePayload = {
          ...s,
          color: encodeStrokeColor(dec.color, dec.style, curZ + 2, dec.locked)
        };
        changedStrokes.push(bumped);
        return bumped;
      }
      return s;
    });
    if (changedStrokes.length > 0) {
      strokesRef.current = nextStrokes;
      setStrokes(nextStrokes);
      changedStrokes.forEach((s) => commitStrokeUpdate(s, false));
    }
  };

  const adjustStrokeLayer = (stroke: WhiteboardStrokePayload, delta: 1 | -1) => {
    if (!canDraw) return;
    const { minZ, maxZ } = getBoardZBounds(stroke.id);
    const dec = decodeStrokeColor(stroke.color);
    const nextZ = delta === 1 ? maxZ + 1 : minZ - 1;
    const updated: WhiteboardStrokePayload = {
      ...stroke,
      color: encodeStrokeColor(dec.color, dec.style, nextZ)
    };
    const nextStrokes = strokesRef.current.map((s) => (s.id === stroke.id ? updated : s));
    strokesRef.current = nextStrokes;
    setStrokes(nextStrokes);
    commitStrokeUpdate(updated, false);
  };

  const recolorStickyObject = (obj: WhiteboardObjectPayload, colorHex: string) => {
    if (!canDraw || obj.kind !== 'sticky') return;
    const { font } = decodeObjectColorAndFont(obj.color);
    const updated: WhiteboardObjectPayload = {
      ...obj,
      color: encodeObjectColorAndFont(colorHex, font)
    };
    setStickyColor(colorHex);
    setObjects((prev) => {
      const next = prev.map((o) => (o.id === obj.id ? updated : o));
      objectsRef.current = next;
      return next;
    });
    commitObjectUpdate(updated, false);
  };

  const updateObjectTextStyle = (
    obj: WhiteboardObjectPayload,
    patch: {
      color?: string;
      font?: BoardFontKey;
      bold?: boolean;
      italic?: boolean;
      align?: BoardTextAlign;
    }
  ) => {
    if (!canDraw || (obj.kind !== 'text' && obj.kind !== 'sticky')) return;
    const decoded = decodeObjectColorAndFont(obj.color);
    const nextBaseColor =
      patch.color || decoded.color || (obj.kind === 'sticky' ? STICKY_COLORS[0] : '#091747');
    const nextFont = patch.font ?? decoded.font;
    const nextBold = patch.bold ?? decoded.bold;
    const nextItalic = patch.italic ?? decoded.italic;
    const nextAlign = patch.align ?? decoded.align;
    const encodedColor = encodeObjectColorAndFont(nextBaseColor, {
      font: nextFont,
      bold: nextBold,
      italic: nextItalic,
      align: nextAlign
    });
    if (patch.font) setBoardFont(patch.font);

    let updated: WhiteboardObjectPayload = { ...obj, color: encodedColor };
    if (obj.kind === 'text' && obj.textContent) {
      const nextCssFamily =
        BOARD_FONTS.find((f) => f.key === nextFont)?.cssFamily || BOARD_FONTS[0].cssFamily;
      const measured = measureTextBox(
        obj.textContent,
        obj.fontSize || 22,
        nextCssFamily,
        nextBold,
        nextItalic
      );
      updated = {
        ...updated,
        x: Math.round(obj.x + (obj.width - measured.width) / 2),
        y: Math.round(obj.y + (obj.height - measured.height) / 2),
        width: measured.width,
        height: measured.height
      };
    }

    setObjects((prev) => {
      const next = prev.map((o) => (o.id === obj.id ? updated : o));
      objectsRef.current = next;
      return next;
    });
    commitObjectUpdate(updated, false);
  };

  const adjustTextFontSize = (obj: WhiteboardObjectPayload, delta: number) => {
    if (!canDraw || obj.kind !== 'text') return;
    const baseFontSize = obj.fontSize || 22;
    const nextFontSize = Math.max(10, Math.min(160, Math.round(baseFontSize + delta)));
    if (nextFontSize === baseFontSize) return;
    const { cssFamily, bold, italic } = decodeObjectColorAndFont(obj.color);
    const measured = measureTextBox(obj.textContent || '', nextFontSize, cssFamily, bold, italic);
    const updated: WhiteboardObjectPayload = {
      ...obj,
      fontSize: nextFontSize,
      x: Math.round(obj.x + (obj.width - measured.width) / 2),
      y: Math.round(obj.y + (obj.height - measured.height) / 2),
      width: measured.width,
      height: measured.height
    };
    setObjects((prev) => {
      const next = prev.map((o) => (o.id === obj.id ? updated : o));
      objectsRef.current = next;
      return next;
    });
    commitObjectUpdate(updated, false);
  };

  const handleCommitText = async () => {
    if (!editingText || !canDraw) {
      setEditingText(null);
      return;
    }

    const text = editingText.value.trim();
    const prevExisting = editingText.id
      ? objectsRef.current.find((o) => o.id === editingText.id) || null
      : null;

    if (editingText.kind === 'sticky') {
      const maxZ = objectsRef.current.reduce((m, o) => Math.max(m, o.zIndex || 1), 0);
      const encodedSticky =
        editingText.color ||
        prevExisting?.color ||
        encodeObjectColorAndFont(stickyColor, boardFont);
      const updatedSticky: WhiteboardObjectPayload = prevExisting
        ? {
            ...prevExisting,
            textContent: text,
            color: encodedSticky
          }
        : {
            id: editingText.id || genId('stk'),
            kind: 'sticky',
            textContent: text,
            color: encodedSticky,
            fontSize: editingText.fontSize || 18,
            x: Math.round(editingText.worldX),
            y: Math.round(editingText.worldY),
            width: editingText.width || STICKY_DEFAULT_W,
            height: editingText.height || STICKY_DEFAULT_H,
            rotation: 0,
            zIndex: Math.max(10, maxZ + 2),
            senderId: currentUserId
          };

      const nextObjects = prevExisting
        ? objectsRef.current.map((o) => (o.id === updatedSticky.id ? updatedSticky : o))
        : [...objectsRef.current, updatedSticky];
      objectsRef.current = nextObjects;
      setObjects(nextObjects);
      setSelectedObjectId(updatedSticky.id);
      setEditingText(null);
      setTool('select');

      const ok = await Promise.resolve(
        onBroadcastEvent?.({ type: 'object-upsert', object: updatedSticky })
      );
      if (ok === false) {
        setObjects((prev) => {
          const rolledBack = prevExisting
            ? prev.map((o) => (o.id === updatedSticky.id ? prevExisting : o))
            : prev.filter((o) => o.id !== updatedSticky.id);
          objectsRef.current = rolledBack;
          return rolledBack;
        });
        setSelectedObjectId((cur) => (cur === updatedSticky.id ? null : cur));
        setUploadError(
          t('Permission denied to update note.', 'لا تملك صلاحية تعديل الملاحظة.', 'Autorisation refusée.')
        );
      }
      return;
    }

    if (!text) {
      setEditingText(null);
      return;
    }
    const maxZ = getBoardZBounds().maxZ;
    const encodedColor =
      editingText.color || prevExisting?.color || encodeObjectColorAndFont(penColor, boardFont);
    const { cssFamily, bold, italic } = decodeObjectColorAndFont(encodedColor);
    const fontSize =
      editingText.fontSize || prevExisting?.fontSize || Math.max(18, Math.min(40, penWidth * 4 + 14));
    const { width, height } = measureTextBox(text, fontSize, cssFamily, bold, italic);

    const newObj: WhiteboardObjectPayload = prevExisting
      ? {
          ...prevExisting,
          textContent: text,
          color: encodedColor,
          fontSize,
          x: Math.round(prevExisting.x + (prevExisting.width - width) / 2),
          y: Math.round(prevExisting.y + (prevExisting.height - height) / 2),
          width,
          height
        }
      : {
          id: editingText.id || genId('txt'),
          kind: 'text',
          textContent: text,
          color: encodedColor,
          fontSize,
          x: Math.round(editingText.worldX - width / 2),
          y: Math.round(editingText.worldY - height / 2),
          width,
          height,
          rotation: 0,
          zIndex: Math.max(10, maxZ + 2),
          senderId: currentUserId
        };

    const nextObjects = prevExisting
      ? objectsRef.current.map((o) => (o.id === newObj.id ? newObj : o))
      : [...objectsRef.current, newObj];
    objectsRef.current = nextObjects;
    setObjects(nextObjects);
    setSelectedObjectId(newObj.id);
    setEditingText(null);
    setTool('select');

    const ok = await Promise.resolve(
      onBroadcastEvent?.({ type: 'object-upsert', object: newObj })
    );
    if (ok === false) {
      setObjects((prev) => {
        const rolledBack = prevExisting
          ? prev.map((o) => (o.id === newObj.id ? prevExisting : o))
          : prev.filter((o) => o.id !== newObj.id);
        objectsRef.current = rolledBack;
        return rolledBack;
      });
      setSelectedObjectId((cur) => (cur === newObj.id ? null : cur));
      setUploadError(
        t('Permission denied to add text.', 'لا تملك صلاحية إضافة نص.', 'Autorisation refusée.')
      );
    }
  };

  const confirmClearBoard = () => {
    if (!canDraw) return;
    setShowClearConfirm(false);
    strokesRef.current = [];
    redoStackRef.current = [];
    objectsRef.current = [];
    setStrokes([]);
    setRedoStack([]);
    setObjects([]);
    setSelectedObjectId(null);
    setSelectedStrokeId(null);
    setMultiSelection({ objectIds: [], strokeIds: [] });
    currentPageRef.current = 0;
    setCurrentPage(0);
    setExplicitPageCount(1);
    pageCamerasRef.current.clear();
    setCamera({ x: 0, y: 0, zoom: 1 });
    onBroadcastEvent?.({ type: 'clear', senderId: currentUserId });
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else {
      document
        .exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  };

  const selectedObject = selectedObjectId
    ? objects.find((o) => o.id === selectedObjectId) || null
    : null;
  const selectedObjectLocked = isObjectLocked(selectedObject);
  const selectedStroke = selectedStrokeId
    ? strokes.find((s) => s.id === selectedStrokeId) || null
    : null;
  const selectedStrokeLocked = isStrokeLocked(selectedStroke);
  const selectedStrokeBounds = selectedStroke
    ? getStrokeBounds(selectedStroke.points, selectedStroke.width)
    : null;
  const multiSelectionBounds = (() => {
    if (multiSelection.objectIds.length === 0 && multiSelection.strokeIds.length === 0) {
      return null;
    }
    const objSet = new Set(multiSelection.objectIds);
    const stSet = new Set(multiSelection.strokeIds);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    objects.forEach((o) => {
      if (!objSet.has(o.id)) return;
      minX = Math.min(minX, o.x);
      minY = Math.min(minY, o.y);
      maxX = Math.max(maxX, o.x + o.width);
      maxY = Math.max(maxY, o.y + o.height);
    });
    strokes.forEach((s) => {
      if (!stSet.has(s.id)) return;
      const b = getStrokeBounds(s.points, s.width);
      if (!b) return;
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    });
    if (!Number.isFinite(minX)) return null;
    return {
      x: minX - 6,
      y: minY - 6,
      width: Math.max(24, maxX - minX + 12),
      height: Math.max(24, maxY - minY + 12)
    };
  })();

  const activeSize =
    tool === 'erase' ? eraserWidth : tool === 'highlight' ? highlighterWidth : penWidth;
  const activeSwatchColor =
    tool === 'highlight'
      ? HIGHLIGHTER_SWATCHES.find((s) => s.color === highlighterColor)?.preview || '#FACC15'
      : tool === 'sticky'
      ? stickyColor
      : penColor;

  const stageWidth = stageRef.current?.clientWidth || 360;
  const stageHeight = stageRef.current?.clientHeight || 480;
  const editingScreenLeft = editingText
    ? Math.max(12, Math.min(stageWidth - 264, editingText.worldX * camera.zoom + camera.x))
    : 12;
  const editingScreenTop = editingText
    ? Math.max(60, Math.min(stageHeight - 190, editingText.worldY * camera.zoom + camera.y))
    : 60;
  const editingStickyPalette =
    editingText?.kind === 'sticky' ? getStickyPalette(editingText.color || stickyColor) : null;
  const editingDecoded = editingText
    ? decodeObjectColorAndFont(
        editingText.color || (editingText.kind === 'sticky' ? stickyColor : penColor)
      )
    : null;
  const selectedDecoded = selectedObject
    ? decodeObjectColorAndFont(selectedObject.color)
    : null;

  const getFontLabel = (f: (typeof BOARD_FONTS)[number]) =>
    language === 'ar' ? f.labelAr : language === 'fr' ? f.labelFr : f.label;

  const penStyleOptions: { id: PenStyle; label: string }[] = [
    { id: 'smooth', label: t('Smooth', 'ناعم', 'Lisse') },
    { id: 'calligraphy', label: t('Calligraphy', 'خطاط', 'Calligraphie') },
    { id: 'pencil', label: t('Pencil', 'رصاص', 'Crayon') },
    { id: 'dashed', label: t('Dashed', 'متقطع', 'Pointillé') }
  ];

  const shapeOptions: { kind: ShapeKind; label: string; icon: ReactNode }[] = [
    {
      kind: 'line',
      label: t('Line', 'خط مستقيم', 'Ligne'),
      icon: <Minus className="w-4 h-4 -rotate-45" />
    },
    {
      kind: 'arrow',
      label: t('Arrow', 'سهم', 'Flèche'),
      icon: <MoveUpRight className="w-4 h-4" />
    },
    {
      kind: 'rect',
      label: t('Rectangle', 'مستطيل', 'Rectangle'),
      icon: <Square className="w-4 h-4" />
    },
    {
      kind: 'filled-rect',
      label: t('Filled Square', 'مربع مملوء', 'Carré plein'),
      icon: <Square className="w-4 h-4 fill-current" />
    },
    {
      kind: 'ellipse',
      label: t('Circle / Ellipse', 'دائرة / بيضاوي', 'Ellipse'),
      icon: <Circle className="w-4 h-4" />
    },
    {
      kind: 'triangle',
      label: t('Triangle', 'مثلث', 'Triangle'),
      icon: <Triangle className="w-4 h-4" />
    }
  ];

  const bgOptions: { id: StudyBackground; label: string }[] = [
    { id: 'plain', label: t('Plain', 'ورقة بيضاء', 'Uni') },
    { id: 'dots', label: t('Dots', 'نقاط', 'Points') },
    { id: 'grid', label: t('Math Grid', 'شبكة رياضيات', 'Quadrillage') },
    { id: 'lined', label: t('Lined', 'ورقة مسطّرة', 'Ligné') }
  ];

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => {
        if (!canDraw) return;
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        if (!canDraw) return;
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (!file) return;
        if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
          void handleImportPdfFile(file);
        } else if (file.type.startsWith('image/')) {
          void insertImageFile(file, e.clientX, e.clientY);
        }
      }}
      className={`bg-white flex flex-col text-slate-900 font-sans select-none overflow-hidden relative ${
        isEmbedded
          ? 'w-full h-full min-h-[300px] rounded-2xl border border-slate-200/90 shadow-sm'
          : 'fixed inset-0 z-50'
      }`}
    >
      {/* Hidden composite canvas for WebRTC captureStream */}
      <canvas ref={compositeCanvasRef} width={1200} height={800} className="hidden" />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void insertImageFile(file);
          e.target.value = '';
        }}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleImportPdfFile(file);
        }}
      />

      {/* Full-Bleed Infinite Study Canvas Stage */}
      <div
        ref={stageRef}
        onWheel={handleWheel}
        className="flex-1 relative overflow-hidden bg-white w-full h-full @container"
      >
        <canvas
          ref={canvasRef}
          data-tm-whiteboard-canvas="true"
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          onDoubleClick={handleCanvasDoubleClick}
          style={{ touchAction: 'none' }}
          className={`w-full h-full block bg-white ${
            tool === 'hand' || !canDraw
              ? 'cursor-grab active:cursor-grabbing'
              : tool === 'select'
              ? 'cursor-default'
              : tool === 'text'
              ? 'cursor-text'
              : tool === 'erase'
              ? 'cursor-cell'
              : 'cursor-crosshair'
          }`}
        />

        {/* Selected Object Interactive Selection Box (Edit, Sticky Colors, Resize, Rotate, Layer, Lock, Delete) */}
        {canDraw && selectedObject && (
          <div
            style={{
              position: 'absolute',
              left: `${selectedObject.x * camera.zoom + camera.x}px`,
              top: `${selectedObject.y * camera.zoom + camera.y}px`,
              width: `${selectedObject.width * camera.zoom}px`,
              height: `${selectedObject.height * camera.zoom}px`,
              transform: `rotate(${selectedObject.rotation || 0}deg)`,
              transformOrigin: 'center center'
            }}
            className={`pointer-events-none border-2 rounded-xl z-20 ${
              selectedObjectLocked ? 'border-dashed border-amber-500' : 'border-[#2563EB]'
            }`}
          >
            {/* Object Floating Mini Action Pill */}
            <div
              className={`pointer-events-auto absolute -top-12 left-1/2 -translate-x-1/2 ${PILL_CHROME} px-1.5 py-1 flex items-center gap-0.5 whitespace-nowrap max-w-[calc(100vw-24px)] overflow-x-auto`}
            >
              {selectedObjectLocked ? (
                <button
                  type="button"
                  onClick={() => handleToggleLockObject(selectedObject)}
                  className={`h-8 px-2.5 rounded-xl hover:bg-amber-50 text-amber-600 text-[11px] font-bold flex items-center gap-1.5 ${BTN_PRESS}`}
                  title={t('Unlock', 'فتح القفل', 'Déverrouiller')}
                  aria-label={t('Unlock', 'فتح القفل', 'Déverrouiller')}
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>{t('Unlock', 'فتح القفل', 'Déverrouiller')}</span>
                </button>
              ) : (
                <>
              {(selectedObject.kind === 'text' || selectedObject.kind === 'sticky') && (
                <button
                  type="button"
                  onClick={() => openEditorForObject(selectedObject)}
                  className={`w-8 h-8 rounded-xl hover:bg-blue-50 text-[#2563EB] flex items-center justify-center ${BTN_PRESS}`}
                  title={t('Edit text', 'تعديل النص', 'Modifier le texte')}
                  aria-label={t('Edit text', 'تعديل النص', 'Modifier le texte')}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}

              {selectedObject.kind === 'sticky' && (
                <>
                  <div className="w-px h-4 bg-slate-200 mx-0.5" />
                  <div className="flex items-center gap-1 px-1">
                    {STICKY_COLORS.map((hex) => {
                      const active =
                        (selectedDecoded?.color || STICKY_COLORS[0]).toUpperCase() ===
                        hex.toUpperCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => recolorStickyObject(selectedObject, hex)}
                          className={`w-5 h-5 rounded-full border ${BTN_PRESS} ${
                            active
                              ? 'ring-2 ring-[#2563EB] ring-offset-1 border-white'
                              : 'border-slate-300/90'
                          }`}
                          style={{ backgroundColor: hex }}
                          title={t('Change note color', 'تغيير لون الملاحظة', 'Changer la couleur')}
                          aria-label={t(
                            'Change note color',
                            'تغيير لون الملاحظة',
                            'Changer la couleur'
                          )}
                        />
                      );
                    })}
                  </div>
                  <div className="w-px h-4 bg-slate-200 mx-0.5" />
                </>
              )}

              {(selectedObject.kind === 'text' || selectedObject.kind === 'sticky') && (
                <>
                  {/* Miro-style Font Selector */}
                  <select
                    value={selectedDecoded?.font || 'sans'}
                    onChange={(e) =>
                      updateObjectTextStyle(selectedObject, {
                        font: e.target.value as BoardFontKey
                      })
                    }
                    className="h-8 px-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-xs font-semibold text-slate-800 outline-none cursor-pointer"
                    aria-label={t('Font family', 'نوع الخط', 'Police')}
                  >
                    {BOARD_FONTS.map((f) => (
                      <option key={f.key} value={f.key} style={{ fontFamily: f.cssFamily }}>
                        {getFontLabel(f)}
                      </option>
                    ))}
                  </select>
                  <div className="w-px h-4 bg-slate-200 mx-0.5" />
                </>
              )}

              {selectedObject.kind === 'text' && (
                <>
                  {/* Miro-style Size Stepper */}
                  <button
                    type="button"
                    onClick={() => adjustTextFontSize(selectedObject, -4)}
                    className={`w-7 h-8 rounded-xl hover:bg-slate-100 text-slate-700 text-sm font-bold flex items-center justify-center ${BTN_PRESS}`}
                    title={t('Smaller text', 'تصغير النص', 'Réduire le texte')}
                    aria-label={t('Smaller text', 'تصغير النص', 'Réduire le texte')}
                  >
                    −
                  </button>
                  <span className="min-w-[26px] text-center text-[11px] font-bold tabular-nums text-slate-700">
                    {Math.round(selectedObject.fontSize || 22)}
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustTextFontSize(selectedObject, 4)}
                    className={`w-7 h-8 rounded-xl hover:bg-slate-100 text-slate-700 text-sm font-bold flex items-center justify-center ${BTN_PRESS}`}
                    title={t('Larger text', 'تكبير النص', 'Agrandir le texte')}
                    aria-label={t('Larger text', 'تكبير النص', 'Agrandir le texte')}
                  >
                    +
                  </button>
                  <div className="w-px h-4 bg-slate-200 mx-0.5" />

                  {/* Bold / Italic / Align */}
                  <button
                    type="button"
                    onClick={() =>
                      updateObjectTextStyle(selectedObject, { bold: !selectedDecoded?.bold })
                    }
                    className={`w-7 h-8 rounded-xl flex items-center justify-center ${BTN_PRESS} ${
                      selectedDecoded?.bold
                        ? 'bg-[#2563EB] text-white shadow-sm'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                    title={t('Bold', 'عريض', 'Gras')}
                    aria-label={t('Bold', 'عريض', 'Gras')}
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateObjectTextStyle(selectedObject, { italic: !selectedDecoded?.italic })
                    }
                    className={`w-7 h-8 rounded-xl flex items-center justify-center ${BTN_PRESS} ${
                      selectedDecoded?.italic
                        ? 'bg-[#2563EB] text-white shadow-sm'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                    title={t('Italic', 'مائل', 'Italique')}
                    aria-label={t('Italic', 'مائل', 'Italique')}
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const order: BoardTextAlign[] = ['left', 'center', 'right'];
                      const cur = selectedDecoded?.align || 'center';
                      const next = order[(order.indexOf(cur) + 1) % order.length];
                      updateObjectTextStyle(selectedObject, { align: next });
                    }}
                    className={`w-7 h-8 rounded-xl hover:bg-slate-100 text-slate-700 flex items-center justify-center ${BTN_PRESS}`}
                    title={t('Text alignment', 'محاذاة النص', 'Alignement')}
                    aria-label={t('Text alignment', 'محاذاة النص', 'Alignement')}
                  >
                    {selectedDecoded?.align === 'left' ? (
                      <AlignLeft className="w-3.5 h-3.5" />
                    ) : selectedDecoded?.align === 'right' ? (
                      <AlignRight className="w-3.5 h-3.5" />
                    ) : (
                      <AlignCenter className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <div className="w-px h-4 bg-slate-200 mx-0.5" />

                  {/* Expanded Text Colors + Unlimited Color Picker */}
                  <div className="flex items-center gap-1 px-0.5">
                    {[
                      '#091747',
                      '#FFFFFF',
                      '#2563EB',
                      '#0891B2',
                      '#16A34A',
                      '#EAB308',
                      '#EA580C',
                      '#DC2626',
                      '#DB2777',
                      '#7C3AED'
                    ].map((hex) => {
                      const active =
                        (selectedDecoded?.color || '#091747').toUpperCase() ===
                        hex.toUpperCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => updateObjectTextStyle(selectedObject, { color: hex })}
                          className={`w-4 h-4 rounded-full border ${BTN_PRESS} ${
                            active
                              ? 'ring-2 ring-[#2563EB] ring-offset-1 border-white'
                              : 'border-slate-300/90'
                          }`}
                          style={{ backgroundColor: hex }}
                          title={t('Text color', 'لون النص', 'Couleur du texte')}
                          aria-label={t('Text color', 'لون النص', 'Couleur du texte')}
                        />
                      );
                    })}
                    <label
                      className={`relative w-5 h-5 rounded-full border border-slate-300 cursor-pointer flex items-center justify-center overflow-hidden ${BTN_PRESS}`}
                      style={{
                        background:
                          'conic-gradient(#EF4444, #F59E0B, #10B981, #3B82F6, #8B5CF6, #EC4899, #EF4444)'
                      }}
                      title={t('Any custom color', 'اختيار أي لون', 'Couleur personnalisée')}
                    >
                      <input
                        type="color"
                        value={
                          /^#[0-9A-Fa-f]{6}$/.test(selectedDecoded?.color || '')
                            ? selectedDecoded!.color
                            : '#091747'
                        }
                        onChange={(e) =>
                          updateObjectTextStyle(selectedObject, { color: e.target.value })
                        }
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                        aria-label={t('Any custom color', 'اختيار أي لون', 'Couleur personnalisée')}
                      />
                    </label>
                  </div>
                  <div className="w-px h-4 bg-slate-200 mx-0.5" />
                </>
              )}

              <button
                type="button"
                onClick={() => adjustObjectLayer(selectedObject, 1)}
                className={`w-8 h-8 rounded-xl hover:bg-slate-100 text-slate-700 flex items-center justify-center ${BTN_PRESS}`}
                title={t('Bring Forward', 'للأمام', 'Avancer')}
                aria-label={t('Bring Forward', 'للأمام', 'Avancer')}
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => adjustObjectLayer(selectedObject, -1)}
                className={`w-8 h-8 rounded-xl hover:bg-slate-100 text-slate-700 flex items-center justify-center ${BTN_PRESS}`}
                title={t('Send Backward', 'للخلف', 'Reculer')}
                aria-label={t('Send Backward', 'للخلف', 'Reculer')}
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onPointerDown={(e) => startObjectHandleDrag(e, selectedObject, 'rotate-obj')}
                className={`w-8 h-8 rounded-xl hover:bg-blue-50 text-[#2563EB] flex items-center justify-center cursor-grab ${BTN_PRESS}`}
                title={t('Rotate', 'تدوير', 'Pivoter')}
                aria-label={t('Rotate', 'تدوير', 'Pivoter')}
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDuplicateSelection}
                className={`w-8 h-8 rounded-xl hover:bg-blue-50 text-[#2563EB] flex items-center justify-center ${BTN_PRESS}`}
                title={t('Duplicate (Ctrl+D)', 'نسخ (Ctrl+D)', 'Dupliquer (Ctrl+D)')}
                aria-label={t('Duplicate', 'نسخ', 'Dupliquer')}
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleToggleLockObject(selectedObject)}
                className={`w-8 h-8 rounded-xl hover:bg-amber-50 text-amber-600 flex items-center justify-center ${BTN_PRESS}`}
                title={t('Lock', 'قفل', 'Verrouiller')}
                aria-label={t('Lock', 'قفل', 'Verrouiller')}
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDeleteObject(selectedObject.id)}
                className={`w-8 h-8 rounded-xl hover:bg-rose-50 text-rose-600 flex items-center justify-center ${BTN_PRESS}`}
                title={t('Delete', 'حذف', 'Supprimer')}
                aria-label={t('Delete', 'حذف', 'Supprimer')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
                </>
              )}
            </div>

            {/* Bottom-Right Resize Handle */}
            {!selectedObjectLocked && (
              <div
                onPointerDown={(e) => startObjectHandleDrag(e, selectedObject, 'resize-obj')}
                className="pointer-events-auto absolute -bottom-2.5 -right-2.5 w-6 h-6 rounded-full bg-[#2563EB] border-2 border-white shadow-md cursor-nwse-resize"
                title={t('Drag to resize', 'اسحب لتغيير الحجم', 'Redimensionner')}
                aria-label={t('Drag to resize', 'اسحب لتغيير الحجم', 'Redimensionner')}
              />
            )}
          </div>
        )}

        {/* Selected Stroke / Shape Interactive Selection Box (Move, Resize, Lock, Delete) */}
        {canDraw && selectedStroke && selectedStrokeBounds && (
          <div
            style={{
              position: 'absolute',
              left: `${selectedStrokeBounds.x * camera.zoom + camera.x}px`,
              top: `${selectedStrokeBounds.y * camera.zoom + camera.y}px`,
              width: `${selectedStrokeBounds.width * camera.zoom}px`,
              height: `${selectedStrokeBounds.height * camera.zoom}px`
            }}
            className={`pointer-events-none border-2 border-dashed rounded-xl z-20 ${
              selectedStrokeLocked ? 'border-amber-500' : 'border-[#2563EB]'
            }`}
          >
            {/* Stroke / Shape Floating Mini Action Pill */}
            <div
              className={`pointer-events-auto absolute -top-12 left-1/2 -translate-x-1/2 ${PILL_CHROME} px-1.5 py-1 flex items-center gap-0.5 whitespace-nowrap`}
            >
              {selectedStrokeLocked ? (
                <button
                  type="button"
                  onClick={() => handleToggleLockStroke(selectedStroke)}
                  className={`h-8 px-2.5 rounded-xl hover:bg-amber-50 text-amber-600 text-[11px] font-bold flex items-center gap-1.5 ${BTN_PRESS}`}
                  title={t('Unlock', 'فتح القفل', 'Déverrouiller')}
                  aria-label={t('Unlock', 'فتح القفل', 'Déverrouiller')}
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>{t('Unlock', 'فتح القفل', 'Déverrouiller')}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => adjustStrokeLayer(selectedStroke, 1)}
                    className={`w-8 h-8 rounded-xl hover:bg-slate-100 text-slate-700 flex items-center justify-center ${BTN_PRESS}`}
                    title={t('Bring Forward', 'للأمام', 'Avancer')}
                    aria-label={t('Bring Forward', 'للأمام', 'Avancer')}
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustStrokeLayer(selectedStroke, -1)}
                    className={`w-8 h-8 rounded-xl hover:bg-slate-100 text-slate-700 flex items-center justify-center ${BTN_PRESS}`}
                    title={t('Send Backward', 'للخلف', 'Reculer')}
                    aria-label={t('Send Backward', 'للخلف', 'Reculer')}
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <div className="w-px h-4 bg-slate-200 mx-0.5" />
                  <button
                    type="button"
                    onClick={handleDuplicateSelection}
                    className={`w-8 h-8 rounded-xl hover:bg-blue-50 text-[#2563EB] flex items-center justify-center ${BTN_PRESS}`}
                    title={t('Duplicate (Ctrl+D)', 'نسخ (Ctrl+D)', 'Dupliquer (Ctrl+D)')}
                    aria-label={t('Duplicate', 'نسخ', 'Dupliquer')}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleLockStroke(selectedStroke)}
                    className={`w-8 h-8 rounded-xl hover:bg-amber-50 text-amber-600 flex items-center justify-center ${BTN_PRESS}`}
                    title={t('Lock', 'قفل', 'Verrouiller')}
                    aria-label={t('Lock', 'قفل', 'Verrouiller')}
                  >
                    <Lock className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteStroke(selectedStroke.id)}
                    className={`w-8 h-8 rounded-xl hover:bg-rose-50 text-rose-600 flex items-center justify-center ${BTN_PRESS}`}
                    title={t('Delete', 'حذف', 'Supprimer')}
                    aria-label={t('Delete', 'حذف', 'Supprimer')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>

            {/* 8 Free Resize Handles (4 corners + 4 edges for independent width & height) */}
            {!selectedStrokeLocked &&
              (
                [
                  { id: 'nw', cls: '-top-2 -left-2 w-4 h-4 rounded-full cursor-nwse-resize' },
                  { id: 'ne', cls: '-top-2 -right-2 w-4 h-4 rounded-full cursor-nesw-resize' },
                  { id: 'sw', cls: '-bottom-2 -left-2 w-4 h-4 rounded-full cursor-nesw-resize' },
                  { id: 'se', cls: '-bottom-2.5 -right-2.5 w-5 h-5 rounded-full cursor-nwse-resize' },
                  { id: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 w-6 h-3 rounded-full cursor-ns-resize' },
                  { id: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 w-6 h-3 rounded-full cursor-ns-resize' },
                  { id: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 w-3 h-6 rounded-full cursor-ew-resize' },
                  { id: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 w-3 h-6 rounded-full cursor-ew-resize' }
                ] as const
              ).map((h) => (
                <div
                  key={h.id}
                  onPointerDown={(e) =>
                    startStrokeResizeDrag(e, selectedStroke, selectedStrokeBounds, h.id)
                  }
                  className={`pointer-events-auto absolute ${h.cls} bg-[#2563EB] border-2 border-white shadow-md`}
                  title={t('Drag to resize', 'اسحب لتغيير الطول أو العرض', 'Redimensionner')}
                  aria-label={t('Drag to resize', 'اسحب لتغيير الطول أو العرض', 'Redimensionner')}
                />
              ))}
          </div>
        )}

        {/* Marquee Box Selection Overlay */}
        {canDraw && marqueeRect && (marqueeRect.width > 2 || marqueeRect.height > 2) && (
          <div
            style={{
              position: 'absolute',
              left: `${marqueeRect.x * camera.zoom + camera.x}px`,
              top: `${marqueeRect.y * camera.zoom + camera.y}px`,
              width: `${marqueeRect.width * camera.zoom}px`,
              height: `${marqueeRect.height * camera.zoom}px`
            }}
            className="pointer-events-none border-2 border-[#2563EB] bg-[#2563EB]/10 rounded-lg z-20"
          />
        )}

        {/* Multi-Selection Group Box (Move, Duplicate, Delete) */}
        {canDraw && multiSelectionBounds && (
          <div
            style={{
              position: 'absolute',
              left: `${multiSelectionBounds.x * camera.zoom + camera.x}px`,
              top: `${multiSelectionBounds.y * camera.zoom + camera.y}px`,
              width: `${multiSelectionBounds.width * camera.zoom}px`,
              height: `${multiSelectionBounds.height * camera.zoom}px`
            }}
            className="pointer-events-none border-2 border-dashed border-[#2563EB] bg-[#2563EB]/[0.03] rounded-xl z-20"
          >
            <div
              className={`pointer-events-auto absolute -top-12 left-1/2 -translate-x-1/2 ${PILL_CHROME} px-2 py-1 flex items-center gap-1 whitespace-nowrap`}
            >
              <span className="text-[11px] font-bold text-[#2563EB] px-1.5 tabular-nums">
                {multiSelection.objectIds.length + multiSelection.strokeIds.length}
              </span>
              <div className="w-px h-4 bg-slate-200" />
              <button
                type="button"
                onClick={handleDuplicateSelection}
                className={`h-8 px-2.5 rounded-xl hover:bg-blue-50 text-[#2563EB] text-[11px] font-bold flex items-center gap-1 ${BTN_PRESS}`}
                title={t('Duplicate selection (Ctrl+D)', 'نسخ المحدد (Ctrl+D)', 'Dupliquer la sélection')}
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{t('Copy', 'نسخ', 'Copier')}</span>
              </button>
              <button
                type="button"
                onClick={handleDeleteMultiSelection}
                className={`w-8 h-8 rounded-xl hover:bg-rose-50 text-rose-600 flex items-center justify-center ${BTN_PRESS}`}
                title={t('Delete selection', 'حذف المحدد', 'Supprimer la sélection')}
                aria-label={t('Delete selection', 'حذف المحدد', 'Supprimer la sélection')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Inline Text / Sticky Note Editor Overlay (Miro-style floating formatting bar) */}
        {canDraw && editingText && (
          <div
            style={{
              position: 'absolute',
              left: `${editingScreenLeft}px`,
              top: `${editingScreenTop}px`,
              backgroundColor: editingStickyPalette ? editingStickyPalette.bg : '#FFFFFF',
              borderColor: editingStickyPalette ? editingStickyPalette.border : '#2563EB'
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="z-30 border-2 rounded-2xl shadow-[0_12px_32px_rgba(9,23,71,0.16)] p-2.5 flex flex-col gap-2 min-w-[260px] max-w-[360px]"
          >
            {/* Miro-style Top Text Formatting Bar */}
            <div className="flex flex-wrap items-center gap-1 pb-1.5 border-b border-slate-200/70">
              <select
                value={editingDecoded?.font || 'sans'}
                onChange={(e) => {
                  const nextFont = e.target.value as BoardFontKey;
                  const baseColor =
                    editingDecoded?.color ||
                    (editingText.kind === 'sticky' ? stickyColor : penColor);
                  setBoardFont(nextFont);
                  setEditingText({
                    ...editingText,
                    color: encodeObjectColorAndFont(baseColor, {
                      font: nextFont,
                      bold: editingDecoded?.bold,
                      italic: editingDecoded?.italic,
                      align: editingDecoded?.align
                    })
                  });
                  requestAnimationFrame(() => textEditorRef.current?.focus());
                }}
                className="h-7 px-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] font-semibold text-slate-800 outline-none cursor-pointer"
                aria-label={t('Font family', 'نوع الخط', 'Police')}
              >
                {BOARD_FONTS.map((f) => (
                  <option key={f.key} value={f.key} style={{ fontFamily: f.cssFamily }}>
                    {getFontLabel(f)}
                  </option>
                ))}
              </select>

              {editingText.kind === 'text' && (
                <>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      setEditingText({
                        ...editingText,
                        fontSize: Math.max(12, (editingText.fontSize || 22) - 4)
                      })
                    }
                    className={`w-6 h-7 rounded-lg hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center ${BTN_PRESS}`}
                    title={t('Smaller text', 'تصغير النص', 'Réduire')}
                  >
                    −
                  </button>
                  <span className="min-w-[22px] text-center text-[11px] font-bold tabular-nums text-slate-700">
                    {Math.round(editingText.fontSize || 22)}
                  </span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      setEditingText({
                        ...editingText,
                        fontSize: Math.min(120, (editingText.fontSize || 22) + 4)
                      })
                    }
                    className={`w-6 h-7 rounded-lg hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center ${BTN_PRESS}`}
                    title={t('Larger text', 'تكبير النص', 'Agrandir')}
                  >
                    +
                  </button>

                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const baseColor = editingDecoded?.color || penColor;
                      setEditingText({
                        ...editingText,
                        color: encodeObjectColorAndFont(baseColor, {
                          font: editingDecoded?.font || 'sans',
                          bold: !editingDecoded?.bold,
                          italic: editingDecoded?.italic,
                          align: editingDecoded?.align
                        })
                      });
                    }}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                      editingDecoded?.bold
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                    title={t('Bold', 'عريض', 'Gras')}
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const baseColor = editingDecoded?.color || penColor;
                      setEditingText({
                        ...editingText,
                        color: encodeObjectColorAndFont(baseColor, {
                          font: editingDecoded?.font || 'sans',
                          bold: editingDecoded?.bold,
                          italic: !editingDecoded?.italic,
                          align: editingDecoded?.align
                        })
                      });
                    }}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                      editingDecoded?.italic
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                    title={t('Italic', 'مائل', 'Italique')}
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const order: BoardTextAlign[] = ['left', 'center', 'right'];
                      const cur = editingDecoded?.align || 'center';
                      const next = order[(order.indexOf(cur) + 1) % order.length];
                      const baseColor = editingDecoded?.color || penColor;
                      setEditingText({
                        ...editingText,
                        color: encodeObjectColorAndFont(baseColor, {
                          font: editingDecoded?.font || 'sans',
                          bold: editingDecoded?.bold,
                          italic: editingDecoded?.italic,
                          align: next
                        })
                      });
                    }}
                    className={`w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-700 flex items-center justify-center ${BTN_PRESS}`}
                    title={t('Alignment', 'محاذاة', 'Alignement')}
                  >
                    {editingDecoded?.align === 'left' ? (
                      <AlignLeft className="w-3.5 h-3.5" />
                    ) : editingDecoded?.align === 'right' ? (
                      <AlignRight className="w-3.5 h-3.5" />
                    ) : (
                      <AlignCenter className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <div className="flex flex-wrap items-center gap-1 pt-1 w-full">
                    {[
                      '#091747',
                      '#FFFFFF',
                      '#2563EB',
                      '#0891B2',
                      '#16A34A',
                      '#EAB308',
                      '#EA580C',
                      '#DC2626',
                      '#DB2777',
                      '#7C3AED'
                    ].map((hex) => {
                      const active =
                        (editingDecoded?.color || '#091747').toUpperCase() === hex.toUpperCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            setEditingText({
                              ...editingText,
                              color: encodeObjectColorAndFont(hex, {
                                font: editingDecoded?.font || 'sans',
                                bold: editingDecoded?.bold,
                                italic: editingDecoded?.italic,
                                align: editingDecoded?.align
                              })
                            })
                          }
                          className={`w-4 h-4 rounded-full border ${BTN_PRESS} ${
                            active
                              ? 'ring-2 ring-[#2563EB] ring-offset-1 border-white'
                              : 'border-slate-300/90'
                          }`}
                          style={{ backgroundColor: hex }}
                          title={t('Text color', 'لون النص', 'Couleur')}
                        />
                      );
                    })}
                    <label
                      className={`relative w-5 h-5 rounded-full border border-slate-300 cursor-pointer flex items-center justify-center overflow-hidden ms-auto ${BTN_PRESS}`}
                      style={{
                        background:
                          'conic-gradient(#EF4444, #F59E0B, #10B981, #3B82F6, #8B5CF6, #EC4899, #EF4444)'
                      }}
                      title={t('Any custom color', 'اختيار أي لون', 'Couleur personnalisée')}
                    >
                      <input
                        type="color"
                        value={
                          /^#[0-9A-Fa-f]{6}$/.test(editingDecoded?.color || '')
                            ? editingDecoded!.color
                            : '#091747'
                        }
                        onChange={(e) =>
                          setEditingText({
                            ...editingText,
                            color: encodeObjectColorAndFont(e.target.value, {
                              font: editingDecoded?.font || 'sans',
                              bold: editingDecoded?.bold,
                              italic: editingDecoded?.italic,
                              align: editingDecoded?.align
                            })
                          })
                        }
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                        aria-label={t('Any custom color', 'اختيار أي لون', 'Couleur personnalisée')}
                      />
                    </label>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-start gap-2">
              <textarea
                ref={textEditorRef}
                autoFocus
                dir="auto"
                rows={editingText.kind === 'sticky' ? 4 : 2}
                value={editingText.value}
                onChange={(e) => setEditingText({ ...editingText, value: e.target.value })}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleCommitText();
                  } else if (e.key === 'Escape') {
                    setEditingText(null);
                  }
                }}
                placeholder={
                  editingText.kind === 'sticky'
                    ? t('Write a study note...', 'اكتب ملاحظة دراسية...', 'Écrire une note...')
                    : t('Type text...', 'اكتب نصاً...', 'Saisir du texte...')
                }
                aria-label={
                  editingText.kind === 'sticky'
                    ? t('Sticky note text', 'نص الملاحظة', 'Texte du post-it')
                    : t('Whiteboard text', 'نص السبورة', 'Texte du tableau')
                }
                style={{
                  color: editingStickyPalette
                    ? editingStickyPalette.ink
                    : editingDecoded?.color || '#091747',
                  fontFamily: editingDecoded?.cssFamily || BOARD_FONTS[0].cssFamily,
                  fontWeight: editingDecoded?.bold ? 700 : 500,
                  fontStyle: editingDecoded?.italic ? 'italic' : 'normal',
                  textAlign: editingDecoded?.align || 'center'
                }}
                className={`flex-1 min-w-[180px] text-sm outline-none resize-none leading-relaxed ${
                  !editingStickyPalette &&
                  (editingDecoded?.color || '').toUpperCase() === '#FFFFFF'
                    ? 'bg-slate-800/90 rounded-lg px-2 py-1 placeholder:text-slate-300/70'
                    : 'bg-transparent placeholder:text-slate-500/70'
                }`}
              />
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleCommitText()}
                  className={`w-8 h-8 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shadow-sm ${BTN_PRESS}`}
                  title={t('Save', 'حفظ', 'Enregistrer')}
                  aria-label={t('Save', 'حفظ', 'Enregistrer')}
                >
                  <Check className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setEditingText(null)}
                  className={`w-8 h-8 rounded-xl bg-white/80 hover:bg-white text-slate-600 border border-slate-200/80 flex items-center justify-center ${BTN_PRESS}`}
                  title={t('Cancel', 'إلغاء', 'Annuler')}
                  aria-label={t('Cancel', 'إلغاء', 'Annuler')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Drag-Drop Overlay */}
        {isDragOver && canDraw && (
          <div className="absolute inset-3 z-30 rounded-2xl border-2 border-dashed border-[#2563EB] bg-blue-50/75 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 pointer-events-none">
            <ImagePlus className="w-8 h-8 text-[#2563EB]" />
            <p className="text-sm font-bold text-[#2563EB]">
              {t('Drop image onto whiteboard', 'أفلت الصورة على السبورة', "Déposez l'image ici")}
            </p>
          </div>
        )}

        {/* Top-Left Compact Status Pill + Student "Follow Teacher" Pill */}
        <div
          className={`absolute left-2.5 z-20 flex flex-wrap items-center gap-1.5 max-w-[44%] md:max-w-[200px] pointer-events-none ${
            isEmbedded ? 'top-2.5' : 'top-[max(0.625rem,env(safe-area-inset-top))]'
          }`}
        >
          {canDraw ? (
            <span
              role="status"
              title={
                isTutor
                  ? t('Host Board', 'سبورة الأستاذ', 'Tableau prof')
                  : t('Drawing Enabled', 'الرسم مفعّل', 'Dessin autorisé')
              }
              aria-label={
                isTutor
                  ? t('Host Board', 'سبورة الأستاذ', 'Tableau prof')
                  : t('Drawing Enabled', 'الرسم مفعّل', 'Dessin autorisé')
              }
              className={`inline-flex items-center gap-1.5 h-9 px-2.5 text-[11px] font-semibold text-emerald-700 ${PILL_CHROME}`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span className="hidden @[1040px]:inline whitespace-nowrap">
                {isTutor
                  ? t('Host Board', 'سبورة الأستاذ', 'Tableau prof')
                  : t('Drawing Enabled', 'الرسم مفعّل', 'Dessin autorisé')}
              </span>
            </span>
          ) : (
            <span
              role="status"
              title={t('View only', 'للعرض فقط', 'Lecture seule')}
              aria-label={t('View only', 'للعرض فقط', 'Lecture seule')}
              className={`inline-flex items-center gap-1.5 h-9 px-2.5 text-[11px] font-semibold text-slate-600 ${PILL_CHROME}`}
            >
              <Eye className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="hidden @[1040px]:inline whitespace-nowrap">
                {t('View only', 'للعرض فقط', 'Lecture seule')}
              </span>
            </span>
          )}

          {!isTutor && !followTeacher && hasTeacherViewport && (
            <button
              type="button"
              onClick={handleSnapFollowTeacher}
              className={`pointer-events-auto inline-flex items-center gap-1.5 text-[11px] font-semibold bg-[#2563EB] hover:bg-blue-700 text-white px-2.5 h-9 rounded-xl shadow-[0_4px_14px_rgba(37,99,235,0.28)] ${BTN_PRESS}`}
              title={t('Follow Teacher', 'متابعة الأستاذ', 'Suivre le prof')}
              aria-label={t('Follow Teacher', 'متابعة الأستاذ', 'Suivre le prof')}
            >
              <Navigation className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline whitespace-nowrap">
                {t('Follow Teacher', 'متابعة الأستاذ', 'Suivre le prof')}
              </span>
            </button>
          )}

          {uploadingImage && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-[#2563EB] text-white px-2.5 h-8 rounded-xl shadow-sm">
              <Loader2 className="w-3 h-3 animate-spin" />
              {t('Uploading...', 'جاري الرفع...', 'Envoi...')}
            </span>
          )}

          {importingPdfProgress && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-[#2563EB] text-white px-2.5 h-8 rounded-xl shadow-sm tabular-nums">
              <Loader2 className="w-3 h-3 animate-spin" />
              {t(`PDF ${importingPdfProgress}`, `PDF ${importingPdfProgress}`, `PDF ${importingPdfProgress}`)}
              <button
                type="button"
                onClick={() => pdfImportAbortRef.current?.abort()}
                className="ml-0.5 p-0.5 rounded-full hover:bg-white/20 transition-colors"
                title={t('Cancel PDF import', 'إلغاء استيراد PDF', 'Annuler')}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
        </div>

        {/* Top-Right Compact Excalidraw Action Island (Paper, Bring Everyone, Export, Broadcast, Fullscreen, Close) */}
        <div
          className={`absolute right-2.5 z-20 flex items-center gap-0.5 p-1 max-w-[52%] md:max-w-[230px] overflow-x-auto ${PILL_CHROME} ${
            isEmbedded ? 'top-2.5' : 'top-[max(0.625rem,env(safe-area-inset-top))]'
          }`}
        >
          {/* Study Paper Grid Switcher */}
          <button
            type="button"
            onClick={() => setOpenPopover((p) => (p === 'bg' ? 'none' : 'bg'))}
            className={`w-8 h-8 min-w-[32px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
              openPopover === 'bg' ? TOOL_ACTIVE : TOOL_IDLE
            }`}
            title={t('Study Paper Grid', 'خلفية الورقة', 'Fond de page')}
            aria-label={t('Study Paper Grid', 'خلفية الورقة', 'Fond de page')}
          >
            <Grid3x3 className="w-4 h-4" />
          </button>

          {/* Bring Everyone to Me (Tutor only) */}
          {isTutor && (
            <button
              type="button"
              onClick={handleBringEveryoneToMe}
              className={`w-8 h-8 min-w-[32px] rounded-lg text-[#2563EB] hover:bg-[#EFF6FF] flex items-center justify-center ${BTN_PRESS}`}
              title={t('Bring everyone to me', 'مزامنة عرض الجميع معي', 'Amener tout le monde ici')}
              aria-label={t(
                'Bring everyone to me',
                'مزامنة عرض الجميع معي',
                'Amener tout le monde ici'
              )}
            >
              <Users className="w-4 h-4" />
            </button>
          )}

          {/* Export PNG / PDF */}
          <button
            type="button"
            onClick={() => setOpenPopover((p) => (p === 'export' ? 'none' : 'export'))}
            className={`w-8 h-8 min-w-[32px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
              openPopover === 'export' ? TOOL_ACTIVE : TOOL_IDLE
            }`}
            title={t('Export Board (PNG / PDF)', 'تصدير السبورة (PNG / PDF)', 'Exporter (PNG / PDF)')}
            aria-label={t(
              'Export Board (PNG / PDF)',
              'تصدير السبورة (PNG / PDF)',
              'Exporter (PNG / PDF)'
            )}
          >
            <Download className="w-4 h-4" />
          </button>

          {isTutor && onToggleStreamCanvas && (
            <button
              type="button"
              onClick={onToggleStreamCanvas}
              className={`w-8 h-8 min-w-[32px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                isStreamingCanvas
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : TOOL_IDLE
              }`}
              title={t('Broadcast Board', 'بث السبورة', 'Diffuser le tableau')}
              aria-label={t('Broadcast Board', 'بث السبورة', 'Diffuser le tableau')}
            >
              <Radio className="w-4 h-4" />
            </button>
          )}

          <div className="w-px h-4 bg-slate-200/90 mx-0.5 flex-shrink-0" />

          <button
            type="button"
            onClick={toggleFullscreen}
            className={`w-8 h-8 min-w-[32px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${TOOL_IDLE}`}
            title={t('Fullscreen', 'ملء الشاشة', 'Plein écran')}
            aria-label={t('Fullscreen', 'ملء الشاشة', 'Plein écran')}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {onClose && !isEmbedded && (
            <button
              type="button"
              onClick={onClose}
              className={`w-8 h-8 min-w-[32px] rounded-lg bg-slate-900 text-white flex items-center justify-center ms-0.5 ${BTN_PRESS}`}
              title={t('Close', 'إغلاق', 'Fermer')}
              aria-label={t('Close', 'إغلاق', 'Fermer')}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Top-Right Popover: Study Paper Grid */}
        {openPopover === 'bg' && (
          <div
            className={`absolute right-2.5 z-30 ${PILL_CHROME} p-2 w-48 max-w-[calc(100%-20px)] flex flex-col gap-1 ${
              isEmbedded ? 'top-[52px]' : 'top-[calc(3.25rem+env(safe-area-inset-top))]'
            }`}
          >
            <span className="text-[11px] font-semibold text-slate-500 px-2 pt-0.5">
              {t('Study Paper', 'خلفية الورقة', 'Fond de page')}
            </span>
            {bgOptions.map((opt) => {
              const active = bgMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChangeBackground(opt.id)}
                  className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between ${BTN_PRESS} ${
                    active ? TOOL_ACTIVE : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{opt.label}</span>
                  {active && <Check className="w-3.5 h-3.5" />}
                </button>
              );
            })}
          </div>
        )}

        {/* Top-Right Popover: Export PNG / PDF */}
        {openPopover === 'export' && (
          <div
            className={`absolute right-2.5 z-30 ${PILL_CHROME} p-2 w-48 max-w-[calc(100%-20px)] flex flex-col gap-1 ${
              isEmbedded ? 'top-[52px]' : 'top-[calc(3.25rem+env(safe-area-inset-top))]'
            }`}
          >
            <span className="text-[11px] font-semibold text-slate-500 px-2 pt-0.5">
              {t('Export Notes', 'تصدير الملاحظات', 'Exporter')}
            </span>
            <button
              type="button"
              onClick={() => handleExportBoard('png')}
              className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-2 ${BTN_PRESS}`}
            >
              <FileImage className="w-4 h-4 text-[#2563EB]" />
              <span>{t('Download PNG', 'تنزيل صورة PNG', 'Télécharger PNG')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportBoard('pdf')}
              className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-2 ${BTN_PRESS}`}
            >
              <Printer className="w-4 h-4 text-[#2563EB]" />
              <span>
                {totalPages > 1
                  ? t(
                      `Save PDF (${totalPages} pages)`,
                      `حفظ PDF (${totalPages} صفحات)`,
                      `Enregistrer PDF (${totalPages} pages)`
                    )
                  : t('Save / Print PDF', 'حفظ / طباعة PDF', 'Enregistrer PDF')}
              </span>
            </button>
          </div>
        )}

        {/* Non-Overlapping Stacked Toast Notices */}
        {(viewportSyncNotice || exportNotice || uploadError) && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 max-w-[calc(100%-24px)] pointer-events-none ${
              isEmbedded
                ? 'top-[104px] @[860px]:top-[60px]'
                : 'top-[calc(6.5rem+env(safe-area-inset-top))] @[860px]:top-[calc(3.75rem+env(safe-area-inset-top))]'
            }`}
          >
            {viewportSyncNotice && (
              <div className="bg-[#091747]/95 text-white text-xs font-semibold px-3.5 py-1.5 rounded-xl shadow-md flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{viewportSyncNotice}</span>
              </div>
            )}
            {exportNotice && (
              <div className="bg-emerald-600 text-white text-xs font-semibold px-3.5 py-1.5 rounded-xl shadow-md flex items-center gap-1.5 whitespace-nowrap">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{exportNotice}</span>
              </div>
            )}
            {uploadError && (
              <div className="pointer-events-auto bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-2 rounded-xl shadow-md flex items-center gap-2">
                <span>{uploadError}</span>
                <button
                  type="button"
                  onClick={() => setUploadError(null)}
                  aria-label={t('Dismiss error', 'إغلاق الخطأ', "Fermer l'erreur")}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Top-Center Excalidraw Floating Tool Island (Container-aware: single row >=860px, row 2 <860px) */}
        <div
          className={`absolute left-1/2 -translate-x-1/2 z-30 max-w-[calc(100%-16px)] @[860px]:max-w-[calc(100%-460px)] flex flex-col items-center gap-2 ${
            isEmbedded
              ? 'top-[52px] @[860px]:top-2.5'
              : 'top-[calc(3.25rem+env(safe-area-inset-top))] @[860px]:top-[max(0.625rem,env(safe-area-inset-top))]'
          }`}
        >
          {/* Main Excalidraw Floating Tool Bar */}
          <div className={`${PILL_CHROME} px-1.5 py-1 flex items-center gap-0.5 overflow-x-auto max-w-full`}>
            <button
              type="button"
              onClick={() => {
                setOpenPopover('none');
                setTool('hand');
              }}
              className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                tool === 'hand' ? TOOL_ACTIVE : TOOL_IDLE
              }`}
              title={t('Hand / Pan (H)', 'أداة التحريك (H)', 'Main / Déplacer (H)')}
              aria-label={t('Hand / Pan (H)', 'أداة التحريك (H)', 'Main / Déplacer (H)')}
            >
              <Hand className="w-4 h-4" />
            </button>

            {canDraw && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover('none');
                    setTool('select');
                  }}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                    tool === 'select' ? TOOL_ACTIVE : TOOL_IDLE
                  }`}
                  title={t('Select & Move (V)', 'تحديد وتحريك (V)', 'Sélectionner (V)')}
                  aria-label={t('Select & Move (V)', 'تحديد وتحريك (V)', 'Sélectionner (V)')}
                >
                  <MousePointer2 className="w-4 h-4" />
                </button>

                <div className="w-px h-5 bg-slate-200/90 mx-0.5 flex-shrink-0" />

                <button
                  type="button"
                  onClick={() => {
                    if (tool === 'draw') {
                      setOpenPopover((p) => (p === 'size' ? 'none' : 'size'));
                    } else {
                      setOpenPopover('none');
                      setTool('draw');
                    }
                  }}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                    tool === 'draw' ? TOOL_ACTIVE : TOOL_IDLE
                  }`}
                  title={t('Pen (P)', 'قلم (P)', 'Stylo (P)')}
                  aria-label={t('Pen (P)', 'قلم (P)', 'Stylo (P)')}
                >
                  <PenTool className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover('none');
                    setTool('highlight');
                  }}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                    tool === 'highlight' ? TOOL_ACTIVE : TOOL_IDLE
                  }`}
                  title={t('Highlighter (M)', 'قلم التمييز (M)', 'Surligneur (M)')}
                  aria-label={t('Highlighter (M)', 'قلم التمييز (M)', 'Surligneur (M)')}
                >
                  <Highlighter className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (tool === 'shape') {
                      setOpenPopover((p) => (p === 'shape' ? 'none' : 'shape'));
                    } else {
                      setTool('shape');
                      setOpenPopover('shape');
                    }
                  }}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                    tool === 'shape' ? TOOL_ACTIVE : TOOL_IDLE
                  }`}
                  title={t('Shapes (S)', 'أشكال هندسية (S)', 'Formes (S)')}
                  aria-label={t('Shapes (S)', 'أشكال هندسية (S)', 'Formes (S)')}
                >
                  <Shapes className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover('none');
                    setTool('sticky');
                  }}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                    tool === 'sticky' ? TOOL_ACTIVE : TOOL_IDLE
                  }`}
                  title={t('Sticky Note (N)', 'ملاحظة لاصقة (N)', 'Post-it (N)')}
                  aria-label={t('Sticky Note (N)', 'ملاحظة لاصقة (N)', 'Post-it (N)')}
                >
                  <StickyNote className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover('none');
                    setTool('text');
                  }}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                    tool === 'text' ? TOOL_ACTIVE : TOOL_IDLE
                  }`}
                  title={t('Text (T)', 'نص (T)', 'Texte (T)')}
                  aria-label={t('Text (T)', 'نص (T)', 'Texte (T)')}
                >
                  <Type className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingImage || Boolean(importingPdfProgress)}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center disabled:opacity-40 ${BTN_PRESS} ${TOOL_IDLE}`}
                  title={t('Insert Image', 'إدراج صورة', 'Insérer une image')}
                  aria-label={t('Insert Image', 'إدراج صورة', 'Insérer une image')}
                >
                  <ImagePlus className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  disabled={Boolean(importingPdfProgress) || uploadingImage}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center disabled:opacity-40 ${BTN_PRESS} ${TOOL_IDLE}`}
                  title={t('Import PDF', 'استيراد PDF', 'Importer PDF')}
                  aria-label={t('Import PDF', 'استيراد PDF', 'Importer PDF')}
                >
                  {importingPdfProgress ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover('none');
                    setTool('erase');
                  }}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                    tool === 'erase' ? TOOL_ACTIVE : TOOL_IDLE
                  }`}
                  title={t('Eraser (E)', 'ممحاة (E)', 'Gomme (E)')}
                  aria-label={t('Eraser (E)', 'ممحاة (E)', 'Gomme (E)')}
                >
                  <Eraser className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover('none');
                    setTool('laser');
                  }}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                    tool === 'laser' ? TOOL_ACTIVE : TOOL_IDLE
                  }`}
                  title={t('Laser Pointer (L)', 'مؤشر الليزر (L)', 'Pointeur laser (L)')}
                  aria-label={t('Laser Pointer (L)', 'مؤشر الليزر (L)', 'Pointeur laser (L)')}
                >
                  <Crosshair className="w-4 h-4" />
                </button>

                <div className="w-px h-5 bg-slate-200/90 mx-0.5 flex-shrink-0" />

                {/* Color Swatch Inspector Trigger */}
                <button
                  type="button"
                  onClick={() => setOpenPopover((p) => (p === 'color' ? 'none' : 'color'))}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                    openPopover === 'color' ? TOOL_ACTIVE : TOOL_IDLE
                  }`}
                  title={t('Color', 'اللون', 'Couleur')}
                  aria-label={t('Color', 'اللون', 'Couleur')}
                >
                  <span
                    className="w-4 h-4 rounded-md border border-slate-300/90 shadow-xs"
                    style={{ backgroundColor: activeSwatchColor }}
                  />
                </button>

                {/* Stroke & Style Inspector Trigger */}
                <button
                  type="button"
                  onClick={() => setOpenPopover((p) => (p === 'size' ? 'none' : 'size'))}
                  className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                    openPopover === 'size' ? TOOL_ACTIVE : TOOL_IDLE
                  }`}
                  title={t('Stroke & Style', 'السماكة والنمط', 'Trait et style')}
                  aria-label={t('Stroke & Style', 'السماكة والنمط', 'Trait et style')}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {/* Quick-Tap Select All Pill (when Select tool active & nothing selected) */}
          {canDraw &&
            tool === 'select' &&
            openPopover === 'none' &&
            !selectedObjectId &&
            !selectedStrokeId &&
            multiSelection.objectIds.length === 0 &&
            multiSelection.strokeIds.length === 0 &&
            !editingText && (
              <button
                type="button"
                onClick={handleSelectAll}
                className={`${PILL_CHROME} h-8 px-3 text-[11px] font-bold text-[#2563EB] hover:bg-[#EFF6FF] flex items-center gap-1.5 ${BTN_PRESS}`}
                title={t('Select All (Ctrl+A)', 'تحديد الكل (Ctrl+A)', 'Tout sélectionner (Ctrl+A)')}
                aria-label={t('Select All', 'تحديد الكل', 'Tout sélectionner')}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>{t('Select All', 'تحديد الكل', 'Tout sélectionner')}</span>
              </button>
            )}

          {/* Shapes Sub-Bar directly below Top-Center Island */}
          {canDraw && openPopover === 'shape' && (
            <div
              className={`${PILL_CHROME} p-1 flex items-center gap-0.5 flex-wrap justify-center max-w-[calc(100vw-24px)]`}
            >
              {shapeOptions.map((opt) => {
                const active = shapeKind === opt.kind;
                return (
                  <button
                    key={opt.kind}
                    type="button"
                    onClick={() => {
                      setShapeKind(opt.kind);
                      setTool('shape');
                      setOpenPopover('none');
                    }}
                    className={`w-9 h-9 min-w-[36px] rounded-lg flex items-center justify-center ${BTN_PRESS} ${
                      active ? TOOL_ACTIVE : TOOL_IDLE
                    }`}
                    title={opt.label}
                    aria-label={opt.label}
                  >
                    {opt.icon}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Left-Side Excalidraw Contextual Properties Inspector Card (Color + Stroke + Pen Style) */}
        {canDraw && (openPopover === 'color' || openPopover === 'size') && (
          <div
            className={`absolute left-2.5 z-30 ${PILL_CHROME} p-3 w-[224px] max-w-[calc(100%-20px)] max-h-[calc(100%-156px)] overflow-y-auto flex flex-col gap-3 ${
              isEmbedded
                ? 'top-[104px] @[860px]:top-[58px]'
                : 'top-[calc(6.5rem+env(safe-area-inset-top))] @[860px]:top-[calc(3.625rem+env(safe-area-inset-top))]'
            }`}
          >
            {/* Color Section */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500">
                  {tool === 'highlight'
                    ? t('Highlighter', 'لون التمييز', 'Surligneur')
                    : tool === 'sticky'
                    ? t('Sticky Color', 'لون الملاحظة', 'Couleur')
                    : t('Stroke Color', 'لون الخط', 'Couleur')}
                </span>
                <button
                  type="button"
                  onClick={() => setOpenPopover('none')}
                  className="w-6 h-6 rounded-md text-slate-500 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
                  aria-label={t('Close', 'إغلاق', 'Fermer')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {tool === 'highlight' ? (
                  HIGHLIGHTER_SWATCHES.map((swatch) => {
                    const isSelected = highlighterColor === swatch.color;
                    return (
                      <button
                        key={swatch.color}
                        type="button"
                        onClick={() => setHighlighterColor(swatch.color)}
                        aria-label={swatch.label}
                        title={swatch.label}
                        className={`w-7 h-7 rounded-lg ${BTN_PRESS} ${
                          isSelected
                            ? 'ring-2 ring-[#2563EB] ring-offset-1'
                            : 'border border-slate-300/80'
                        }`}
                        style={{ backgroundColor: swatch.preview }}
                      />
                    );
                  })
                ) : tool === 'sticky' ? (
                  STICKY_COLORS.map((hex) => {
                    const isSelected = stickyColor.toUpperCase() === hex.toUpperCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setStickyColor(hex)}
                        aria-label={t('Sticky color', 'لون الملاحظة', 'Couleur post-it')}
                        title={t('Sticky color', 'لون الملاحظة', 'Couleur post-it')}
                        className={`w-7 h-7 rounded-lg ${BTN_PRESS} ${
                          isSelected
                            ? 'ring-2 ring-[#2563EB] ring-offset-1'
                            : 'border border-slate-300/90'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })
                ) : (
                  <>
                    {PRESET_COLORS.map((c) => {
                      const isSelected = penColor.toLowerCase() === c.hex.toLowerCase();
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => setPenColor(c.hex)}
                          aria-label={c.label}
                          title={c.label}
                          className={`w-7 h-7 rounded-lg ${BTN_PRESS} ${
                            isSelected
                              ? 'ring-2 ring-[#2563EB] ring-offset-1'
                              : 'border border-slate-300/90'
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                      );
                    })}
                    <input
                      ref={customColorInputRef}
                      type="color"
                      value={penColor}
                      onChange={(e) => setPenColor(e.target.value)}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      onClick={() => customColorInputRef.current?.click()}
                      className={`h-7 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold flex items-center gap-1 ${BTN_PRESS}`}
                      aria-label={t('Custom color', 'لون مخصص', 'Couleur personnalisée')}
                    >
                      <Palette className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>{t('Custom', 'مخصص', 'Perso')}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Stroke Width Section */}
            <div className="flex flex-col gap-2 pt-2.5 border-t border-slate-200/80">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500">
                  {t('Stroke Width', 'سماكة الخط', 'Épaisseur')}
                </span>
                <span className="text-[11px] font-mono font-bold text-slate-700 tabular-nums">
                  {activeSize}px
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(tool === 'erase'
                  ? ERASER_SIZE_PRESETS
                  : tool === 'highlight'
                  ? HIGHLIGHTER_SIZE_PRESETS
                  : PEN_SIZE_PRESETS
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      if (tool === 'erase') setEraserWidth(preset);
                      else if (tool === 'highlight') setHighlighterWidth(preset);
                      else setPenWidth(preset);
                    }}
                    className={`h-8 rounded-lg flex items-center justify-center border ${BTN_PRESS} ${
                      activeSize === preset
                        ? 'bg-[#EFF6FF] border-[#2563EB]/40'
                        : 'bg-slate-50/80 border-slate-200/80 hover:bg-slate-100'
                    }`}
                    aria-label={`${preset}px`}
                    title={`${preset}px`}
                  >
                    <span
                      className="rounded-full"
                      style={{
                        width: `${Math.min(
                          16,
                          Math.max(4, tool === 'erase' || tool === 'highlight' ? preset / 2.4 : preset)
                        )}px`,
                        height: `${Math.min(
                          16,
                          Math.max(4, tool === 'erase' || tool === 'highlight' ? preset / 2.4 : preset)
                        )}px`,
                        backgroundColor:
                          tool === 'erase'
                            ? '#94A3B8'
                            : tool === 'highlight'
                            ? activeSwatchColor
                            : penColor
                      }}
                    />
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={tool === 'erase' ? 8 : tool === 'highlight' ? 12 : 1}
                max={tool === 'erase' ? 48 : tool === 'highlight' ? 40 : 20}
                value={activeSize}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (tool === 'erase') setEraserWidth(val);
                  else if (tool === 'highlight') setHighlighterWidth(val);
                  else setPenWidth(val);
                }}
                aria-label={t('Stroke Size', 'السماكة', 'Épaisseur')}
                className="w-full accent-[#2563EB]"
              />
            </div>

            {/* Pen Style & Smart Draw Section */}
            {tool !== 'erase' && tool !== 'highlight' && (
              <div className="flex flex-col gap-2 pt-2.5 border-t border-slate-200/80">
                <span className="text-[11px] font-semibold text-slate-500">
                  {t('Stroke Style', 'نمط الخط', 'Style de trait')}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {penStyleOptions.map((opt) => {
                    const active = penStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setPenStyle(opt.id);
                          setTool('draw');
                        }}
                        className={`h-8 px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 border ${BTN_PRESS} ${
                          active
                            ? 'bg-[#EFF6FF] text-[#2563EB] border-[#2563EB]/35'
                            : 'bg-slate-50/80 text-slate-700 border-slate-200/80 hover:bg-slate-100'
                        }`}
                        title={opt.label}
                        aria-label={opt.label}
                      >
                        <span
                          className="inline-block w-3.5 h-0.5 rounded-full shrink-0"
                          style={{
                            borderTop:
                              opt.id === 'dashed'
                                ? `2px dashed ${active ? '#2563EB' : penColor}`
                                : opt.id === 'calligraphy'
                                ? `3px solid ${active ? '#2563EB' : penColor}`
                                : `2px solid ${active ? '#2563EB' : penColor}`,
                            opacity: opt.id === 'pencil' ? 0.65 : 1
                          }}
                        />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setSmartDraw((prev) => !prev)}
                  aria-pressed={smartDraw}
                  className={`w-full h-8 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-between gap-2 border ${BTN_PRESS} ${
                    smartDraw
                      ? 'bg-[#EFF6FF] text-[#2563EB] border-[#2563EB]/30'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('Smart Draw', 'تحسين تلقائي', 'Dessin intelligent')}</span>
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      smartDraw ? 'bg-[#2563EB] text-white' : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {smartDraw ? t('ON', 'مفعّل', 'ON') : t('OFF', 'متوقف', 'OFF')}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Bottom-Left Excalidraw Utility Pills: Zoom (- 100% +) & History (Undo / Redo / Clear) */}
        <div
          className={`absolute left-2.5 z-20 flex items-center gap-1.5 ${
            isEmbedded ? 'bottom-2.5' : 'bottom-[max(0.625rem,env(safe-area-inset-bottom))]'
          }`}
        >
          {/* Zoom Pill */}
          <div className={`${PILL_CHROME} h-9 px-0.5 inline-flex items-center gap-0.5`}>
            <button
              type="button"
              onClick={() => {
                const r = stageRef.current?.getBoundingClientRect();
                zoomAtPoint(
                  cameraRef.current.zoom * 0.8,
                  r ? r.left + r.width / 2 : 200,
                  r ? r.top + r.height / 2 : 200
                );
              }}
              className={`hidden @[440px]:flex w-8 h-8 rounded-lg items-center justify-center ${BTN_PRESS} ${TOOL_IDLE}`}
              title={t('Zoom Out', 'تصغير', 'Dézoomer')}
              aria-label={t('Zoom Out', 'تصغير', 'Dézoomer')}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitToContent}
              className={`h-8 px-1.5 rounded-lg text-[11px] font-bold font-mono tabular-nums text-slate-700 hover:bg-slate-100 hover:text-[#2563EB] min-w-[40px] flex items-center justify-center ${BTN_PRESS}`}
              title={t('Fit to content', 'ملاءمة المحتوى', 'Ajuster au contenu')}
              aria-label={t('Fit to content', 'ملاءمة المحتوى', 'Ajuster au contenu')}
            >
              {Math.round(camera.zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => {
                const r = stageRef.current?.getBoundingClientRect();
                zoomAtPoint(
                  cameraRef.current.zoom * 1.25,
                  r ? r.left + r.width / 2 : 200,
                  r ? r.top + r.height / 2 : 200
                );
              }}
              className={`hidden @[440px]:flex w-8 h-8 rounded-lg items-center justify-center ${BTN_PRESS} ${TOOL_IDLE}`}
              title={t('Zoom In', 'تكبير', 'Zoomer')}
              aria-label={t('Zoom In', 'تكبير', 'Zoomer')}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Undo / Redo / Clear Pill */}
          {canDraw && (
            <div className={`${PILL_CHROME} h-9 px-0.5 inline-flex items-center gap-0.5`}>
              <button
                type="button"
                onClick={handleUndo}
                disabled={strokes.length === 0}
                className={`w-8 h-8 rounded-lg flex items-center justify-center disabled:opacity-30 ${BTN_PRESS} ${TOOL_IDLE}`}
                title={t('Undo (Ctrl+Z)', 'تراجع (Ctrl+Z)', 'Annuler (Ctrl+Z)')}
                aria-label={t('Undo (Ctrl+Z)', 'تراجع (Ctrl+Z)', 'Annuler (Ctrl+Z)')}
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                className={`w-8 h-8 rounded-lg flex items-center justify-center disabled:opacity-30 ${BTN_PRESS} ${TOOL_IDLE}`}
                title={t('Redo (Ctrl+Y)', 'إعادة (Ctrl+Y)', 'Rétablir (Ctrl+Y)')}
                aria-label={t('Redo (Ctrl+Y)', 'إعادة (Ctrl+Y)', 'Rétablir (Ctrl+Y)')}
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <div className="w-px h-4 bg-slate-200/90 mx-0.5" />
              <button
                type="button"
                onClick={() => setShowClearConfirm(true)}
                disabled={strokes.length === 0 && objects.length === 0}
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-rose-600 hover:bg-rose-50 disabled:opacity-30 ${BTN_PRESS}`}
                title={t('Clear Board', 'مسح السبورة', 'Tout effacer')}
                aria-label={t('Clear Board', 'مسح السبورة', 'Tout effacer')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Bottom-Right Excalidraw Multi-Page / Slides Switcher Pill */}
        <div
          className={`absolute right-2.5 z-20 h-9 inline-flex items-center gap-0.5 px-1 ${PILL_CHROME} ${
            isEmbedded ? 'bottom-2.5' : 'bottom-[max(0.625rem,env(safe-area-inset-bottom))]'
          }`}
        >
          <button
            type="button"
            onClick={() => goToPage(currentPage - 1, true)}
            disabled={currentPage <= 0}
            className={`w-7 h-7 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 flex items-center justify-center ${BTN_PRESS}`}
            title={t('Previous Page', 'الصفحة السابقة', 'Page précédente')}
            aria-label={t('Previous Page', 'الصفحة السابقة', 'Page précédente')}
          >
            <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
          <span className="text-[11px] font-bold tabular-nums text-slate-700 px-1.5 whitespace-nowrap">
            {currentPage + 1} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => goToPage(currentPage + 1, true)}
            disabled={currentPage >= totalPages - 1}
            className={`w-7 h-7 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 flex items-center justify-center ${BTN_PRESS}`}
            title={t('Next Page', 'الصفحة التالية', 'Page suivante')}
            aria-label={t('Next Page', 'الصفحة التالية', 'Page suivante')}
          >
            <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
          {canDraw && (
            <>
              <div className="w-px h-4 bg-slate-200 mx-0.5" />
              <button
                type="button"
                onClick={() => goToPage(totalPages, true)}
                className={`w-7 h-7 rounded-lg text-[#2563EB] hover:bg-[#EFF6FF] flex items-center justify-center ${BTN_PRESS}`}
                title={t('Add Page', 'إضافة صفحة', 'Ajouter une page')}
                aria-label={t('Add Page', 'إضافة صفحة', 'Ajouter une page')}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Clear All Confirmation Modal */}
      {showClearConfirm && canDraw && (
        <div className="absolute inset-0 z-40 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xs w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {t('Clear Whiteboard?', 'مسح السبورة بالكامل؟', 'Effacer le tableau ?')}
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {t(
                    'This removes all drawings, notes, images, and text for everyone in the session.',
                    'سيؤدي هذا إلى مسح جميع الرسومات والملاحظات والصور والنصوص لدى الجميع في الحصة.',
                    'Cela supprimera tous les dessins, notes, images et textes pour tous les participants.'
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 ${BTN_PRESS}`}
              >
                {t('Cancel', 'إلغاء', 'Annuler')}
              </button>
              <button
                type="button"
                onClick={confirmClearBoard}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 ${BTN_PRESS}`}
              >
                {t('Clear Board', 'مسح السبورة', 'Effacer')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Pure-logic whiteboard rendering, geometry, and export utilities.
 * Zero external dependencies; crisp at any DPI with full RTL/LTR support.
 */

export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse' | 'triangle';
export type StudyBackground = 'plain' | 'dots' | 'grid' | 'lined';
export type PenStyle = 'smooth' | 'calligraphy' | 'pencil' | 'dashed';
export type BoardFontKey = 'alexandria' | 'sans' | 'serif' | 'mono';

export const BOARD_FONTS: Array<{
  key: BoardFontKey;
  label: string;
  labelAr: string;
  labelFr: string;
  cssFamily: string;
}> = [
  {
    key: 'alexandria',
    label: 'Alexandria',
    labelAr: 'الإسكندرية',
    labelFr: 'Alexandria',
    cssFamily: 'Alexandria, sans-serif'
  },
  {
    key: 'sans',
    label: 'Sans',
    labelAr: 'حديث',
    labelFr: 'Sans',
    cssFamily: 'Inter, system-ui, sans-serif'
  },
  {
    key: 'serif',
    label: 'Serif',
    labelAr: 'كلاسيكي',
    labelFr: 'Serif',
    cssFamily: 'Georgia, "Times New Roman", serif'
  },
  {
    key: 'mono',
    label: 'Mono',
    labelAr: 'أحادي',
    labelFr: 'Mono',
    cssFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace'
  }
];

const PEN_STYLE_SET = new Set<PenStyle>(['smooth', 'calligraphy', 'pencil', 'dashed']);
const BOARD_FONT_MAP = new Map<BoardFontKey, string>(
  BOARD_FONTS.map((f) => [f.key, f.cssFamily])
);

export function encodeStrokeColor(color: string, style: PenStyle): string {
  const base = decodeStrokeColor(color).color;
  if (style === 'smooth') return base;
  return `${base}|${style}`;
}

export function decodeStrokeColor(raw: string): { color: string; style: PenStyle } {
  if (!raw) return { color: '#091747', style: 'smooth' };
  const idx = raw.lastIndexOf('|');
  if (idx > 0) {
    const candidate = raw.slice(idx + 1).trim() as PenStyle;
    if (PEN_STYLE_SET.has(candidate)) {
      return { color: raw.slice(0, idx), style: candidate };
    }
  }
  return { color: raw, style: 'smooth' };
}

export function encodeObjectColorAndFont(color: string, font: BoardFontKey): string {
  const base = decodeObjectColorAndFont(color).color;
  if (font === 'alexandria') return base;
  return `${base}|font:${font}`;
}

export function decodeObjectColorAndFont(raw?: string | null): {
  color: string;
  font: BoardFontKey;
  cssFamily: string;
} {
  const defaultFamily = BOARD_FONTS[0].cssFamily;
  if (!raw) {
    return { color: '', font: 'alexandria', cssFamily: defaultFamily };
  }
  const marker = '|font:';
  const idx = raw.lastIndexOf(marker);
  if (idx >= 0) {
    const candidate = raw.slice(idx + marker.length).trim() as BoardFontKey;
    const cssFamily = BOARD_FONT_MAP.get(candidate);
    if (cssFamily) {
      return { color: raw.slice(0, idx), font: candidate, cssFamily };
    }
  }
  return { color: raw, font: 'alexandria', cssFamily: defaultFamily };
}

export interface Point2D {
  x: number;
  y: number;
}

export interface StickyPalette {
  bg: string;
  border: string;
  ink: string;
  shadow: string;
}

export interface StickyNoteRenderable {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  color?: string;
  textContent?: string | null;
  fontSize?: number;
}

export type LaserTrailPoint = { x: number; y: number; ts: number };

export const HIGHLIGHTER_COLORS = [
  'rgba(250, 204, 21, 0.36)',
  'rgba(96, 165, 250, 0.32)',
  'rgba(52, 211, 153, 0.32)',
  'rgba(244, 114, 182, 0.30)',
  'rgba(251, 146, 60, 0.32)'
] as const;

export const STICKY_COLORS = [
  '#FEF08A', // warm yellow
  '#DBEAFE', // Teach Me soft blue
  '#DCFCE7', // mint green
  '#FCE7F3', // soft rose
  '#FFEDD5' // peach
] as const;

const STICKY_PALETTE_MAP: Record<string, StickyPalette> = {
  '#FEF08A': {
    bg: '#FEF08A',
    border: '#EBD552',
    ink: '#091747',
    shadow: 'rgba(180, 140, 12, 0.16)'
  },
  '#DBEAFE': {
    bg: '#DBEAFE',
    border: '#93C5FD',
    ink: '#091747',
    shadow: 'rgba(37, 99, 235, 0.14)'
  },
  '#DCFCE7': {
    bg: '#DCFCE7',
    border: '#86EFAC',
    ink: '#091747',
    shadow: 'rgba(22, 163, 74, 0.13)'
  },
  '#FCE7F3': {
    bg: '#FCE7F3',
    border: '#F9A8D4',
    ink: '#091747',
    shadow: 'rgba(219, 39, 119, 0.13)'
  },
  '#FFEDD5': {
    bg: '#FFEDD5',
    border: '#FDBA74',
    ink: '#091747',
    shadow: 'rgba(234, 88, 12, 0.13)'
  }
};

export function getStickyPalette(hex?: string | null): StickyPalette {
  const baseColor = decodeObjectColorAndFont(hex).color;
  const normalized = baseColor.trim().toUpperCase();
  if (normalized && STICKY_PALETTE_MAP[normalized]) {
    return STICKY_PALETTE_MAP[normalized];
  }
  if (normalized) {
    return {
      bg: normalized,
      border: '#CBD5E1',
      ink: '#091747',
      shadow: 'rgba(9, 23, 71, 0.12)'
    };
  }
  return STICKY_PALETTE_MAP['#FEF08A'];
}

export function isHighlighterColor(raw: string): boolean {
  if (!raw) return false;
  const trimmed = decodeStrokeColor(raw).color.trim().toLowerCase();

  const rgbaMatch = trimmed.match(
    /^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/
  );
  if (rgbaMatch) {
    const alpha = parseFloat(rgbaMatch[1]);
    return Number.isFinite(alpha) && alpha < 0.85;
  }

  // 8-digit hex (#RRGGBBAA)
  const hex8Match = trimmed.match(/^#[0-9a-f]{6}([0-9a-f]{2})$/);
  if (hex8Match) {
    const alpha = parseInt(hex8Match[1], 16) / 255;
    return alpha < 0.85;
  }

  // 4-digit hex (#RGBA)
  const hex4Match = trimmed.match(/^#[0-9a-f]{3}([0-9a-f])$/);
  if (hex4Match) {
    const alpha = parseInt(hex4Match[1], 16) / 15;
    return alpha < 0.85;
  }

  return false;
}

/**
 * Emits duplicate corner anchors and segment midpoints so midpoint quadratic-curve
 * stroke renderers preserve razor-sharp corners and perfectly straight edges.
 */
function buildCrispPolyline(vertices: Point2D[]): Point2D[] {
  if (vertices.length < 2) return vertices.slice();
  const out: Point2D[] = [];
  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i];
    const b = vertices[i + 1];
    if (i === 0) {
      out.push({ x: a.x, y: a.y });
    }
    out.push({ x: a.x, y: a.y });
    out.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    out.push({ x: b.x, y: b.y });
  }
  const last = vertices[vertices.length - 1];
  out.push({ x: last.x, y: last.y });
  return out;
}

export function generateShapePoints(
  shape: ShapeKind,
  start: Point2D,
  end: Point2D
): Point2D[] {
  switch (shape) {
    case 'line':
      return buildCrispPolyline([start, end]);

    case 'arrow': {
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) {
        return [
          { x: start.x, y: start.y },
          { x: end.x, y: end.y }
        ];
      }
      const headLen = Math.min(28, Math.max(12, len * 0.24));
      const wingAngle = Math.PI / 6;
      const angle = Math.atan2(dy, dx);
      const wing1: Point2D = {
        x: end.x - headLen * Math.cos(angle - wingAngle),
        y: end.y - headLen * Math.sin(angle - wingAngle)
      };
      const wing2: Point2D = {
        x: end.x - headLen * Math.cos(angle + wingAngle),
        y: end.y - headLen * Math.sin(angle + wingAngle)
      };
      return buildCrispPolyline([start, end, wing1, end, wing2]);
    }

    case 'rect': {
      const minX = Math.min(start.x, end.x);
      const maxX = Math.max(start.x, end.x);
      const minY = Math.min(start.y, end.y);
      const maxY = Math.max(start.y, end.y);
      return buildCrispPolyline([
        { x: minX, y: minY },
        { x: maxX, y: minY },
        { x: maxX, y: maxY },
        { x: minX, y: maxY },
        { x: minX, y: minY }
      ]);
    }

    case 'triangle': {
      const minX = Math.min(start.x, end.x);
      const maxX = Math.max(start.x, end.x);
      const minY = Math.min(start.y, end.y);
      const maxY = Math.max(start.y, end.y);
      const apex: Point2D = { x: (minX + maxX) / 2, y: minY };
      const bottomRight: Point2D = { x: maxX, y: maxY };
      const bottomLeft: Point2D = { x: minX, y: maxY };
      return buildCrispPolyline([apex, bottomRight, bottomLeft, apex]);
    }

    case 'ellipse': {
      const cx = (start.x + end.x) / 2;
      const cy = (start.y + end.y) / 2;
      const rx = Math.abs(end.x - start.x) / 2;
      const ry = Math.abs(end.y - start.y) / 2;
      const segments = 36;
      const pts: Point2D[] = [];
      for (let i = 0; i <= segments; i++) {
        const theta = (i / segments) * Math.PI * 2;
        pts.push({
          x: cx + rx * Math.cos(theta),
          y: cy + ry * Math.sin(theta)
        });
      }
      return pts;
    }
  }
}

export function drawStudyBackground(
  ctx: CanvasRenderingContext2D,
  bg: StudyBackground,
  viewW: number,
  viewH: number,
  camera: { x: number; y: number; zoom: number }
): void {
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, viewW, viewH);

  const zoom = Math.max(0.05, camera.zoom);

  if (bg === 'plain') {
    ctx.restore();
    return;
  }

  if (bg === 'dots') {
    let step = 40 * zoom;
    while (step < 14) step *= 2;
    const startX = ((camera.x % step) + step) % step;
    const startY = ((camera.y % step) + step) % step;
    const dotSize = Math.min(2.2, Math.max(1.4, 1.6 * Math.sqrt(zoom)));
    const half = dotSize / 2;
    ctx.fillStyle = '#CBD5E1';
    for (let gx = startX; gx <= viewW; gx += step) {
      for (let gy = startY; gy <= viewH; gy += step) {
        ctx.fillRect(gx - half, gy - half, dotSize, dotSize);
      }
    }
    ctx.restore();
    return;
  }

  if (bg === 'grid') {
    const minorWorld = 32;
    const majorEvery = 5;
    const minorScreen = minorWorld * zoom;

    const worldLeft = -camera.x / zoom;
    const worldRight = (viewW - camera.x) / zoom;
    const worldTop = -camera.y / zoom;
    const worldBottom = (viewH - camera.y) / zoom;

    const startIx = Math.floor(worldLeft / minorWorld);
    const endIx = Math.ceil(worldRight / minorWorld);
    const startIy = Math.floor(worldTop / minorWorld);
    const endIy = Math.ceil(worldBottom / minorWorld);

    if (minorScreen >= 8) {
      ctx.beginPath();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      for (let ix = startIx; ix <= endIx; ix++) {
        if (ix % majorEvery === 0) continue;
        const sx = Math.round(ix * minorWorld * zoom + camera.x) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, viewH);
      }
      for (let iy = startIy; iy <= endIy; iy++) {
        if (iy % majorEvery === 0) continue;
        const sy = Math.round(iy * minorWorld * zoom + camera.y) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(viewW, sy);
      }
      ctx.stroke();
    }

    const majorWorld = minorWorld * majorEvery;
    if (majorWorld * zoom >= 12) {
      const startMx = Math.floor(worldLeft / majorWorld);
      const endMx = Math.ceil(worldRight / majorWorld);
      const startMy = Math.floor(worldTop / majorWorld);
      const endMy = Math.ceil(worldBottom / majorWorld);

      ctx.beginPath();
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1;
      for (let mx = startMx; mx <= endMx; mx++) {
        const sx = Math.round(mx * majorWorld * zoom + camera.x) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, viewH);
      }
      for (let my = startMy; my <= endMy; my++) {
        const sy = Math.round(my * majorWorld * zoom + camera.y) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(viewW, sy);
      }
      ctx.stroke();
    }

    ctx.restore();
    return;
  }

  if (bg === 'lined') {
    const lineWorld = 36;
    const lineScreen = lineWorld * zoom;
    if (lineScreen >= 8) {
      const worldTop = -camera.y / zoom;
      const worldBottom = (viewH - camera.y) / zoom;
      const startIy = Math.floor(worldTop / lineWorld);
      const endIy = Math.ceil(worldBottom / lineWorld);

      ctx.beginPath();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      for (let iy = startIy; iy <= endIy; iy++) {
        const sy = Math.round(iy * lineWorld * zoom + camera.y) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(viewW, sy);
      }
      ctx.stroke();
    }

    const marginScreenX = Math.round(84 * zoom + camera.x) + 0.5;
    if (marginScreenX >= -2 && marginScreenX <= viewW + 2) {
      ctx.beginPath();
      ctx.strokeStyle = '#BFDBFE';
      ctx.lineWidth = 1.5;
      ctx.moveTo(marginScreenX, 0);
      ctx.lineTo(marginScreenX, viewH);
      ctx.stroke();
    }

    ctx.restore();
  }
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const safeMax = Math.max(24, maxWidth);
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= safeMax) {
        current = candidate;
        continue;
      }

      if (current) {
        lines.push(current);
        current = '';
      }

      if (ctx.measureText(word).width <= safeMax) {
        current = word;
      } else {
        // Hard-break single word wider than sticky note
        let chunk = '';
        for (const ch of word) {
          if (chunk && ctx.measureText(chunk + ch).width > safeMax) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }

    if (current) {
      lines.push(current);
    }
  }

  return lines;
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;

export function drawStickyNoteObject(
  ctx: CanvasRenderingContext2D,
  obj: StickyNoteRenderable
): void {
  const w = Math.max(20, obj.width);
  const h = Math.max(20, obj.height);
  const palette = getStickyPalette(obj.color);

  ctx.save();
  ctx.translate(obj.x + w / 2, obj.y + h / 2);
  if (obj.rotation) {
    ctx.rotate((obj.rotation * Math.PI) / 180);
  }

  const halfW = w / 2;
  const halfH = h / 2;
  const radius = Math.min(16, w / 4, h / 4);

  // Soft elevation shadow + pastel card fill
  ctx.shadowColor = palette.shadow;
  ctx.shadowBlur = 16;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6;
  traceRoundedRect(ctx, -halfW, -halfH, w, h, radius);
  ctx.fillStyle = palette.bg;
  ctx.fill();

  // Crisp subtle border without shadow bleed
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const text = (obj.textContent || '').trimEnd();
  if (text) {
    const padX = 16;
    const padY = 16;
    const innerW = Math.max(24, w - padX * 2);
    const fontSize = obj.fontSize || 18;
    const lineHeight = Math.round(fontSize * 1.42);
    const isRtl = ARABIC_CHAR_RE.test(text);
    const { cssFamily } = decodeObjectColorAndFont(obj.color);

    ctx.save();
    traceRoundedRect(ctx, -halfW + 2, -halfH + 2, w - 4, h - 4, Math.max(0, radius - 2));
    ctx.clip();

    ctx.font = `600 ${fontSize}px ${cssFamily}`;
    ctx.fillStyle = palette.ink;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    if ('direction' in ctx) {
      ctx.direction = isRtl ? 'rtl' : 'ltr';
    }

    const lines = wrapTextLines(ctx, text, innerW);
    const totalTextH = lines.length * lineHeight;
    const availH = Math.max(lineHeight, h - padY * 2);
    const startY =
      totalTextH <= availH
        ? -totalTextH / 2 + lineHeight / 2
        : -halfH + padY + lineHeight / 2;

    for (let i = 0; i < lines.length; i++) {
      const y = startY + i * lineHeight;
      if (y - lineHeight / 2 > halfH - padY) break;
      ctx.fillText(lines[i], 0, y);
    }

    ctx.restore();
  }

  ctx.restore();
}

const LASER_LIFETIME_MS = 650;

export function drawLaserPointer(
  ctx: CanvasRenderingContext2D,
  trail: LaserTrailPoint[],
  senderName: string,
  nowMs: number,
  zoom: number
): boolean {
  if (!trail || trail.length === 0) return false;

  const active = trail.filter((pt) => {
    const age = nowMs - pt.ts;
    return age >= -50 && age <= LASER_LIFETIME_MS;
  });

  if (active.length === 0) return false;

  const invZoom = 1 / Math.max(0.25, zoom);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Fading glowing trail segments
  for (let i = 1; i < active.length; i++) {
    const p0 = active[i - 1];
    const p1 = active[i];
    const age = Math.max(0, nowMs - p1.ts);
    const life = Math.max(0, 1 - age / LASER_LIFETIME_MS);
    if (life <= 0) continue;

    // Soft outer halo
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.strokeStyle = `rgba(239, 68, 68, ${(life * 0.28).toFixed(3)})`;
    ctx.lineWidth = (3 + life * 7) * invZoom;
    ctx.stroke();

    // Luminous inner beam
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.strokeStyle = `rgba(239, 68, 68, ${(life * 0.92).toFixed(3)})`;
    ctx.lineWidth = (1.4 + life * 3) * invZoom;
    ctx.stroke();
  }

  // Luminous core dot at latest tip
  const tip = active[active.length - 1];
  const tipAge = Math.max(0, nowMs - tip.ts);
  const tipLife = Math.max(0, 1 - tipAge / LASER_LIFETIME_MS);

  if (tipLife > 0) {
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 13 * invZoom, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(239, 68, 68, ${(tipLife * 0.22).toFixed(3)})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 7 * invZoom, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(239, 68, 68, ${(tipLife * 0.5).toFixed(3)})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 4 * invZoom, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(239, 68, 68, ${tipLife.toFixed(3)})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 1.7 * invZoom, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(tipLife * 0.92).toFixed(3)})`;
    ctx.fill();

    const label = (senderName || '').trim();
    if (label) {
      const fontSize = 11 * invZoom;
      ctx.font = `600 ${fontSize}px Inter, Cairo, system-ui, sans-serif`;
      const textW = ctx.measureText(label).width;
      const padX = 8 * invZoom;
      const pillH = 20 * invZoom;
      const pillW = textW + padX * 2;
      const pillX = tip.x + 12 * invZoom;
      const pillY = tip.y + 8 * invZoom;
      const alpha = Math.min(1, tipLife * 1.3);

      ctx.save();
      ctx.globalAlpha = alpha;
      traceRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
      ctx.fillStyle = 'rgba(9, 23, 71, 0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.45)';
      ctx.lineWidth = 1 * invZoom;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 0.5 * invZoom);
      ctx.restore();
    }
  }

  ctx.restore();
  return true;
}

export function renderBoardToDataUrl(params: {
  strokes: any[];
  objects: any[];
  imageCache: Map<string, HTMLImageElement>;
  bg: StudyBackground;
  drawStroke: (ctx: CanvasRenderingContext2D, stroke: any) => void;
  drawTextObj: (ctx: CanvasRenderingContext2D, obj: any) => void;
}): string | null {
  const { strokes, objects, imageCache, bg, drawStroke, drawTextObj } = params;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of strokes) {
    if (!s || !Array.isArray(s.points)) continue;
    const pad = Math.max(2, (Number(s.width) || 4) / 2);
    for (const pt of s.points) {
      if (typeof pt?.x !== 'number' || typeof pt?.y !== 'number') continue;
      if (pt.x - pad < minX) minX = pt.x - pad;
      if (pt.y - pad < minY) minY = pt.y - pad;
      if (pt.x + pad > maxX) maxX = pt.x + pad;
      if (pt.y + pad > maxY) maxY = pt.y + pad;
    }
  }

  for (const obj of objects) {
    if (!obj || typeof obj.x !== 'number' || typeof obj.y !== 'number') continue;
    const w = Math.max(0, Number(obj.width) || 0);
    const h = Math.max(0, Number(obj.height) || 0);
    const rot = Number(obj.rotation) || 0;

    if (rot) {
      const cx = obj.x + w / 2;
      const cy = obj.y + h / 2;
      const rad = (rot * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad));
      const sin = Math.abs(Math.sin(rad));
      const halfW = (w * cos + h * sin) / 2;
      const halfH = (w * sin + h * cos) / 2;
      if (cx - halfW < minX) minX = cx - halfW;
      if (cy - halfH < minY) minY = cy - halfH;
      if (cx + halfW > maxX) maxX = cx + halfW;
      if (cy + halfH > maxY) maxY = cy + halfH;
    } else {
      if (obj.x < minX) minX = obj.x;
      if (obj.y < minY) minY = obj.y;
      if (obj.x + w > maxX) maxX = obj.x + w;
      if (obj.y + h > maxY) maxY = obj.y + h;
    }
  }

  const margin = 64;
  let worldX: number;
  let worldY: number;
  let worldW: number;
  let worldH: number;

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    worldX = 0;
    worldY = 0;
    worldW = 1280;
    worldH = 720;
  } else {
    worldX = minX - margin;
    worldY = minY - margin;
    worldW = Math.max(320, maxX - minX + margin * 2);
    worldH = Math.max(240, maxY - minY + margin * 2);
  }

  // Crisp 2x export, capped to keep mobile/WebView canvas memory safe
  const maxDim = 4096;
  const scale = Math.min(2, maxDim / Math.max(worldW, worldH));
  const canvasW = Math.max(1, Math.round(worldW * scale));
  const canvasH = Math.max(1, Math.round(worldH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  drawStudyBackground(ctx, bg, canvasW, canvasH, {
    x: -worldX * scale,
    y: -worldY * scale,
    zoom: scale
  });

  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-worldX, -worldY);

  const sortedObjects = [...objects].sort((a, b) => (a?.zIndex || 1) - (b?.zIndex || 1));
  for (const obj of sortedObjects) {
    if (!obj) continue;
    if (obj.kind === 'sticky') {
      drawStickyNoteObject(ctx, obj);
    } else if (obj.kind === 'image') {
      ctx.save();
      const w = Number(obj.width) || 0;
      const h = Number(obj.height) || 0;
      ctx.translate(obj.x + w / 2, obj.y + h / 2);
      if (obj.rotation) {
        ctx.rotate((obj.rotation * Math.PI) / 180);
      }
      const url = obj.signedUrl || '';
      const cached = url ? imageCache.get(url) : undefined;
      if (cached && cached.complete && cached.naturalWidth > 0) {
        ctx.drawImage(cached, -w / 2, -h / 2, w, h);
      } else {
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.5;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      }
      ctx.restore();
    } else {
      drawTextObj(ctx, obj);
    }
  }

  for (const s of strokes) {
    if (s) drawStroke(ctx, s);
  }

  ctx.restore();

  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function openPrintPdfFromDataUrl(dataUrl: string, title: string): void {
  const safeTitle = escapeHtml(title || 'Teach Me Whiteboard');
  const fallbackFile = `${(title || 'whiteboard').replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')}.png`;

  const printWin = window.open('', '_blank');
  if (!printWin) {
    // Fallback for popup-blocked environments (e.g. Android WebView)
    downloadDataUrl(dataUrl, fallbackFile);
    return;
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    @page { margin: 12mm; size: auto; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #FFFFFF;
      font-family: Inter, Cairo, system-ui, sans-serif;
      color: #091747;
    }
    .sheet {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 16px;
    }
    img {
      max-width: 100%;
      max-height: calc(100vh - 32px);
      object-fit: contain;
      display: block;
      border-radius: 8px;
    }
    @media print {
      .sheet { min-height: auto; padding: 0; }
      img { max-height: 100%; border-radius: 0; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <img id="board-img" src="${dataUrl}" alt="${safeTitle}" />
  </div>
  <script>
    (function () {
      var img = document.getElementById('board-img');
      function triggerPrint() {
        setTimeout(function () {
          window.focus();
          window.print();
        }, 120);
      }
      if (img && img.complete) {
        triggerPrint();
      } else if (img) {
        img.onload = triggerPrint;
      }
    })();
  </script>
</body>
</html>`;

  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
}

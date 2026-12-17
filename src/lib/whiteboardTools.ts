/**
 * Pure-logic whiteboard rendering, geometry, and export utilities.
 * Zero external dependencies; crisp at any DPI with full RTL/LTR support.
 */

export type ShapeKind = 'line' | 'arrow' | 'rect' | 'filled-rect' | 'ellipse' | 'triangle';
export type StudyBackground = 'plain' | 'dots' | 'grid' | 'lined';
export type PenStyle = 'smooth' | 'calligraphy' | 'pencil' | 'dashed' | 'filled';
export type BoardFontKey = 'sans' | 'alexandria' | 'serif' | 'mono' | 'hand';
export type BoardTextAlign = 'left' | 'center' | 'right';

export const BOARD_FONTS: Array<{
  key: BoardFontKey;
  label: string;
  labelAr: string;
  labelFr: string;
  cssFamily: string;
}> = [
  {
    key: 'sans',
    label: 'Sans',
    labelAr: 'Sans',
    labelFr: 'Sans',
    cssFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Alexandria, sans-serif'
  },
  {
    key: 'alexandria',
    label: 'Alexandria',
    labelAr: 'Alexandria',
    labelFr: 'Alexandria',
    cssFamily: 'Alexandria, Inter, system-ui, sans-serif'
  },
  {
    key: 'serif',
    label: 'Serif',
    labelAr: 'Serif',
    labelFr: 'Serif',
    cssFamily: 'Georgia, "Times New Roman", serif'
  },
  {
    key: 'mono',
    label: 'Mono',
    labelAr: 'Mono',
    labelFr: 'Mono',
    cssFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
  },
  {
    key: 'hand',
    label: 'Marker',
    labelAr: 'يدوي',
    labelFr: 'Manuscrit',
    cssFamily: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive, sans-serif'
  }
];

const PEN_STYLE_SET = new Set<PenStyle>(['smooth', 'calligraphy', 'pencil', 'dashed', 'filled']);
const BOARD_FONT_MAP = new Map<BoardFontKey, string>(
  BOARD_FONTS.map((f) => [f.key, f.cssFamily])
);

export function encodeStrokeColor(
  color: string,
  style: PenStyle,
  zIndex?: number,
  locked?: boolean
): string {
  const prev = decodeStrokeColor(color);
  const base = prev.color;
  const resolvedZ = zIndex !== undefined ? zIndex : prev.zIndex;
  const resolvedLocked = locked !== undefined ? locked : prev.locked;
  const parts: string[] = [base];
  if (style !== 'smooth') parts.push(style);
  if (resolvedZ !== undefined && Number.isFinite(resolvedZ)) {
    parts.push(`z:${Math.round(resolvedZ)}`);
  }
  if (resolvedLocked) parts.push('lock:1');
  return parts.join('|');
}

export function decodeStrokeColor(raw: string): {
  color: string;
  style: PenStyle;
  zIndex?: number;
  locked: boolean;
} {
  if (!raw) return { color: '#091747', style: 'smooth', locked: false };
  const tokens = raw.split('|');
  const color = tokens[0] || '#091747';
  let style: PenStyle = 'smooth';
  let zIndex: number | undefined;
  let locked = false;
  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i].trim();
    if (PEN_STYLE_SET.has(tok as PenStyle)) {
      style = tok as PenStyle;
    } else if (tok.startsWith('z:')) {
      const parsed = Number(tok.slice(2));
      if (Number.isFinite(parsed)) zIndex = Math.round(parsed);
    } else if (tok === 'lock:1') {
      locked = true;
    }
  }
  return { color, style, zIndex, locked };
}

export function isStrokeLocked(stroke: { color?: string } | null | undefined): boolean {
  return Boolean(stroke?.color && decodeStrokeColor(stroke.color).locked);
}

export function setStrokeLocked(rawColor: string, locked: boolean): string {
  const decoded = decodeStrokeColor(rawColor);
  return encodeStrokeColor(decoded.color, decoded.style, decoded.zIndex, locked);
}

export function getStrokeZIndex(stroke: { color?: string; mode?: string }): number {
  const decoded = decodeStrokeColor(stroke.color || '');
  // Highlighter strokes always render on the top layer above text, images, stickies, and pen strokes
  if (stroke.mode === 'draw' && isHighlighterColor(stroke.color || '')) {
    return 1_000_000 + (decoded.zIndex ?? 0);
  }
  if (decoded.zIndex !== undefined) return decoded.zIndex;
  return 100;
}

export interface ObjectTextStyleOptions {
  font?: BoardFontKey;
  bold?: boolean;
  italic?: boolean;
  align?: BoardTextAlign;
  locked?: boolean;
}

export function encodeObjectColorAndFont(
  color: string,
  fontOrOpts: BoardFontKey | ObjectTextStyleOptions
): string {
  const prev = decodeObjectColorAndFont(color);
  const base = prev.color || '#091747';
  const opts: ObjectTextStyleOptions =
    typeof fontOrOpts === 'string'
      ? {
          font: fontOrOpts,
          bold: prev.bold,
          italic: prev.italic,
          align: prev.align,
          locked: prev.locked
        }
      : {
          font: fontOrOpts.font ?? prev.font,
          bold: fontOrOpts.bold ?? prev.bold,
          italic: fontOrOpts.italic ?? prev.italic,
          align: fontOrOpts.align ?? prev.align,
          locked: fontOrOpts.locked ?? prev.locked
        };

  const parts: string[] = [base];
  if (opts.font && opts.font !== 'sans') parts.push(`font:${opts.font}`);
  if (opts.bold) parts.push('b');
  if (opts.italic) parts.push('i');
  if (opts.align && opts.align !== 'center') parts.push(`a:${opts.align}`);
  if (opts.locked) parts.push('lock:1');
  return parts.join('|');
}

export function decodeObjectColorAndFont(raw?: string | null): {
  color: string;
  font: BoardFontKey;
  cssFamily: string;
  bold: boolean;
  italic: boolean;
  align: BoardTextAlign;
  locked: boolean;
} {
  const defaultFamily = BOARD_FONTS[0].cssFamily;
  if (!raw) {
    return {
      color: '',
      font: 'sans',
      cssFamily: defaultFamily,
      bold: false,
      italic: false,
      align: 'center',
      locked: false
    };
  }

  const tokens = raw.split('|');
  const color = tokens[0] || '';
  let font: BoardFontKey = 'sans';
  let bold = false;
  let italic = false;
  let align: BoardTextAlign = 'center';
  let locked = false;

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i].trim();
    if (tok.startsWith('font:')) {
      const candidate = tok.slice(5) as BoardFontKey;
      if (BOARD_FONT_MAP.has(candidate)) font = candidate;
    } else if (tok === 'b') {
      bold = true;
    } else if (tok === 'i') {
      italic = true;
    } else if (tok.startsWith('a:')) {
      const a = tok.slice(2) as BoardTextAlign;
      if (a === 'left' || a === 'center' || a === 'right') align = a;
    } else if (tok === 'lock:1') {
      locked = true;
    }
  }

  return {
    color,
    font,
    cssFamily: BOARD_FONT_MAP.get(font) || defaultFamily,
    bold,
    italic,
    align,
    locked
  };
}

export function isObjectLocked(obj: { color?: string } | null | undefined): boolean {
  return Boolean(obj?.color && decodeObjectColorAndFont(obj.color).locked);
}

export function setObjectLocked(rawColor: string | undefined, locked: boolean): string {
  const prev = decodeObjectColorAndFont(rawColor);
  if (!prev.color) {
    const parts: string[] = [''];
    if (prev.font !== 'sans') parts.push(`font:${prev.font}`);
    if (prev.bold) parts.push('b');
    if (prev.italic) parts.push('i');
    if (prev.align !== 'center') parts.push(`a:${prev.align}`);
    if (locked) parts.push('lock:1');
    return parts.length > 1 ? parts.join('|') : '';
  }
  return encodeObjectColorAndFont(rawColor || '', { locked });
}

export const PAGE_STRIDE_X = 20000;

export function getPageIndexForX(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.floor((x + PAGE_STRIDE_X / 4) / PAGE_STRIDE_X));
}

export function getStrokePageIndex(
  stroke: { points?: Array<{ x: number; y: number }> }
): number {
  const firstX = stroke?.points?.[0]?.x;
  return getPageIndexForX(typeof firstX === 'number' ? firstX : 0);
}

export function getObjectPageIndex(obj: { x: number; width?: number }): number {
  return getPageIndexForX((obj?.x || 0) + (obj?.width || 0) / 2);
}

export function getPageOriginX(pageIndex: number): number {
  if (!Number.isFinite(pageIndex)) return 0;
  return Math.max(0, Math.floor(pageIndex)) * PAGE_STRIDE_X;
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

    case 'rect':
    case 'filled-rect': {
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

export function stabilizeStrokePoint(
  prev: Point2D,
  raw: Point2D,
  factor = 0.45
): Point2D {
  const f = Math.max(0.05, Math.min(1, factor));
  return {
    x: prev.x + (raw.x - prev.x) * f,
    y: prev.y + (raw.y - prev.y) * f
  };
}

function pointDist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function perpDistToSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdpSimplify(pts: Point2D[], epsilon: number): Point2D[] {
  const n = pts.length;
  if (n <= 2) return pts.slice();

  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;

  const stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDist = -1;
    let maxIdx = -1;
    const a = pts[start];
    const b = pts[end];
    for (let i = start + 1; i < end; i++) {
      const d = perpDistToSegment(pts[i], a, b);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > epsilon && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }

  const out: Point2D[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

function chaikinSmooth(pts: Point2D[], passes = 2): Point2D[] {
  if (pts.length <= 3) return pts.slice();
  let cur = pts;
  for (let pass = 0; pass < passes; pass++) {
    if (pass > 0 && cur.length > 180) break;
    const next: Point2D[] = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i];
      const b = cur[i + 1];
      next.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
      next.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

function cornerCosine(prev: Point2D, corner: Point2D, next: Point2D): number {
  const ax = corner.x - prev.x;
  const ay = corner.y - prev.y;
  const bx = next.x - corner.x;
  const by = next.y - corner.y;
  const la = Math.hypot(ax, ay);
  const lb = Math.hypot(bx, by);
  if (la < 1e-6 || lb < 1e-6) return 1;
  return (ax * bx + ay * by) / (la * lb);
}

export function beautifyStrokePoints(
  points: Point2D[],
  options?: { enableShapeSnap?: boolean; zoom?: number }
): Point2D[] {
  if (!points || points.length <= 2) return points ? points.slice() : [];

  const zoom = Math.max(0.5, options?.zoom ?? 1);
  const enableShapeSnap = options?.enableShapeSnap !== false;

  // Step 1: Ramer-Douglas-Peucker simplification removes micro-jitter & redundant points
  const simplified = rdpSimplify(points, 1.1 / zoom);

  // Step 2: High-confidence geometric shape auto-snap
  if (enableShapeSnap && simplified.length >= 2) {
    const first = simplified[0];
    const last = simplified[simplified.length - 1];

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let pathLen = 0;

    for (let i = 0; i < simplified.length; i++) {
      const p = simplified[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
      if (i > 0) pathLen += pointDist(simplified[i - 1], p);
    }

    const w = maxX - minX;
    const h = maxY - minY;
    const maxDim = Math.max(w, h);
    const chord = pointDist(first, last);

    // 2a. Straight line snap (with ±5° horizontal/vertical alignment)
    if (pathLen >= 48 && chord / pathLen >= 0.94) {
      let maxPerp = 0;
      for (let i = 1; i < simplified.length - 1; i++) {
        const d = perpDistToSegment(simplified[i], first, last);
        if (d > maxPerp) maxPerp = d;
      }
      if (maxPerp <= Math.max(6, chord * 0.045)) {
        const angle = Math.atan2(last.y - first.y, last.x - first.x);
        const snapSin = Math.sin((5 * Math.PI) / 180);
        let start = first;
        let end = last;
        if (Math.abs(Math.sin(angle)) <= snapSin) {
          const midY = (first.y + last.y) / 2;
          start = { x: first.x, y: midY };
          end = { x: last.x, y: midY };
        } else if (Math.abs(Math.cos(angle)) <= snapSin) {
          const midX = (first.x + last.x) / 2;
          start = { x: midX, y: first.y };
          end = { x: midX, y: last.y };
        }
        return generateShapePoints('line', start, end);
      }
    }

    // 2b. Closed shape snaps (circle/ellipse, rectangle, triangle)
    if (
      maxDim >= 48 &&
      w >= 12 &&
      h >= 12 &&
      chord <= Math.max(26, maxDim * 0.28) &&
      pathLen >= 2 * (w + h) * 0.62
    ) {
      // Circle / Ellipse check via normalized radial consistency
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const rx = w / 2;
      const ry = h / 2;
      let sumErr = 0;
      let maxErr = 0;
      for (const p of simplified) {
        const normR = Math.hypot((p.x - cx) / rx, (p.y - cy) / ry);
        const err = Math.abs(normR - 1);
        sumErr += err;
        if (err > maxErr) maxErr = err;
      }
      const meanErr = sumErr / simplified.length;
      if (meanErr < 0.14 && maxErr < 0.3) {
        if (Math.abs(w - h) / maxDim < 0.14) {
          const r = (rx + ry) / 2;
          return generateShapePoints(
            'ellipse',
            { x: cx - r, y: cy - r },
            { x: cx + r, y: cy + r }
          );
        }
        return generateShapePoints(
          'ellipse',
          { x: minX, y: minY },
          { x: maxX, y: maxY }
        );
      }

      // Rectangle / Triangle check via coarse closed-polygon RDP
      const closedInput = [...simplified.slice(0, -1), first];
      let poly = rdpSimplify(closedInput, Math.max(12, maxDim * 0.09));

      // Drop redundant seam vertex if the stroke started/ended mid-edge
      if (poly.length >= 5) {
        const seamCos = cornerCosine(poly[poly.length - 2], poly[0], poly[1]);
        if (seamCos > 0.88) {
          poly = [...poly.slice(1, -1), poly[1]];
        }
      }

      if (poly.length === 5 && Math.min(w, h) / maxDim >= 0.15) {
        const corners = poly.slice(0, 4);
        let allPerp = true;
        for (let i = 0; i < 4; i++) {
          const prev = corners[(i + 3) % 4];
          const curr = corners[i];
          const next = corners[(i + 1) % 4];
          if (Math.abs(cornerCosine(prev, curr, next)) > 0.38) {
            allPerp = false;
            break;
          }
        }
        if (allPerp) {
          return generateShapePoints(
            'rect',
            { x: minX, y: minY },
            { x: maxX, y: maxY }
          );
        }
      }

      if (poly.length === 4) {
        const [a, b, c] = poly;
        const minEdge = maxDim * 0.2;
        if (
          pointDist(a, b) >= minEdge &&
          pointDist(b, c) >= minEdge &&
          pointDist(c, a) >= minEdge &&
          cornerCosine(c, a, b) < 0.85 &&
          cornerCosine(a, b, c) < 0.85 &&
          cornerCosine(b, c, a) < 0.85
        ) {
          return buildCrispPolyline([a, b, c, a]);
        }
      }
    }
  }

  // Step 3: Calligraphic ink smoothing (preserves exact endpoints & tiny 2-3pt dots)
  return chaikinSmooth(simplified, 2);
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
  pageIndex?: number;
  mimeType?: 'image/png' | 'image/jpeg';
  quality?: number;
}): string | null {
  const {
    strokes: rawStrokes,
    objects: rawObjects,
    imageCache,
    bg,
    drawStroke,
    drawTextObj,
    pageIndex,
    mimeType = 'image/png',
    quality = 0.9
  } = params;
  const strokes =
    pageIndex !== undefined
      ? rawStrokes.filter((s) => s && getStrokePageIndex(s) === pageIndex)
      : rawStrokes;
  const objects =
    pageIndex !== undefined
      ? rawObjects.filter((o) => o && getObjectPageIndex(o) === pageIndex)
      : rawObjects;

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
    worldX = pageIndex !== undefined ? getPageOriginX(pageIndex) : 0;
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

  // Unified z-order across objects (text, sticky, images) and strokes/shapes
  type ExportLayerItem =
    | { kind: 'obj'; z: number; idx: number; obj: any }
    | { kind: 'stroke'; z: number; idx: number; stroke: any };
  const layerItems: ExportLayerItem[] = [];
  objects.forEach((obj, idx) => {
    if (obj) layerItems.push({ kind: 'obj', z: obj.zIndex ?? 1, idx, obj });
  });
  strokes.forEach((s, idx) => {
    if (s) layerItems.push({ kind: 'stroke', z: getStrokeZIndex(s), idx, stroke: s });
  });
  layerItems.sort((a, b) => a.z - b.z || (a.kind === b.kind ? a.idx - b.idx : a.kind === 'obj' ? -1 : 1));

  for (const item of layerItems) {
    if (item.kind === 'stroke') {
      drawStroke(ctx, item.stroke);
      continue;
    }
    const obj = item.obj;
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

  ctx.restore();

  try {
    return mimeType === 'image/jpeg'
      ? canvas.toDataURL('image/jpeg', quality)
      : canvas.toDataURL('image/png');
  } catch {
    return null;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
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

export interface StrokeBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function getStrokeBounds(
  points: Array<{ x: number; y: number }>,
  strokeWidth = 3
): StrokeBounds | null {
  if (!points || points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = Math.max(10, Math.ceil(strokeWidth / 2) + 6);
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(24, maxX - minX + pad * 2),
    height: Math.max(24, maxY - minY + pad * 2)
  };
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return ex * ex + ey * ey;
}

export function hitTestStroke(
  stroke: { mode?: string; color?: string; width?: number; points: Array<{ x: number; y: number }> },
  worldX: number,
  worldY: number,
  zoom = 1
): boolean {
  if (stroke.mode === 'erase' || !stroke.points || stroke.points.length === 0) return false;
  const tol = Math.max(12 / Math.max(0.4, zoom), (stroke.width || 3) / 2 + 8);
  const tolSq = tol * tol;
  const pts = stroke.points;

  // Quick AABB rejection
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (worldX < minX - tol || worldX > maxX + tol || worldY < minY - tol || worldY > maxY + tol) {
    return false;
  }

  // Filled shapes can be selected by clicking anywhere inside their interior
  if (stroke.color && decodeStrokeColor(stroke.color).style === 'filled') {
    return true;
  }

  if (pts.length === 1) {
    const dx = worldX - pts[0].x;
    const dy = worldY - pts[0].y;
    return dx * dx + dy * dy <= tolSq;
  }

  for (let i = 0; i < pts.length - 1; i++) {
    if (
      pointToSegmentDistSq(worldX, worldY, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= tolSq
    ) {
      return true;
    }
  }
  return false;
}

export function transformStrokePoints(
  points: Array<{ x: number; y: number }>,
  dx: number,
  dy: number,
  scaleX = 1,
  scaleY = 1,
  originX = 0,
  originY = 0
): Array<{ x: number; y: number }> {
  const round1 = (v: number) => Math.round(v * 10) / 10;
  if (scaleX === 1 && scaleY === 1) {
    return points.map((p) => ({ x: round1(p.x + dx), y: round1(p.y + dy) }));
  }
  return points.map((p) => ({
    x: round1(originX + (p.x - originX) * scaleX + dx),
    y: round1(originY + (p.y - originY) * scaleY + dy)
  }));
}

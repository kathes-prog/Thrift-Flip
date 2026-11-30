import { inchNumber, sz } from './format';

/**
 * Diagrams are plain data (shapes, lines and labels in cm). StepDiagram.tsx
 * draws them with react-native-svg. Keeping them as data means they can be
 * saved with a project and drawn at any size.
 */

export type Pt = { x: number; y: number };
export type Box = { minX: number; maxX: number; minY: number; maxY: number };
export type Edge = 'top' | 'bottom' | 'left' | 'right';

export interface DiagramShape {
  points: Pt[];
  fill: string;
  opacity?: number;
  stroke?: string;
}

export interface DiagramLine {
  from: Pt;
  to: Pt;
  color: string;
  /** In units of `unit`. Default 0.8. */
  width?: number;
  dashed?: boolean;
  /** Drawn behind the shapes (used for grids). */
  under?: boolean;
}

export interface DiagramLabel {
  at: Pt;
  text: string;
  color?: string;
  /** In units of `unit`. Default 4.4. */
  size?: number;
  anchor?: 'start' | 'middle' | 'end';
  bold?: boolean;
}

export interface Diagram {
  viewBox: { x: number; y: number; w: number; h: number };
  /** One drawing unit: strokes and text are sized as multiples of this. */
  unit: number;
  shapes: DiagramShape[];
  lines: DiagramLine[];
  labels: DiagramLabel[];
}

const INK = '#2B2B2B';
const CUT = '#D64545';
const SEAM = '#1F7A4D';
const GRID = '#DDD8CA';
const PAPER = '#FFFFFF';

export function polyBox(poly: readonly Pt[]): Box | null {
  if (poly.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY };
}

function blank(x: number, y: number, w: number, h: number, unit: number): Diagram {
  return { viewBox: { x, y, w, h }, unit, shapes: [], lines: [], labels: [] };
}

type Side = 'left' | 'right' | 'above' | 'below';

/** A measuring bracket from a to b with the length written beside it. */
function dim(d: Diagram, a: Pt, b: Pt, text: string, side: Side) {
  const u = d.unit;
  const tick = 1.8 * u;
  const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  d.lines.push({ from: a, to: b, color: INK, width: 0.6 });
  for (const p of [a, b]) {
    d.lines.push(
      horizontal
        ? { from: { x: p.x, y: p.y - tick }, to: { x: p.x, y: p.y + tick }, color: INK, width: 0.6 }
        : {
            from: { x: p.x - tick, y: p.y },
            to: { x: p.x + tick, y: p.y },
            color: INK,
            width: 0.6,
          },
    );
  }
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if (side === 'left') d.labels.push({ at: { x: mid.x - 3 * u, y: mid.y }, text, anchor: 'end' });
  else if (side === 'right')
    d.labels.push({ at: { x: mid.x + 3 * u, y: mid.y }, text, anchor: 'start' });
  else if (side === 'above')
    d.labels.push({ at: { x: mid.x, y: mid.y - 5 * u }, text, anchor: 'middle' });
  else d.labels.push({ at: { x: mid.x, y: mid.y + 5 * u }, text, anchor: 'middle' });
}

// ---------------------------------------------------------------------------
// Cut: the piece upright, the cut line in red, and the measurements.

export function cutDiagram(o: {
  polygon: readonly Pt[];
  box: Box;
  color: string;
  direction: 'horizontal' | 'vertical' | 'diagonal';
  fromTop?: number | undefined;
  fromLeft?: number | undefined;
  ends?: { edge: Edge; offset: number }[] | undefined;
}): Diagram {
  const { box } = o;
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const S = Math.max(w, h, 1);
  const u = S / 100;
  const d = blank(-0.4 * S, -0.2 * S, w + 0.4 * S + 0.38 * S, h + 0.2 * S + 0.28 * S, u);
  const P = (p: Pt): Pt => ({ x: p.x - box.minX, y: p.y - box.minY });

  d.shapes.push({ points: o.polygon.map(P), fill: o.color, opacity: 0.85, stroke: INK });

  const ext = 0.05 * S;
  const off = 0.1 * S;

  if (o.direction === 'horizontal') {
    const yc = o.fromTop ?? 0;
    d.lines.push({
      from: { x: -ext, y: yc },
      to: { x: w + ext, y: yc },
      color: CUT,
      width: 1.5,
      dashed: true,
    });
    dim(d, { x: -off, y: 0 }, { x: -off, y: yc }, sz(yc), 'left');
    dim(d, { x: w + off, y: yc }, { x: w + off, y: h }, sz(h - yc), 'right');
    dim(d, { x: 0, y: h + off }, { x: w, y: h + off }, sz(w), 'below');
  } else if (o.direction === 'vertical') {
    const xc = o.fromLeft ?? 0;
    d.lines.push({
      from: { x: xc, y: -ext },
      to: { x: xc, y: h + ext },
      color: CUT,
      width: 1.5,
      dashed: true,
    });
    dim(d, { x: 0, y: -off }, { x: xc, y: -off }, sz(xc), 'above');
    dim(d, { x: xc, y: -off }, { x: w, y: -off }, sz(w - xc), 'above');
    dim(d, { x: w + off, y: 0 }, { x: w + off, y: h }, sz(h), 'right');
  } else {
    const pts = (o.ends ?? []).map((e): Pt => {
      if (e.edge === 'top') return { x: e.offset, y: 0 };
      if (e.edge === 'bottom') return { x: e.offset, y: h };
      if (e.edge === 'left') return { x: 0, y: e.offset };
      return { x: w, y: e.offset };
    });
    const [p1, p2] = pts;
    if (p1 && p2) {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const l = Math.hypot(dx, dy) || 1;
      d.lines.push({
        from: { x: p1.x - (dx / l) * ext, y: p1.y - (dy / l) * ext },
        to: { x: p2.x + (dx / l) * ext, y: p2.y + (dy / l) * ext },
        color: CUT,
        width: 1.5,
        dashed: true,
      });
    }
    (o.ends ?? []).forEach((e, i) => {
      const p = pts[i];
      if (!p) return;
      if (e.edge === 'top') dim(d, { x: 0, y: -off }, { x: p.x, y: -off }, sz(e.offset), 'above');
      else if (e.edge === 'bottom')
        dim(d, { x: 0, y: h + off }, { x: p.x, y: h + off }, sz(e.offset), 'below');
      else if (e.edge === 'left')
        dim(d, { x: -off, y: 0 }, { x: -off, y: p.y }, sz(e.offset), 'left');
      else dim(d, { x: w + off, y: 0 }, { x: w + off, y: p.y }, sz(e.offset), 'right');
    });
  }
  return d;
}

// ---------------------------------------------------------------------------
// Stitch: the two pieces as they sit in the studio, with the seam in green.

export interface StitchPiece {
  poly: readonly Pt[];
  color: string;
  name: string;
}

export function stitchDiagram(o: {
  first: StitchPiece;
  second: StitchPiece;
  orientation: 'vertical' | 'horizontal' | 'unknown';
}): Diagram {
  const A = polyBox(o.first.poly);
  const B = polyBox(o.second.poly);
  const empty = blank(0, 0, 10, 10, 0.1);
  if (!A || !B) return empty;

  const U: Box = {
    minX: Math.min(A.minX, B.minX),
    maxX: Math.max(A.maxX, B.maxX),
    minY: Math.min(A.minY, B.minY),
    maxY: Math.max(A.maxY, B.maxY),
  };
  const Uw = U.maxX - U.minX;
  const Uh = U.maxY - U.minY;
  const S = Math.max(Uw, Uh, 1);
  const u = S / 100;
  const vertical = o.orientation === 'vertical';
  const horizontal = o.orientation === 'horizontal';

  const L = (horizontal ? 0.66 : 0.4) * S;
  const R = (vertical ? 0.4 : 0.14) * S;
  const T = 0.2 * S;
  const Bm = 0.36 * S;
  const d = blank(-L, -T, Uw + L + R, Uh + T + Bm, u);
  const P = (p: Pt): Pt => ({ x: p.x - U.minX, y: p.y - U.minY });

  d.shapes.push({ points: o.first.poly.map(P), fill: o.first.color, opacity: 0.8, stroke: INK });
  d.shapes.push({ points: o.second.poly.map(P), fill: o.second.color, opacity: 0.8, stroke: INK });

  const cyA = (A.minY + A.maxY) / 2 - U.minY;
  const cyB = (B.minY + B.maxY) / 2 - U.minY;
  const cxA = (A.minX + A.maxX) / 2 - U.minX;
  const cxB = (B.minX + B.maxX) / 2 - U.minX;
  const letter = (text: string, x: number, y: number, anchor: 'start' | 'middle' | 'end') =>
    d.labels.push({ at: { x, y }, text, size: 6.5, anchor, bold: true });
  if (horizontal) {
    // stacked pieces: A sits left of its piece, B right of its piece
    letter('A', A.minX - U.minX - 3 * u, cyA, 'end');
    letter('B', B.maxX - U.minX + 3 * u, cyB, 'start');
  } else {
    // side by side (or unknown): the letters sit just under each piece
    letter('A', cxA, A.maxY - U.minY + 7 * u, 'middle');
    letter('B', cxB, B.maxY - U.minY + 7 * u, 'middle');
  }

  const off = 0.09 * S;
  const seamLine = (from: Pt, to: Pt) =>
    d.lines.push({ from, to, color: SEAM, width: 1.8, dashed: true });

  if (vertical) {
    const lo = Math.max(A.minY, B.minY);
    const hi = Math.min(A.maxY, B.maxY);
    const loX = Math.max(A.minX, B.minX);
    const hiX = Math.min(A.maxX, B.maxX);
    const overlap = hiX - loX;
    const seamX = overlap > 0 ? (loX + hiX) / 2 : (A.maxX + B.minX) / 2;
    seamLine(P({ x: seamX, y: lo }), P({ x: seamX, y: hi }));
    const start = lo - A.minY;
    if (start > 0.05)
      dim(d, { x: -off, y: A.minY - U.minY }, { x: -off, y: lo - U.minY }, sz(start), 'left');
    if (overlap > 0.05)
      dim(
        d,
        { x: loX - U.minX, y: -off },
        { x: hiX - U.minX, y: -off },
        `${sz(overlap)} overlap`,
        'above',
      );
    dim(d, { x: Uw + off, y: lo - U.minY }, { x: Uw + off, y: hi - U.minY }, sz(hi - lo), 'right');
  } else if (horizontal) {
    const lo = Math.max(A.minX, B.minX);
    const hi = Math.min(A.maxX, B.maxX);
    const loY = Math.max(A.minY, B.minY);
    const hiY = Math.min(A.maxY, B.maxY);
    const overlap = hiY - loY;
    const seamY = overlap > 0 ? (loY + hiY) / 2 : (A.maxY + B.minY) / 2;
    seamLine(P({ x: lo, y: seamY }), P({ x: hi, y: seamY }));
    const start = lo - A.minX;
    if (start > 0.05)
      dim(d, { x: A.minX - U.minX, y: -off }, { x: lo - U.minX, y: -off }, sz(start), 'above');
    if (overlap > 0.05)
      dim(
        d,
        { x: -0.17 * S, y: loY - U.minY },
        { x: -0.17 * S, y: hiY - U.minY },
        `${sz(overlap)} overlap`,
        'left',
      );
    dim(d, { x: lo - U.minX, y: Uh + off }, { x: hi - U.minX, y: Uh + off }, sz(hi - lo), 'below');
  }

  d.labels.push({
    at: { x: -L + 0.02 * S, y: Uh + 0.22 * S },
    text: `A  ${o.first.name}`,
    anchor: 'start',
    size: 4,
  });
  d.labels.push({
    at: { x: -L + 0.02 * S, y: Uh + 0.29 * S },
    text: `B  ${o.second.name}`,
    anchor: 'start',
    size: 4,
  });
  return d;
}

// ---------------------------------------------------------------------------
// Layout: one guide (front or back) with a ruler in inches and numbered pieces.

export function layoutDiagram(o: {
  region: Box;
  pieces: { poly: readonly Pt[]; color: string; n: number }[];
}): Diagram {
  const { region } = o;
  const w = region.maxX - region.minX;
  const h = region.maxY - region.minY;
  const S = Math.max(w, h, 1);
  const u = S / 100;
  const d = blank(-0.1 * S, -0.1 * S, w + 0.1 * S + 0.02 * S, h + 0.1 * S + 0.02 * S, u);
  const P = (p: Pt): Pt => ({ x: p.x - region.minX, y: p.y - region.minY });

  d.shapes.push({
    points: [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ],
    fill: PAPER,
    stroke: INK,
  });

  // grid and ruler every 4 inches
  const step = 4 * 2.54;
  for (let x = step, i = 1; x < w; x += step, i++) {
    d.lines.push({ from: { x, y: 0 }, to: { x, y: h }, color: GRID, width: 0.4, under: true });
    d.labels.push({
      at: { x, y: -0.04 * S },
      text: inchNumber(i * step),
      anchor: 'middle',
      size: 3.2,
    });
  }
  for (let y = step, i = 1; y < h; y += step, i++) {
    d.lines.push({ from: { x: 0, y }, to: { x: w, y }, color: GRID, width: 0.4, under: true });
    d.labels.push({
      at: { x: -0.02 * S, y },
      text: inchNumber(i * step),
      anchor: 'end',
      size: 3.2,
    });
  }
  d.labels.push({ at: { x: -0.02 * S, y: -0.04 * S }, text: 'in', anchor: 'end', size: 3.2 });

  for (const p of o.pieces) {
    const shifted = p.poly.map(P);
    d.shapes.push({ points: shifted, fill: p.color, opacity: 0.8, stroke: INK });
    const b = polyBox(shifted);
    if (b) {
      d.labels.push({
        at: { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 },
        text: String(p.n),
        anchor: 'middle',
        size: 8,
        bold: true,
        color: '#FFFFFF',
      });
    }
  }
  return d;
}

// ---------------------------------------------------------------------------
// Colour: the piece before and after.

export function colorDiagram(o: { polygon: readonly Pt[]; from: string; to: string }): Diagram {
  const box = polyBox(o.polygon);
  if (!box) return blank(0, 0, 10, 10, 0.1);
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const S = Math.max(w, h, 1);
  const u = S / 100;
  const gap = 0.3 * S;
  const d = blank(-0.1 * S, -0.1 * S, 2 * w + gap + 0.2 * S, h + 0.3 * S, u);
  const left = o.polygon.map((p) => ({ x: p.x - box.minX, y: p.y - box.minY }));
  const right = left.map((p) => ({ x: p.x + w + gap, y: p.y }));
  d.shapes.push({ points: left, fill: o.from, opacity: 0.95, stroke: INK });
  d.shapes.push({ points: right, fill: o.to, opacity: 0.95, stroke: INK });
  d.labels.push({ at: { x: w / 2, y: h + 0.1 * S }, text: 'BEFORE', anchor: 'middle', size: 4 });
  d.labels.push({
    at: { x: w + gap + w / 2, y: h + 0.1 * S },
    text: 'AFTER',
    anchor: 'middle',
    size: 4,
  });
  const ay = h / 2;
  const ax1 = w + 0.06 * S;
  const ax2 = w + gap - 0.06 * S;
  const head = 2.5 * u;
  d.lines.push({ from: { x: ax1, y: ay }, to: { x: ax2, y: ay }, color: INK, width: 0.8 });
  d.lines.push({
    from: { x: ax2 - head, y: ay - head },
    to: { x: ax2, y: ay },
    color: INK,
    width: 0.8,
  });
  d.lines.push({
    from: { x: ax2 - head, y: ay + head },
    to: { x: ax2, y: ay },
    color: INK,
    width: 0.8,
  });
  return d;
}

export { CUT, SEAM, INK };

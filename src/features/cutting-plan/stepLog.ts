import { pieceToDesign } from '@/geometry/transform';
import type { FabricPiece } from '@/model/types';
import {
  cutDiagram,
  polyBox,
  stitchDiagram,
  type Box,
  type Diagram,
  type Edge,
} from './diagram';

type Pt = { x: number; y: number };

/** One cut the user made. All lengths are cm, measured on the piece as it looks upright. */
export interface CutRecord {
  kind: 'cut';
  sourceId: string;
  sourceName: string;
  fragmentIds: string[];
  /** The piece was rotated or flipped in the studio, so measure it upright. */
  upright: boolean;
  width: number;
  height: number;
  direction: 'horizontal' | 'vertical' | 'diagonal';
  /** horizontal cuts: distance down from the top edge */
  fromTop?: number;
  /** vertical cuts: distance in from the left edge */
  fromLeft?: number;
  /** diagonal cuts: where the line meets the edges */
  ends?: { edge: Edge; offset: number }[];
  /** The picture for this step. */
  diagram: Diagram;
}

/** One stitch the user made. */
export interface StitchRecord {
  kind: 'stitch';
  mergedId: string;
  aId: string;
  bId: string;
  /** Ids of the original fabric pieces that went into this stitched piece. */
  originals: string[];
  orientation: 'vertical' | 'horizontal' | 'unknown';
  firstName: string;
  secondName: string;
  firstEdge: string;
  secondEdge: string;
  overlap: number;
  seamLength: number;
  firstStart: number;
  secondStart: number;
  /** The picture for this step. */
  diagram: Diagram;
}

export type StepRecord = CutRecord | StitchRecord;

// Kept in memory. Undo and redo are handled by the generator, which only
// uses records whose pieces are still on the canvas.
const log: StepRecord[] = [];

export function getStepLog(): readonly StepRecord[] {
  return log;
}

export function clearStepLog() {
  log.length = 0;
}

function removeWhere(test: (r: StepRecord) => boolean) {
  for (let i = log.length - 1; i >= 0; i--) {
    if (test(log[i]!)) log.splice(i, 1);
  }
}

/** The piece's outline on the design canvas (cm). */
export function designPoly(piece: FabricPiece): Pt[] | null {
  const poly = pieceToDesign(piece) as Pt[] | undefined;
  return poly && poly.length > 0 ? poly : null;
}

/** The piece's bounding box on the design canvas (cm). */
export function designBox(piece: FabricPiece): Box | null {
  const poly = designPoly(piece);
  return poly ? polyBox(poly) : null;
}

// ---- turning a point on the canvas into a point on the piece itself

function rotate(p: Pt, deg: number): Pt {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

function flipPoint(p: Pt, mode: 'none' | 'x' | 'y'): Pt {
  if (mode === 'x') return { x: -p.x, y: p.y };
  if (mode === 'y') return { x: p.x, y: -p.y };
  return p;
}

/**
 * Builds a function that maps design-canvas points back onto the piece's own
 * (upright) coordinates. It tries the possible rotation and flip conventions
 * and keeps the one that matches what pieceToDesign() actually draws.
 */
function makeToLocal(piece: FabricPiece): (p: Pt) => Pt {
  const design = pieceToDesign(piece) as Pt[] | undefined;
  const flips: ('none' | 'x' | 'y')[] = piece.flipped ? ['x', 'y'] : ['none'];
  let bestErr = Infinity;
  let bestSign = 1;
  let bestFlip: 'none' | 'x' | 'y' = flips[0]!;

  if (design && design.length === piece.polygon.length) {
    for (const sign of [1, -1]) {
      for (const flip of flips) {
        let err = 0;
        piece.polygon.forEach((v, i) => {
          const d = design[i];
          if (!d) return;
          const r = rotate(flipPoint(v, flip), sign * piece.rotationDeg);
          err += Math.hypot(r.x + piece.position.x - d.x, r.y + piece.position.y - d.y);
        });
        if (err < bestErr) {
          bestErr = err;
          bestSign = sign;
          bestFlip = flip;
        }
      }
    }
  }

  return (p: Pt) => {
    const d = { x: p.x - piece.position.x, y: p.y - piece.position.y };
    return flipPoint(rotate(d, -bestSign * piece.rotationDeg), bestFlip);
  };
}

function lineHits(a: Pt, b: Pt, box: Box): { edge: Edge; x: number; y: number }[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const tol = 1e-6;
  const out: { edge: Edge; x: number; y: number }[] = [];

  const tryX = (x: number, edge: Edge) => {
    if (Math.abs(dx) < 1e-9) return;
    const y = a.y + ((x - a.x) / dx) * dy;
    if (y >= box.minY - tol && y <= box.maxY + tol) out.push({ edge, x, y });
  };
  const tryY = (y: number, edge: Edge) => {
    if (Math.abs(dy) < 1e-9) return;
    const x = a.x + ((y - a.y) / dy) * dx;
    if (x >= box.minX - tol && x <= box.maxX + tol) out.push({ edge, x, y });
  };

  tryX(box.minX, 'left');
  tryX(box.maxX, 'right');
  tryY(box.minY, 'top');
  tryY(box.maxY, 'bottom');

  // drop duplicate hits (a line through a corner hits two edges at one point)
  const unique: typeof out = [];
  for (const h of out) {
    if (!unique.some((u) => Math.hypot(u.x - h.x, u.y - h.y) < 1e-6)) unique.push(h);
  }
  return unique;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Call right after a successful cut. `from` and `to` are the canvas points of the cut line. */
export function recordCut(piece: FabricPiece, fragmentIds: string[], from: Pt, to: Pt) {
  const box = polyBox(piece.polygon);
  if (!box) return;
  const toLocal = makeToLocal(piece);
  const a = toLocal(from);
  const b = toLocal(to);
  const width = box.maxX - box.minX;
  const height = box.maxY - box.minY;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const angle = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
  const hits = lineHits(a, b, box);

  let direction: 'horizontal' | 'vertical' | 'diagonal' = 'horizontal';
  let fromTop: number | undefined;
  let fromLeft: number | undefined;
  let ends: { edge: Edge; offset: number }[] | undefined;

  if (angle > 10 && angle < 80 && hits.length >= 2) {
    ends = [...hits]
      .sort((p, q) => p.y - q.y || p.x - q.x)
      .slice(0, 2)
      .map((h) => ({
        edge: h.edge,
        offset: h.edge === 'top' || h.edge === 'bottom' ? h.x - box.minX : h.y - box.minY,
      }));
    direction = 'diagonal';
  } else if (angle <= 45) {
    const y = hits.length >= 2 ? (hits[0]!.y + hits[1]!.y) / 2 : (a.y + b.y) / 2;
    direction = 'horizontal';
    fromTop = clamp(y - box.minY, 0, height);
  } else {
    const x = hits.length >= 2 ? (hits[0]!.x + hits[1]!.x) / 2 : (a.x + b.x) / 2;
    direction = 'vertical';
    fromLeft = clamp(x - box.minX, 0, width);
  }

  const record: CutRecord = {
    kind: 'cut',
    sourceId: piece.id,
    sourceName: piece.displayName,
    fragmentIds,
    upright: piece.flipped || Math.abs(piece.rotationDeg % 360) > 0.5,
    width,
    height,
    direction,
    ...(fromTop !== undefined ? { fromTop } : {}),
    ...(fromLeft !== undefined ? { fromLeft } : {}),
    ...(ends ? { ends } : {}),
    diagram: cutDiagram({
      polygon: piece.polygon,
      box,
      color: piece.color,
      direction,
      fromTop,
      fromLeft,
      ends,
    }),
  };

  removeWhere((r) => r.kind === 'cut' && r.fragmentIds.some((id) => fragmentIds.includes(id)));
  log.push(record);
}

/** Call right after a successful stitch, with the two pieces as they were before merging. */
export function recordStitch(a: FabricPiece, b: FabricPiece, mergedId: string) {
  // A piece that was itself stitched earlier already knows which originals it holds.
  const originalsOf = (p: FabricPiece): string[] => {
    const earlier = log.find((r) => r.kind === 'stitch' && r.mergedId === p.id);
    return earlier && earlier.kind === 'stitch' ? earlier.originals : [p.originalPieceId];
  };

  const A = designBox(a);
  const B = designBox(b);
  const polyA = designPoly(a) ?? [];
  const polyB = designPoly(b) ?? [];

  const base = {
    kind: 'stitch' as const,
    mergedId,
    originals: [...originalsOf(a), ...originalsOf(b)],
    aId: a.id,
    bId: b.id,
    firstName: a.displayName,
    secondName: b.displayName,
    firstEdge: '',
    secondEdge: '',
    overlap: 0,
    seamLength: 0,
    firstStart: 0,
    secondStart: 0,
  };

  const drawn = (
    first: FabricPiece,
    second: FabricPiece,
    orientation: 'vertical' | 'horizontal' | 'unknown',
  ): Diagram =>
    stitchDiagram({
      first: {
        poly: first === a ? polyA : polyB,
        color: first.color,
        name: first.displayName,
      },
      second: {
        poly: second === a ? polyA : polyB,
        color: second.color,
        name: second.displayName,
      },
      orientation,
    });

  let record: StitchRecord = { ...base, orientation: 'unknown', diagram: drawn(a, b, 'unknown') };

  if (A && B) {
    const ow = Math.min(A.maxX, B.maxX) - Math.max(A.minX, B.minX);
    const oh = Math.min(A.maxY, B.maxY) - Math.max(A.minY, B.minY);
    let orientation: 'vertical' | 'horizontal' | 'unknown' = 'unknown';
    if (ow > 0 && oh > 0) orientation = ow <= oh ? 'vertical' : 'horizontal';
    else if (oh > 0) orientation = 'vertical';
    else if (ow > 0) orientation = 'horizontal';

    if (orientation === 'vertical') {
      const aFirst = A.minX + A.maxX <= B.minX + B.maxX;
      const firstPiece = aFirst ? a : b;
      const secondPiece = aFirst ? b : a;
      const first = aFirst ? A : B;
      const second = aFirst ? B : A;
      const lo = Math.max(A.minY, B.minY);
      record = {
        ...base,
        orientation,
        firstName: firstPiece.displayName,
        secondName: secondPiece.displayName,
        firstEdge: 'right edge',
        secondEdge: 'left edge',
        overlap: Math.max(0, ow),
        seamLength: oh,
        firstStart: lo - first.minY,
        secondStart: lo - second.minY,
        diagram: drawn(firstPiece, secondPiece, orientation),
      };
    } else if (orientation === 'horizontal') {
      const aFirst = A.minY + A.maxY <= B.minY + B.maxY;
      const firstPiece = aFirst ? a : b;
      const secondPiece = aFirst ? b : a;
      const first = aFirst ? A : B;
      const second = aFirst ? B : A;
      const lo = Math.max(A.minX, B.minX);
      record = {
        ...base,
        orientation,
        firstName: firstPiece.displayName,
        secondName: secondPiece.displayName,
        firstEdge: 'bottom edge',
        secondEdge: 'top edge',
        overlap: Math.max(0, oh),
        seamLength: ow,
        firstStart: lo - first.minX,
        secondStart: lo - second.minX,
        diagram: drawn(firstPiece, secondPiece, orientation),
      };
    }
  }

  removeWhere((r) => r.kind === 'stitch' && r.mergedId === mergedId);
  log.push(record);
}
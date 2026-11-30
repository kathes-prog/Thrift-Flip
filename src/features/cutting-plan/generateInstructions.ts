import { FREESTYLE_CANVAS, getPattern } from '@/fixtures/patterns';
import { pieceToDesign } from '@/geometry/transform';
import { pointInPolygon } from '@/geometry/hitTest';
import { TOTE_ID } from '@/fixtures/patterns';
import type { FabricPiece, Project } from '@/model/types';
import { colorDiagram, layoutDiagram, polyBox, type Diagram, type Pt } from './diagram';
import { len, sz } from './format';
import {
  designBox,
  getStepLog,
  type CutRecord,
  type StepRecord,
  type StitchRecord,
} from './stepLog';

export interface InstructionStep {
  id: string;
  title: string;
  description: string;
  type: 'cut' | 'stitch' | 'color' | 'place';
  /** A picture of this step, drawn from what the user did in the studio. */
  diagram?: Diagram;
}

function pieceSize(piece: FabricPiece): string {
  const box = polyBox(piece.polygon);
  if (!box) return '';
  return `${sz(box.maxX - box.minX)} × ${sz(box.maxY - box.minY)}`;
}

// ---- which recorded steps still apply (undo removes them, redo brings them back)

function liveRecords(project: Project): StepRecord[] {
  const needed = new Set(project.pieces.filter((p) => p.status === 'canvas').map((p) => p.id));
  const log = getStepLog();
  const valid: StepRecord[] = [];
  for (let i = log.length - 1; i >= 0; i--) {
    const r = log[i]!;
    if (r.kind === 'cut') {
      if (r.fragmentIds.some((id) => needed.has(id))) {
        valid.push(r);
        needed.add(r.sourceId);
      }
    } else if (needed.has(r.mergedId)) {
      valid.push(r);
      needed.add(r.aId);
      needed.add(r.bId);
    }
  }
  return valid.reverse();
}

/**
 * How many of the original fabric pieces went into the design.
 * Cutting a piece into fragments doesn't add to the count, and stitching
 * two pieces together counts both of them.
 */
export function countOriginalPieces(project: Project): number {
  const mergedIds = new Set<string>();
  const originals = new Set<string>();
  for (const r of liveRecords(project)) {
    if (r.kind === 'stitch') {
      mergedIds.add(r.mergedId);
      r.originals.forEach((id) => originals.add(id));
    }
  }
  for (const p of project.pieces) {
    if (p.status !== 'canvas') continue;
    if (mergedIds.has(p.id) || mergedIds.has(p.originalPieceId)) continue;
    originals.add(p.originalPieceId);
  }
  return originals.size;
}

// ---- cut text

function endText(e: { edge: string; offset: number }): string {
  if (e.edge === 'top')
    return `a point on the top edge ${len(e.offset)} in from the top-left corner`;
  if (e.edge === 'bottom')
    return `a point on the bottom edge ${len(e.offset)} in from the bottom-left corner`;
  if (e.edge === 'left')
    return `a point on the left edge ${len(e.offset)} down from the top-left corner`;
  return `a point on the right edge ${len(e.offset)} down from the top-right corner`;
}

function cutStep(r: CutRecord, project: Project, n: number): InstructionStep {
  const frags = r.fragmentIds
    .map((id) => project.pieces.find((p) => p.id === id))
    .filter((p): p is FabricPiece => !!p);
  const result =
    frags.length > 0
      ? ` You will end up with: ${frags.map((f) => `${f.displayName} (${pieceSize(f)})`).join(' and ')}.`
      : '';
  const upright = r.upright
    ? ' Hold the piece upright, the way it looks in the Fabric pieces tray, when you measure.'
    : '';
  const intro = `Lay the ${r.sourceName} flat (${sz(r.width)} wide × ${sz(r.height)} tall).${upright}`;

  let how = '';
  let title = '';
  if (r.direction === 'horizontal') {
    const d = r.fromTop ?? 0;
    title = `Cut the ${r.sourceName} horizontally`;
    how = ` Measure ${len(d)} down from the top edge (${sz(r.height - d)} up from the bottom edge) and draw a straight line across the full ${sz(r.width)} width. Cut along that line.`;
  } else if (r.direction === 'vertical') {
    const d = r.fromLeft ?? 0;
    title = `Cut the ${r.sourceName} vertically`;
    how = ` Measure ${len(d)} in from the left edge (${sz(r.width - d)} in from the right edge) and draw a straight line from top to bottom, the full ${sz(r.height)} height. Cut along that line.`;
  } else {
    const [e1, e2] = r.ends ?? [];
    title = `Cut the ${r.sourceName} on a slant`;
    how =
      e1 && e2
        ? ` Draw a slanted line from ${endText(e1)} to ${endText(e2)}. Cut along that line.`
        : ' Cut along the slanted line you drew in the studio.';
  }

  return {
    id: `cut-${n}`,
    title,
    description: `${intro}${how}${result}`,
    type: 'cut',
    diagram: r.diagram,
  };
}

// ---- stitch text

function stitchStep(r: StitchRecord, n: number): InstructionStep {
  const title = `Stitch ${r.firstName} to ${r.secondName}`;
  if (r.orientation === 'unknown') {
    return {
      id: `stitch-${n}`,
      title,
      description: `Place ${r.firstName} (A) and ${r.secondName} (B) right sides together and sew them along the edges that meet where you drew the stitch line in the studio.`,
      type: 'stitch',
      diagram: r.diagram,
    };
  }
  const vertical = r.orientation === 'vertical';
  const meet =
    r.overlap > 0
      ? `so the ${r.firstEdge} of ${r.firstName} (A) overlaps the ${r.secondEdge} of ${r.secondName} (B) by ${len(r.overlap)}`
      : `so the ${r.firstEdge} of ${r.firstName} (A) touches the ${r.secondEdge} of ${r.secondName} (B)`;
  const where = (cm: number, level: string, offset: string) =>
    cm < 0.05 ? level : `${len(cm)} ${offset}`;
  const startA = vertical
    ? where(r.firstStart, 'level with the top edge of A', 'down from the top edge of A')
    : where(r.firstStart, 'level with the left edge of A', 'in from the left edge of A');
  const startB = vertical
    ? where(r.secondStart, 'level with the top edge of B', 'down from the top edge of B')
    : where(r.secondStart, 'level with the left edge of B', 'in from the left edge of B');
  const seam = vertical
    ? `Sew a straight vertical seam ${len(r.seamLength)} long, starting ${startA} (${startB})`
    : `Sew a straight horizontal seam ${len(r.seamLength)} long, starting ${startA} (${startB})`;
  const middle =
    r.overlap > 0 ? ', running down the middle of the overlap' : ', right along the joined edge';
  return {
    id: `stitch-${n}`,
    title,
    description: `Place the two pieces right sides together ${meet}. ${seam}${middle}. Press the seam open. You now have one joined piece.`,
    type: 'stitch',
    diagram: r.diagram,
  };
}

// ---- placement text

function placementLine(piece: FabricPiece, n: number, originX: number, guide: string): string {
  const box = designBox(piece);
  if (!box) return `${n}. ${piece.displayName}`;
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const turned =
    Math.abs(piece.rotationDeg % 360) > 0.5 ? `rotated ${Math.round(piece.rotationDeg)}°, ` : '';
  const flipped = piece.flipped ? 'flipped over (mirrored), ' : '';
  return `${n}. ${piece.displayName} (${sz(w)} × ${sz(h)}): ${turned}${flipped}top-left corner ${len(box.minX - originX)} in from the left edge of the ${guide} and ${len(box.minY)} down from the top edge.`;
}

function layoutPicture(
  pieces: FabricPiece[],
  region: { minX: number; maxX: number; minY: number; maxY: number },
): Diagram {
  return layoutDiagram({
    region,
    pieces: pieces.flatMap((p, i) => {
      const poly = pieceToDesign(p) as Pt[] | undefined;
      return poly && poly.length > 0 ? [{ poly, color: p.color, n: i + 1 }] : [];
    }),
  });
}

export function generateInstructions(project: Project): InstructionStep[] {
  const steps: InstructionStep[] = [];
  const canvasPieces = project.pieces.filter((p) => p.status === 'canvas');
  const records = liveRecords(project);

  // 1. Cuts and stitches, in the order the user did them
  let cutN = 1;
  let stitchN = 1;
  for (const r of records) {
    steps.push(r.kind === 'cut' ? cutStep(r, project, cutN++) : stitchStep(r, stitchN++));
  }

  // Fallback when nothing was recorded (for example after the app was reopened)
  if (records.length === 0) {
    const fragments = canvasPieces.filter((p) => p.id !== p.originalPieceId);
    const byOriginal: Record<string, FabricPiece[]> = {};
    for (const f of fragments) (byOriginal[f.originalPieceId] ||= []).push(f);
    for (const pieces of Object.values(byOriginal)) {
      steps.push({
        id: `cut-${cutN++}`,
        title: 'Cut fabric fragments',
        description: `Cut the original piece into: ${pieces.map((p) => `${p.displayName} (${pieceSize(p)})`).join(', ')}.`,
        type: 'cut',
      });
    }
    const groups: Record<string, FabricPiece[]> = {};
    for (const p of canvasPieces) if (p.groupId) (groups[p.groupId] ||= []).push(p);
    for (const pieces of Object.values(groups)) {
      steps.push({
        id: `stitch-${stitchN++}`,
        title: 'Stitch pieces together',
        description: `Sew ${pieces.map((p) => p.displayName).join(' and ')} together along the seam you indicated in the studio.`,
        type: 'stitch',
      });
    }
  }

  // 2. Colour changes
  for (const piece of canvasPieces) {
    const source = project.sources.find((s) => s.id === piece.sourceId);
    if (source && piece.color !== source.shade) {
      steps.push({
        id: `color-${piece.id}`,
        title: `Recolor the ${piece.displayName}`,
        description: `Dye, paint or swap the fabric for the ${piece.displayName} (${pieceSize(piece)}) so it matches ${piece.color}, instead of its original ${source.shade}. Do this before sewing.`,
        type: 'color',
        diagram: colorDiagram({ polygon: piece.polygon, from: source.shade, to: piece.color }),
      });
    }
  }

  // 3. Placement and assembly, per garment
  const pattern = project.mode?.kind === 'pattern' ? getPattern(project.mode.patternId) : undefined;
  const patternId =
    project.mode?.kind === 'pattern' ? String(project.mode.patternId).toLowerCase() : '';
  const garment = patternId.includes('tote')
    ? 'bag'
    : patternId.includes('crop')
      ? 'top'
      : patternId.includes('skirt')
        ? 'skirt'
        : null;
  const canvas = pattern?.canvas ?? FREESTYLE_CANVAS;
  const splitX = canvas.widthCm / 2;
  const byPosition = [...canvasPieces].sort(
    (a, b) => a.position.x - b.position.x || a.position.y - b.position.y,
  );

  if (pattern && garment) {
    const sorted = [...canvasPieces].sort(
      (a, b) => a.position.x - b.position.x || a.position.y - b.position.y,
    );
    const strapRegions =
      pattern.id === TOTE_ID
        ? pattern.guideRegions.filter(({ id }) => id.startsWith('tote-strap-'))
        : [];
    const straps = sorted.filter(({ position }) =>
      strapRegions.some(({ polygon }) => pointInPolygon(position, polygon)),
    );
    const panels = sorted.filter((piece) => !straps.includes(piece));
    const front = panels.filter((p) => p.position.x < splitX);
    const back = panels.filter((p) => p.position.x >= splitX);
    if (front.length > 0) {
      steps.push({
        id: 'place-front',
        title: `Lay out the front of the ${garment}`,
        description: `Place these on the FRONT guide, measuring from the guide's left edge and the top edge (the numbers match the picture):\n${front.map((p, i) => placementLine(p, i + 1, 0, 'front guide')).join('\n')}`,
        type: 'place',
        diagram: layoutPicture(front, {
          minX: 0,
          maxX: splitX,
          minY: 0,
          maxY: canvas.heightCm,
        }),
      });
    }
    if (back.length > 0) {
      steps.push({
        id: 'place-back',
        title: `Lay out the back of the ${garment}`,
        description: `Place these on the BACK guide, measuring from the guide's left edge (${len(splitX)} from the left of the whole layout) and the top edge (the numbers match the picture):\n${back.map((p, i) => placementLine(p, i + 1, splitX, 'back guide')).join('\n')}`,
        type: 'place',
        diagram: layoutPicture(back, {
          minX: splitX,
          maxX: canvas.widthCm,
          minY: 0,
          maxY: canvas.heightCm,
        }),
      });
    }

    if (straps.length > 0) {
      steps.push({
        id: 'place-straps',
        title: 'Lay out the tote straps',
        description: `Use the strap guides at the top of the layout. Measure from the layout's left edge and top edge:\n${straps.map((p) => placementLine(p, 0, 'layout')).join('\n')}`,
        type: 'place',
      });
    }

    const closing =
      garment === 'bag'
        ? `Join the bag: put the front and back right sides together and sew the two side seams and the bottom seam. Turn it right side out and attach the handles.`
        : garment === 'top'
          ? `Join the top: put the front and back right sides together, sew both shoulder seams and both side seams, then hem the neckline, armholes and bottom edge.`
          : `Join the skirt: put the front and back right sides together and sew both side seams, then attach the waistband and hem the bottom edge.`;
    steps.push({
      id: 'assemble',
      title: `Assemble the ${garment}`,
      description: `${closing} All measurements above come straight from your 2D layout, so add a 1/2 in (1.3 cm) seam allowance outside every cut and seam line.`,
      type: 'place',
    });
  } else if (canvasPieces.length > 0) {
    steps.push({
      id: 'place-layout',
      title: 'Lay out your pieces',
      description: `Arrange the pieces exactly as in the studio, measuring from the layout's left edge and top edge (the numbers match the picture):\n${byPosition.map((p, i) => placementLine(p, i + 1, 0, 'layout')).join('\n')}`,
      type: 'place',
      diagram: layoutPicture(byPosition, {
        minX: 0,
        maxX: canvas.widthCm,
        minY: 0,
        maxY: canvas.heightCm,
      }),
    });
  }

  if (steps.length === 0) {
    steps.push({
      id: 'basic',
      title: 'Cut and Assemble',
      description:
        'Place some pieces on the canvas in the studio, then come back for exact cutting, stitching and placement instructions.',
      type: 'place',
    });
  }

  return steps;
}

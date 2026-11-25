/**
 * Owner: P1 (materials and tracking).
 *
 * Rules (build plan):
 * - ADD_GARMENT appends the source and its pieces, all in the tray.
 *   At most one additional garment per project.
 * - ADD_SCRAP appends one rectangular piece whose area = width × length.
 * - SELECT_MODE sets the guided pattern or Freestyle.
 *
 * Return the SAME project object when nothing changes, so no empty undo step
 * is recorded.
 */
import { makeJeansPieces } from '@/fixtures/jeans';
import { validateGarmentMeasurements } from '@/intake/garmentMeasurements';
import type { FabricPiece, MaterialSource, Project } from '@/model/types';

import type { SourceAction } from '../actions';

/** Require the complete generated inventory, including its original geometry and tray state. */
export function canEditGarmentMeasurements(
  source: MaterialSource,
  pieces: readonly FabricPiece[],
): boolean {
  if (source.type !== 'original-garment' || !source.measurements) return false;
  const expected = makeJeansPieces(source.measurements);
  const current = pieces.filter((piece) => piece.sourceId === source.id);
  if (current.length !== expected.length) return false;

  return expected.every((baseline) => {
    const piece = current.find(({ id }) => id === baseline.id);
    return (
      piece !== undefined &&
      piece.status === 'tray' &&
      piece.category === baseline.category &&
      piece.originalPieceId === baseline.originalPieceId &&
      piece.displayName === baseline.displayName &&
      piece.color === baseline.color &&
      piece.position.x === baseline.position.x &&
      piece.position.y === baseline.position.y &&
      piece.rotationDeg === baseline.rotationDeg &&
      piece.flipped === baseline.flipped &&
      piece.groupId === undefined &&
      piece.areaCm2 === baseline.areaCm2 &&
      piece.polygon.length === baseline.polygon.length &&
      baseline.polygon.every(
        ({ x, y }, i) => piece.polygon[i]?.x === x && piece.polygon[i]?.y === y,
      )
    );
  });
}

export function handleSourceAction(project: Project, action: SourceAction): Project {
  switch (action.type) {
    case 'ADD_GARMENT': {
      const { source, pieces } = action;
      if (
        source.type === 'scrap' ||
        project.sources.some((existing) => existing.type === source.type)
      ) {
        return project;
      }

      return {
        ...project,
        sources: [...project.sources, source],
        pieces: [
          ...project.pieces,
          ...pieces.map((piece) => ({ ...piece, status: 'tray' as const })),
        ],
      };
    }
    case 'UPDATE_GARMENT_MEASUREMENTS': {
      const source = project.sources.find(({ id }) => id === action.sourceId);
      if (!source?.measurements || !canEditGarmentMeasurements(source, project.pieces))
        return project;

      const result = validateGarmentMeasurements(action.measurements);
      if (!result.ok) return project;
      const { measurements } = result;
      const previous = source.measurements;
      if (
        measurements.waistCm === previous.waistCm &&
        measurements.hipsCm === previous.hipsCm &&
        measurements.fullLengthCm === previous.fullLengthCm &&
        measurements.frontRiseCm === previous.frontRiseCm
      )
        return project;

      const replacements = new Map(
        makeJeansPieces(measurements).map((piece) => [piece.id, { ...piece, sourceId: source.id }]),
      );
      return {
        ...project,
        sources: project.sources.map((item) =>
          item === source ? { ...source, measurements } : item,
        ),
        pieces: project.pieces.map((piece) =>
          piece.sourceId === source.id ? (replacements.get(piece.id) ?? piece) : piece,
        ),
      };
    }
    case 'ADD_SCRAP':
      return {
        ...project,
        sources: [...project.sources, action.source],
        pieces: [...project.pieces, action.piece],
      };
    case 'SELECT_MODE': {
      const current = project.mode;
      const next = action.mode;
      if (current?.kind === 'freestyle' && next.kind === 'freestyle') return project;
      if (
        current?.kind === 'pattern' &&
        next.kind === 'pattern' &&
        current.patternId === next.patternId
      ) {
        return project;
      }
      return { ...project, mode: next };
    }
  }
}

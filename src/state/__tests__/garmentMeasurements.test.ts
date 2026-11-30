import { DEFAULT_JEANS_MEASUREMENTS, jeansSource, makeJeansPieces } from '@/fixtures/jeans';
import type { ProjectAction } from '@/state/actions';
import { initHistory, rootReducer } from '@/state/reducer';
import { selectTracker } from '@/state/selectors';
import { applyAll, preset } from '@/testUtils';

const source = {
  ...jeansSource,
  photoPath: 'images/front.jpg',
  measurements: DEFAULT_JEANS_MEASUREMENTS,
};
const measurements = { ...source.measurements, waistCm: 120 };
const update = {
  type: 'UPDATE_GARMENT_MEASUREMENTS',
  sourceId: source.id,
  measurements,
} satisfies ProjectAction;

function projectWithMeasurements() {
  const project = preset('jeans-second');
  return {
    ...project,
    sources: project.sources.map((item) => (item.id === source.id ? source : item)),
  };
}

test('updates the source in place and replaces only its generated pieces in one undo step', () => {
  const project = projectWithMeasurements();
  const state = rootReducer(initHistory(project), update);
  const next = state.present;

  expect(next.sources).toEqual([{ ...source, measurements }, project.sources[1]]);
  expect(next.pieces.filter((piece) => piece.sourceId === source.id)).toEqual(
    makeJeansPieces(measurements),
  );
  const unrelated = project.pieces.filter((piece) => piece.sourceId !== source.id);
  expect(next.pieces.filter((piece) => piece.sourceId !== source.id)).toEqual(unrelated);
  expect(next.pieces).toHaveLength(project.pieces.length);
  expect(selectTracker(next).recoveredCm2).toBe(12_552);
  expect(rootReducer(state, { type: 'UNDO' }).present).toBe(project);
});

const pocket = 'jeans-pocket-l';
const placed = {
  type: 'PLACE_PIECE',
  pieceId: pocket,
  position: { x: 10, y: 0 },
} satisfies ProjectAction;

const edits: [string, ...ProjectAction[]][] = [
  ['canvas piece', placed],
  ['stored piece', placed, { type: 'STORE_PIECE', pieceId: pocket }],
  ['discarded piece', { type: 'DISCARD_PIECE', pieceId: pocket }],
  ['repositioned piece returned to the tray', placed, { type: 'RETURN_PIECE', pieceId: pocket }],
  ['recolored tray piece', { type: 'RECOLOR_PIECE', pieceId: pocket, color: '#ffffff' }],
  [
    'cut tray piece',
    {
      type: 'CUT_PIECE',
      pieceId: pocket,
      from: { x: -20, y: 0 },
      to: { x: 20, y: 0 },
      fragmentIds: ['fragment-left', 'fragment-right'],
    },
  ],
];

test.each(edits)('rejects a project with a %s', (_label, ...actions) => {
  const project = projectWithMeasurements();
  const edited = applyAll(project, ...actions);
  expect(edited).not.toBe(project);
  const state = initHistory(edited);
  expect(rootReducer(state, update)).toBe(state);
});

test('rejects an invalid measurement update without adding an undo step', () => {
  const state = initHistory(projectWithMeasurements());
  expect(rootReducer(state, { ...update, measurements: { ...measurements, waistCm: 0 } })).toBe(
    state,
  );
});

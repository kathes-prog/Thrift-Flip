/** Shared: checks the demo fixtures match the build plan. Runs now. */
import { JEANS_TOTAL_CM2, makeJeansPieces } from '@/fixtures/jeans';
import { generateInstructions } from '@/features/cutting-plan/generateInstructions';
import { getRegionProjection } from '@/features/preview3d/patternSurfaces';
import {
  CROPPED_TOP_ID,
  getPattern,
  patternAreaCm2,
  patterns,
  SKIRT_ID,
  SKIRT_REGION,
  TOTE_ID,
} from '@/fixtures/patterns';
import { presets } from '@/fixtures/presets';
import { makeDemoScrapPiece, makeSecondGarmentPieces } from '@/fixtures/secondGarment';
import { polygonArea } from '@/geometry/area';
import { SCHEMA_VERSION } from '@/model/types';
import { applyAll, preset, shoelace } from '@/testUtils';

const sum = (xs: { areaCm2: number }[]) => xs.reduce((s, x) => s + x.areaCm2, 0);

describe('original jeans fixture', () => {
  const pieces = makeJeansPieces();

  test('has 10 pieces totalling 11,856 cm²', () => {
    expect(pieces).toHaveLength(10);
    expect(sum(pieces)).toBe(11_856);
    expect(JEANS_TOTAL_CM2).toBe(11_856);
  });

  test('has the six categories from the build plan', () => {
    const count = (c: string) => pieces.filter((p) => p.category === c).length;
    expect(count('front-leg-panel')).toBe(2);
    expect(count('back-leg-panel')).toBe(2);
    expect(count('waistband')).toBe(1);
    expect(count('back-pocket')).toBe(2);
    expect(count('back-yoke')).toBe(2);
    expect(count('belt-loop-strip')).toBe(1);
  });

  test('each pocket is 250 cm² (pocket test)', () => {
    for (const p of pieces.filter((x) => x.category === 'back-pocket')) {
      expect(p.areaCm2).toBe(250);
    }
  });
});

describe('extra materials', () => {
  test('second garment is a 400 cm² panel and a 200 cm² pocket', () => {
    expect(makeSecondGarmentPieces().map((p) => p.areaCm2)).toEqual([400, 200]);
  });

  test('demo scrap is 30 × 30 = 900 cm²', () => {
    expect(makeDemoScrapPiece().areaCm2).toBe(900);
  });

  test('every fixture polygon matches its areaCm2', () => {
    const all = [...makeJeansPieces(), ...makeSecondGarmentPieces(), makeDemoScrapPiece()];
    for (const p of all) expect(shoelace(p.polygon)).toBeCloseTo(p.areaCm2, 6);
  });
});

describe('patterns', () => {
  test('the six guided patterns have unique IDs and Freestyle is separate', () => {
    expect(patterns.map(({ id }) => id)).toEqual([
      'tote',
      'cropped-top',
      'skirt',
      'bucket-hat',
      'shoulder-bag',
      'shorts',
    ]);
    const ids = patterns.flatMap(({ guideRegions }) => guideRegions.map(({ id }) => id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('polygon and pattern area count both polygon windings positively', () => {
    const polygon = [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 0, y: 4 },
    ];
    const reversed = [...polygon].reverse();
    expect(polygonArea(polygon)).toBe(6);
    expect(polygonArea(reversed)).toBe(6);
    expect(
      patternAreaCm2([
        { id: 'a', label: 'A', polygon },
        { id: 'b', label: 'B', polygon: reversed },
      ]),
    ).toBe(12);
  });

  test.each(patterns)('$name estimate equals the sum of its guide polygons', (pattern) => {
    const area = pattern.guideRegions.reduce(
      (total, region) => total + shoelace(region.polygon),
      0,
    );
    expect(pattern.estimatedAreaCm2).toBe(area);
    expect(area).toBeGreaterThan(0);
  });

  test.each(patterns)(
    '$name has valid, separated guides and a projection for every 3D surface',
    (pattern) => {
      expect(pattern.has3dPreview).toBe(true);
      const bounds = pattern.guideRegions.map((region) => {
        const { polygon } = region;
        expect(new Set(polygon.map(({ x, y }) => `${x},${y}`)).size).toBe(polygon.length);
        expect(polygon.length).toBeGreaterThanOrEqual(3);
        expect(polygonArea(polygon)).toBeGreaterThan(0);
        const project = getRegionProjection(pattern.id, region);
        expect(project).toBeDefined();
        for (const { x, y } of polygon) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(pattern.canvas.widthCm);
          expect(y).toBeLessThanOrEqual(pattern.canvas.heightCm);
          expect(project!(x, y).every(Number.isFinite)).toBe(true);
        }
        const xs = polygon.map(({ x }) => x);
        const ys = polygon.map(({ y }) => y);
        return {
          left: Math.min(...xs),
          right: Math.max(...xs),
          top: Math.min(...ys),
          bottom: Math.max(...ys),
        };
      });
      bounds.forEach((a, i) => {
        for (const b of bounds.slice(i + 1)) {
          expect(
            a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
          ).toBe(true);
        }
      });
    },
  );

  test('tote uses the 3D-ready geometry and cropped top uses smaller bodices', () => {
    expect(getPattern(TOTE_ID)).toMatchObject({
      estimatedAreaCm2: 5_760,
      canvas: { widthCm: 100, heightCm: 100 },
      has3dPreview: true,
    });
    expect(getPattern(TOTE_ID)?.guideRegions.map(({ id }) => id)).toEqual([
      'tote-front',
      'tote-back',
      'tote-strap-front',
      'tote-strap-back',
    ]);
    expect(getPattern(SKIRT_ID)?.estimatedAreaCm2).toBe(5_280);
    const top = getPattern(CROPPED_TOP_ID)!;
    expect(top.guideRegions.map(({ id }) => id)).toEqual(['top-front', 'top-back']);
    expect(top.estimatedAreaCm2).toBe(3_612);
  });

  test('skirt has front and back regions with the shared ids', () => {
    const skirt = getPattern(SKIRT_ID);
    expect(skirt?.has3dPreview).toBe(true);
    expect(skirt?.guideRegions.map((r) => r.id)).toEqual([SKIRT_REGION.front, SKIRT_REGION.back]);
    expect(skirt?.guideRegions.map((r) => r.surface)).toEqual(['front', 'back']);
  });

  test('the cutting plan uses the Tote strap guides without changing panel placement', () => {
    const project = applyAll(
      preset('jeans'),
      { type: 'SELECT_MODE', mode: { kind: 'pattern', patternId: TOTE_ID } },
      { type: 'PLACE_PIECE', pieceId: 'jeans-pocket-l', position: { x: 25, y: 50 } },
      { type: 'PLACE_PIECE', pieceId: 'jeans-pocket-r', position: { x: 75, y: 50 } },
      { type: 'PLACE_PIECE', pieceId: 'jeans-belt-loops', position: { x: 50, y: 5 } },
    );
    const steps = generateInstructions(project);
    expect(steps.find(({ id }) => id === 'place-front')?.description).toContain(
      'Back pocket (left)',
    );
    expect(steps.find(({ id }) => id === 'place-back')?.description).toContain(
      'Back pocket (right)',
    );
    expect(steps.find(({ id }) => id === 'place-straps')?.description).toContain('Belt-loop strip');
    expect(steps.find(({ id }) => id === 'place-back')?.description).not.toContain(
      'Belt-loop strip',
    );
  });
});

describe('presets', () => {
  test.each(presets.map((p) => [p.id, p] as const))('%s is valid', (_id, preset) => {
    const project = preset.make();
    expect(project.schemaVersion).toBe(SCHEMA_VERSION);
    const ids = project.pieces.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const piece of project.pieces) {
      expect(project.sources.some((s) => s.id === piece.sourceId)).toBe(true);
    }
    expect(project.sources.filter((s) => s.type === 'additional-garment').length).toBeLessThan(2);
  });
});

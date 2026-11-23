import { DEFAULT_JEANS_MEASUREMENTS, makeJeansPieces } from '@/fixtures/jeans';
import { validateGarmentMeasurements } from '@/intake/garmentMeasurements';
import { rect } from '@/model/units';

const defaults = makeJeansPieces();

test('explicit baseline reproduces the 10 sample pieces and 11,856 cm² total', () => {
  const pieces = makeJeansPieces(DEFAULT_JEANS_MEASUREMENTS);
  expect(pieces).toEqual(defaults);
  expect(pieces).toHaveLength(10);
  expect(pieces.reduce((sum, piece) => sum + piece.areaCm2, 0)).toBe(11_856);
});

test.each([
  ['waistCm', 120, 'jeans-waistband', 120, 4],
  ['hipsCm', 162, 'jeans-front-leg-l', 45, 88],
  ['hipsCm', 162, 'jeans-back-leg-r', 48, 80],
  ['fullLengthCm', 125, 'jeans-front-leg-r', 30, 110],
  ['fullLengthCm', 125, 'jeans-back-leg-l', 32, 100],
  ['frontRiseCm', 42, 'jeans-yoke-l', 36, 10.5],
] as const)('%s at %i cm scales %s', (field, value, id, width, height) => {
  const piece = makeJeansPieces({ ...DEFAULT_JEANS_MEASUREMENTS, [field]: value }).find(
    (item) => item.id === id,
  );
  expect(piece).toEqual({
    ...defaults.find((item) => item.id === id),
    polygon: rect(width, height),
    areaCm2: width * height,
  });
});

test('generating from changed measurements leaves inputs and the default fixture intact', () => {
  const input = Object.freeze({ ...DEFAULT_JEANS_MEASUREMENTS, waistCm: 120 });
  const snapshot = { ...input };
  const changed = makeJeansPieces(input);
  expect(changed).not.toEqual(defaults);
  expect(input).toEqual(snapshot);
  expect(makeJeansPieces()).toEqual(defaults);
});

test('validation returns errors for each missing or invalid field', () => {
  const result = validateGarmentMeasurements({
    waistCm: ' ',
    hipsCm: 'invalid',
    fullLengthCm: '0',
  });
  expect(result).toEqual({
    ok: false,
    errors: {
      waistCm: expect.any(String),
      hipsCm: expect.any(String),
      fullLengthCm: expect.any(String),
      frontRiseCm: expect.any(String),
    },
  });
});

test.each([-1, Infinity, 'Infinity', NaN, true])('validation rejects %s', (waistCm) => {
  expect(validateGarmentMeasurements({ ...DEFAULT_JEANS_MEASUREMENTS, waistCm })).toEqual({
    ok: false,
    errors: { waistCm: expect.any(String) },
  });
});

test('validation converts numeric text to centimeters without mutating the input', () => {
  const input = Object.freeze({ ...DEFAULT_JEANS_MEASUREMENTS, waistCm: ' 96.5 ' });
  expect(validateGarmentMeasurements(input)).toEqual({
    ok: true,
    measurements: { ...DEFAULT_JEANS_MEASUREMENTS, waistCm: 96.5 },
  });
  expect(input.waistCm).toBe(' 96.5 ');
});

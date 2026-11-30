import {
  calibrateTrouserMeasurements,
  cardPixelsPerCm,
  cropDisplayToOriginalPoint,
  displayToImagePoint,
  distanceBetweenPoints,
  dragCropEndpoint,
  getCardCrop,
  getContainedImageRect,
  originalToCropDisplayPoint,
} from '@/intake/referenceCardCalibration';

test.each([
  [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ],
  [
    { x: 1000, y: 0 },
    { x: 700, y: 0 },
  ],
  [
    { x: 0, y: 800 },
    { x: 0, y: 560 },
  ],
  [
    { x: 1000, y: 800 },
    { x: 700, y: 560 },
  ],
  [
    { x: 500, y: 400 },
    { x: 350, y: 280 },
  ],
])('fits a 30%% crop at image point %j', (tap, origin) => {
  expect(getCardCrop(tap, { width: 1000, height: 800 })).toEqual({
    ...origin,
    width: 300,
    height: 240,
  });
});

const crop = getCardCrop({ x: 500, y: 400 }, { width: 1000, height: 800 });
const zoom = getContainedImageRect({ width: 600, height: 600 }, crop)!;

test('maps the zoomed crop to original pixels and ignores display padding', () => {
  const display = { x: 100, y: 140 };
  const original = { x: 400, y: 320 };
  expect(cropDisplayToOriginalPoint(display, crop, zoom)).toEqual(original);
  expect(originalToCropDisplayPoint(original, crop, zoom)).toEqual(display);
  expect(cropDisplayToOriginalPoint({ x: 100, y: 59 }, crop, zoom)).toBeNull();
  expect(cropDisplayToOriginalPoint({ x: 100, y: 541 }, crop, zoom)).toBeNull();
});

test('dragging uses the marker center and clamps in original pixels', () => {
  const start = Object.freeze({ x: 400, y: 320 });
  expect(dragCropEndpoint(start, { x: 31, y: -14 }, crop, zoom)).toEqual({ x: 415.5, y: 313 });
  expect(dragCropEndpoint(start, { x: -999, y: 999 }, crop, zoom)).toEqual({ x: 350, y: 520 });
  expect(start).toEqual({ x: 400, y: 320 });
});

test('zoomed endpoints preserve the original pixel distance', () => {
  const first = { x: 410.25, y: 330.5 };
  const second = { x: 467.75, y: 390.25 };
  const mapped = [first, second].map((point) =>
    cropDisplayToOriginalPoint(originalToCropDisplayPoint(point, crop, zoom), crop, zoom)!,
  );
  expect(distanceBetweenPoints(mapped[0]!, mapped[1]!)).toBeCloseTo(
    distanceBetweenPoints(first, second),
    12,
  );
});

test('measures a diagonal card edge with Euclidean distance', () => {
  expect(distanceBetweenPoints({ x: 4, y: 7 }, { x: 7, y: 11 })).toBe(5);
});

test('uses the 8.56 cm long edge to calculate pixels per centimeter', () => {
  expect(cardPixelsPerCm({ x: 0, y: 0 }, { x: 856, y: 0 })).toBeCloseTo(100);
});

test.each([0, 0.5, Infinity, NaN])('rejects a card edge of %s pixels', (x) => {
  expect(cardPixelsPerCm({ x: 0, y: 0 }, { x, y: 0 })).toBeNull();
});

test.each([
  {
    container: { width: 300, height: 300 },
    image: { width: 800, height: 1200 },
    inside: { x: 100, y: 200 },
    padding: { x: 49, y: 200 },
    oppositePadding: { x: 251, y: 200 },
    expected: { x: 200, y: 800 },
  },
  {
    container: { width: 300, height: 300 },
    image: { width: 1200, height: 800 },
    inside: { x: 200, y: 100 },
    padding: { x: 200, y: 49 },
    oppositePadding: { x: 200, y: 251 },
    expected: { x: 800, y: 200 },
  },
])('maps taps to original pixels and rejects contain padding ($image)', (layout) => {
  const rect = getContainedImageRect(layout.container, layout.image)!;
  expect(displayToImagePoint(layout.inside, rect)).toEqual(layout.expected);
  expect(displayToImagePoint(layout.padding, rect)).toBeNull();
  expect(displayToImagePoint(layout.oppositePadding, rect)).toBeNull();
});

test('rejects unavailable image and container dimensions', () => {
  expect(getContainedImageRect({ width: 0, height: 300 }, { width: 800, height: 1200 })).toBeNull();
  expect(getContainedImageRect({ width: 300, height: 300 }, { width: 800, height: 0 })).toBeNull();
});

test('doubles flat waist and hips only and rounds after conversion', () => {
  expect(
    calibrateTrouserMeasurements({ waist: 301, hips: 407, fullLength: 809, frontRise: 263 }, 8),
  ).toEqual({ waistCm: 75.3, hipsCm: 101.8, fullLengthCm: 101.1, frontRiseCm: 32.9 });
});

test('calibration and contain mapping leave their inputs unchanged', () => {
  const container = Object.freeze({ width: 300, height: 300 });
  const image = Object.freeze({ width: 1200, height: 800 });
  const start = Object.freeze({ x: 100, y: 100 });
  const end = Object.freeze({ x: 120, y: 100 });
  const px = Object.freeze({ waist: 300, hips: 400, fullLength: 800, frontRise: 260 });
  const rect = Object.freeze(getContainedImageRect(container, image)!);
  const originalStart = displayToImagePoint(start, rect)!;
  const originalEnd = displayToImagePoint(end, rect)!;
  const scale = cardPixelsPerCm(originalStart, originalEnd)!;
  expect(calibrateTrouserMeasurements(px, scale)).toEqual({
    waistCm: 64.2,
    hipsCm: 85.6,
    fullLengthCm: 85.6,
    frontRiseCm: 27.8,
  });
  expect(start).toEqual({ x: 100, y: 100 });
  expect(end).toEqual({ x: 120, y: 100 });
  expect(px).toEqual({ waist: 300, hips: 400, fullLength: 800, frontRise: 260 });
});

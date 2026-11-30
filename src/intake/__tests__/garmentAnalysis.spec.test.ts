import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { DEFAULT_JEANS_MEASUREMENTS, JEANS_SOURCE_ID, makeJeansPieces } from '@/fixtures/jeans';
import { demoScrapSource, SECOND_SOURCE_ID, secondGarmentSource } from '@/fixtures/secondGarment';
import {
  analyzeGarmentPhotos,
  getTrouserReviewMeasurements,
  makeMeasuredTrouserGarment,
} from '@/intake/garmentAnalysis';
import { validateGarmentMeasurements } from '@/intake/garmentMeasurements';
import { rect } from '@/model/units';
import { selectFabricBankSources, selectTracker } from '@/state/selectors';
import { applyAll, preset } from '@/testUtils';

jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: jest.fn() },
  SaveFormat: { JPEG: 'jpeg' },
}));

const front = Object.freeze({ uri: 'file:///front.jpg', width: 800, height: 1200 });
const back = Object.freeze({ uri: 'file:///back.jpg', width: 900, height: 1400 });
const jpeg = { uri: 'file:///cache/prepared.jpg', width: 800, height: 1200 };
const saveAsync = jest.fn();
const renderAsync = jest.fn();
const resize = jest.fn();
const abort = jest.fn();
const baseUrl = 'https://garmentiq.example';
const originalUrl = process.env.EXPO_PUBLIC_GARMENTIQ_URL;
const originalXhr = globalThis.XMLHttpRequest;
let fetchMock: jest.SpiedFunction<typeof fetch>;

beforeEach(() => {
  process.env.EXPO_PUBLIC_GARMENTIQ_URL = ` ${baseUrl}/ `;
  fetchMock = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'));
  saveAsync.mockReset().mockResolvedValue(jpeg);
  renderAsync.mockReset().mockResolvedValue({ ...jpeg, saveAsync, release: jest.fn() });
  resize.mockClear();
  abort.mockClear();
  jest.mocked(ImageManipulator.manipulate).mockReturnValue({
    renderAsync,
    resize,
    release: jest.fn(),
  } as unknown as ReturnType<typeof ImageManipulator.manipulate>);

  // Route the mocked native XHR through the same response queue as health and setup.
  globalThis.XMLHttpRequest = jest.fn(() => {
    let url: string;
    let method: string;
    const headers: Record<string, string> = {};
    const xhr = {
      abort,
      open(requestMethod: string, requestUrl: string) {
        method = requestMethod;
        url = requestUrl;
      },
      setRequestHeader(name: string, value: string) {
        headers[name] = value;
      },
      send(body: FormData) {
        void (async () => {
          try {
            const response = await fetch(url, { method, headers, body });
            xhr.status = response.status;
            xhr.responseText = await response.text();
            xhr.onload?.();
          } catch {
            xhr.onerror?.();
          }
        })();
      },
      status: 0,
      responseText: '',
      onload: undefined as (() => void) | undefined,
      onerror: undefined as (() => void) | undefined,
    };
    return xhr as unknown as XMLHttpRequest;
  }) as unknown as typeof XMLHttpRequest;
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  if (originalXhr === undefined) Reflect.deleteProperty(globalThis, 'XMLHttpRequest');
  else globalThis.XMLHttpRequest = originalXhr;
  if (originalUrl === undefined) delete process.env.EXPO_PUBLIC_GARMENTIQ_URL;
  else process.env.EXPO_PUBLIC_GARMENTIQ_URL = originalUrl;
});

function mockResponse(body: unknown, status = 200) {
  fetchMock.mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response);
}

function mockTailor(measurementResponse: unknown) {
  mockResponse({ status: 'active' });
  mockResponse({ status: 'ok' });
  mockResponse(measurementResponse);
}

function report(label: string, measurements: Record<string, { distance: number }>) {
  const imageName = 'garment-front.jpg';
  const json = {
    [imageName]: { class: label, landmarks: { '1': { x: 100, y: 200, conf: 0.9 } }, measurements },
  };
  return [
    {
      Class: label,
      'Image name': imageName,
      'Measurement JSON (base64)': btoa(JSON.stringify(json)),
    },
  ];
}

test.each(['jpg', 'heic'])(
  'checks health, configures Tailor, and uploads a %s as JPEG',
  async (extension) => {
    const selected = Object.freeze({ ...front, uri: `file:///front.${extension}` });
    const append = jest.spyOn(FormData.prototype, 'append').mockImplementation(() => {});
    mockTailor(
      report(' Trousers ', {
        waist: { distance: 405.25 },
        hips: { distance: 516 },
        'full length': { distance: 1024 },
        'front rise': { distance: 312 },
      }),
    );

    const result = await analyzeGarmentPhotos(selected, back);

    expect(ImageManipulator.manipulate).toHaveBeenCalledWith(selected.uri, {
      maxWidth: 2048,
      maxHeight: 2048,
    });
    expect(saveAsync).toHaveBeenCalledWith({ format: SaveFormat.JPEG, compress: 0.9 });
    expect(resize).not.toHaveBeenCalled();
    expect(XMLHttpRequest).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBeInstanceOf(FormData);
    expect(fetchMock.mock.calls.map(([url, options]) => [url, options?.method])).toEqual([
      [`${baseUrl}/health`, 'GET'],
      [`${baseUrl}/setup`, 'POST'],
      [`${baseUrl}/measure`, 'POST'],
    ]);
    const expectedHeaders = { 'ngrok-skip-browser-warning': '1' };
    expect(fetchMock.mock.calls.map(([, options]) => options?.headers)).toEqual([
      expectedHeaders,
      expectedHeaders,
      expectedHeaders,
    ]);
    expect(append.mock.calls).toEqual([
      ['do_derive', 'true'],
      ['do_refine', 'true'],
      ['images', { name: 'garment-front.jpg', type: 'image/jpeg', uri: jpeg.uri }],
    ]);
    expect(result).toEqual({
      status: 'analyzed',
      detectedGarmentType: 'trousers',
      calibrationPhoto: jpeg,
      rawAnalysis: {
        garmentType: 'trousers',
        measurementsPx: { waist: 405.25, hips: 516, fullLength: 1024, frontRise: 312 },
        landmarkConfidence: { '1': 0.9 },
      },
      suggestedCm: null,
    });
    expect(selected).toEqual({ uri: `file:///front.${extension}`, width: 800, height: 1200 });
    expect(back).toEqual({ uri: 'file:///back.jpg', width: 900, height: 1400 });
  },
);

test.each([
  [4284, 5712, 1536, 2048],
  [5712, 4284, 2048, 1536],
])(
  'resizes %i × %i to %i × %i and uses that JPEG for calibration',
  async (width, height, resizedWidth, resizedHeight) => {
    const resizedJpeg = { ...jpeg, width: resizedWidth, height: resizedHeight };
    // Exercise the explicit resize when the native decoder returns an unbounded bitmap.
    renderAsync
      .mockResolvedValueOnce({ width, height, release: jest.fn() })
      .mockResolvedValueOnce({ ...resizedJpeg, saveAsync, release: jest.fn() });
    saveAsync.mockResolvedValueOnce(resizedJpeg);
    mockTailor(
      report('trousers', {
        waist: { distance: 400 },
        hips: { distance: 500 },
        'full length': { distance: 1000 },
        'front rise': { distance: 300 },
      }),
    );

    expect(await analyzeGarmentPhotos({ ...front, width, height }, back)).toMatchObject({
      status: 'analyzed',
      calibrationPhoto: resizedJpeg,
    });
    expect(resize).toHaveBeenCalledWith({ width: resizedWidth, height: resizedHeight });
  },
);

test('preserves a non-trouser classification with a manual centimeter baseline', async () => {
  mockTailor(report('Short Sleeve Top', { chest: { distance: 405 } }));
  expect(await analyzeGarmentPhotos(front, back)).toMatchObject({
    status: 'analyzed',
    detectedGarmentType: 'short sleeve top',
    rawAnalysis: { garmentType: 'short sleeve top', measurementsPx: {} },
    suggestedCm: DEFAULT_JEANS_MEASUREMENTS,
  });
});

test.each([
  [false, JEANS_SOURCE_ID, 'original-garment'],
  [true, SECOND_SOURCE_ID, 'additional-garment'],
] as const)(
  'confirmed real trousers (additional: %s) are saved as a real garment',
  async (additional, id, type) => {
    mockTailor(
      report('trousers', {
        waist: { distance: 300 },
        hips: { distance: 400 },
        'full length': { distance: 800 },
        'front rise': { distance: 260 },
      }),
    );
    const analysis = await analyzeGarmentPhotos(front, back);
    const measurements = { waistCm: 68, hipsCm: 104, fullLengthCm: 104, frontRiseCm: 31 };
    const { source, pieces } = makeMeasuredTrouserGarment(
      'images/front.jpg',
      measurements,
      analysis,
      additional,
    );
    expect(source).toMatchObject({
      id,
      type,
      photoPath: 'images/front.jpg',
      measurements,
      isSampleAnalysis: false,
    });
    expect(pieces).toHaveLength(10);
    expect(
      pieces.every((piece) => piece.sourceId === id && piece.originalPieceId === piece.id),
    ).toBe(true);
  },
);

test.each(['sample', 'unavailable'] as const)(
  'confirmed %s analysis keeps the sample label',
  (status) => {
    const measurements = { ...DEFAULT_JEANS_MEASUREMENTS };
    expect(
      makeMeasuredTrouserGarment(
        'images/front.jpg',
        measurements,
        {
          status,
          suggestedCm: measurements,
        },
        false,
      ).source.isSampleAnalysis,
    ).toBe(true);
  },
);

test('unavailable additional analysis starts blank and confirmed measurements determine its bank inventory', async () => {
  mockResponse({ status: 'active' });
  mockResponse({ error: 'Setup unavailable' }, 500);
  const analysis = await analyzeGarmentPhotos(front, back);
  expect(analysis.status).toBe('unavailable');
  expect(getTrouserReviewMeasurements(analysis, undefined, true)).toBeNull();
  expect(validateGarmentMeasurements({}).ok).toBe(false);

  const confirmed = validateGarmentMeasurements({
    waistCm: '120',
    hipsCm: '108',
    fullLengthCm: '100',
    frontRiseCm: '28',
  });
  if (!confirmed.ok) throw new Error('Expected valid manual measurements');
  const garment = makeMeasuredTrouserGarment(
    'images/second.jpg',
    confirmed.measurements,
    analysis,
    true,
  );
  expect(garment.source).toMatchObject({
    displayName: 'Additional garment',
    shade: secondGarmentSource.shade,
    measurements: confirmed.measurements,
    isSampleAnalysis: true,
  });
  const originals = makeJeansPieces();
  const originalIds = new Set(originals.map(({ id }) => id));
  expect(new Set(garment.pieces.map(({ id }) => id)).size).toBe(10);
  expect(
    garment.pieces.every(
      ({ id, color }) => !originalIds.has(id) && color === secondGarmentSource.shade,
    ),
  ).toBe(true);
  expect(garment.pieces.map(({ category }) => category)).toEqual(
    originals.map(({ category }) => category),
  );
  expect(garment.pieces.find(({ category }) => category === 'waistband')).toMatchObject({
    id: 'src-second-jeans-waistband',
    polygon: rect(120, 4),
    areaCm2: 480,
  });

  const project = applyAll(preset('jeans-scrap'), { type: 'ADD_GARMENT', ...garment });
  expect(selectFabricBankSources(project)).toEqual([
    expect.objectContaining({ id: JEANS_SOURCE_ID, availablePieces: 10, availableCm2: 11_856 }),
    expect.objectContaining({ id: demoScrapSource.id, availablePieces: 1, availableCm2: 900 }),
    expect.objectContaining({ id: SECOND_SOURCE_ID, availablePieces: 10, availableCm2: 11_952 }),
  ]);
  expect(selectTracker(project).availableCm2).toBe(24_708);
});

test.each([
  baseUrl,
  `${baseUrl}/`,
  `  ${baseUrl}  `,
  `  ${baseUrl}/  `,
  `${baseUrl}///`,
  `${baseUrl}/api/health/`,
])('uses root GarmentIQ endpoints for %j', async (configuredUrl) => {
  process.env.EXPO_PUBLIC_GARMENTIQ_URL = configuredUrl;
  mockTailor(report('Short Sleeve Top', {}));

  expect(await analyzeGarmentPhotos(front, back)).toMatchObject({ status: 'analyzed' });
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    `${baseUrl}/health`,
    `${baseUrl}/setup`,
    `${baseUrl}/measure`,
  ]);
});

test.each([
  { unexpected: true },
  [{ Class: 'trousers', 'Image name': 'front.jpg', 'Measurement JSON (base64)': '%%%' }],
  report('trousers', { waist: { distance: 405 } }),
])('falls back on a malformed measurement response (%j)', async (response) => {
  mockTailor(response);
  expect(await analyzeGarmentPhotos(front, back)).toEqual({
    status: 'unavailable',
    suggestedCm: DEFAULT_JEANS_MEASUREMENTS,
  });
});

test.each([
  ['HTTP 404', () => mockResponse({ error: 'Not found' }, 404)],
  ['network failure', () => fetchMock.mockRejectedValueOnce(new Error('Connection reset'))],
  ['malformed payload', () => mockResponse({ unexpected: true })],
] as const)('continues to setup and measure after a health %s', async (_reason, mockHealth) => {
  mockHealth();
  mockResponse({ status: 'ok' });
  mockResponse(report('Short Sleeve Top', {}));

  expect(await analyzeGarmentPhotos(front, back)).toMatchObject({
    status: 'analyzed',
    detectedGarmentType: 'short sleeve top',
  });
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    `${baseUrl}/health`,
    `${baseUrl}/setup`,
    `${baseUrl}/measure`,
  ]);
});

test('falls back when setup returns a server error', async () => {
  mockResponse({ status: 'active' });
  mockResponse({ error: 'Setup unavailable' }, 500);
  expect(await analyzeGarmentPhotos(front, back)).toEqual({
    status: 'unavailable',
    suggestedCm: DEFAULT_JEANS_MEASUREMENTS,
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test('falls back when measure returns a server error', async () => {
  mockResponse({ status: 'active' });
  mockResponse({ status: 'ok' });
  mockResponse({ error: 'Measure unavailable' }, 500);
  expect(await analyzeGarmentPhotos(front, back)).toEqual({
    status: 'unavailable',
    suggestedCm: DEFAULT_JEANS_MEASUREMENTS,
  });
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

test('aborts a stalled measure request after 120 seconds and falls back', async () => {
  jest.useFakeTimers();
  mockResponse({ status: 'active' });
  mockResponse({ status: 'ok' });
  fetchMock.mockImplementationOnce(() => new Promise(() => {}));

  const analysis = analyzeGarmentPhotos(front, back);
  await jest.advanceTimersByTimeAsync(0);
  expect(fetchMock.mock.calls[2]?.[0]).toBe(`${baseUrl}/measure`);
  await jest.advanceTimersByTimeAsync(119_999);
  expect(abort).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(1);
  expect(abort).toHaveBeenCalledTimes(1);
  await expect(analysis).resolves.toEqual({
    status: 'unavailable',
    suggestedCm: DEFAULT_JEANS_MEASUREMENTS,
  });
});

test('uses a fresh, valid sample estimate without a configured URL', async () => {
  delete process.env.EXPO_PUBLIC_GARMENTIQ_URL;
  const { status, suggestedCm } = await analyzeGarmentPhotos(front, back);
  expect(status).toBe('sample');
  if (status !== 'sample') throw new Error('Expected a sample analysis');
  expect(fetchMock).not.toHaveBeenCalled();
  expect(suggestedCm).toEqual(DEFAULT_JEANS_MEASUREMENTS);
  expect(suggestedCm).not.toBe(DEFAULT_JEANS_MEASUREMENTS);
  expect(validateGarmentMeasurements(suggestedCm)).toEqual({ ok: true, measurements: suggestedCm });
});

import { DEFAULT_JEANS_MEASUREMENTS } from '@/fixtures/jeans';
import { analyzeGarmentPhotos } from '@/intake/garmentAnalysis';
import { validateGarmentMeasurements } from '@/intake/garmentMeasurements';

const front = Object.freeze({ uri: 'file:///front.jpg', width: 800, height: 1200 });
const back = Object.freeze({ uri: 'file:///back.jpg', width: 900, height: 1400 });

test('sample analyzer returns a fresh, valid four-field baseline estimate', async () => {
  const estimate = await analyzeGarmentPhotos(front, back);
  expect(estimate).toEqual(DEFAULT_JEANS_MEASUREMENTS);
  expect(estimate).not.toBe(DEFAULT_JEANS_MEASUREMENTS);
  expect(validateGarmentMeasurements(estimate)).toEqual({ ok: true, measurements: estimate });
});

test('sample analyzer leaves both photo inputs unchanged', async () => {
  const originalFront = { ...front };
  const originalBack = { ...back };
  await analyzeGarmentPhotos(front, back);
  expect(front).toEqual(originalFront);
  expect(back).toEqual(originalBack);
});

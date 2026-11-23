import { DEFAULT_JEANS_MEASUREMENTS } from '@/fixtures/jeans';
import type { GarmentMeasurements } from '@/model/types';

import type { PickedPhoto } from './photos';

/**
 * Prototype estimator returns the fixture baseline without inspecting the photos.
 * This boundary is where GarmentIQ and card-based calibration can be integrated.
 */
export async function analyzeGarmentPhotos(
  _front: PickedPhoto,
  _back: PickedPhoto,
): Promise<GarmentMeasurements> {
  return { ...DEFAULT_JEANS_MEASUREMENTS };
}

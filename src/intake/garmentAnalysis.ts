import { DEFAULT_JEANS_MEASUREMENTS } from '@/fixtures/jeans';
import type { GarmentMeasurements } from '@/model/types';

import { measureWithGarmentIq, type RawGarmentAnalysis } from './garmentIqClient';
import type { PickedPhoto } from './photos';

export type GarmentPhotoAnalysis =
  | {
      status: 'analyzed';
      detectedGarmentType: string;
      rawAnalysis: RawGarmentAnalysis;
      calibrationPhoto: PickedPhoto;
      suggestedCm: GarmentMeasurements | null;
    }
  | { status: 'sample' | 'unavailable'; suggestedCm: GarmentMeasurements };

export async function analyzeGarmentPhotos(
  front: PickedPhoto,
  _back: PickedPhoto,
): Promise<GarmentPhotoAnalysis> {
  const suggestedCm = { ...DEFAULT_JEANS_MEASUREMENTS };
  // GarmentIQ routes live at the origin root, even if the config includes an endpoint path.
  const baseUrl = process.env.EXPO_PUBLIC_GARMENTIQ_URL?.trim()
    .replace(/^(https?:\/\/[^/?#\s]+)[/?#].*$/i, '$1')
    .replace(/\/+$/, '');
  if (__DEV__) console.info('[GarmentIQ] URL configured', Boolean(baseUrl));
  if (!baseUrl) return { status: 'sample', suggestedCm };

  try {
    const { rawAnalysis, calibrationPhoto } = await measureWithGarmentIq(baseUrl, front);
    return {
      status: 'analyzed',
      detectedGarmentType: rawAnalysis.garmentType,
      rawAnalysis,
      calibrationPhoto,
      suggestedCm: rawAnalysis.garmentType === 'trousers' ? null : suggestedCm,
    };
  } catch {
    return { status: 'unavailable', suggestedCm };
  }
}

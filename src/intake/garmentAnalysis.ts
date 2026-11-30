import { DEFAULT_JEANS_MEASUREMENTS, jeansSource, makeJeansPieces } from '@/fixtures/jeans';
import { secondGarmentSource, SECOND_SOURCE_ID } from '@/fixtures/secondGarment';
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

export function makeMeasuredTrouserGarment(
  photoPath: string,
  measurements: GarmentMeasurements,
  analysis: GarmentPhotoAnalysis,
  additional: boolean,
) {
  const source = {
    ...(additional ? { ...secondGarmentSource, displayName: 'Additional garment' } : jeansSource),
    photoPath,
    measurements,
    isSampleAnalysis: !(
      analysis.status === 'analyzed' && analysis.detectedGarmentType === 'trousers'
    ),
  };
  const pieces = additional
    ? makeJeansPieces(measurements, {
        sourceId: SECOND_SOURCE_ID,
        idPrefix: `${SECOND_SOURCE_ID}-`,
        color: source.shade,
      })
    : makeJeansPieces(measurements);
  return { source, pieces };
}

export function getTrouserReviewMeasurements(
  analysis: GarmentPhotoAnalysis,
  calibrated: GarmentMeasurements | null | undefined,
  additional: boolean,
): GarmentMeasurements | null {
  if (calibrated !== undefined) return calibrated;
  return additional ? null : analysis.suggestedCm;
}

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

import type { GarmentMeasurements } from '@/model/types';

const fields = ['waistCm', 'hipsCm', 'fullLengthCm', 'frontRiseCm'] as const;
type MeasurementField = keyof GarmentMeasurements;
type MeasurementErrors = Partial<Record<MeasurementField, string>>;

export type GarmentMeasurementValidation =
  { ok: true; measurements: GarmentMeasurements } | { ok: false; errors: MeasurementErrors };

/** Accepts typed form values or numeric measurements and returns confirmed values in cm. */
export function validateGarmentMeasurements(
  input: Readonly<Partial<Record<MeasurementField, unknown>>>,
): GarmentMeasurementValidation {
  const measurements: GarmentMeasurements = {
    waistCm: 0,
    hipsCm: 0,
    fullLengthCm: 0,
    frontRiseCm: 0,
  };
  const errors: MeasurementErrors = {};

  for (const field of fields) {
    const raw = input[field];
    const value = typeof raw === 'string' ? Number(raw) : raw;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      errors[field] = 'Enter a positive measurement in cm.';
    } else {
      measurements[field] = value;
    }
  }

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, measurements };
}

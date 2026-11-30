import { useState } from 'react';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import type { GarmentMeasurements } from '@/model/types';
import { colors, radii, spacing } from '@/theme';

import { validateGarmentMeasurements } from './garmentMeasurements';

const fields = [
  ['waistCm', 'Waist'],
  ['hipsCm', 'Hips'],
  ['fullLengthCm', 'Full length'],
  ['frontRiseCm', 'Front rise'],
] as const;

type Draft = Record<keyof GarmentMeasurements, string>;

interface MeasurementReviewProps {
  initialMeasurements: GarmentMeasurements | null;
  onConfirm: (measurements: GarmentMeasurements) => void;
  confirmLabel: string;
  busy?: boolean;
}

export function MeasurementReview({
  initialMeasurements,
  onConfirm,
  confirmLabel,
  busy,
}: MeasurementReviewProps) {
  const [draft, setDraft] = useState<Draft>(() => ({
    waistCm: String(initialMeasurements?.waistCm ?? ''),
    hipsCm: String(initialMeasurements?.hipsCm ?? ''),
    fullLengthCm: String(initialMeasurements?.fullLengthCm ?? ''),
    frontRiseCm: String(initialMeasurements?.frontRiseCm ?? ''),
  }));
  const [errors, setErrors] = useState<Partial<Draft>>({});

  function confirm() {
    Keyboard.dismiss();
    const result = validateGarmentMeasurements(draft);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    onConfirm(result.measurements);
  }

  return (
    <>
      <Card>
        {fields.map(([field, label]) => (
          <View key={field} style={styles.field}>
            <AppText variant="label">{label} (cm)</AppText>
            <TextInput
              accessibilityLabel={`${label} in centimeters`}
              keyboardType="decimal-pad"
              value={draft[field]}
              editable={!busy}
              onChangeText={(value) => {
                setDraft((current) => ({ ...current, [field]: value }));
                setErrors((current) => ({ ...current, [field]: undefined }));
              }}
              style={[styles.input, errors[field] ? styles.invalidInput : null]}
            />
            {errors[field] ? (
              <AppText accessibilityRole="alert" color={colors.danger}>
                {errors[field]}
              </AppText>
            ) : null}
          </View>
        ))}
      </Card>
      <Button label={confirmLabel} onPress={confirm} disabled={busy} />
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    color: colors.ink,
    fontSize: 16,
  },
  invalidInput: { borderColor: colors.danger },
});

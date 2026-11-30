/** Owner: P1. Trouser photo intake and measurement review. */
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { TapeLabel } from '@/components/zine/Decor';
import { useZineAlert } from '@/components/zine/ZineAlert';
import {
  analyzeGarmentPhotos,
  getTrouserReviewMeasurements,
  makeMeasuredTrouserGarment,
  type GarmentPhotoAnalysis,
} from '@/intake/garmentAnalysis';
import { MeasurementReview } from '@/intake/MeasurementReview';
import {
  CameraPermissionError,
  copyPhotoToDocuments,
  pickPhoto,
  takePhoto,
  type PickedPhoto,
} from '@/intake/photos';
import { calibrateTrouserMeasurements } from '@/intake/referenceCardCalibration';
import { ReferenceCardScaleStep } from '@/intake/ReferenceCardScaleStep';
import type { GarmentMeasurements } from '@/model/types';
import { useProject } from '@/state/ProjectContext';
import { colors, radii } from '@/theme';

type PhotoSide = 'Front' | 'Back';
type PhotoMethod = 'camera' | 'library';

export default function NewGarment() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { project, dispatch } = useProject();
  const alert = useZineAlert();
  const [photos, setPhotos] = useState<Partial<Record<PhotoSide, PickedPhoto>>>({});
  const [analysis, setAnalysis] = useState<GarmentPhotoAnalysis | null>(null);
  const [reviewMeasurements, setReviewMeasurements] = useState<GarmentMeasurements | null>();
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const actionInProgress = useRef(false);
  const hasOriginal = project.sources.some((source) => source.type === 'original-garment');
  const garmentLimitReached = project.sources.some(
    (source) => source.type === 'additional-garment',
  );
  const { Front: front, Back: back } = photos;

  async function runAction(action: () => Promise<void>, errorTitle: string, errorMessage: string) {
    if (actionInProgress.current || garmentLimitReached) return;
    actionInProgress.current = true;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      if (error instanceof CameraPermissionError) {
        alert('Camera access is off', error.message);
      } else {
        alert(errorTitle, errorMessage);
      }
    } finally {
      actionInProgress.current = false;
      setBusy(false);
    }
  }

  function choosePhoto(method: PhotoMethod, side: PhotoSide) {
    const camera = method === 'camera';
    return runAction(
      async () => {
        const selected = await (camera ? takePhoto() : pickPhoto());
        if (!selected) return;
        setPhotos((current) => ({ ...current, [side]: selected }));
      },
      camera ? 'Could not take a photo' : 'Could not choose a photo',
      camera
        ? 'Try again or choose a photo from your library.'
        : 'Try opening your photo library again.',
    );
  }

  function analyzePants() {
    if (!front || !back) return;
    return runAction(
      async () => {
        setAnalyzing(true);
        try {
          setAnalysis(await analyzeGarmentPhotos(front, back));
        } finally {
          setAnalyzing(false);
        }
      },
      'Could not analyze the photos',
      'Try analyzing again or replace a photo.',
    );
  }

  function editPhotos() {
    setAnalysis(null);
    setReviewMeasurements(undefined);
  }

  function addGarment(photo: PickedPhoto, measurements: GarmentMeasurements) {
    if (!analysis) return;
    return runAction(
      async () => {
        const photoPath = await copyPhotoToDocuments(photo.uri);
        const garment = makeMeasuredTrouserGarment(photoPath, measurements, analysis, hasOriginal);
        dispatch({ type: 'ADD_GARMENT', ...garment });
        setPhotos({});
        editPhotos();
        if (from === 'materials') router.back();
        else router.push('/garment-map');
      },
      'Could not save the photo',
      'Try again or choose a different photo.',
    );
  }

  if (garmentLimitReached) {
    return (
      <Screen title="Add Garment">
        <AppText color={colors.inkMuted}>This project already has two garments.</AppText>
      </Screen>
    );
  }

  if (analyzing) {
    return (
      <Screen title="Analyzing your garment…" highlight="garment">
        <Card>
          <ActivityIndicator size="large" color={colors.ink} />
          <AppText accessibilityLiveRegion="polite" color={colors.inkMuted}>
            Identifying the garment and measuring usable fabric.
          </AppText>
        </Card>
      </Screen>
    );
  }

  if (
    front &&
    analysis?.status === 'analyzed' &&
    analysis.detectedGarmentType === 'trousers' &&
    reviewMeasurements === undefined
  ) {
    return (
      <ReferenceCardScaleStep
        photo={analysis.calibrationPhoto}
        onContinue={(pixelsPerCm) =>
          setReviewMeasurements(
            calibrateTrouserMeasurements(analysis.rawAnalysis.measurementsPx, pixelsPerCm),
          )
        }
        onSkip={() => setReviewMeasurements(null)}
        onEditPhotos={editPhotos}
      />
    );
  }

  if (analysis && front) {
    const initialMeasurements = getTrouserReviewMeasurements(
      analysis,
      reviewMeasurements,
      hasOriginal,
    );
    const detectedType = analysis.status === 'analyzed' ? analysis.detectedGarmentType : null;
    const detectedOtherGarment = detectedType && detectedType !== 'trousers';
    return (
      <Screen title="Review measurements" highlight="measurements">
        {detectedType ? (
          <AppText variant="label">
            Detected garment: {detectedType.charAt(0).toUpperCase() + detectedType.slice(1)}
          </AppText>
        ) : null}
        {analysis.status === 'unavailable' ? (
          <AppText color={colors.inkMuted}>
            Photo analysis is unavailable. You can still enter your measurements and continue.
          </AppText>
        ) : null}
        {detectedOtherGarment ? (
          <AppText color={colors.inkMuted}>
            This form supports trousers only. If your garment is a pair of trousers, enter its
            measurements below. Otherwise, go back and choose trousers photos.
          </AppText>
        ) : null}
        <AppText color={colors.inkMuted}>
          {initialMeasurements === null
            ? 'Enter all four measurements in centimeters.'
            : reviewMeasurements
              ? 'Review and correct the calibrated measurements before continuing.'
              : 'Review and correct these sample measurements before continuing.'}
        </AppText>
        <MeasurementReview
          initialMeasurements={initialMeasurements}
          confirmLabel={
            busy
              ? 'Saving garment…'
              : detectedOtherGarment
                ? 'Confirm trousers measurements'
                : 'Confirm measurements'
          }
          onConfirm={(measurements) => addGarment(front, measurements)}
          busy={busy}
        />
        <Button label="Edit photos" variant="secondary" onPress={editPhotos} disabled={busy} />
      </Screen>
    );
  }

  return (
    <Screen
      kicker={hasOriginal ? 'Additional garment' : 'Step 1/4'}
      title={hasOriginal ? 'Add another pair of trousers' : 'Add garment photos'}
      highlight={hasOriginal ? 'trousers' : 'garment'}
      footer={
        <Button
          label="Analyze garment"
          icon="garment"
          onPress={analyzePants}
          disabled={!front || !back || busy}
        />
      }
    >
      <AppText color={colors.inkMuted}>
        Lay the garment flat and place a standard credit, debit, or ID card flat beside it on the
        same surface. Take front and back photos from as directly overhead as possible. Keep the
        whole garment and card visible in both photos.
      </AppText>
      {(['Front', 'Back'] as const).map((side) => {
        const photo = photos[side];
        return (
          <Card key={side}>
            <TapeLabel tone={side === 'Front' ? 'highlight' : 'pink'}>
              {side.toUpperCase()}
            </TapeLabel>
            {photo ? <PhotoPreview photo={photo} label={`${side} of the pants`} /> : null}
            <Button
              label="Take photo"
              icon="photo"
              variant="secondary"
              onPress={() => choosePhoto('camera', side)}
              disabled={busy}
            />
            <Button
              label="Choose from library"
              variant="secondary"
              onPress={() => choosePhoto('library', side)}
              disabled={busy}
            />
          </Card>
        );
      })}
    </Screen>
  );
}

function PhotoPreview({ photo, label }: { photo: PickedPhoto; label: string }) {
  return (
    <Image
      accessibilityLabel={label}
      source={{ uri: photo.uri }}
      style={styles.preview}
      resizeMode="contain"
    />
  );
}

const styles = StyleSheet.create({
  preview: { width: '100%', height: 220, borderRadius: radii.md },
});

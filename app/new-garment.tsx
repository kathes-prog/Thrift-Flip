/** Owner: P1. Original pants photo intake and measurement review. */
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Image, StyleSheet } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { jeansSource, makeJeansPieces } from '@/fixtures/jeans';
import { makeSecondGarmentPieces, secondGarmentSource } from '@/fixtures/secondGarment';
import { analyzeGarmentPhotos } from '@/intake/garmentAnalysis';
import { MeasurementReview } from '@/intake/MeasurementReview';
import {
  CameraPermissionError,
  copyPhotoToDocuments,
  pickPhoto,
  takePhoto,
  type PickedPhoto,
} from '@/intake/photos';
import type { GarmentMeasurements } from '@/model/types';
import { useProject } from '@/state/ProjectContext';
import { colors, radii } from '@/theme';

type PhotoSide = 'Front' | 'Back';
type PhotoMethod = 'camera' | 'library';

export default function NewGarment() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { project, dispatch } = useProject();
  const [photos, setPhotos] = useState<Partial<Record<PhotoSide, PickedPhoto>>>({});
  const [supplementalPhoto, setSupplementalPhoto] = useState<PickedPhoto | null>(null);
  const [estimate, setEstimate] = useState<GarmentMeasurements | null>(null);
  const [busy, setBusy] = useState(false);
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
        Alert.alert('Camera access is off', error.message);
      } else {
        Alert.alert(errorTitle, errorMessage);
      }
    } finally {
      actionInProgress.current = false;
      setBusy(false);
    }
  }

  function choosePhoto(method: PhotoMethod, side?: PhotoSide) {
    const camera = method === 'camera';
    return runAction(
      async () => {
        const selected = await (camera ? takePhoto() : pickPhoto());
        if (!selected) return;
        if (side) setPhotos((current) => ({ ...current, [side]: selected }));
        else setSupplementalPhoto(selected);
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
        setEstimate(await analyzeGarmentPhotos(front, back));
      },
      'Could not analyze the photos',
      'Try analyzing again or replace a photo.',
    );
  }

  function addGarment(photo: PickedPhoto, measurements?: GarmentMeasurements) {
    return runAction(
      async () => {
        const photoPath = await copyPhotoToDocuments(photo.uri);
        const source = measurements
          ? { ...jeansSource, photoPath, measurements }
          : { ...secondGarmentSource, photoPath };
        const pieces = measurements ? makeJeansPieces(measurements) : makeSecondGarmentPieces();
        dispatch({ type: 'ADD_GARMENT', source, pieces });
        setPhotos({});
        setSupplementalPhoto(null);
        setEstimate(null);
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

  if (hasOriginal) {
    return (
      <Screen title="Add Garment">
        <AppText color={colors.inkMuted}>
          Sample analysis uses a preset inventory for the garment you photograph.
        </AppText>
        <Card>
          {supplementalPhoto ? (
            <PhotoPreview photo={supplementalPhoto} label="Selected garment photo" />
          ) : (
            <AppText color={colors.inkMuted}>Choose a photo to analyze your garment.</AppText>
          )}
          <Button
            label={supplementalPhoto ? 'Change photo' : 'Choose photo'}
            icon="photo"
            variant="secondary"
            onPress={() => choosePhoto('library')}
            disabled={busy}
          />
        </Card>
        <Button
          label="Analyze garment"
          icon="garment"
          onPress={() => supplementalPhoto && addGarment(supplementalPhoto)}
          disabled={!supplementalPhoto || busy}
        />
      </Screen>
    );
  }

  if (estimate && front) {
    return (
      <Screen title="Review measurements">
        <AppText color={colors.inkMuted}>
          Prototype estimate. Review and correct these measurements before continuing.
        </AppText>
        <MeasurementReview
          initialMeasurements={estimate}
          confirmLabel={busy ? 'Saving garment…' : 'Confirm measurements'}
          onConfirm={(measurements) => addGarment(front, measurements)}
          busy={busy}
        />
        <Button
          label="Edit photos"
          variant="secondary"
          onPress={() => setEstimate(null)}
          disabled={busy}
        />
      </Screen>
    );
  }

  return (
    <Screen title="Add garment photos">
      <AppText color={colors.inkMuted}>
        Lay the pants flat and photograph the full garment from the front and back. Place a standard
        credit or debit card flat beside the pants in both photos for scale.
      </AppText>
      {(['Front', 'Back'] as const).map((side) => {
        const photo = photos[side];
        return (
          <Card key={side}>
            <AppText variant="label">{side}</AppText>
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
      <Button
        label="Analyze garment"
        icon="garment"
        onPress={analyzePants}
        disabled={!front || !back || busy}
      />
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

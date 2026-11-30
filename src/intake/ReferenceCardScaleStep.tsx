import { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Text } from 'react-native-svg';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { colors } from '@/theme';

import type { PickedPhoto } from './photos';
import {
  cardPixelsPerCm,
  cropDisplayToOriginalPoint,
  displayToImagePoint,
  distanceBetweenPoints,
  dragCropEndpoint,
  getCardCrop,
  getContainedImageRect,
  type ImageCrop,
  originalToCropDisplayPoint,
  type Point,
} from './referenceCardCalibration';

interface Props {
  photo: PickedPhoto;
  onContinue: (pixelsPerCm: number) => void;
  onSkip: () => void;
  onEditPhotos: () => void;
}

const MARKER_RADIUS = 14;
const MARKER_GRAB_RADIUS = 24;

export function ReferenceCardScaleStep({ photo, onContinue, onSkip, onEditPhotos }: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [crop, setCrop] = useState<ImageCrop | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [message, setMessage] = useState('');
  const [markerGrabbed, setMarkerGrabbed] = useState(false);
  const drag = useRef<{ index: number; start: Point; touch: Point; moved: boolean } | null>(null);
  const rect = getContainedImageRect(size, crop ?? photo);
  const [first, second] = points;
  const pixelsPerCm = first && second ? cardPixelsPerCm(first, second) : null;
  const markers =
    rect && crop ? points.map((point) => originalToCropDisplayPoint(point, crop, rect)) : [];
  const [marker1, marker2] = markers;

  function endDrag() {
    drag.current = null;
    setMarkerGrabbed(false);
  }

  function resetPoints() {
    endDrag();
    setPoints([]);
    setMessage('');
  }

  function locateCard({ nativeEvent }: GestureResponderEvent) {
    if (!rect) return;
    const center = displayToImagePoint(
      { x: nativeEvent.locationX, y: nativeEvent.locationY },
      rect,
    );
    if (!center) {
      setMessage('Tap inside the photo.');
      return;
    }
    setCrop(getCardCrop(center, photo));
    resetPoints();
  }

  function selectPoint(displayPoint: Point) {
    if (!rect || !crop || second) return;
    const point = cropDisplayToOriginalPoint(displayPoint, crop, rect);
    if (!point) {
      setMessage('Tap inside the photo.');
      return;
    }
    if (first && !cardPixelsPerCm(first, point)) {
      setMessage('Tap the other end of the long edge.');
      return;
    }
    setPoints([...points, point]);
    setMessage('');
  }

  function grabMarker({ nativeEvent }: GestureResponderEvent) {
    const touch = { x: nativeEvent.locationX, y: nativeEvent.locationY };
    let nearest = MARKER_GRAB_RADIUS;
    drag.current = null;
    markers.forEach((marker, index) => {
      const distance = distanceBetweenPoints(marker, touch);
      const start = points[index];
      if (start && distance < nearest) {
        nearest = distance;
        drag.current = {
          index,
          start,
          touch: { x: nativeEvent.pageX, y: nativeEvent.pageY },
          moved: false,
        };
      }
    });
    setMarkerGrabbed(drag.current !== null);
  }

  function moveMarker({ nativeEvent }: GestureResponderEvent) {
    const active = drag.current;
    if (!active || !crop || !rect) return;
    const delta = { x: nativeEvent.pageX - active.touch.x, y: nativeEvent.pageY - active.touch.y };
    if (!active.moved && Math.hypot(delta.x, delta.y) < 2) return;
    active.moved = true;
    const endpoint = dragCropEndpoint(active.start, delta, crop, rect);
    setPoints((current) =>
      current.map((point, index) => (index === active.index ? endpoint : point)),
    );
    setMessage('');
  }

  function releaseMarker(event: GestureResponderEvent) {
    const active = drag.current;
    if (active?.moved) moveMarker(event);
    endDrag();
    const { locationX: x, locationY: y } = event.nativeEvent;
    const marker = active && markers[active.index];
    if (!active?.moved && (!marker || distanceBetweenPoints(marker, { x, y }) > MARKER_RADIUS)) {
      selectPoint({ x, y });
    }
  }

  return (
    <Screen title="Set measurement scale" scrollEnabled={!markerGrabbed}>
      <AppText>
        {crop ? 'Tap the two ends of the card’s long edge.' : 'Tap the reference card to zoom in.'}
      </AppText>
      <View
        onLayout={({ nativeEvent: { layout } }) =>
          setSize({ width: layout.width, height: layout.height })
        }
        style={styles.photo}
      >
        {crop ? (
          <View
            accessibilityLabel="Zoomed reference card for selecting and dragging endpoints"
            onStartShouldSetResponder={() => true}
            onResponderGrant={grabMarker}
            onResponderMove={moveMarker}
            onResponderRelease={releaseMarker}
            onResponderTerminationRequest={() => !drag.current}
            onResponderTerminate={endDrag}
            style={StyleSheet.absoluteFill}
          >
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              {rect ? (
                <View
                  style={[
                    styles.crop,
                    { left: rect.x, top: rect.y, width: rect.width, height: rect.height },
                  ]}
                >
                  <Image
                    source={{ uri: photo.uri }}
                    resizeMode="contain"
                    style={{
                      position: 'absolute',
                      left: -crop.x * rect.scale,
                      top: -crop.y * rect.scale,
                      width: photo.width * rect.scale,
                      height: photo.height * rect.scale,
                    }}
                  />
                </View>
              ) : null}
              <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill}>
                {marker1 && marker2 ? (
                  <Line
                    x1={marker1.x}
                    y1={marker1.y}
                    x2={marker2.x}
                    y2={marker2.y}
                    stroke="white"
                    strokeWidth={2}
                  />
                ) : null}
                {markers.map(({ x, y }, index) => (
                  <EndpointMarker key={index} x={x} y={y} number={index + 1} />
                ))}
              </Svg>
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityLabel="Front garment photo for locating the reference card"
            onPress={locateCard}
            style={StyleSheet.absoluteFill}
          >
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Image source={{ uri: photo.uri }} resizeMode="contain" style={styles.image} />
            </View>
          </Pressable>
        )}
      </View>
      {crop ? (
        <>
          <AppText color={colors.inkMuted}>You can drag the markers to fine-tune them.</AppText>
          <AppText accessibilityLiveRegion="polite" color={colors.inkMuted}>
            {message ||
              (pixelsPerCm
                ? 'Scale set'
                : second
                  ? 'Move the markers apart.'
                  : first
                    ? 'Select the second endpoint.'
                    : 'Select the first endpoint.')}
          </AppText>
          <Button
            label="Continue"
            disabled={pixelsPerCm === null}
            onPress={() => pixelsPerCm !== null && onContinue(pixelsPerCm)}
          />
          <Button
            label="Reset points"
            variant="secondary"
            disabled={!first && !message}
            onPress={resetPoints}
          />
          <Button
            label="Back to full photo"
            variant="secondary"
            onPress={() => {
              setCrop(null);
              resetPoints();
            }}
          />
        </>
      ) : message ? (
        <AppText accessibilityLiveRegion="polite" color={colors.inkMuted}>
          {message}
        </AppText>
      ) : null}
      <Button label="Skip calibration / Enter manually" variant="secondary" onPress={onSkip} />
      <Button label="Edit photos" variant="secondary" onPress={onEditPhotos} />
    </Screen>
  );
}

function EndpointMarker({ x, y, number }: Point & { number: number }) {
  return (
    <>
      <Circle cx={x} cy={y} r={MARKER_RADIUS} fill={colors.ink} stroke="white" strokeWidth={2} />
      <Text x={x} y={y + 4} fill="white" textAnchor="middle" fontSize={12}>
        {number}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: 480, backgroundColor: colors.border },
  image: { width: '100%', height: '100%' },
  crop: { position: 'absolute', overflow: 'hidden' },
});

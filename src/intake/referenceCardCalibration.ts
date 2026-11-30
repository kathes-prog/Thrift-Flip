import type { GarmentMeasurements } from '@/model/types';

export const CARD_LONG_EDGE_CM = 8.56;
const MIN_CARD_EDGE_PX = 1;

export interface Point {
  x: number;
  y: number;
}

interface Size {
  width: number;
  height: number;
}

export interface ImageCrop extends Point, Size {}

type ContainedRect = NonNullable<ReturnType<typeof getContainedImageRect>>;

export function getCardCrop(center: Point, image: Size): ImageCrop {
  const width = image.width * 0.3;
  const height = image.height * 0.3;
  return {
    x: Math.max(0, Math.min(center.x - width / 2, image.width - width)),
    y: Math.max(0, Math.min(center.y - height / 2, image.height - height)),
    width,
    height,
  };
}

export function originalToCropPoint(point: Point, crop: ImageCrop): Point {
  return { x: point.x - crop.x, y: point.y - crop.y };
}

export function cropToOriginalPoint(point: Point, crop: ImageCrop): Point {
  return { x: point.x + crop.x, y: point.y + crop.y };
}

export function originalToCropDisplayPoint(
  point: Point,
  crop: ImageCrop,
  rect: ContainedRect,
): Point {
  const local = originalToCropPoint(point, crop);
  return { x: rect.x + local.x * rect.scale, y: rect.y + local.y * rect.scale };
}

export function cropDisplayToOriginalPoint(
  point: Point,
  crop: ImageCrop,
  rect: ContainedRect,
): Point | null {
  const local = displayToImagePoint(point, rect);
  return local ? cropToOriginalPoint(local, crop) : null;
}

export function dragCropEndpoint(
  start: Point,
  displayDelta: Point,
  crop: ImageCrop,
  rect: ContainedRect,
): Point {
  const local = originalToCropPoint(start, crop);
  return cropToOriginalPoint(
    {
      x: Math.max(0, Math.min(local.x + displayDelta.x / rect.scale, crop.width)),
      y: Math.max(0, Math.min(local.y + displayDelta.y / rect.scale, crop.height)),
    },
    crop,
  );
}

export function distanceBetweenPoints(start: Point, end: Point): number {
  return Math.hypot(end.x - start.x, end.y - start.y);
}

export function cardPixelsPerCm(start: Point, end: Point): number | null {
  const distance = distanceBetweenPoints(start, end);
  return Number.isFinite(distance) && distance >= MIN_CARD_EDGE_PX
    ? distance / CARD_LONG_EDGE_CM
    : null;
}

export function getContainedImageRect(container: Size, image: Size) {
  if (
    ![container.width, container.height, image.width, image.height].every(
      (dimension) => Number.isFinite(dimension) && dimension > 0,
    )
  ) {
    return null;
  }

  const scale = Math.min(container.width / image.width, container.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    x: (container.width - width) / 2,
    y: (container.height - height) / 2,
    width,
    height,
    scale,
  };
}

export function displayToImagePoint(point: Point, rect: ContainedRect): Point | null {
  const x = point.x - rect.x;
  const y = point.y - rect.y;
  if (!(x >= 0 && x <= rect.width && y >= 0 && y <= rect.height)) return null;
  return { x: x / rect.scale, y: y / rect.scale };
}

export function calibrateTrouserMeasurements(
  measurementsPx: Readonly<Record<string, number>>,
  pixelsPerCm: number,
): GarmentMeasurements {
  const roundCm = (value: number) => Math.round(value * 10) / 10;
  return {
    waistCm: roundCm((measurementsPx.waist! / pixelsPerCm) * 2),
    hipsCm: roundCm((measurementsPx.hips! / pixelsPerCm) * 2),
    fullLengthCm: roundCm(measurementsPx.fullLength! / pixelsPerCm),
    frontRiseCm: roundCm(measurementsPx.frontRise! / pixelsPerCm),
  };
}

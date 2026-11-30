/**
 * Shared fixture: patterns and their guide regions.
 *
 * Region IDs are shared by the 2D guide and the 3D preview.
 */
import { polygonArea } from '@/geometry/area';
import type { GuideRegion, Pattern } from '@/model/types';

export const TOTE_ID = 'tote';
export const CROPPED_TOP_ID = 'cropped-top';
export const SKIRT_ID = 'skirt';
export const BUCKET_HAT_ID = 'bucket-hat';
export const SHOULDER_BAG_ID = 'shoulder-bag';
export const SHORTS_ID = 'shorts';

export const SKIRT_REGION = {
  front: 'skirt-front',
  back: 'skirt-back',
} as const;

const guides: Omit<Pattern, 'estimatedAreaCm2'>[] = [
  {
    id: TOTE_ID,
    name: 'Tote Bag',
    canvas: { widthCm: 100, heightCm: 100 },
    guideRegions: [
      { id: 'tote-front', label: 'Front', polygon: rectAt(25, 50, 40, 60) },
      { id: 'tote-back', label: 'Back', polygon: rectAt(75, 50, 40, 60) },
      { id: 'tote-strap-front', label: 'Front strap', polygon: rectAt(50, 5, 60, 8) },
      { id: 'tote-strap-back', label: 'Back strap', polygon: rectAt(50, 14, 60, 8) },
    ],
    has3dPreview: true,
  },
  {
    id: CROPPED_TOP_ID,
    name: 'Cropped Top',
    canvas: { widthCm: 140, heightCm: 100 },
    guideRegions: [
      { id: 'top-front', label: 'Front bodice', polygon: bodiceAt(35, 28, 10) },
      { id: 'top-back', label: 'Back bodice', polygon: bodiceAt(105, 28, 4) },
    ],
    has3dPreview: true,
  },
  {
    id: SKIRT_ID,
    name: 'Skirt',
    canvas: { widthCm: 120, heightCm: 70 },
    guideRegions: [
      {
        id: SKIRT_REGION.front,
        label: 'Front',
        surface: 'front',
        // PLACEHOLDER trapezoid: narrow waist at the top, wider hem at the bottom
        polygon: [
          { x: 13, y: 5 },
          { x: 47, y: 5 },
          { x: 57, y: 65 },
          { x: 3, y: 65 },
        ],
      },
      {
        id: SKIRT_REGION.back,
        label: 'Back',
        surface: 'back',
        polygon: [
          { x: 73, y: 5 },
          { x: 107, y: 5 },
          { x: 117, y: 65 },
          { x: 63, y: 65 },
        ],
      },
    ],
    has3dPreview: true,
  },
  {
    id: BUCKET_HAT_ID,
    name: 'Bucket Hat',
    canvas: { widthCm: 86, heightCm: 52 },
    guideRegions: [
      { id: 'hat-band-front', label: 'Front crown band', polygon: trapezoidAt(23, 2, 28, 34, 11) },
      { id: 'hat-band-back', label: 'Back crown band', polygon: trapezoidAt(63, 2, 28, 34, 11) },
      { id: 'hat-brim-front', label: 'Front brim', polygon: trapezoidAt(21, 17, 30, 38, 9) },
      { id: 'hat-brim-back', label: 'Back brim', polygon: trapezoidAt(65, 17, 30, 38, 9) },
      { id: 'hat-crown-top', label: 'Crown top', polygon: circleAt(43, 40, 9) },
    ],
    has3dPreview: true,
  },
  {
    id: SHOULDER_BAG_ID,
    name: 'Mini Shoulder Bag',
    canvas: { widthCm: 96, heightCm: 56 },
    guideRegions: [
      { id: 'shoulder-bag-front', label: 'Front', polygon: rectAt(19, 15, 28, 20) },
      { id: 'shoulder-bag-back', label: 'Back', polygon: rectAt(51, 15, 28, 20) },
      { id: 'shoulder-bag-flap', label: 'Flap', polygon: trapezoidAt(19, 29, 28, 23, 13) },
      { id: 'shoulder-bag-strap', label: 'Strap', polygon: rectAt(48, 50, 88, 5) },
    ],
    has3dPreview: true,
  },
  {
    id: SHORTS_ID,
    name: 'Shorts',
    canvas: { widthCm: 126, heightCm: 54 },
    guideRegions: [
      { id: 'shorts-front-left', label: 'Front left', polygon: shortsLegAt(16, 25, false) },
      { id: 'shorts-front-right', label: 'Front right', polygon: shortsLegAt(46, 25, true) },
      { id: 'shorts-back-left', label: 'Back left', polygon: shortsLegAt(80, 26, true) },
      { id: 'shorts-back-right', label: 'Back right', polygon: shortsLegAt(110, 26, false) },
      { id: 'shorts-waistband', label: 'Waistband', polygon: rectAt(63, 47, 86, 6) },
    ],
    has3dPreview: true,
  },
];

export function patternAreaCm2(regions: readonly GuideRegion[]): number {
  return regions.reduce((total, region) => total + polygonArea(region.polygon), 0);
}

export const patterns: Pattern[] = guides.map((pattern) => ({
  ...pattern,
  estimatedAreaCm2: patternAreaCm2(pattern.guideRegions),
}));

/** Canvas size for Freestyle mode, which has no guide regions. */
export const FREESTYLE_CANVAS = { widthCm: 120, heightCm: 80 };

export function getPattern(id: string): Pattern | undefined {
  return patterns.find((p) => p.id === id);
}

/** Axis-aligned rectangle centred at (cx, cy) in design coordinates. */
function rectAt(cx: number, cy: number, w: number, h: number) {
  return [
    { x: cx - w / 2, y: cy - h / 2 },
    { x: cx + w / 2, y: cy - h / 2 },
    { x: cx + w / 2, y: cy + h / 2 },
    { x: cx - w / 2, y: cy + h / 2 },
  ];
}

/** Approximate sleeveless bodice with tapered sides and angular armholes and neckline. */
function bodiceAt(centerX: number, shoulderY: number, necklineDepth: number) {
  const outline = [
    [-16, 0],
    [-10, 0],
    [-7, necklineDepth],
    [7, necklineDepth],
    [10, 0],
    [16, 0],
    [19, 11],
    [26, 18],
    [23, 43],
    [-23, 43],
    [-26, 18],
    [-19, 11],
  ] as const;
  return outline.map(([x, y]) => ({ x: centerX + x, y: shoulderY + y }));
}

function trapezoidAt(cx: number, y: number, top: number, bottom: number, h: number) {
  return [
    { x: cx - top / 2, y },
    { x: cx + top / 2, y },
    { x: cx + bottom / 2, y: y + h },
    { x: cx - bottom / 2, y: y + h },
  ];
}

function circleAt(cx: number, cy: number, radius: number) {
  return Array.from({ length: 16 }, (_, i) => {
    const angle = (i * Math.PI) / 8;
    return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
  });
}

function shortsLegAt(cx: number, waistWidth: number, mirrored: boolean) {
  const outline = [
    [-waistWidth / 2, 3],
    [waistWidth / 2 - 3, 3],
    [14, 20],
    [12, 39],
    [-13, 39],
  ] as const;
  return outline.map(([x, y]) => ({ x: cx + (mirrored ? -x : x), y }));
}

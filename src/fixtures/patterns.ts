/**
 * Shared fixture: patterns and their guide regions.
 *
 * Region IDs are a contract between the 2D guide (P2) and the 3D skirt (P3).
 */
import { polygonArea } from '@/geometry/area';
import type { GuideRegion, Pattern } from '@/model/types';

export const TOTE_ID = 'tote';
export const CROPPED_TOP_ID = 'cropped-top';
export const SKIRT_ID = 'skirt';

export const SKIRT_REGION = {
  front: 'skirt-front',
  back: 'skirt-back',
} as const;

const guides: Omit<Pattern, 'estimatedAreaCm2'>[] = [
  {
    id: TOTE_ID,
    name: 'Tote bag',
    canvas: { widthCm: 100, heightCm: 60 },
    guideRegions: [
      // PLACEHOLDER outlines
      { id: 'tote-front', label: 'Front', polygon: rectAt(25, 30, 40, 44) },
      { id: 'tote-back', label: 'Back', polygon: rectAt(75, 30, 40, 44) },
    ],
    has3dPreview: false,
  },
  {
    id: CROPPED_TOP_ID,
    name: 'Cropped top',
    canvas: { widthCm: 140, heightCm: 100 },
    guideRegions: [
      { id: 'top-front', label: 'Front bodice', polygon: bodiceAt(35, 28, 10) },
      { id: 'top-back', label: 'Back bodice', polygon: bodiceAt(105, 28, 4) },
    ],
    has3dPreview: false,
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

import {
  BUCKET_HAT_ID,
  CROPPED_TOP_ID,
  SHORTS_ID,
  SHOULDER_BAG_ID,
  SKIRT_ID,
  TOTE_ID,
} from '@/fixtures/patterns';
import type { GuideRegion } from '@/model/types';

export type Position3D = [number, number, number];
export type ProjectPoint = (x: number, y: number) => Position3D;
type Surface = (region: GuideRegion) => ProjectPoint;

export const TOTE_BOX: Position3D = [3, 3.5, 1.2];
export const SHOULDER_BOX: Position3D = [2.6, 1.65, 0.78];
export const SKIRT_SHELL = { waist: 1.2, hem: 2, height: 3 };

function bounds({ polygon }: GuideRegion) {
  const xs = polygon.map(({ x }) => x);
  const ys = polygon.map(({ y }) => y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

function boxFace([width, height, depth]: Position3D, side: number): Surface {
  return (region) => {
    const { left, right, top, bottom } = bounds(region);
    return (x, y) => [
      side * ((x - left) / (right - left) - 0.5) * width,
      (0.5 - (y - top) / (bottom - top)) * height,
      side * (depth / 2 + 0.02),
    ];
  };
}

function strap(radius: number, top: number, rise: number, z: number, width: number): Surface {
  return (region) => {
    const { left, right, top: minY, bottom } = bounds(region);
    return (x, y) => {
      const angle = (Math.PI * (x - left)) / (right - left);
      const across = ((y - minY) / (bottom - minY) - 0.5) * width;
      return [(radius + across) * Math.cos(angle), top + (rise + across) * Math.sin(angle), z];
    };
  };
}

/** Preserve the existing continuous skirt projection for previously saved layouts. */
export const projectSkirt: ProjectPoint = (x, y) => {
  const theta = ((x - 35) / 120) * Math.PI * 2;
  const v = Math.max(0, Math.min(1, (y - 5) / 60));
  const r = SKIRT_SHELL.waist + v * (SKIRT_SHELL.hem - SKIRT_SHELL.waist) + 0.02;
  return [r * Math.sin(theta), (0.5 - v) * SKIRT_SHELL.height, r * Math.cos(theta)];
};

function bodice(side: number): Surface {
  return (region) => {
    const { left, right, top, bottom } = bounds(region);
    return (x, y) => {
      const u = (2 * (x - left)) / (right - left) - 1;
      const v = (y - top) / (bottom - top);
      const depth =
        0.18 + 0.48 * Math.sqrt(Math.max(0, 1 - u * u)) * Math.sin(Math.PI * (0.2 + 0.65 * v));
      return [side * u * 1.45, 1.35 - 2.7 * v, side * depth];
    };
  };
}

/** Map a tapered sewing band to half of a circular surface. */
function hatBand(
  start: number,
  topY: number,
  bottomY: number,
  inner: number,
  outer: number,
): Surface {
  return ({ polygon }) => {
    const [tl, tr, br, bl] = polygon;
    return (x, y) => {
      const v = (y - tl!.y) / (bl!.y - tl!.y);
      const left = tl!.x + v * (bl!.x - tl!.x);
      const right = tr!.x + v * (br!.x - tr!.x);
      const angle = start + (Math.PI * (x - left)) / (right - left);
      const radius = inner + v * (outer - inner);
      return [radius * Math.cos(angle), topY + v * (bottomY - topY), radius * Math.sin(angle)];
    };
  };
}

function hatTop(region: GuideRegion): ProjectPoint {
  const { left, right, top, bottom } = bounds(region);
  return (x, y) => [
    (2 * (x - left)) / (right - left) - 1,
    0.95,
    (2 * (y - top)) / (bottom - top) - 1,
  ];
}

function shortsLeg(center: number, side: number): Surface {
  return (region) => {
    const { top, bottom } = bounds(region);
    return (x, y) => {
      y = Math.max(top, Math.min(bottom, y));
      const v = (y - top) / (bottom - top);
      // Map the outline edges to the leg seams even where the panel tapers.
      const row: number[] = [];
      region.polygon.forEach((a, i) => {
        const b = region.polygon[(i + 1) % region.polygon.length]!;
        if (a.y !== b.y && y >= Math.min(a.y, b.y) && y <= Math.max(a.y, b.y)) {
          row.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
        }
      });
      const left = Math.min(...row);
      const right = Math.max(...row);
      const angle = (Math.PI * (x - left)) / (right - left);
      const radius = 0.78 - 0.13 * v;
      return [
        center - radius * Math.cos(angle),
        0.93 - 2.05 * v,
        side * (0.7 - 0.2 * v) * Math.sin(angle),
      ];
    };
  };
}

function shortsWaist(region: GuideRegion): ProjectPoint {
  const { left, right, top, bottom } = bounds(region);
  return (x, y) => {
    const angle = (2 * Math.PI * (x - left)) / (right - left);
    return [
      1.48 * Math.cos(angle),
      1.22 - (0.32 * (y - top)) / (bottom - top),
      0.71 * Math.sin(angle),
    ];
  };
}

const regionSurfaces: Record<string, Record<string, Surface>> = {
  [TOTE_ID]: {
    'tote-front': boxFace(TOTE_BOX, 1),
    'tote-back': boxFace(TOTE_BOX, -1),
    'tote-strap-front': strap(0.78, 1.55, 1, 0.63, 0.18),
    'tote-strap-back': strap(0.78, 1.55, 1, -0.63, 0.18),
  },
  [CROPPED_TOP_ID]: {
    'top-front': bodice(1),
    'top-back': bodice(-1),
  },
  [SKIRT_ID]: { 'skirt-front': () => projectSkirt, 'skirt-back': () => projectSkirt },
  [BUCKET_HAT_ID]: {
    'hat-band-front': hatBand(0, 0.95, -0.2, 1, 1.28),
    'hat-band-back': hatBand(Math.PI, 0.95, -0.2, 1, 1.28),
    'hat-brim-front': hatBand(0, -0.2, -0.65, 1.28, 2),
    'hat-brim-back': hatBand(Math.PI, -0.2, -0.65, 1.28, 2),
    'hat-crown-top': hatTop,
  },
  [SHOULDER_BAG_ID]: {
    'shoulder-bag-front': boxFace(SHOULDER_BOX, 1),
    'shoulder-bag-back': boxFace(SHOULDER_BOX, -1),
    'shoulder-bag-flap': (region) => {
      const { left, right, top, bottom } = bounds(region);
      return (x, y) => [
        ((x - left) / (right - left) - 0.5) * SHOULDER_BOX[0],
        0.84 - (1.05 * (y - top)) / (bottom - top),
        0.445,
      ];
    },
    'shoulder-bag-strap': strap(1.31, 0.43, 1.85, 0, 0.15),
  },
  [SHORTS_ID]: {
    'shorts-front-left': shortsLeg(-0.74, 1),
    'shorts-front-right': shortsLeg(0.74, 1),
    'shorts-back-left': shortsLeg(-0.74, -1),
    'shorts-back-right': shortsLeg(0.74, -1),
    'shorts-waistband': shortsWaist,
  },
};

export function getRegionProjection(
  patternId: string,
  region: GuideRegion,
): ProjectPoint | undefined {
  return regionSurfaces[patternId]?.[region.id]?.(region);
}

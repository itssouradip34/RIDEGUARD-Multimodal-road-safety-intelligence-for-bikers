import type { Detection, DetectionKind, Environment } from './types';

/**
 * Pinhole camera model for the front camera. Pure TypeScript, no UI.
 *
 * The same maths works in both directions:
 *  - simulator: a detection (distance, bearing) -> where to draw it in the frame;
 *  - real build: a detector box (pixel x, width) -> distance and bearing for a Detection.
 *
 * Camera values are prototype values for a helmet or handlebar phone, not a calibrated camera.
 */
export const CAMERA = {
  width: 320,
  height: 180,
  /** Image row of the horizon. */
  horizonY: 72,
  /** Focal length in pixels. 300 px on a 320 px frame is a horizontal field of view of about 57 degrees. */
  focalPx: 300,
  /** Camera height above the road in metres. */
  heightM: 1.3,
} as const;

/** Typical real-world size per class in metres (width, height, ground depth). Typical values, not measured. */
export const OBJECT_SIZE_M: Record<DetectionKind, { w: number; h: number; depth: number }> = {
  vehicle: { w: 1.8, h: 1.5, depth: 0 },
  truck: { w: 2.5, h: 3.2, depth: 0 },
  bus: { w: 2.5, h: 3.2, depth: 0 },
  pedestrian: { w: 0.5, h: 1.7, depth: 0 },
  two_wheeler: { w: 0.8, h: 1.5, depth: 0 },
  pothole: { w: 0.8, h: 0, depth: 0.6 },
  speed_breaker: { w: 3.5, h: 0, depth: 0.5 },
  waterlogging: { w: 3.2, h: 0, depth: 5 },
  construction: { w: 3, h: 1, depth: 0 },
  curve: { w: 0, h: 0, depth: 0 },
};

const RAD = Math.PI / 180;

export interface Projection {
  /** Centre of the object, image x. */
  x: number;
  /** Row where the object meets the road. */
  baseY: number;
  w: number;
  h: number;
  /** Distance straight ahead of the camera in metres. */
  forward: number;
}

/** Image point where a road-surface point X m to the right and Z m ahead appears. */
export function projectGroundPoint(lateralM: number, forwardM: number): { x: number; y: number } {
  const z = Math.max(forwardM, 0.1);
  return {
    x: CAMERA.width / 2 + (CAMERA.focalPx * lateralM) / z,
    y: CAMERA.horizonY + (CAMERA.focalPx * CAMERA.heightM) / z,
  };
}

/**
 * Where a detection appears in the front frame, or null when it is behind the camera,
 * too close to project, or completely outside the frame.
 */
export function projectDetection(d: Pick<Detection, 'kind' | 'distance' | 'bearing'>): Projection | null {
  const size = OBJECT_SIZE_M[d.kind];
  if (Math.abs(d.bearing) >= 80) return null;
  const forward = d.distance * Math.cos(d.bearing * RAD);
  if (forward < 1.5) return null;

  const x = CAMERA.width / 2 + CAMERA.focalPx * Math.tan(d.bearing * RAD);
  const baseY = CAMERA.horizonY + (CAMERA.focalPx * CAMERA.heightM) / forward;
  const w = Math.max((CAMERA.focalPx * size.w) / forward, 1);
  const h =
    size.h > 0
      ? Math.max((CAMERA.focalPx * size.h) / forward, 1)
      : Math.max(CAMERA.focalPx * CAMERA.heightM * (1 / forward - 1 / (forward + size.depth)), 1.5);

  if (x + w / 2 < 0 || x - w / 2 > CAMERA.width || baseY - h > CAMERA.height) return null;
  return { x, baseY, w, h, forward };
}

/** Real build: a detector box width in pixels -> range in metres, using the class's typical width. */
export function rangeFromBoxWidth(kind: DetectionKind, boxWidthPx: number, bearingDeg = 0): number {
  const widthM = OBJECT_SIZE_M[kind].w;
  if (boxWidthPx <= 0 || widthM <= 0) return Infinity;
  return (CAMERA.focalPx * widthM) / boxWidthPx / Math.cos(bearingDeg * RAD);
}

/** Real build: the row where an object meets the road -> range in metres (flat-road assumption). */
export function rangeFromGroundRow(baseY: number, bearingDeg = 0): number {
  const below = baseY - CAMERA.horizonY;
  if (below <= 0) return Infinity;
  return (CAMERA.focalPx * CAMERA.heightM) / below / Math.cos(bearingDeg * RAD);
}

/** Real build: a pixel column -> bearing in degrees from the rider's heading. */
export function bearingFromPixelX(x: number): number {
  return Math.atan((x - CAMERA.width / 2) / CAMERA.focalPx) / RAD;
}

/**
 * How clearly the camera sees an object at this range, 0.15..1. Fog makes it wash out
 * with distance. This is a drawing aid for the simulator, not a physical visibility model.
 */
export function contrastAt(distance: number, env: Pick<Environment, 'fog' | 'rain'>): number {
  const extinction = 0.004 + 0.05 * env.fog + 0.006 * env.rain;
  const value = Math.exp(-Math.max(distance, 0) * extinction);
  return Math.min(1, Math.max(0.15, value));
}

/** Short class name drawn on the box, like a detector's label. */
export const CLASS_NAME: Record<DetectionKind, string> = {
  vehicle: 'car',
  truck: 'truck',
  bus: 'bus',
  pedestrian: 'person',
  two_wheeler: 'bike',
  pothole: 'pothole',
  speed_breaker: 'bump',
  waterlogging: 'water',
  construction: 'barrier',
  curve: 'curve',
};

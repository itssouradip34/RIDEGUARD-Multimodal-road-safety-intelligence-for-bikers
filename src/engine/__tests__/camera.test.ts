import { describe, expect, it } from 'vitest';
import {
  CAMERA,
  CLASS_NAME,
  OBJECT_SIZE_M,
  bearingFromPixelX,
  contrastAt,
  projectDetection,
  projectGroundPoint,
  rangeFromBoxWidth,
  rangeFromGroundRow,
} from '../camera';
import type { DetectionKind } from '../types';

const car = (distance: number, bearing = 0) => ({ kind: 'vehicle' as const, distance, bearing });

describe('projectDetection', () => {
  it('draws a farther object smaller and closer to the horizon', () => {
    const near = projectDetection(car(10))!;
    const far = projectDetection(car(60))!;
    expect(far.w).toBeLessThan(near.w);
    expect(far.h).toBeLessThan(near.h);
    expect(far.baseY).toBeLessThan(near.baseY);
    expect(far.baseY).toBeGreaterThan(CAMERA.horizonY);
  });

  it('puts an object straight ahead at the centre and left or right by bearing', () => {
    expect(projectDetection(car(30, 0))!.x).toBeCloseTo(CAMERA.width / 2, 5);
    expect(projectDetection(car(30, -10))!.x).toBeLessThan(CAMERA.width / 2);
    expect(projectDetection(car(30, 10))!.x).toBeGreaterThan(CAMERA.width / 2);
  });

  it('does not draw objects behind the camera or far outside the field of view', () => {
    expect(projectDetection(car(20, 155))).toBeNull();
    expect(projectDetection(car(20, 60))).toBeNull();
    expect(projectDetection(car(1, 0))).toBeNull();
  });

  it('makes a truck taller and wider than a car at the same range', () => {
    const c = projectDetection(car(30))!;
    const t = projectDetection({ kind: 'truck', distance: 30, bearing: 0 })!;
    expect(t.w).toBeGreaterThan(c.w);
    expect(t.h).toBeGreaterThan(c.h);
  });

  it('keeps flat hazards low, wider than tall', () => {
    const p = projectDetection({ kind: 'pothole', distance: 12, bearing: 0 })!;
    expect(p.h).toBeLessThan(p.w);
  });

  it('has a size entry and a class name for every detection kind', () => {
    const kinds = Object.keys(OBJECT_SIZE_M) as DetectionKind[];
    for (const k of kinds) expect(CLASS_NAME[k]).toBeTruthy();
    expect(kinds.length).toBe(Object.keys(CLASS_NAME).length);
  });
});

describe('inverse maths for a real detector', () => {
  it('recovers range from the box width', () => {
    for (const d of [8, 20, 45, 80]) {
      const p = projectDetection(car(d))!;
      expect(rangeFromBoxWidth('vehicle', p.w)).toBeCloseTo(d, 5);
    }
  });

  it('recovers range from the row where the object meets the road', () => {
    for (const d of [8, 20, 45, 80]) {
      const p = projectDetection(car(d))!;
      expect(rangeFromGroundRow(p.baseY)).toBeCloseTo(d, 5);
    }
  });

  it('recovers range and bearing for an object off to one side', () => {
    const p = projectDetection(car(25, 12))!;
    expect(bearingFromPixelX(p.x)).toBeCloseTo(12, 5);
    expect(rangeFromBoxWidth('vehicle', p.w, 12)).toBeCloseTo(25, 5);
  });

  it('puts a road point on the same row the object base uses', () => {
    const p = projectDetection(car(30))!;
    expect(projectGroundPoint(0, 30).y).toBeCloseTo(p.baseY, 5);
  });
});

describe('contrastAt', () => {
  it('falls with distance and with fog, and stays in 0.15..1', () => {
    const clear = { fog: 0, rain: 0 };
    const foggy = { fog: 0.6, rain: 0 };
    expect(contrastAt(10, clear)).toBeGreaterThan(contrastAt(80, clear));
    expect(contrastAt(40, clear)).toBeGreaterThan(contrastAt(40, foggy));
    for (const d of [0, 5, 50, 500]) {
      const c = contrastAt(d, foggy);
      expect(c).toBeGreaterThanOrEqual(0.15);
      expect(c).toBeLessThanOrEqual(1);
    }
  });
});

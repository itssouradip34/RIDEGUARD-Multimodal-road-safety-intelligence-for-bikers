import { describe, expect, it } from 'vitest';
import {
  HAZARDS,
  applyRepairReport,
  applyRiderConfirmation,
  confidenceOf,
  isWarnable,
  statusOf,
  weightsFor,
} from '../hazards';
import type { Hazard, HazardKind } from '../hazards';
import { simulate } from '../simulation';

const byId = (id: string): Hazard => HAZARDS.find((h) => h.id === id)!;

describe('evidence weights', () => {
  it('every hazard kind has weights that sum to 100', () => {
    const kinds: HazardKind[] = [
      'pothole', 'speed_breaker', 'sharp_curve', 'poor_illumination',
      'waterlogging', 'obstruction', 'accident_stretch', 'construction',
    ];
    for (const kind of kinds) {
      const sum = Object.values(weightsFor(kind)).reduce((a, b) => a + (b ?? 0), 0);
      expect(sum, kind).toBe(100);
    }
  });
});

describe('confidence and status', () => {
  it('the proposal example scores 80 and is under verification', () => {
    const h = byId('H-1042');
    expect(confidenceOf(h)).toBe(80);
    expect(statusOf(h)).toBe('under_verification');
  });
  it('kinds without an IMU signature can still reach high confidence', () => {
    expect(confidenceOf(byId('H-1024'))).toBe(100);
    expect(statusOf(byId('H-1024'))).toBe('high_confidence');
  });
  it('the seeded statuses match what the engine calculates', () => {
    for (const h of HAZARDS) expect(statusOf(h), h.id).toBe(h.status);
  });
  it('a single IMU + GPS report stays active and gets no distance warning', () => {
    const h = byId('H-1017');
    expect(statusOf(h)).toBe('active');
    expect(isWarnable(h)).toBe(false);
  });
  it('high confidence also needs enough reports', () => {
    const h = { ...byId('H-1039'), reports: 2 };
    expect(confidenceOf(h)).toBe(100);
    expect(statusOf(h)).toBe('under_verification');
  });
  it('a report with no recent activity moves to review after 60 minutes', () => {
    expect(statusOf({ ...byId('H-1042'), ageMinutes: 61 })).toBe('needs_review');
  });
  it('recency is derived from age and never double counted', () => {
    const fresh = confidenceOf({ ...byId('H-1042'), ageMinutes: 5 });
    const old = confidenceOf({ ...byId('H-1042'), ageMinutes: 45 });
    expect(fresh - old).toBe(10);
  });
  it('persistent features (curves, accident stretches) do not expire', () => {
    expect(statusOf({ ...byId('H-1009'), ageMinutes: 5000 })).toBe('high_confidence');
  });
});

describe('verification and repair lifecycle', () => {
  it('a rider confirmation refreshes the report', () => {
    const next = applyRiderConfirmation({ ...byId('H-1017'), ageMinutes: 90 });
    expect(next.reports).toBe(2);
    expect(next.ageMinutes).toBe(0);
    expect(statusOf(next)).toBe('under_verification');
  });
  it('the first repair report is pending, the second resolves', () => {
    const first = applyRepairReport(byId('H-1042'));
    expect(statusOf(first)).toBe('repair_pending');
    expect(isWarnable(first)).toBe(true);
    const second = applyRepairReport(first);
    expect(statusOf(second)).toBe('resolved');
    expect(isWarnable(second)).toBe(false);
  });
  it('a new confirmation cancels a pending repair', () => {
    const pending = applyRepairReport(byId('H-1042'));
    const back = applyRiderConfirmation(pending);
    expect(statusOf(back)).not.toBe('repair_pending');
    expect(back.repairReports).toBe(0);
  });
});

describe('hazards feed the risk engine', () => {
  const potholeAlert = (hazards: Hazard[]) =>
    simulate(22, hazards).risks.find((r) => r.detection.id === 'pothole-H1042');

  it('a resolved hazard disappears from the alert queue', () => {
    expect(potholeAlert(HAZARDS)).toBeDefined();
    const resolved = HAZARDS.map((h) => (h.id === 'H-1042' ? applyRepairReport(applyRepairReport(h)) : h));
    expect(potholeAlert(resolved)).toBeUndefined();
  });
  it('more evidence raises the confidence used by the alert', () => {
    const before = potholeAlert(HAZARDS)!.detection.confidence;
    const boosted = HAZARDS.map((h) =>
      h.id === 'H-1042' ? { ...h, evidence: { ...h.evidence, camera: true } } : h,
    );
    expect(potholeAlert(boosted)!.detection.confidence).toBeGreaterThan(before);
  });
});

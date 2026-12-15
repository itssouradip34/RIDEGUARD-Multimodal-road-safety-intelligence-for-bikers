import { HAZARDS, ROUTE, confidenceOf, isWarnable } from './hazards';
import type { Hazard } from './hazards';
import { buildRadarTargets, curveSafeSpeed, lateralAcceleration, lateralLimitFor } from './radar';
import { buildState } from './pipeline';
import { clamp } from './risk';
import type { SensorFrame } from './sources/sourceTypes';
import type { CurveState, Detection, Environment, HeadPose, SimState } from './types';

export const LOOP_SECONDS = 120;

const PHASES: Array<{ from: number; to: number; label: string }> = [
  { from: 0, to: 18, label: 'Cruise · rear radar watch' },
  { from: 18, to: 34, label: 'School zone · pedestrian crossing' },
  { from: 34, to: 52, label: 'Night curve · low visibility' },
  { from: 52, to: 70, label: 'Heavy vehicle overtake' },
  { from: 70, to: 90, label: 'Hazard verification zone' },
  { from: 90, to: 120, label: 'Open road · low load' },
];

function gauss(t: number, centre: number, sigma: number): number {
  return Math.exp(-Math.pow((t - centre) / sigma, 2));
}

function between(t: number, from: number, to: number): boolean {
  return t >= from && t <= to;
}

function progress(t: number, from: number, to: number): number {
  return clamp((t - from) / (to - from));
}

function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

function withTtc(distance: number, closing: number): number | null {
  if (closing <= 0.1) return null;
  return Math.max(distance, 0) / closing;
}

/** The hazard with this id, but only while riders should still be warned about it. */
function warnableHazard(hazards: Hazard[], id: string): Hazard | null {
  const hazard = hazards.find((h) => h.id === id);
  return hazard && isWarnable(hazard) ? hazard : null;
}

/** Scripted gaze-away windows: the rider glances at a mirror or down. Prototype data. */
const POSE_WINDOWS: Array<{ from: number; to: number; pose: HeadPose }> = [
  { from: 26, to: 27.5, pose: 'left_mirror' },
  { from: 38, to: 39.5, pose: 'right_mirror' },
  { from: 57, to: 58.5, pose: 'left_mirror' },
  { from: 81, to: 82.5, pose: 'right_mirror' },
  { from: 104, to: 105, pose: 'down' },
];

function poseWindowAt(t: number) {
  return POSE_WINDOWS.find((w) => between(t, w.from, w.to)) ?? null;
}

function headPoseAt(t: number): HeadPose {
  return poseWindowAt(t)?.pose ?? 'road';
}

/** Seconds since the current glance away started, or 0 when looking at the road. */
function lookAwaySecondsAt(t: number): number {
  const w = poseWindowAt(t);
  return w ? t - w.from : 0;
}

export function environmentAt(t: number): Environment {
  const night = between(t, 30, 56);
  const fog = night ? 0.25 + 0.4 * gauss(t, 44, 8) : 0.08 + 0.12 * gauss(t, 10, 12);
  // Light drizzle on the night curve (wet road), heavier rain in the hazard zone.
  const rain = between(t, 34, 54) ? 0.4 : between(t, 68, 86) ? 0.45 : 0.05;
  return {
    riderSpeed: 44 + 7 * Math.sin(t / 9) + (between(t, 90, 120) ? 6 : 0),
    fog: clamp(fog),
    ambientLight: night ? 16 + 10 * gauss(t, 40, 9) : Math.max(0, 420 + 600 * Math.sin(t / 25)),
    headPose: headPoseAt(t),
    rain: clamp(rain),
  };
}

function phaseAt(t: number): string {
  return PHASES.find((p) => t >= p.from && t < p.to)?.label ?? PHASES[0].label;
}

function detectionsAt(t: number, env: Environment, hazards: Hazard[]): { detections: Detection[]; curve: CurveState | null } {
  const detections: Detection[] = [];
  const speedMs = Math.max(env.riderSpeed, 1) / 3.6;
  let curve: CurveState | null = null;

  // --- Module 2: rear radar -------------------------------------------------
  for (const target of buildRadarTargets(env.riderSpeed, t)) {
    const risk = target.ttc === null ? 0.15 : clamp(1.25 - target.ttc / 3.2);
    detections.push({
      id: `radar-${target.id}`,
      kind: target.lane === 'left' ? 'truck' : 'vehicle',
      label: target.lane === 'left' ? 'Truck, left rear' : 'Car, right rear',
      bearing: target.lane === 'left' ? 205 : 155,
      distance: target.distance,
      closing: target.relativeSpeed,
      ttc: target.ttc,
      module: 2,
      severity: target.lane === 'left' ? 0.85 : 0.75,
      probability: risk,
      confidence: 0.92,
      sources: ['radar', 'camera', 'imu'],
      detail: `Relative speed ${(target.relativeSpeed * 3.6).toFixed(0)} km/h · vehicle at ${target.absoluteSpeed.toFixed(0)} km/h`,
    });
  }

  // --- Module 1: lead traffic ahead (camera only, informational) -------------
  // Gap follows distance = base + amp * sin(t / period), and closing speed is its
  // derivative, so the gap and the closing speed always agree. Low severity on
  // purpose: a car holding a steady gap is not a conflict.
  const leadOpen = between(t, 0, 16) || between(t, 88, 120);
  if (leadOpen) {
    const leads: Array<{
      id: string;
      kind: 'vehicle' | 'bus' | 'two_wheeler';
      label: string;
      bearing: number;
      base: number;
      amp: number;
      period: number;
      severity: number;
      active: boolean;
    }> = [
      { id: 'lead-car', kind: 'vehicle', label: 'Car ahead, own lane', bearing: 0, base: 31, amp: 5, period: 7, severity: 0.4, active: true },
      { id: 'lead-bus', kind: 'bus', label: 'Bus ahead, right lane', bearing: 7, base: 58, amp: 4, period: 9, severity: 0.45, active: t < 16 },
      { id: 'lead-bike', kind: 'two_wheeler', label: 'Two-wheeler ahead, left lane', bearing: -9, base: 19, amp: 3, period: 5, severity: 0.5, active: t >= 88 },
    ];
    for (const lead of leads) {
      if (!lead.active) continue;
      const distance = lead.base + lead.amp * Math.sin(t / lead.period);
      const closing = -((lead.amp / lead.period) * Math.cos(t / lead.period));
      detections.push({
        id: lead.id,
        kind: lead.kind,
        label: lead.label,
        bearing: lead.bearing,
        distance,
        closing,
        ttc: withTtc(distance, closing),
        module: 1,
        severity: lead.severity,
        probability: 0.1,
        confidence: clamp(0.93 - 0.4 * env.fog - distance / 500),
        sources: ['camera'],
        detail: `Simulated camera track · gap about ${distance.toFixed(0)} m, closing ${(closing * 3.6).toFixed(1)} km/h`,
      });
    }
  }

  // --- Module 5: pedestrian in the school zone ------------------------------
  if (between(t, 16, 32)) {
    const k = progress(t, 16, 32);
    const distance = lerp(62, 6, k);
    const crossing = 0.75 + 0.2 * gauss(t, 24, 4);
    detections.push({
      id: 'ped-1',
      kind: 'pedestrian',
      label: 'Child near crossing',
      bearing: 8,
      distance,
      closing: speedMs,
      ttc: distance / speedMs,
      module: 5,
      severity: 0.97,
      probability: clamp(crossing * (1 - k * 0.35)),
      confidence: clamp(0.86 - 0.35 * env.fog),
      sources: ['camera', 'network'],
      detail: 'Simulated vision track · crossing likelihood is scripted for the demo',
    });
  }

  // --- Module 4: network pothole -------------------------------------------
  const pothole = warnableHazard(hazards, 'H-1042');
  if (pothole && between(t, 14, 31)) {
    const k = progress(t, 14, 31);
    const distance = lerp(58, 3, k);
    const confidence = confidenceOf(pothole) / 100;
    detections.push({
      id: 'pothole-H1042',
      kind: 'pothole',
      label: 'Pothole cluster H-1042',
      bearing: -4,
      distance,
      closing: speedMs,
      ttc: distance / speedMs,
      module: 4,
      severity: 0.5,
      probability: clamp(0.35 + 0.5 * confidence),
      confidence,
      sources: ['camera', 'imu', 'gps', 'network'],
      detail: `${pothole.reports} rider reports · hazard confidence ${(confidence * 100).toFixed(0)}/100`,
    });
  }

  // --- Module 3: curve ------------------------------------------------------
  if (between(t, 34, 54)) {
    const k = progress(t, 34, 54);
    const distance = lerp(180, 0, k);
    const radius = 48;
    const lateralLimit = lateralLimitFor(env.rain);
    const recommended = curveSafeSpeed(radius, lateralLimit);
    const lat = lateralAcceleration(env.riderSpeed, radius);
    const overSpeed = clamp((lat - lateralLimit) / 3);
    curve = {
      distance,
      radius,
      direction: 'left',
      recommendedSpeed: recommended,
      lateralAccel: lat,
      zone: 'Segment C · Hill road',
    };
    detections.push({
      id: 'curve-1',
      kind: 'curve',
      label: 'Blind left bend, R 48 m',
      bearing: 22,
      distance,
      closing: speedMs,
      ttc: distance / speedMs,
      module: 3,
      severity: clamp(0.45 + overSpeed * 0.5),
      probability: clamp(0.35 + overSpeed * 0.5 + (env.fog > 0.3 ? 0.15 : 0)),
      confidence: 0.78,
      sources: ['gps', 'camera', 'network'],
      detail: `Lateral demand ${lat.toFixed(1)} m/s² · guide speed ${recommended.toFixed(0)} km/h`,
    });
  }

  // --- Module 5: heavy vehicle lateral clearance ----------------------------
  if (between(t, 52, 70)) {
    const k = progress(t, 52, 70);
    const clearance = 1.6 - 0.9 * gauss(t, 60, 5);
    const distance = lerp(18, 5, k);
    detections.push({
      id: 'truck-overtake',
      kind: 'truck',
      label: 'Truck overtaking, left',
      bearing: 96,
      distance,
      closing: 1.4,
      ttc: withTtc(distance, 1.4),
      module: 5,
      severity: clamp(1.2 - clearance * 0.5),
      probability: clamp(0.35 + (1.6 - clearance) * 0.5),
      confidence: 0.82,
      sources: ['radar', 'camera'],
      detail: `Lateral clearance ${clearance.toFixed(1)} m · blind-spot flag active`,
    });
  }

  // --- Module 4: construction / waterlogging --------------------------------
  const construction = warnableHazard(hazards, 'H-1024');
  const water = warnableHazard(hazards, 'H-1028');
  if (between(t, 70, 92)) {
    const k = progress(t, 70, 92);
    const distance = lerp(120, 4, k);
    if (construction) detections.push({
      id: 'construction-1',
      kind: 'construction',
      label: 'Lane narrowing, metro works',
      bearing: -12,
      distance,
      closing: speedMs,
      ttc: distance / speedMs,
      module: 4,
      severity: 0.55,
      probability: clamp(0.3 + 0.45 * k),
      confidence: confidenceOf(construction) / 100,
      sources: ['camera', 'gps', 'network'],
      detail: `Barricade detection · H-1024 confidence ${confidenceOf(construction)}/100 · lane shift right`,
    });
    if (water && env.rain > 0.3) {
      detections.push({
        id: 'water-1',
        kind: 'waterlogging',
        label: 'Standing water, underpass',
        bearing: 4,
        distance: distance + 12,
        closing: speedMs,
        ttc: (distance + 12) / speedMs,
        module: 4,
        severity: 0.6,
        probability: 0.42,
        confidence: confidenceOf(water) / 100,
        sources: ['camera', 'gps', 'network'],
        detail: `Reflection pattern in camera frame · hazard confidence ${confidenceOf(water)}/100 · grip estimate reduced 20%`,
      });
    }
  }

  return { detections, curve };
}

/** One scripted sensor frame. This is the same shape a live or replay source delivers. */
export function simulateFrame(time: number, hazards: Hazard[] = HAZARDS): SensorFrame {
  const t = ((time % LOOP_SECONDS) + LOOP_SECONDS) % LOOP_SECONDS;
  const environment = environmentAt(t);
  const { detections, curve } = detectionsAt(t, environment, hazards);
  const routeIndex = Math.min(ROUTE.length - 1, Math.floor((t / LOOP_SECONDS) * ROUTE.length));

  return {
    time: t,
    environment,
    detections,
    curve,
    phase: phaseAt(t),
    lookAwayS: lookAwaySecondsAt(t),
    position: ROUTE[routeIndex],
  };
}

export function simulate(time: number, hazards: Hazard[] = HAZARDS): SimState {
  return buildState(simulateFrame(time, hazards));
}

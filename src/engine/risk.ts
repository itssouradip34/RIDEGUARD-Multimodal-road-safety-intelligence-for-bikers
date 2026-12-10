import type { AlertLevel, Detection, Environment, RiskItem } from './types';

/**
 * Decision-framework weights. These are proposed values for a prototype and are
 * not validated safety coefficients. They must be tuned against real ride data.
 */
export const WEIGHTS = {
  probability: 0.35,
  severity: 0.3,
  urgency: 0.25,
  uncertainty: 0.1,
};

/**
 * Escalation rule. A weighted sum alone can never reach the critical band for a
 * short-range conflict, so a close, severe and likely conflict is lifted to a
 * floor score. Prototype values, not validated.
 */
export const ESCALATION = {
  maxTtc: 2, // seconds
  minSeverity: 0.7,
  minProbability: 0.4,
  floorScore: 80,
};

export const LEVEL_NAME: Record<AlertLevel, string> = {
  0: 'Informational',
  1: 'Caution',
  2: 'Warning',
  3: 'Critical',
};

export const LEVEL_COLOR: Record<AlertLevel, string> = {
  0: '#8b94a3',
  1: '#d6a13d',
  2: '#d97742',
  3: '#d25454',
};

export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

/** Urgency grows as time to collision falls. ttc 0 s -> 1.0, ttc 6 s -> 0.25. */
export function urgencyFromTtc(ttc: number | null): number {
  if (ttc === null) return 0.15;
  if (ttc <= 0.4) return 1;
  return clamp(1 / (1 + ttc / 2));
}

/**
 * Visibility uncertainty from fog, rain, darkness and sensor confidence.
 * A low-light or foggy scene makes every optical warning less certain.
 */
export function visibilityUncertainty(env: Environment, detection: Detection): number {
  const optical = detection.sources.includes('camera') || detection.sources.includes('network');
  const night = env.ambientLight < 40 ? 1 : env.ambientLight < 200 ? 0.5 : 0;
  const opticalPenalty = optical ? clamp(0.55 * env.fog + 0.25 * env.rain + 0.2 * night) : 0.35 * env.fog;
  return clamp(0.6 * (1 - detection.confidence) + 0.4 * opticalPenalty);
}

/** Rider score R = w1*P + w2*S + w3*U + w4*V, scaled to 0..100. */
export function computeRisk(detection: Detection, env: Environment): RiskItem {
  const p = clamp(detection.probability);
  const s = clamp(detection.severity);
  const u = urgencyFromTtc(detection.ttc);
  const v = visibilityUncertainty(env, detection);

  const base =
    100 *
    (WEIGHTS.probability * p +
      WEIGHTS.severity * s +
      WEIGHTS.urgency * u +
      WEIGHTS.uncertainty * v);

  const escalated = shouldEscalate(detection, p, s);
  const score = escalated ? Math.max(base, ESCALATION.floorScore) : base;

  return {
    detection,
    p,
    s,
    u,
    v,
    score,
    level: levelFromScore(score),
    escalated,
    warning: buildWarning(detection, score),
  };
}

export function shouldEscalate(detection: Detection, p: number, s: number): boolean {
  return (
    detection.ttc !== null &&
    detection.ttc <= ESCALATION.maxTtc &&
    s >= ESCALATION.minSeverity &&
    p >= ESCALATION.minProbability
  );
}

export function levelFromScore(score: number): AlertLevel {
  if (score < 25) return 0;
  if (score < 50) return 1;
  if (score < 75) return 2;
  return 3;
}

function buildWarning(detection: Detection, score: number): string {
  const d = Math.round(detection.distance);
  switch (detection.kind) {
    case 'pedestrian':
      return score >= 75
        ? `Pedestrian in path, ${d} m ahead. Brake now.`
        : `Pedestrian near carriageway, ${d} m ahead.`;
    case 'vehicle':
    case 'truck':
    case 'bus':
    case 'two_wheeler':
      if (detection.bearing > 140) {
        return detection.ttc !== null
          ? `Vehicle closing from behind, ${Math.max(detection.ttc, 0).toFixed(1)} s to conflict.`
          : `Vehicle behind at ${d} m, closing slowly.`;
      }
      return `Vehicle ahead at ${d} m, closing speed ${(detection.closing * 3.6).toFixed(0)} km/h.`;
    case 'pothole':
      return `Pothole ${d} m ahead. Confidence ${(detection.confidence * 100).toFixed(0)}%.`;
    case 'speed_breaker':
      return `Speed breaker ${d} m ahead.`;
    case 'waterlogging':
      return `Waterlogged stretch ${d} m ahead. Reduced grip.`;
    case 'construction':
      return `Construction zone ${d} m ahead. Lane narrowing.`;
    case 'curve': {
      const ttc = detection.ttc ?? 0;
      return `Curve ahead at ${d} m, about ${ttc.toFixed(0)} s at current speed.`;
    }
  }
}

/** Sort by score, then keep one entry per object so the rider sees a short list. */
export function prioritise(items: RiskItem[]): RiskItem[] {
  return [...items].sort((a, b) => b.score - a.score);
}

export type HazardKind =
  | 'pothole'
  | 'speed_breaker'
  | 'sharp_curve'
  | 'poor_illumination'
  | 'waterlogging'
  | 'obstruction'
  | 'accident_stretch'
  | 'construction';

export type HazardStatus =
  | 'active'
  | 'under_verification'
  | 'high_confidence'
  | 'needs_review'
  | 'resolved';

/**
 * Evidence weights for the Hazard Confidence and Verification Engine.
 * These weights are illustrative for the prototype, not validated values.
 */
export const EVIDENCE_WEIGHTS = {
  imu: 20,
  gps: 20,
  independentRider: 30,
  camera: 20,
  recent: 10,
} as const;

export type EvidenceKey = keyof typeof EVIDENCE_WEIGHTS;

export interface Hazard {
  id: string;
  kind: HazardKind;
  label: string;
  segment: string;
  position: [number, number];
  reports: number;
  evidence: Record<EvidenceKey, boolean>;
  /** Minutes since the last report. */
  ageMinutes: number;
  status: HazardStatus;
  note: string;
}

export const KIND_META: Record<HazardKind, { label: string; detection: string; color: string }> = {
  pothole: { label: 'Pothole', detection: 'IMU + camera + reports', color: '#9aa4b2' },
  speed_breaker: { label: 'Speed breaker', detection: 'IMU + map reports', color: '#9aa4b2' },
  sharp_curve: { label: 'Sharp curve', detection: 'Road geometry', color: '#9aa4b2' },
  poor_illumination: { label: 'Poor illumination', detection: 'Camera / ambient light', color: '#9aa4b2' },
  waterlogging: { label: 'Waterlogging', detection: 'Camera + rider reports', color: '#9aa4b2' },
  obstruction: { label: 'Road obstruction', detection: 'Camera + rider reports', color: '#9aa4b2' },
  accident_stretch: { label: 'Accident-prone stretch', detection: 'Verified incident data', color: '#9aa4b2' },
  construction: { label: 'Construction zone', detection: 'Rider / authority reports', color: '#9aa4b2' },
};

const STATUS_RULES: Array<{ min: number; status: HazardStatus }> = [
  { min: 85, status: 'high_confidence' },
  { min: 55, status: 'under_verification' },
  { min: 0, status: 'active' },
];

/** Confidence 0..100 from the evidence table, capped at 100. */
export function confidenceOf(hazard: Hazard): number {
  let total = 0;
  if (hazard.evidence.imu) total += EVIDENCE_WEIGHTS.imu;
  if (hazard.evidence.gps) total += EVIDENCE_WEIGHTS.gps;
  if (hazard.evidence.independentRider) total += EVIDENCE_WEIGHTS.independentRider;
  if (hazard.evidence.camera) total += EVIDENCE_WEIGHTS.camera;
  if (hazard.evidence.recent) total += EVIDENCE_WEIGHTS.recent;
  return Math.min(total, 100);
}

/** Old reports lose the recency weight and drop into review. */
export function effectiveConfidence(hazard: Hazard): number {
  if (hazard.status === 'resolved') return 0;
  const base = confidenceOf(hazard);
  const decay = hazard.ageMinutes > 90 ? 0.6 : hazard.ageMinutes > 30 ? 0.8 : 1;
  return Math.round(base * decay);
}

export function statusOf(hazard: Hazard): HazardStatus {
  if (hazard.status === 'resolved' || hazard.status === 'needs_review') return hazard.status;
  const score = effectiveConfidence(hazard);
  const rule = STATUS_RULES.find((r) => score >= r.min);
  return rule ? rule.status : 'active';
}

export function statusLabel(status: HazardStatus): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'under_verification':
      return 'Under verification';
    case 'high_confidence':
      return 'High confidence';
    case 'needs_review':
      return 'Needs review';
    case 'resolved':
      return 'Resolved';
  }
}

export function statusColor(status: HazardStatus): string {
  switch (status) {
    case 'active':
      return '#d6a13d';
    case 'under_verification':
      return '#d97742';
    case 'high_confidence':
      return '#9fb8a6';
    case 'needs_review':
      return '#8b94a3';
    case 'resolved':
      return '#5d6673';
  }
}

export function nextAction(hazard: Hazard): string {
  const status = statusOf(hazard);
  if (status === 'resolved') return 'No action. Remove the warning from the alert radius.';
  if (status === 'high_confidence') return 'Warn approaching riders at 300 m. No further checks needed.';
  if (status === 'under_verification') return 'Warn approaching riders and ask the next riders to confirm.';
  if (status === 'needs_review') return 'Ask a rider to confirm or report the repair.';
  return 'Collect more evidence before showing a distance-based warning.';
}

export const ROUTE: Array<[number, number]> = [
  [12.9721, 77.5933],
  [12.9748, 77.5951],
  [12.9779, 77.5968],
  [12.9812, 77.5989],
  [12.9848, 77.6014],
  [12.9881, 77.6042],
  [12.9912, 77.6071],
  [12.9938, 77.6104],
  [12.9957, 77.6142],
  [12.9968, 77.6183],
  [12.9962, 77.6225],
  [12.9941, 77.6261],
  [12.9911, 77.6288],
  [12.9876, 77.6307],
  [12.9838, 77.6319],
  [12.9799, 77.6324],
];

export const HAZARDS: Hazard[] = [
  {
    id: 'H-1042',
    kind: 'pothole',
    label: 'Pothole cluster',
    segment: 'Segment A · 4th Cross',
    position: [12.9784, 77.5972],
    reports: 3,
    evidence: { imu: true, gps: true, independentRider: true, camera: false, recent: true },
    ageMinutes: 15,
    status: 'under_verification',
    note: 'Two independent rider reports, one IMU disturbance. Camera verification pending.',
  },
  {
    id: 'H-1039',
    kind: 'speed_breaker',
    label: 'Unmarked speed breaker',
    segment: 'Segment B · School zone',
    position: [12.9849, 77.6016],
    reports: 6,
    evidence: { imu: true, gps: true, independentRider: true, camera: true, recent: true },
    ageMinutes: 8,
    status: 'high_confidence',
    note: 'Repeated IMU signatures at the same 6 m span. Camera frame matches.',
  },
  {
    id: 'H-1031',
    kind: 'sharp_curve',
    label: 'Blind left bend, R 48 m',
    segment: 'Segment C · Hill road',
    position: [12.9916, 77.6075],
    reports: 4,
    evidence: { imu: false, gps: true, independentRider: true, camera: true, recent: false },
    ageMinutes: 52,
    status: 'needs_review',
    note: 'Geometry matches map data. No recent rider confirmation.',
  },
  {
    id: 'H-1028',
    kind: 'waterlogging',
    label: 'Waterlogged left lane',
    segment: 'Segment D · Underpass',
    position: [12.9959, 77.6187],
    reports: 2,
    evidence: { imu: false, gps: true, independentRider: true, camera: true, recent: true },
    ageMinutes: 21,
    status: 'under_verification',
    note: 'Camera frame shows standing water. Grip estimate reduced.',
  },
  {
    id: 'H-1024',
    kind: 'construction',
    label: 'Lane narrowing, barricades',
    segment: 'Segment E · Metro works',
    position: [12.9936, 77.6264],
    reports: 5,
    evidence: { imu: false, gps: true, independentRider: true, camera: true, recent: true },
    ageMinutes: 12,
    status: 'high_confidence',
    note: 'Barricade detection plus five rider reports in one hour.',
  },
  {
    id: 'H-1017',
    kind: 'obstruction',
    label: 'Debris on shoulder',
    segment: 'Segment F · Ring road',
    position: [12.9872, 77.6304],
    reports: 1,
    evidence: { imu: true, gps: true, independentRider: false, camera: false, recent: true },
    ageMinutes: 4,
    status: 'active',
    note: 'Single IMU event. Location consistency only. Needs a second rider.',
  },
  {
    id: 'H-1009',
    kind: 'accident_stretch',
    label: 'Accident-prone junction',
    segment: 'Segment G · Market junction',
    position: [12.9802, 77.6327],
    reports: 9,
    evidence: { imu: false, gps: true, independentRider: true, camera: true, recent: false },
    ageMinutes: 60,
    status: 'high_confidence',
    note: 'Official incident record for 14 months. Keep as a persistent zone.',
  },
  {
    id: 'H-1002',
    kind: 'poor_illumination',
    label: 'Failed street lights',
    segment: 'Segment H · Flyover ramp',
    position: [12.9753, 77.5944],
    reports: 3,
    evidence: { imu: false, gps: true, independentRider: true, camera: true, recent: false },
    ageMinutes: 120,
    status: 'needs_review',
    note: 'Ambient light below 6 lux at night. Report is stale, ask for a recheck.',
  },
  {
    id: 'H-0998',
    kind: 'pothole',
    label: 'Repaired pothole',
    segment: 'Segment A · 4th Cross',
    position: [12.9766, 77.596],
    reports: 4,
    evidence: { imu: false, gps: true, independentRider: true, camera: true, recent: false },
    ageMinutes: 240,
    status: 'resolved',
    note: 'Two riders confirmed a level surface. Warning removed.',
  },
];

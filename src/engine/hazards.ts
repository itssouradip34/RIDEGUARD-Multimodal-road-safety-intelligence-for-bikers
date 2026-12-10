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
  | 'repair_pending'
  | 'resolved';

export type EvidenceKey = 'imu' | 'gps' | 'independentRider' | 'camera' | 'recent';

/**
 * Evidence weights for the Hazard Confidence and Verification Engine.
 * These weights are illustrative for the prototype, not validated values.
 * This is the default table (used for potholes). Each hazard kind has its own
 * table below, and every table sums to 100.
 */
export const EVIDENCE_WEIGHTS: Record<EvidenceKey, number> = {
  imu: 20,
  gps: 20,
  independentRider: 30,
  camera: 20,
  recent: 10,
};

/**
 * Only evidence that can exist for a kind carries weight. A waterlogged lane
 * does not produce an IMU signature, so IMU is not counted for it. Otherwise
 * those kinds could never pass 80 and never reach high confidence.
 */
const WEIGHTS_BY_KIND: Record<HazardKind, Partial<Record<EvidenceKey, number>>> = {
  pothole: EVIDENCE_WEIGHTS,
  speed_breaker: EVIDENCE_WEIGHTS,
  obstruction: EVIDENCE_WEIGHTS,
  waterlogging: { gps: 20, independentRider: 35, camera: 35, recent: 10 },
  construction: { gps: 20, independentRider: 30, camera: 40, recent: 10 },
  poor_illumination: { gps: 20, independentRider: 30, camera: 40, recent: 10 },
  // Persistent features come from road geometry or incident records, so they do not expire.
  sharp_curve: { gps: 30, independentRider: 30, camera: 40 },
  accident_stretch: { gps: 30, independentRider: 30, camera: 40 },
};

const PERSISTENT: ReadonlySet<HazardKind> = new Set<HazardKind>(['sharp_curve', 'accident_stretch']);

/** Minutes since the last report that still count as a recent report. */
export const RECENT_MINUTES = 30;
/** Minutes without a new report after which a non-persistent hazard needs review. */
export const STALE_MINUTES = 60;
/** Independent repair reports needed before a hazard is resolved. */
export const REPAIRS_TO_RESOLVE = 2;
/** High confidence also needs at least this many reports, whatever the score. */
export const MIN_REPORTS_FOR_HIGH = 3;

export const HIGH_CONFIDENCE_MIN = 85;
export const UNDER_VERIFICATION_MIN = 55;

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
  /**
   * Stored lifecycle state. Only 'repair_pending' and 'resolved' are final here.
   * Every other value is recalculated from the evidence by statusOf().
   */
  status: HazardStatus;
  /** Independent reports that the hazard has been repaired. */
  repairReports?: number;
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

export function isPersistent(kind: HazardKind): boolean {
  return PERSISTENT.has(kind);
}

/** The weight table for a hazard kind. Keys missing from the table do not apply. */
export function weightsFor(kind: HazardKind): Partial<Record<EvidenceKey, number>> {
  return WEIGHTS_BY_KIND[kind];
}

/** Evidence with the 'recent' flag taken from the report age, so the two never disagree. */
export function evidenceOf(hazard: Hazard): Record<EvidenceKey, boolean> {
  return { ...hazard.evidence, recent: hazard.ageMinutes <= RECENT_MINUTES };
}

/** Confidence 0..100 from the evidence table for this kind. */
export function confidenceOf(hazard: Hazard): number {
  const weights = weightsFor(hazard.kind);
  const evidence = evidenceOf(hazard);
  let total = 0;
  for (const key of Object.keys(weights) as EvidenceKey[]) {
    if (evidence[key]) total += weights[key] ?? 0;
  }
  return Math.min(total, 100);
}

/** Kept for existing callers. Age is already counted through the 'recent' evidence. */
export function effectiveConfidence(hazard: Hazard): number {
  if (hazard.status === 'resolved') return 0;
  return confidenceOf(hazard);
}

export function statusOf(hazard: Hazard): HazardStatus {
  if (hazard.status === 'resolved' || hazard.status === 'repair_pending') return hazard.status;
  if (!isPersistent(hazard.kind) && hazard.ageMinutes > STALE_MINUTES) return 'needs_review';
  const score = confidenceOf(hazard);
  if (score >= HIGH_CONFIDENCE_MIN && hazard.reports >= MIN_REPORTS_FOR_HIGH) return 'high_confidence';
  if (score >= UNDER_VERIFICATION_MIN) return 'under_verification';
  return 'active';
}

/** True when approaching riders should get a distance-based warning. */
export function isWarnable(hazard: Hazard): boolean {
  const status = statusOf(hazard);
  return status === 'high_confidence' || status === 'under_verification' || status === 'repair_pending';
}

/** A new independent rider confirms the hazard still exists. */
export function applyRiderConfirmation(hazard: Hazard): Hazard {
  return {
    ...hazard,
    reports: hazard.reports + 1,
    ageMinutes: 0,
    status: 'active',
    repairReports: 0,
    evidence: { ...hazard.evidence, camera: true, independentRider: true, recent: true },
    note: 'New rider confirmation with a camera frame. Confidence recalculated.',
  };
}

/** One independent rider reports the hazard repaired. The second report resolves it. */
export function applyRepairReport(hazard: Hazard): Hazard {
  const repairs = (hazard.repairReports ?? 0) + 1;
  if (repairs >= REPAIRS_TO_RESOLVE) {
    return {
      ...hazard,
      repairReports: repairs,
      status: 'resolved',
      note: 'Two independent riders report a level surface. Warning removed from the alert radius.',
    };
  }
  return {
    ...hazard,
    repairReports: repairs,
    status: 'repair_pending',
    note: `Repair reported by ${repairs} of ${REPAIRS_TO_RESOLVE} riders. Warning stays until it is independently confirmed.`,
  };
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
    case 'repair_pending':
      return 'Repair pending';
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
    case 'repair_pending':
      return '#7fa6c9';
    case 'resolved':
      return '#5d6673';
  }
}

export function nextAction(hazard: Hazard): string {
  const status = statusOf(hazard);
  if (status === 'resolved') return 'No action. Remove the warning from the alert radius.';
  if (status === 'repair_pending') return 'Keep the warning. One more independent rider must confirm the repair.';
  if (status === 'high_confidence') return 'Warn approaching riders at 300 m. No further checks needed.';
  if (status === 'under_verification') return 'Warn approaching riders and ask the next riders to confirm.';
  if (status === 'needs_review') return 'No recent reports. Ask a rider to confirm the hazard or report the repair.';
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
    status: 'high_confidence',
    note: 'Geometry matches map data. Persistent feature, so it does not expire.',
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
    repairReports: 2,
    note: 'Two riders confirmed a level surface. Warning removed.',
  },
];

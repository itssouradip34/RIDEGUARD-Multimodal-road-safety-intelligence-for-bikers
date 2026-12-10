export type ModuleId = 1 | 2 | 3 | 4 | 5 | 6;

export type AlertLevel = 0 | 1 | 2 | 3;

export type DetectionKind =
  | 'vehicle'
  | 'truck'
  | 'bus'
  | 'pedestrian'
  | 'two_wheeler'
  | 'pothole'
  | 'speed_breaker'
  | 'curve'
  | 'waterlogging'
  | 'construction';

export type HeadPose = 'road' | 'left_mirror' | 'right_mirror' | 'down';

export interface Detection {
  id: string;
  kind: DetectionKind;
  label: string;
  /** Angle from the rider's heading in degrees. 0 = ahead, 180 = directly behind. */
  bearing: number;
  /** Range in metres, measured by radar or estimated by the vision module. */
  distance: number;
  /** Relative closing speed in m/s. Positive means the object closes on the rider. */
  closing: number;
  /** Seconds to collision, or null when the object does not close. */
  ttc: number | null;
  module: ModuleId;
  /** 0..1 expected severity if the conflict happens. */
  severity: number;
  /** 0..1 estimated probability that the conflict happens. */
  probability: number;
  /** 0..1 sensor confidence for this track. */
  confidence: number;
  /** Which sensors produced the evidence. */
  sources: Array<'camera' | 'radar' | 'imu' | 'gps' | 'network'>;
  detail: string;
}

export interface Environment {
  riderSpeed: number; // km/h
  fog: number; // 0..1
  ambientLight: number; // lux
  headPose: HeadPose;
  rain: number; // 0..1
}

export interface RiskItem {
  detection: Detection;
  /** Normalised risk components, each 0..1. */
  p: number;
  s: number;
  u: number;
  v: number;
  score: number; // 0..100
  level: AlertLevel;
  /** True when the escalation rule raised this item to the critical band. */
  escalated: boolean;
  warning: string;
}

export interface CurveState {
  /** Distance from the rider to the curve entry, metres. */
  distance: number;
  radius: number;
  direction: 'left' | 'right';
  /** Safe approach speed from a_c = v^2 / R. A guide only, not a guarantee. */
  recommendedSpeed: number;
  lateralAccel: number;
  zone: string;
}

export type DeliveryMode =
  | 'none' // no active alert
  | 'audio_visual' // rider is looking at the road
  | 'deferred' // held back while the rider looks away
  | 'audio' // low-level alert delivered by audio after the hold ran out
  | 'haptic_audio'; // rider looks away and the alert is urgent or overdue

export interface Delivery {
  mode: DeliveryMode;
  /** One sentence for the UI that says why this channel was chosen. */
  reason: string;
  /** Seconds left in the hold, only for the deferred mode. */
  holdLeftS: number | null;
}

export interface SimState {
  time: number;
  environment: Environment;
  detections: Detection[];
  risks: RiskItem[];
  topRisk: RiskItem | null;
  curve: CurveState | null;
  phase: string;
  /** Seconds the rider has been looking away from the road, 0 when looking ahead. */
  lookAwayS: number;
  /** How the top alert is delivered, after head-pose gating. */
  delivery: Delivery;
}

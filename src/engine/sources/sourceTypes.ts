import type { CurveState, Detection, DetectionKind, Environment, HeadPose, ModuleId } from '../types';

/** One motion-sensor reading from the phone. Times are seconds since the ride started. */
export interface ImuSample {
  t: number;
  /** Acceleration including gravity, m/s². Axes follow the phone, so the mount must stay fixed. */
  ax: number;
  ay: number;
  az: number;
  /** Rotation rate, deg/s. */
  gx: number;
  gy: number;
  gz: number;
  /**
   * Linear acceleration along the gravity axis, m/s². Positive means extra load on the phone
   * (the bike pushed up), negative means unloading. Does not depend on how the phone is mounted.
   */
  v: number;
}

export interface GpsFix {
  lat: number;
  lng: number;
  /** km/h, from the GPS chip or derived from two fixes. null when unknown. */
  speedKmh: number | null;
  accuracyM: number;
  headingDeg: number | null;
}

/**
 * One snapshot from the sensor layer. The simulator, a replay log and a live
 * WebSocket feed all deliver this same shape. The risk engine only sees frames.
 */
export interface SensorFrame {
  /** Seconds. For live data this is the sender's clock, used only for ordering. */
  time: number;
  environment: Environment;
  detections: Detection[];
  curve: CurveState | null;
  phase: string;
  /** Seconds the rider has been looking away from the road, 0 when looking ahead. */
  lookAwayS: number;
  /** Rider position as [latitude, longitude]. Optional: not every source has GPS yet. */
  position?: [number, number];
  /** Raw phone motion samples received since the previous frame. */
  imu?: ImuSample[];
  gps?: GpsFix | null;
  /** Wall-clock time of the frame in ms since 1970, for lining logs up with video. */
  epochMs?: number;
  /** Ground-truth tag set while recording, for example "pothole". */
  label?: string;
}

export type SourceMode = 'sim' | 'replay' | 'live' | 'phone' | 'bluetooth';

export type SourceStatus = 'idle' | 'connecting' | 'connected' | 'stale' | 'error' | 'ended';

export interface SourceHandlers {
  onFrame: (frame: SensorFrame) => void;
  onStatus: (status: SourceStatus, message?: string) => void;
}

export interface SensorSource {
  readonly mode: SourceMode;
  start(handlers: SourceHandlers): void;
  /** Stops delivery. A later start() resumes. */
  stop(): void;
}

export function emptyFrame(): SensorFrame {
  return {
    time: 0,
    environment: { riderSpeed: 0, fog: 0, ambientLight: 500, headPose: 'road', rain: 0 },
    detections: [],
    curve: null,
    phase: 'Waiting for sensor data',
    lookAwayS: 0,
  };
}

const KINDS: DetectionKind[] = [
  'vehicle', 'truck', 'bus', 'pedestrian', 'two_wheeler',
  'pothole', 'speed_breaker', 'curve', 'waterlogging', 'construction',
];
const POSES: HeadPose[] = ['road', 'left_mirror', 'right_mirror', 'down'];
const SENSORS = ['camera', 'radar', 'imu', 'gps', 'network'];

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export type ParseResult = { ok: true; frame: SensorFrame } | { ok: false; error: string };

function fail(error: string): ParseResult {
  return { ok: false, error };
}

/** Checks an untrusted object (from a file or a socket) and returns a typed frame or one clear error. */
export function parseFrame(raw: unknown): ParseResult {
  if (!isObj(raw)) return fail('frame is not an object');
  if (!isNum(raw.time)) return fail('time must be a number');

  const env = raw.environment;
  if (!isObj(env)) return fail('environment is missing');
  for (const key of ['riderSpeed', 'fog', 'ambientLight', 'rain'] as const) {
    if (!isNum(env[key])) return fail(`environment.${key} must be a number`);
  }
  if (!POSES.includes(env.headPose as HeadPose)) return fail('environment.headPose is not a known pose');

  if (!Array.isArray(raw.detections)) return fail('detections must be an array');
  for (const [i, d] of raw.detections.entries()) {
    if (!isObj(d)) return fail(`detections[${i}] is not an object`);
    if (typeof d.id !== 'string' || typeof d.label !== 'string' || typeof d.detail !== 'string') {
      return fail(`detections[${i}] needs string id, label and detail`);
    }
    if (!KINDS.includes(d.kind as DetectionKind)) return fail(`detections[${i}].kind is unknown`);
    for (const key of ['bearing', 'distance', 'closing', 'severity', 'probability', 'confidence'] as const) {
      if (!isNum(d[key])) return fail(`detections[${i}].${key} must be a number`);
    }
    if (d.ttc !== null && !isNum(d.ttc)) return fail(`detections[${i}].ttc must be a number or null`);
    if (!isNum(d.module) || d.module < 1 || d.module > 6) return fail(`detections[${i}].module must be 1 to 6`);
    if (!Array.isArray(d.sources) || !d.sources.every((s) => SENSORS.includes(s as string))) {
      return fail(`detections[${i}].sources has an unknown sensor`);
    }
  }

  let curve: CurveState | null = null;
  if (raw.curve !== null && raw.curve !== undefined) {
    const c = raw.curve;
    if (!isObj(c)) return fail('curve must be an object or null');
    for (const key of ['distance', 'radius', 'recommendedSpeed', 'lateralAccel'] as const) {
      if (!isNum(c[key])) return fail(`curve.${key} must be a number`);
    }
    if (c.direction !== 'left' && c.direction !== 'right') return fail('curve.direction must be left or right');
    if (typeof c.zone !== 'string') return fail('curve.zone must be a string');
    curve = c as unknown as CurveState;
  }

  let position: [number, number] | undefined;
  if (raw.position !== undefined) {
    const p = raw.position;
    if (!Array.isArray(p) || p.length !== 2 || !isNum(p[0]) || !isNum(p[1])) {
      return fail('position must be [latitude, longitude]');
    }
    position = [p[0], p[1]];
  }

  let imu: ImuSample[] | undefined;
  if (raw.imu !== undefined) {
    if (!Array.isArray(raw.imu) || raw.imu.length > 600) return fail('imu must be an array of at most 600 samples');
    for (const [i, m] of raw.imu.entries()) {
      if (!isObj(m)) return fail(`imu[${i}] is not an object`);
      for (const key of ['t', 'ax', 'ay', 'az', 'gx', 'gy', 'gz', 'v'] as const) {
        if (!isNum(m[key])) return fail(`imu[${i}].${key} must be a number`);
      }
    }
    imu = raw.imu as ImuSample[];
  }

  let gps: GpsFix | null | undefined;
  if (raw.gps === null) gps = null;
  else if (raw.gps !== undefined) {
    const g = raw.gps;
    if (!isObj(g) || !isNum(g.lat) || !isNum(g.lng) || !isNum(g.accuracyM)) return fail('gps needs numeric lat, lng and accuracyM');
    if (g.speedKmh !== null && !isNum(g.speedKmh)) return fail('gps.speedKmh must be a number or null');
    if (g.headingDeg !== null && !isNum(g.headingDeg)) return fail('gps.headingDeg must be a number or null');
    gps = g as unknown as GpsFix;
  }

  if (raw.label !== undefined && typeof raw.label !== 'string') return fail('label must be a string');
  if (raw.epochMs !== undefined && !isNum(raw.epochMs)) return fail('epochMs must be a number');

  return {
    ok: true,
    frame: {
      time: raw.time,
      environment: env as unknown as Environment,
      detections: raw.detections as Detection[],
      curve,
      phase: typeof raw.phase === 'string' ? raw.phase : 'Live',
      lookAwayS: isNum(raw.lookAwayS) ? Math.max(raw.lookAwayS, 0) : 0,
      position,
      imu,
      gps,
      epochMs: raw.epochMs as number | undefined,
      label: raw.label as string | undefined,
    },
  };
}

export type { ModuleId };

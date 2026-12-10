/**
 * Module 6: crash detection, countdown and auto-alert.
 *
 * Pure TypeScript, no UI. All IMU data is simulated. Every threshold below is a
 * prototype value, not a validated crash-detection coefficient.
 */

export interface ImuSample {
  /** Seconds since the start of the scenario. */
  t: number;
  /** Acceleration magnitude in g (1.0 = resting). */
  accelG: number;
  /** Bike tilt from upright in degrees. 90 = lying on its side. */
  tiltDeg: number;
  /** Ground speed in km/h. */
  speedKmh: number;
}

export type ScenarioKind = 'crash' | 'pothole' | 'phone_drop';

/** Prototype thresholds. */
export const CRASH_PARAMS = {
  /** A shock at or above this many g counts as an impact. */
  impactG: 4,
  /** The bike must lie at least this far from upright... */
  tiltDeg: 60,
  /** ...and be at or below this speed (km/h)... */
  stillKmh: 5,
  /** ...continuously for this many seconds... */
  holdS: 0.5,
  /** ...and an impact must have happened within this many seconds before. */
  impactWindowS: 3,
  /** Seconds the rider has to cancel before the alert goes out. */
  countdownS: 20,
} as const;

const SAMPLE_DT = 0.1;

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

function sampleAt(kind: ScenarioKind, t: number, preSpeedKmh: number): ImuSample {
  switch (kind) {
    case 'crash':
      return {
        t,
        accelG: t < 0.2 ? 7.2 : 1.0,
        tiltDeg: 10 + 70 * Math.min(t / 0.6, 1),
        speedKmh: preSpeedKmh * Math.max(0, 1 - t / 1.4),
      };
    case 'pothole':
      // Sharp vertical spike, but the bike stays upright and keeps moving.
      return { t, accelG: t < 0.2 ? 3.1 : 1.0, tiltDeg: 8, speedKmh: preSpeedKmh };
    case 'phone_drop':
      // Big shock and a tilted phone, but the rider keeps riding.
      return { t, accelG: t < 0.2 ? 5.5 : 1.0, tiltDeg: 85, speedKmh: preSpeedKmh };
  }
}

/** Scripted IMU samples from t = 0 up to and including `upToS`, every 0.1 s. */
export function scenarioSamples(kind: ScenarioKind, preSpeedKmh: number, upToS: number): ImuSample[] {
  const samples: ImuSample[] = [];
  for (let i = 0; round3(i * SAMPLE_DT) <= upToS + 1e-9; i++) {
    samples.push(sampleAt(kind, round3(i * SAMPLE_DT), preSpeedKmh));
  }
  return samples;
}

/**
 * Returns the time (s) at which a crash is confirmed, or null.
 * Rule: an impact in the last 3 s, AND bike tilted >= 60 deg AND speed <= 5 km/h,
 * with the last two holding continuously for 0.5 s. One signal alone never triggers.
 */
export function detectCrash(samples: ImuSample[]): number | null {
  const P = CRASH_PARAMS;
  let lastImpact = -Infinity;
  let downSince: number | null = null;
  for (const s of samples) {
    if (s.accelG >= P.impactG) lastImpact = s.t;
    const down = s.tiltDeg >= P.tiltDeg && s.speedKmh <= P.stillKmh;
    if (down) {
      if (downSince === null) downSince = s.t;
    } else {
      downSince = null;
    }
    if (downSince !== null && s.t - downSince >= P.holdS - 1e-9 && s.t - lastImpact <= P.impactWindowS + 1e-9) {
      return s.t;
    }
  }
  return null;
}

export type CrashPhase =
  | 'checking' // impact seen, still confirming the rider is down
  | 'countdown' // crash confirmed, waiting for the rider to cancel
  | 'cancelled' // rider cancelled during the countdown
  | 'alert_sent' // countdown ran out, alert goes to the emergency contact
  | 'detected_no_alert'; // crash confirmed but the rider has auto-alert switched off

export interface CrashState {
  phase: CrashPhase;
  /** True once nothing more will change without a reset. */
  terminal: boolean;
  /** Seconds since impact when the crash was confirmed, or null while checking. */
  detectedAt: number | null;
  /** Seconds left before the alert, only meaningful in the countdown phase. */
  secondsLeft: number | null;
  peakG: number;
  latest: ImuSample;
}

export interface CrashInput {
  /** Seconds since the simulated impact. */
  elapsed: number;
  /** Rider speed at impact, km/h. */
  preSpeedKmh: number;
  /** Seconds since impact when the rider pressed cancel, or null. */
  cancelledAt: number | null;
  /** The rider's consent switch for the automatic alert. */
  autoAlert: boolean;
}

export function crashStateAt(input: CrashInput): CrashState {
  const P = CRASH_PARAMS;
  const elapsed = Math.max(input.elapsed, 0);
  const samples = scenarioSamples('crash', input.preSpeedKmh, elapsed);
  const latest = samples[samples.length - 1];
  const peakG = samples.reduce((m, s) => Math.max(m, s.accelG), 0);
  const detectedAt = detectCrash(samples);

  const base = { detectedAt, peakG, latest };

  if (detectedAt === null) {
    return { ...base, phase: 'checking', terminal: false, secondsLeft: null };
  }
  if (!input.autoAlert) {
    return { ...base, phase: 'detected_no_alert', terminal: true, secondsLeft: null };
  }

  const alertAt = detectedAt + P.countdownS;
  if (input.cancelledAt !== null && input.cancelledAt >= detectedAt && input.cancelledAt < alertAt) {
    return { ...base, phase: 'cancelled', terminal: true, secondsLeft: null };
  }
  if (elapsed >= alertAt) {
    return { ...base, phase: 'alert_sent', terminal: true, secondsLeft: 0 };
  }
  return { ...base, phase: 'countdown', terminal: false, secondsLeft: alertAt - elapsed };
}

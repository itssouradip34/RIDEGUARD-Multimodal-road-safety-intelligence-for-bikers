import { GravityTracker, speedFromFixes } from '../imu';
import type { TimedFix } from '../imu';
import type { GpsFix, ImuSample, SensorFrame, SensorSource, SourceHandlers } from './sourceTypes';

export type MotionPermission = 'granted' | 'denied' | 'unsupported';

const FRAME_MS = 200;
const GPS_STALE_MS = 5000;
const MOTION_STALE_MS = 1500;
const MAX_PENDING = 600;

/**
 * Must be called straight from a button click. iPhones only show the motion-sensor
 * permission prompt in response to a tap; Android and desktop browsers need no prompt.
 */
export async function requestMotionPermission(): Promise<MotionPermission> {
  const DME = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } })
    .DeviceMotionEvent;
  if (!DME) return 'unsupported';
  if (typeof DME.requestPermission === 'function') {
    try {
      return (await DME.requestPermission()) === 'granted' ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }
  return 'granted';
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * The phone's own GPS and motion sensors. It knows speed, position and vibration only.
 * It has no camera, so it cannot see vehicles or people and never raises an alert.
 * Light, fog and rain are not measured and are held at fixed placeholder values.
 */
export class PhoneSource implements SensorSource {
  readonly mode = 'phone' as const;
  private handlers: SourceHandlers | null = null;
  private t0 = 0;
  private gravity = new GravityTracker();
  private pending: ImuSample[] = [];
  private fix: GpsFix | null = null;
  private prevFix: TimedFix | null = null;
  private lastFixAt = 0;
  private lastMotionAt = 0;
  private startedAt = 0;
  private watchId: number | null = null;
  private timer: number | null = null;
  private wakeLock: { release: () => Promise<void> } | null = null;
  private statusKey = '';
  private motionCount = 0;
  private rateWindowStart = 0;
  private rateHz = 0;

  start(handlers: SourceHandlers): void {
    this.stop();
    this.handlers = handlers;
    this.t0 = performance.now();
    this.startedAt = Date.now();
    this.gravity = new GravityTracker();
    this.pending = [];
    this.fix = null;
    this.prevFix = null;
    this.lastFixAt = 0;
    this.lastMotionAt = 0;
    this.motionCount = 0;
    this.rateWindowStart = this.startedAt;
    this.rateHz = 0;
    this.statusKey = '';

    this.setStatus('connecting', 'Waiting for GPS and the motion sensor');
    window.addEventListener('devicemotion', this.onMotion);

    if (navigator.geolocation) {
      this.watchId = navigator.geolocation.watchPosition(this.onFix, this.onGpsError, {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      });
    } else {
      this.setStatus('error', 'This browser has no geolocation');
    }

    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock?.request('screen').then((lock) => (this.wakeLock = lock)).catch(() => undefined);

    this.timer = window.setInterval(this.emit, FRAME_MS);
  }

  stop(): void {
    window.removeEventListener('devicemotion', this.onMotion);
    if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
    if (this.timer !== null) window.clearInterval(this.timer);
    this.wakeLock?.release().catch(() => undefined);
    this.watchId = null;
    this.timer = null;
    this.wakeLock = null;
  }

  private onMotion = (e: DeviceMotionEvent): void => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    const rot = e.rotationRate;
    const sample: ImuSample = {
      t: r3((e.timeStamp - this.t0) / 1000),
      ax: r3(a.x),
      ay: r3(a.y),
      az: r3(a.z),
      gx: r3(rot?.beta ?? 0),
      gy: r3(rot?.gamma ?? 0),
      gz: r3(rot?.alpha ?? 0),
      v: r3(this.gravity.push(a.x, a.y, a.z)),
    };
    this.pending.push(sample);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
    this.lastMotionAt = Date.now();
    this.motionCount += 1;
  };

  private onFix = (pos: GeolocationPosition): void => {
    const c = pos.coords;
    const cur: TimedFix = { lat: c.latitude, lng: c.longitude, at: pos.timestamp };
    let speedKmh: number | null = c.speed !== null && Number.isFinite(c.speed) ? c.speed * 3.6 : null;
    if (speedKmh === null && this.prevFix) speedKmh = speedFromFixes(this.prevFix, cur);
    this.prevFix = cur;
    this.fix = {
      lat: c.latitude,
      lng: c.longitude,
      speedKmh,
      accuracyM: c.accuracy,
      headingDeg: c.heading !== null && Number.isFinite(c.heading) ? c.heading : null,
    };
    this.lastFixAt = Date.now();
  };

  private onGpsError = (err: GeolocationPositionError): void => {
    const why = err.code === err.PERMISSION_DENIED ? 'Location permission was denied' : err.message || 'GPS error';
    this.setStatus('error', why);
  };

  private setStatus(status: Parameters<SourceHandlers['onStatus']>[0], message: string): void {
    const key = `${status}|${message}`;
    if (key === this.statusKey) return;
    this.statusKey = key;
    this.handlers?.onStatus(status, message);
  }

  private emit = (): void => {
    const h = this.handlers;
    if (!h) return;
    const now = Date.now();

    if (now - this.rateWindowStart >= 2000) {
      this.rateHz = (this.motionCount * 1000) / (now - this.rateWindowStart);
      this.motionCount = 0;
      this.rateWindowStart = now;
    }

    const gpsOk = this.lastFixAt > 0 && now - this.lastFixAt < GPS_STALE_MS;
    const motionOk = this.lastMotionAt > 0 && now - this.lastMotionAt < MOTION_STALE_MS;
    const everHadData = this.lastFixAt > 0 || this.lastMotionAt > 0;
    const parts = `GPS ${gpsOk ? 'ok' : this.lastFixAt ? 'lost' : 'waiting'} · motion ${
      motionOk ? `${this.rateHz.toFixed(0)} Hz` : this.lastMotionAt ? 'lost' : 'none'
    }`;
    if (gpsOk || motionOk) this.setStatus('connected', parts);
    else if (everHadData) this.setStatus('stale', parts);
    else if (now - this.startedAt > 4000) {
      this.setStatus('connecting', 'No GPS or motion data yet. Check the permissions, and that this device has the sensors.');
    }

    const frame: SensorFrame = {
      time: r3((performance.now() - this.t0) / 1000),
      environment: {
        riderSpeed: this.fix?.speedKmh ?? 0,
        fog: 0,
        ambientLight: 500,
        headPose: 'road',
        rain: 0,
      },
      detections: [],
      curve: null,
      phase: 'Phone sensors: speed, position, vibration only (no camera, light, fog or rain)',
      lookAwayS: 0,
      position: this.fix ? [this.fix.lat, this.fix.lng] : undefined,
      imu: this.pending.splice(0),
      gps: this.fix,
      epochMs: now,
    };
    h.onFrame(frame);
  };
}

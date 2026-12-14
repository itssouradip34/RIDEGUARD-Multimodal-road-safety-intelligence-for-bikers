/**
 * Splits phone acceleration into gravity and the rest. Gravity is tracked with a slow
 * low-pass filter (about 0.8 s at 60 Hz), so a bump lasting a few tens of milliseconds
 * does not move the gravity estimate. The result is the motion along the gravity axis,
 * which stays meaningful however the phone is mounted.
 */
export class GravityTracker {
  private g: [number, number, number] | null = null;

  constructor(private readonly alpha = 0.02) {}

  /** Feed one accelerationIncludingGravity reading. Returns vertical linear acceleration, m/s². */
  push(ax: number, ay: number, az: number): number {
    if (this.g === null) {
      this.g = [ax, ay, az];
      return 0;
    }
    const g = this.g;
    g[0] += this.alpha * (ax - g[0]);
    g[1] += this.alpha * (ay - g[1]);
    g[2] += this.alpha * (az - g[2]);
    const norm = Math.hypot(g[0], g[1], g[2]);
    if (norm < 1e-6) return 0;
    return ((ax - g[0]) * g[0] + (ay - g[1]) * g[1] + (az - g[2]) * g[2]) / norm;
  }
}

export interface TimedFix {
  lat: number;
  lng: number;
  /** ms since 1970. */
  at: number;
}

/** Ground speed in km/h from two GPS fixes, or null when the fixes are too close in time. */
export function speedFromFixes(prev: TimedFix, cur: TimedFix): number | null {
  const dt = (cur.at - prev.at) / 1000;
  if (dt < 0.5) return null;
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (cur.lat - prev.lat) * rad;
  const dLng = (cur.lng - prev.lng) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(prev.lat * rad) * Math.cos(cur.lat * rad) * Math.sin(dLng / 2) ** 2;
  const metres = 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  return (metres / dt) * 3.6;
}

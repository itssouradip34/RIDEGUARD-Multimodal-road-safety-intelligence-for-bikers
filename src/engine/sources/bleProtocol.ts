import type { GpsFix, SensorFrame } from './sourceTypes';

/**
 * BLE link protocol between the sensor bridge (ESP32 firmware in `bluetooth/`)
 * and the phone dashboard. The bridge sends one `SensorFrame` JSON object per
 * line, split into BLE notifications. The phone joins the chunks and parses
 * each line with the same `parseFrame` used by Live and Replay mode.
 */

/** Nordic UART Service UUIDs. The firmware advertises the same values. */
export const BLE_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
/** Phone -> module (write). Not used yet; reserved for commands. */
export const BLE_RX_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
/** Module -> phone (notify). Carries the frame chunks. */
export const BLE_TX_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

/** A single line longer than this is treated as garbage and dropped. */
export const MAX_LINE_CHARS = 32768;

/**
 * Joins notification chunks into complete lines. Chunks can split a line, or a
 * UTF-8 character, at any byte. Newline (`\n`) marks the end of a frame.
 */
export class LineAssembler {
  private buf = '';

  reset(): void {
    this.buf = '';
  }

  push(chunk: string): string[] {
    this.buf += chunk;
    const lines: string[] = [];
    let end = this.buf.indexOf('\n');
    while (end >= 0) {
      const line = this.buf.slice(0, end).trim();
      this.buf = this.buf.slice(end + 1);
      if (line.length > 0) {
        if (line.length <= MAX_LINE_CHARS) lines.push(line);
      }
      end = this.buf.indexOf('\n');
    }
    // An unterminated run this long cannot be a valid frame. Drop it.
    if (this.buf.length > MAX_LINE_CHARS) this.buf = '';
    return lines;
  }
}

/**
 * The bridge has no GPS. The phone supplies speed and position.
 * A frame keeps its own riderSpeed when it is above zero.
 */
export function applyPhoneGps(frame: SensorFrame, fix: GpsFix | null): SensorFrame {
  if (!fix) return frame;
  const speed = frame.environment.riderSpeed > 0 ? frame.environment.riderSpeed : fix.speedKmh ?? 0;
  return {
    ...frame,
    environment: { ...frame.environment, riderSpeed: speed },
    position: [fix.lat, fix.lng],
    gps: fix,
  };
}

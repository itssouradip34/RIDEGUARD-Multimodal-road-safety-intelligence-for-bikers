import { applyPhoneGps, BLE_SERVICE_UUID, BLE_TX_UUID, LineAssembler } from './bleProtocol';
import { STALE_AFTER_MS } from './liveSource';
import { parseFrame } from './sourceTypes';
import type { GpsFix, SensorFrame, SensorSource, SourceHandlers, SourceStatus } from './sourceTypes';

const RECONNECT_MS = 2000;
const GPS_STALE_MS = 5000;

/* Minimal Web Bluetooth shapes. TypeScript's DOM library does not include them yet. */
interface BleCharacteristicLike {
  value?: DataView | null;
  startNotifications(): Promise<unknown>;
  stopNotifications?(): Promise<unknown>;
  addEventListener(type: 'characteristicvaluechanged', listener: (event: Event) => void): void;
  removeEventListener(type: 'characteristicvaluechanged', listener: (event: Event) => void): void;
}

interface BleServiceLike {
  getCharacteristic(uuid: string): Promise<BleCharacteristicLike>;
}

interface BleServerLike {
  connected: boolean;
  connect(): Promise<BleServerLike>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<BleServiceLike>;
}

interface BleDeviceLike {
  name?: string;
  gatt?: BleServerLike;
  addEventListener(type: 'gattserverdisconnected', listener: () => void): void;
  removeEventListener(type: 'gattserverdisconnected', listener: () => void): void;
}

interface BluetoothLike {
  requestDevice(options: { filters: Array<{ services: string[] }>; optionalServices?: string[] }): Promise<BleDeviceLike>;
}

function describeError(err: unknown): string {
  const message = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : String(err);
  if (/cancel|not found|chooser/i.test(message)) return 'No Bluetooth device was selected';
  return message || 'Bluetooth connection failed';
}

/**
 * Receives SensorFrame JSON lines from the RIDERGUARD Bluetooth bridge
 * (ESP32 firmware in `bluetooth/`) through Web Bluetooth and pushes them into
 * the same pipeline as Live mode. Needs Chrome or Edge on HTTPS and a tap on
 * the connect button. Geolocation is added from the phone because the bridge
 * has no GPS.
 */
export class BluetoothSource implements SensorSource {
  readonly mode = 'bluetooth' as const;
  private handlers: SourceHandlers | null = null;
  private device: BleDeviceLike | null = null;
  private deviceName = 'RIDERGUARD';
  private tx: BleCharacteristicLike | null = null;
  private assembler = new LineAssembler();
  private decoder = new TextDecoder();
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private lastFrameAt = 0;
  private lastBadAt = 0;
  private status: SourceStatus = 'idle';
  private message: string | undefined;
  private wanted = false;
  private geoWatchId: number | null = null;
  private fix: GpsFix | null = null;
  private fixAt = 0;

  start(handlers: SourceHandlers): void {
    this.stop();
    this.wanted = true;
    this.handlers = handlers;
    this.status = 'idle';
    this.message = undefined;
    this.assembler.reset();
    this.decoder = new TextDecoder();
    this.setStatus(handlers, 'connecting', 'Choose RIDERGUARD in the Bluetooth list');
    this.watchdog = setInterval(() => {
      if (this.status === 'connected' && this.lastFrameAt > 0 && Date.now() - this.lastFrameAt > STALE_AFTER_MS) {
        this.setStatus(handlers, 'stale', `No sensor frame from ${this.deviceName} for more than 1.5 s`);
      }
    }, 500);
    this.connect(handlers);
  }

  stop(): void {
    this.wanted = false;
    if (this.watchdog !== null) clearInterval(this.watchdog);
    if (this.retry !== null) clearTimeout(this.retry);
    this.watchdog = null;
    this.retry = null;
    this.detachTx();
    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.onDisconnected);
      try {
        this.device.gatt?.disconnect();
      } catch {
        /* already gone */
      }
    }
    this.stopGeolocation();
    this.device = null;
    this.handlers = null;
    this.lastFrameAt = 0;
    this.status = 'idle';
    this.message = undefined;
  }

  private setStatus(h: SourceHandlers, status: SourceStatus, message?: string): void {
    if (status === this.status && message === this.message) return;
    this.status = status;
    this.message = message;
    h.onStatus(status, message);
  }

  private async connect(h: SourceHandlers): Promise<void> {
    const bluetooth = (navigator as unknown as { bluetooth?: BluetoothLike }).bluetooth;
    if (!bluetooth) {
      this.setStatus(
        h,
        'error',
        'This browser has no Web Bluetooth. Use Chrome on Android or desktop, and open the page on HTTPS.',
      );
      return;
    }
    try {
      const device = await bluetooth.requestDevice({
        filters: [{ services: [BLE_SERVICE_UUID] }],
        optionalServices: [BLE_SERVICE_UUID],
      });
      if (!this.wanted) return;
      this.device = device;
      this.deviceName = device.name || 'RIDERGUARD';
      device.addEventListener('gattserverdisconnected', this.onDisconnected);
      await this.openGatt(h);
    } catch (err) {
      if (!this.wanted) return;
      this.setStatus(h, 'error', describeError(err));
    }
  }

  private async openGatt(h: SourceHandlers): Promise<void> {
    const device = this.device;
    if (!device?.gatt) {
      this.setStatus(h, 'error', 'The device has no GATT server');
      return;
    }
    this.setStatus(h, 'connecting', `Connecting to ${this.deviceName}`);
    try {
      const server = await device.gatt.connect();
      if (!this.wanted) return;
      const service = await server.getPrimaryService(BLE_SERVICE_UUID);
      if (!this.wanted) return;
      const tx = await service.getCharacteristic(BLE_TX_UUID);
      await tx.startNotifications();
      if (!this.wanted) return;
      this.tx = tx;
      tx.addEventListener('characteristicvaluechanged', this.onValue);
      this.lastFrameAt = 0;
      this.startGeolocation();
      this.setStatus(h, 'connected', `Connected to ${this.deviceName}, waiting for sensor frames`);
    } catch (err) {
      if (!this.wanted) return;
      this.setStatus(h, 'error', `Could not connect to ${this.deviceName}: ${describeError(err)}`);
    }
  }

  private scheduleReconnect(h: SourceHandlers): void {
    if (!this.wanted || this.retry !== null) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      if (!this.wanted) return;
      this.openGatt(h).then(() => {
        if (this.wanted && this.status === 'error') this.scheduleReconnect(h);
      });
    }, RECONNECT_MS);
  }

  private onDisconnected = (): void => {
    if (!this.wanted) return;
    this.detachTx();
    this.stopGeolocation();
    const h = this.handlers;
    if (!h) return;
    this.setStatus(h, 'error', `Disconnected from ${this.deviceName}, retrying`);
    this.scheduleReconnect(h);
  };

  private detachTx(): void {
    if (this.tx) {
      this.tx.removeEventListener('characteristicvaluechanged', this.onValue);
      this.tx.stopNotifications?.().catch(() => undefined);
      this.tx = null;
    }
  }

  private onValue = (event: Event): void => {
    const h = this.handlers;
    if (!h) return;
    const target = event.target as unknown as BleCharacteristicLike;
    const value = target?.value;
    if (!value) return;
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    let text: string;
    try {
      text = this.decoder.decode(bytes, { stream: true });
    } catch {
      return;
    }
    for (const line of this.assembler.push(text)) this.handleLine(h, line);
  };

  private handleLine(h: SourceHandlers, line: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      this.reportBad(h, 'message is not valid JSON');
      return;
    }
    const result = parseFrame(parsed);
    if (!result.ok) {
      this.reportBad(h, result.error);
      return;
    }
    const frame: SensorFrame = { ...result.frame, epochMs: result.frame.epochMs ?? Date.now() };
    this.lastFrameAt = Date.now();
    this.setStatus(h, 'connected', `Receiving frames from ${this.deviceName}`);
    h.onFrame(applyPhoneGps(frame, this.currentFix()));
  }

  private reportBad(h: SourceHandlers, message: string): void {
    const now = Date.now();
    if (now - this.lastBadAt < 2000) return;
    this.lastBadAt = now;
    this.setStatus(h, 'error', `Dropped a bad frame: ${message}`);
  }

  private currentFix(): GpsFix | null {
    return this.fix && Date.now() - this.fixAt < GPS_STALE_MS ? this.fix : null;
  }

  private startGeolocation(): void {
    if (this.geoWatchId !== null) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    try {
      this.geoWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          const c = pos.coords;
          this.fix = {
            lat: c.latitude,
            lng: c.longitude,
            speedKmh: c.speed !== null && Number.isFinite(c.speed) ? c.speed * 3.6 : null,
            accuracyM: c.accuracy,
            headingDeg: c.heading !== null && Number.isFinite(c.heading) ? c.heading : null,
          };
          this.fixAt = Date.now();
        },
        () => undefined,
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 },
      );
    } catch {
      this.geoWatchId = null;
    }
  }

  private stopGeolocation(): void {
    if (this.geoWatchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.geoWatchId);
    }
    this.geoWatchId = null;
    this.fix = null;
    this.fixAt = 0;
  }
}

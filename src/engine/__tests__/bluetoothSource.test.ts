import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLE_SERVICE_UUID, BLE_TX_UUID, LineAssembler, applyPhoneGps } from '../sources/bleProtocol';
import { BluetoothSource } from '../sources/bluetoothSource';
import { emptyFrame } from '../sources/sourceTypes';
import type { SensorFrame, SourceStatus } from '../sources/sourceTypes';

type ValueListener = (event: unknown) => void;

function frameLine(overrides: Partial<SensorFrame> = {}): string {
  const frame: SensorFrame = {
    ...emptyFrame(),
    time: 1.5,
    environment: { riderSpeed: 0, fog: 0, ambientLight: 120, headPose: 'road', rain: 0 },
    phase: 'Bluetooth sensor bridge',
    ...overrides,
  };
  return JSON.stringify(frame);
}

function bytes(text: string): DataView {
  const data = new TextEncoder().encode(text);
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

describe('LineAssembler', () => {
  it('joins chunks split at any point and returns whole lines', () => {
    const a = new LineAssembler();
    expect(a.push('{"time":1')).toEqual([]);
    expect(a.push(',"x":2}\n{"time"')).toEqual(['{"time":1,"x":2}']);
    expect(a.push(':3}\r\n\n')).toEqual(['{"time":3}']);
  });

  it('drops an unterminated run that is too long', () => {
    const a = new LineAssembler();
    a.push('x'.repeat(40000));
    expect(a.push('\n{"ok":true}\n')).toEqual(['{"ok":true}']);
  });
});

describe('applyPhoneGps', () => {
  const fix = { lat: 22.5, lng: 88.3, speedKmh: 30, accuracyM: 5, headingDeg: null };

  it('fills speed and position from the phone when the frame has none', () => {
    const out = applyPhoneGps(emptyFrame(), fix);
    expect(out.environment.riderSpeed).toBe(30);
    expect(out.position).toEqual([22.5, 88.3]);
    expect(out.gps).toEqual(fix);
  });

  it('keeps the speed sent by the bridge, and returns the frame unchanged without a fix', () => {
    const frame = { ...emptyFrame(), environment: { ...emptyFrame().environment, riderSpeed: 42 } };
    expect(applyPhoneGps(frame, fix).environment.riderSpeed).toBe(42);
    expect(applyPhoneGps(frame, null)).toBe(frame);
  });
});

describe('BluetoothSource with a faked Web Bluetooth device', () => {
  let emit: ((data: DataView) => void) | null;
  let notified: string | null;
  let gattConnected: boolean;
  let characteristic: {
    value: DataView | null;
    startNotifications: () => Promise<unknown>;
    stopNotifications: () => Promise<unknown>;
    addEventListener: (type: string, fn: ValueListener) => void;
    removeEventListener: (type: string, fn: ValueListener) => void;
  };
  let clearWatch: ReturnType<typeof vi.fn>;
  let onFix: ((pos: unknown) => void) | null;

  const flush = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] });
    notified = null;
    emit = null;
    gattConnected = false;
    onFix = null;
    clearWatch = vi.fn();
    const requested: string[] = [];
    characteristic = {
      value: null,
      startNotifications: async () => undefined,
      stopNotifications: async () => undefined,
      addEventListener: (type, fn) => {
        requested.push(type);
        emit = (data) => {
          characteristic.value = data;
          fn({ target: characteristic });
        };
      },
      removeEventListener: () => {
        emit = null;
      },
    };
    const device = {
      name: 'RIDERGUARD',
      gatt: {
        get connected() {
          return gattConnected;
        },
        connect: async () => {
          gattConnected = true;
          return device.gatt;
        },
        disconnect: () => {
          gattConnected = false;
        },
        getPrimaryService: async (uuid: string) => {
          expect(uuid).toBe(BLE_SERVICE_UUID);
          return {
            getCharacteristic: async (id: string) => {
              expect(id).toBe(BLE_TX_UUID);
              return characteristic;
            },
          };
        },
      },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    vi.stubGlobal('navigator', {
      bluetooth: {
        requestDevice: async () => {
          notified = 'requested';
          return device;
        },
      },
      geolocation: {
        watchPosition: (ok: (pos: unknown) => void) => {
          onFix = ok;
          return 3;
        },
        clearWatch,
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('connects, joins chunks, adds phone GPS and delivers frames', async () => {
    const frames: SensorFrame[] = [];
    const statuses: SourceStatus[] = [];
    const source = new BluetoothSource();
    source.start({ onFrame: (f) => frames.push(f), onStatus: (s) => statuses.push(s) });
    await flush();

    expect(notified).toBe('requested');
    expect(statuses).toContain('connected');
    expect(emit).not.toBeNull();

    onFix?.({
      coords: { latitude: 22.5726, longitude: 88.3639, accuracy: 6, speed: 8.3333, heading: null },
    });

    const line = frameLine();
    emit?.(bytes(line.slice(0, 25)));
    emit?.(bytes(line.slice(25) + '\n' + line + '\n'));
    expect(frames).toHaveLength(2);
    expect(frames[0].environment.ambientLight).toBe(120);
    expect(frames[0].environment.riderSpeed).toBeCloseTo(30, 0);
    expect(frames[0].position).toEqual([22.5726, 88.3639]);
    expect(frames[0].epochMs).toBeTypeOf('number');
    expect(frames[0].phase).toBe('Bluetooth sensor bridge');

    source.stop();
    expect(clearWatch).toHaveBeenCalledWith(3);
    expect(gattConnected).toBe(false);
  });

  it('drops bad lines, reports a bad frame, then goes stale with no new frame', async () => {
    const frames: SensorFrame[] = [];
    const events: Array<{ status: SourceStatus; message?: string }> = [];
    const source = new BluetoothSource();
    source.start({ onFrame: (f) => frames.push(f), onStatus: (status, message) => events.push({ status, message }) });
    await flush();

    emit?.(bytes('not json\n'));
    expect(frames).toHaveLength(0);
    expect(events.some((e) => e.status === 'error' && /bad frame/.test(e.message ?? ''))).toBe(true);

    emit?.(bytes(JSON.stringify({ time: 1 }) + '\n'));
    expect(frames).toHaveLength(0);

    emit?.(bytes(frameLine({ time: 2 }) + '\n'));
    expect(frames).toHaveLength(1);

    vi.advanceTimersByTime(2000);
    expect(events[events.length - 1].status).toBe('stale');
    source.stop();
  });

  it('reports a clear error when the browser has no Bluetooth', async () => {
    vi.stubGlobal('navigator', {});
    const statuses: Array<{ status: SourceStatus; message?: string }> = [];
    const source = new BluetoothSource();
    source.start({ onFrame: () => undefined, onStatus: (status, message) => statuses.push({ status, message }) });
    await flush();
    expect(statuses[statuses.length - 1].status).toBe('error');
    expect(statuses[statuses.length - 1].message).toContain('Web Bluetooth');
    source.stop();
  });
});

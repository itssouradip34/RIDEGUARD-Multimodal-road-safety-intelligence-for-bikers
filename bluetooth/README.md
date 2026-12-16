# RIDERGUARD Bluetooth sensor bridge

This folder holds the ESP32 firmware for the Bluetooth bridge. The bridge collects
sensor data, builds one `SensorFrame` JSON object, and sends it to the phone
dashboard. The phone runs the normal risk engine and shows the alerts.

> **Status:** reference firmware. It was not flashed or tested on hardware. The
> board and sensor parts are not bought yet. In bench mode (`RG_BENCH_DEMO=1`)
> the bridge sends scripted data, so you can test the link and the phone UI
> without any sensor.

## Files

| File | Purpose |
| --- | --- |
| `platformio.ini` | PlatformIO project for an ESP32 dev board. Includes ArduinoJson. |
| `src/config.h` | BLE UUIDs, device name, frame rate, chunk size, placeholder pins. |
| `src/sensors.h`, `src/sensors.cpp` | Input store, serial JSON line parser, bench demo. |
| `src/main.cpp` | BLE server (Nordic UART Service), builds and sends frames. |

Phone side: `src/engine/sources/bleProtocol.ts` and
`src/engine/sources/bluetoothSource.ts`. A test is in
`src/engine/__tests__/bluetoothSource.test.ts`.

## How the link works

- Device name: `RIDERGUARD`.
- Service UUID: `6e400001-b5a3-f393-e0a9-e50e24dcca9e` (Nordic UART Service).
- Notify characteristic (bridge to phone): `6e400003-b5a3-f393-e0a9-e50e24dcca9e`.
- Write characteristic (phone to bridge): `6e400002-b5a3-f393-e0a9-e50e24dcca9e` (reserved, unused).
- The bridge sends one JSON line per frame, about 5 times per second. The line ends with `\n`.
- A line is split into 64-byte notification chunks. The phone joins the chunks
  until `\n`, then checks the frame with the same `parseFrame()` as Live and
  Replay mode.
- The bridge has no GPS. The phone adds its own GPS speed and position, and
  keeps the bridge speed if the bridge ever sends one.

## Sensor inputs

The bridge accepts one JSON object per line on the USB serial port (115200 baud).
A sensor host (a Raspberry Pi or a PC gateway) or a sensor driver sends these lines:

Light sensor:

```json
{"lightLux": 120.5}
```

Helmet head pose (firmware keeps `lookAwayS` while the pose is not `road`):

```json
{"headPose": "left_mirror"}
```

Radar host. Each list replaces the previous radar targets. `radialSpeedMs` is
positive when the object closes on the rider. The firmware builds the `Detection`
objects (module 2, source `radar`). Severity and probability are prototype values.

```json
{"radar":[{"rangeM": 12.0, "radialSpeedMs": 8.4, "azimuthDeg": -10, "snr": 20}]}
```

Camera or vision host. Sends a full `Detection` (same fields as
`src/engine/types.ts`). The phone checks every field again.

```json
{"detection":{"id":"cam-1","kind":"vehicle","label":"car","detail":"Front camera","bearing":5,"distance":18,"closing":2,"ttc":9,"module":1,"severity":0.5,"probability":0.4,"confidence":0.6,"sources":["camera"]}}
```

The firmware does not yet read the helmet IMU or the light sensor over I2C.
The pins in `config.h` are reserved for those drivers. Add the driver for the
chosen chip (BNO055 or BNO08x, VEML7700 or TSL2591) and call the same values.
The radar model is also not fixed. A radar host must parse its output and send
the `radar` line above.

The bridge does not measure fog or rain. Both are fixed at 0, as in Phone mode.

## Build and flash

Install PlatformIO, then from the repository root:

```powershell
cd bluetooth
pio run -t upload
pio device monitor
```

To test with real input lines instead of the bench demo, set `-DRG_BENCH_DEMO=0`
in `platformio.ini` and upload again.

## Use the dashboard on the phone

1. Start the HTTPS dev server: `npm run dev:phone` (port 5174).
2. Open `https://<laptop-ip>:5174` on the phone in Chrome (Android or desktop
   Chrome; iOS Safari has no Web Bluetooth).
3. Select **Bluetooth** mode and tap **Connect Bluetooth**.
4. Pick `RIDERGUARD` in the browser list.

If the page is stale or disconnected, the dashboard shows a red banner. The
firmware restarts advertising after a disconnect. The phone retries the GATT
connection every 2 s.

## Limits

- Web Bluetooth needs a secure page (HTTPS). A self-signed certificate may be
  refused by some browsers. Use a trusted local certificate or a tunnel if the
  Bluetooth button does nothing.
- The notification payload must stay below the negotiated ATT MTU minus 3.
  The firmware asks for MTU 247 and sends 64-byte chunks. If frames are dropped,
  set `BLE_CHUNK_BYTES` to 20 in `src/config.h`.
- Only Chrome-family browsers support Web Bluetooth. There is no iOS Safari path.
- All thresholds, severity values and timing constants are prototype values, not
  validated safety coefficients.

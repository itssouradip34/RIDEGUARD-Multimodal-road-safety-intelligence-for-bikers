# RIDERGUARD
### Multimodal Two-Wheeler and Pedestrian Safety Platform

RIDERGUARD is a safety dashboard for motorbikes and scooters. It reads several sensor signals at the same time, puts them into one risk model, and gives the rider one short warning at the right moment.

> **Prototype status.** This is a working front-end prototype. All sensors are simulated by a scripted data stream. There is no camera, radar or phone hardware attached, and there is no back-end service yet. All weights and speed values are prototype values. They are **not** validated safety coefficients.

---

## 1. Theme and Problem

Two-wheeler riders in Indian cities face three problems:

- **Blind spots.** A car or truck comes from behind, or sits in the left rear quarter. Mirrors do not cover it.
- **Late warnings.** A rider sees a pedestrian, a pothole or a curve late, when there is no time left to act.
- **No shared road memory.** The same pothole, waterlogged patch or bad curve injures many riders. Each rider learns it alone.

Target users:

- Riders on daily commutes in dense traffic.
- Riders at night and in fog or rain, when vision and confidence are low.
- Fleet and delivery riders who need a record of risk on a route.
- Road-safety teams who need confirmed hazard locations.

The problem is not a lack of alerts. The problem is too many alerts, at the wrong time, with no order. RIDERGUARD solves the ordering.

---

## 2. Solution Overview

Six modules share one engine:

| # | Module | What it watches |
|---|--------|-----------------|
| 1 | Helmet-mounted perception | Front and rear camera frames, rider speed, light level |
| 2 | Rear radar | Vehicles that close from behind, with time to collision |
| 3 | Curve advisor | Curve radius, lateral demand, a guide speed |
| 4 | Crowdsourced hazards | Potholes, speed breakers, water, construction, from riders |
| 5 | Pedestrian and heavy vehicle | Pedestrian crossing, unsafe overtake, lateral clearance |
| 6 | Emergency | Simulated crash detection with a cancel countdown, breakdown type, nearby mechanics, SOS, location sharing |

Key capabilities:

- **One risk score.** Every object gets one number from 0 to 100 and one of four levels.
- **Time to collision.** The system measures urgency in seconds, not in distance alone.
- **Hazard confidence.** A hazard is not "true" or "false". It has evidence and a confidence value.
- **Clean display.** One neutral dark theme. Colour shows risk level only.

---

## 3. How It Works

### System architecture

```
 sensors (simulated)          engine                      display
 ┌────────────────┐   ┌──────────────────────┐   ┌────────────────────┐
 │ camera frames  │   │ simulation.ts        │   │ RiderView          │
 │ rear radar     │──▶│  → detections        │──▶│ VisionPanel        │
 │ phone IMU/GPS  │   │  → risk.ts           │   │ RadarPanel         │
 │ rider network  │   │  → hazards.ts        │   │ CurvePanel         │
 └────────────────┘   └──────────────────────┘   │ HazardMap/Board    │
                                                 │ AlertList          │
                                                 │ EmergencyPanel     │
                                                 └────────────────────┘
```

The engine is pure TypeScript with no UI code. `simulate(t)` takes a time value and returns the full state: environment, detections, risks, curve and phase. The UI only draws this state. Any sensor source can replace the simulator later without a change to the display.

### Computer vision

Each camera frame becomes a detection with a label, a bearing, a distance, a confidence value and a sensor list. The vision path also gives:

- **Head-pose estimate** for a pedestrian, used to predict a crossing.
- **Lane-narrowing check** for barricades and construction.
- **Reflection pattern** for standing water.

Confidence falls when fog, rain or darkness is high. A night detection at 0.86 confidence drops to about 0.45 in fog.

### Radar simulation

The rear radar reports two values only: range and radial relative speed. The absolute speed of the vehicle behind is the rider speed plus the relative speed. Time to collision is `distance / relative speed`. A target with a relative speed of 0.1 m/s or less is not closing, so it gets no time to collision.

The model produces a fast car in the right rear lane and a truck that holds station on the left. Each track is defined by its closing speed, and the gap is the distance not yet closed, so range and closing speed always agree. The car reaches 12 m at 8.4 m/s, which is a 1.4 s time to collision.

### Phone IMU and GPS

- **IMU** gives a vertical disturbance signature. A large, short bump at one place, found by many riders, points to a pothole or a speed breaker.
- **GPS** gives the position, the route segment and the curve geometry. The IMU event gets a location only when the GPS sample is close in time.
- **Head pose** from the phone tells the system when the rider looks in a mirror or down, so a warning can wait for a safer second.

### Crash detection (Module 6)

Logic lives in `src/engine/crash.ts` and is covered by `src/engine/__tests__/crash.test.ts`. The IMU data is scripted, not measured. A crash is confirmed only when all of these hold:

- an impact of 4 g or more happened in the last 3 s,
- the bike is tilted 60° or more from upright,
- the speed is 5 km/h or less, and the last two hold for 0.5 s without a break.

Then a 20 s countdown starts. The rider can cancel it. If the countdown ends, the simulated alert goes to one emergency contact. A switch turns the automatic alert off. The scripted pothole and dropped-phone cases do not trigger it, and tests check this. All four thresholds and the countdown length are prototype values, not validated crash-detection coefficients. Use the **Simulate crash** button in the Emergency panel to run it.

### Head-pose gating

Logic lives in `src/engine/delivery.ts` and is covered by `src/engine/__tests__/delivery.test.ts`. The head pose is scripted in `simulation.ts`, not measured. Gating changes how an alert is delivered. It never changes the risk score or the level.

| Rider looks at | Alert level | Delivery |
| -------------- | ----------- | -------- |
| The road | any | Audio and visual |
| A mirror or down | L3 Critical | Haptic and audio at once, never delayed |
| A mirror or down | L2 Warning | Held up to 1 s, then haptic and audio |
| A mirror or down | L0 or L1 | Held up to 3 s, then audio only |

The hold times are prototype values, not validated. The Vision panel shows the current channel and the time left in a hold.

### Bluetooth sensor bridge

A phone can also read sensor data through Bluetooth. The ESP32 firmware in `bluetooth/` collects sensor inputs, builds the same `SensorFrame` JSON object, and sends it in chunks over a BLE notify characteristic (Nordic UART Service). The phone joins the chunks and sends each frame through `parseFrame()` and the normal risk pipeline. The phone adds its own GPS speed and position because the bridge has no GPS. Firmware, input line formats, wiring notes and limits are in `bluetooth/README.md`. The firmware is a reference and was not tested on hardware. The dashboard side is `src/engine/sources/bluetoothSource.ts`.

Web Bluetooth needs Chrome or Edge on an HTTPS page. Select **Bluetooth** mode and tap **Connect Bluetooth**, then pick `RIDERGUARD`. With `RG_BENCH_DEMO=1` the bridge sends scripted data, so the link and alerts can be tried without sensors.

### Front camera simulation

The Vision panel draws the simulated front camera with a pinhole model (`src/engine/camera.ts`, tests in `src/engine/__tests__/camera.test.ts`). Every object is placed from its distance and bearing, and sized from a typical real-world width and height for its class, so farther objects are smaller and sit nearer the horizon. Fog washes out distant objects, night dims them but keeps lamps lit, and the label shows a class name, range and detector-style confidence. Camera height and field of view are prototype values, not a calibrated camera.

The same maths runs backwards: `rangeFromBoxWidth`, `rangeFromGroundRow` and `bearingFromPixelX` turn a real detector box into a distance and bearing, so a real camera model can feed the same `Detection` objects later. Lead traffic ahead (a car, a bus, a two-wheeler) is scripted in `simulation.ts`, with the gap integrated from the closing speed. It stays informational and never raises an alert on its own.

### Risk engine

Every detection gets one score:

```
R = 100 × (w1·P + w2·S + w3·U + w4·V)

w1 = 0.35   P = probability that the conflict happens   (0..1)
w2 = 0.30   S = severity if it happens                  (0..1)
w3 = 0.25   U = urgency from time to collision          (0..1)
w4 = 0.10   V = visibility uncertainty                  (0..1)
```

Urgency rises as time to collision falls: `U = 1 / (1 + ttc / 2)`, capped at 1.

Levels:

| Score | Level | Name |
|-------|-------|------|
| 0–24 | L0 | Informational |
| 25–49 | L1 | Caution |
| 50–74 | L2 | Warning |
| 75–100 | L3 | Critical |

**Escalation rule.** A weighted sum alone cannot reach the critical band for a short-range conflict. If time to collision is 2 s or less, severity is at least 0.7 and probability is at least 0.4, the score is raised to at least 80 (L3). This is a prototype rule, not a validated one.

The list is sorted by score, so the highest risk is always first.

### Hazard verification

A hazard confidence value comes from evidence, not from report count alone. Each hazard type counts only the evidence it can produce (a waterlogged lane gives no IMU signature), and every table adds up to 100.

| Evidence (pothole, speed breaker, obstruction) | Weight |
| --- | --- |
| Independent second rider | 30 |
| IMU signature | 20 |
| GPS match | 20 |
| Camera check | 20 |
| Report younger than 30 min | 10 |

Waterlogging, construction and poor illumination replace the IMU weight with a larger rider and camera weight. Curves and accident stretches are persistent features, so they use GPS, rider and camera only and never expire. The weights are illustrative, not validated. The recency bonus comes from the report age, so it is never counted twice.

Status rules:

- 85 and above, with at least 3 reports: **High confidence**. Warn riders at 300 m.
- 55 to 84 (or 85 and above with fewer than 3 reports): **Under verification**. Warn and ask the next rider to confirm.
- Below 55: **Active**. Collect evidence. No distance warning.
- No report for 60 minutes (non-persistent hazards): **Needs review**.
- First rider reports a repair: **Repair pending**. The warning stays.
- Second independent rider reports the repair: **Resolved**.
- A new rider confirmation cancels a pending repair.

Hazard state feeds the alert queue. A resolved hazard leaves the queue, and the confidence shown on a pothole, construction or waterlogging alert is the hazard's live confidence.

This stops a single false report from sending every rider around one pothole.

---

## 4. Setup and Run

### Prerequisites

- Node.js 18 or newer, and npm.
- An internet connection for the map tiles (OpenStreetMap).

### Installation

```bash
git clone https://github.com/itssouradip34/RIDEGUARD-Multimodal-road-safety-intelligence-for-bikers.git
cd RIDEGUARD-Multimodal-road-safety-intelligence-for-bikers
npm install
```

### Frontend startup

```bash
npm run dev
```

Open `http://127.0.0.1:5173/`.

Production build:

```bash
npm run build
npm run preview
```

### Backend startup

There is no back-end service in this prototype. The sensor stream in `src/engine/simulation.ts` replaces it.

Next step for a full build:

1. A FastAPI service that runs the vision model on frames.
2. A radar driver that sends range and relative speed.
3. A phone app that sends IMU and GPS samples.

These services will post JSON that matches the types in `src/engine/types.ts`.

### Tests and checks

```
npm test          # unit tests (Vitest)
npm run typecheck # TypeScript
npm run build     # production build
```

The same checks run on every push through `.github/workflows/ci.yml`.

### Bluetooth bridge firmware

```powershell
cd bluetooth
pio run -t upload
pio device monitor
```

PlatformIO and an ESP32 dev board are needed. For the phone, start `npm run dev:phone` (HTTPS on port 5174) and open it in Chrome.

### Demo scenario execution

The demo runs by itself in a 120-second loop. Press **Pause** and **Play** in the header to control it.

| Time (s) | Phase | What to look at |
|----------|-------|-----------------|
| 0–18 | Cruise, rear radar watch | Module 2 panel, closing car from the right rear |
| 18–34 | School zone, pedestrian crossing | VisionPanel pedestrian box and time to collision |
| 34–52 | Night curve, low visibility | CurvePanel guide speed, falls in fog |
| 52–70 | Heavy vehicle overtake | Lateral clearance, blind-spot flag, radar truck |
| 70–90 | Hazard verification zone | HazardBoard: verify and repair a hazard |
| 90–120 | Open road, low load | Trend chart, risk returns to a low level |

---

## 5. Data

### Dataset names and sources

This prototype uses **no real dataset**. All detections, positions and hazard reports are synthetic and are written by hand in `src/engine/simulation.ts` and `src/engine/hazards.ts`.

For a later version, these datasets are planned:

| Purpose | Dataset | Source |
|---------|---------|--------|
| Object detection | COCO (person, bicycle, car, truck, bus) | cocodataset.org |
| Indian road scenes | IDD — India Driving Dataset | idd.insaan.iiit.ac.in |
| Rider helmets and two-wheelers | A two-wheeler and helmet dataset | to be selected |
| Road damage | RDD2022 — Road Damage Dataset | crowdfunding.cvlibs.net |

### Licences

- IDD is released for non-commercial research use.
- COCO images come from Flickr under Creative Commons licences; the annotations are CC BY 4.0.
- RDD2022 is released for research use.
- Check every licence before you ship a model trained on these sets.

### Model weights

No model weights are included. The camera panel draws detection boxes from the simulator, not from a model file. A later version will use a YOLO-family detector, exported to ONNX for on-phone inference.

### Sample data

- The demo route: 16 points around Bengaluru (12.97 N, 77.59 E).
- The demo hazards: 9 seeded entries with evidence, age and status.
- The demo radar targets: 2 scripted tracks.

### Privacy and data handling

- No personal data is collected in this prototype. No frames leave the browser.
- A real build must keep camera frames on the device. Send only detection counts and hazard positions.
- Hazard reports must drop rider identity. Keep a random per-device ID for "independent rider" checks, and rotate it.
- GPS tracks are sensitive. Store a coarse point (about 20 m) for a hazard, not a full ride trace.
- Emergency contacts and the crash alert need clear consent, and a visible off switch.

---

## 6. Results

**No measured results yet.** This prototype has no model, no hardware and no test set, so this section holds no numbers. It lists what was built and what must be measured.

### Detection performance

Not measured. The camera panel shows simulated detections only. Planned test: precision and recall per class on IDD, with a mAP at 0.5 threshold, split by day and night.

### TTC test results

The time-to-collision formula is covered by automated tests (`src/engine/__tests__/radar.test.ts`):

- 12 m gap, 8.4 m/s closing → 1.4 s.
- 26 m gap, 3.2 m/s closing → 8.1 s.
- 30 m gap, 8.33 m/s closing → 3.6 s.
- 1 m gap, 0.1 m/s closing → no conflict.

The simulated car track reaches exactly the 12 m / 8.4 m/s case. The model is a straight-line estimate and does not correct for a curve or for a change in the closing rate.

### Hazard detection performance

Not measured. Planned test: false-positive rate per 100 km, and time from first report to "High confidence", on a labelled set of confirmed hazards.

### Warning prioritisation tests

Covered by automated tests (`src/engine/__tests__/risk.test.ts`). The car and the child at the crossing reach L3 through the escalation rule, the curve and the truck stay at L1 to L2, and the alert list is always sorted by score, not by distance. These are scripted scenarios, not real-world validation.

### Failure cases and limitations

- **Simulated input.** All sensors are scripted. The app cannot show a real sensor fault.
- **Unvalidated weights.** `w1..w4` and the evidence weights are reasonable guesses. They need tuning against real rides.
- **Curve guide speed is a guide.** It comes from `v = sqrt(a_c · R)` with `a_c` at 3.0 m/s² dry and 2.1 m/s² on a wet road. Fog lowers visibility, not grip, so it does not change this limit. It ignores banking, load, tyre state and surface.
- **Straight-line TTC.** No curve correction. A target that turns can show the wrong time.
- **Night and fog.** Confidence falls, so the score falls too. A real danger in fog can look less urgent than a small danger in daylight.
- **No rider adaptation.** A new rider and an experienced rider get the same thresholds.
- **Map dependency.** The hazard map needs internet for tiles.
- **Phone load.** Not tested on real phones. Thermal and battery cost are unknown.

---

## 7. Demo and Pitch Links

- **120-second demo video:** [add link]
- **Pitch deck:** [add link]
- **Screenshots:** `preview-shot.png` in the repository root. It shows the full dashboard at 1440 × 1000.
- **Diagram:** `mermaid-diagram.png` shows the system flow.

---

## 8. Team and Licence

### Team members

- [Add name] — project lead, risk engine, curve advisor
- [Add name] — vision module, pedestrian and heavy vehicle
- [Add name] — hazard verification, map and data
- [Add name] — UI, demo and field testing

### Individual contributions

| Area | Files | Owner |
|------|-------|-------|
| Risk engine | `src/engine/risk.ts`, `src/engine/types.ts` | [add] |
| Radar and curve | `src/engine/radar.ts` | [add] |
| Simulation script | `src/engine/simulation.ts` | [add] |
| Hazard engine and seed data | `src/engine/hazards.ts` | [add] |
| Dashboard layout | `src/App.tsx`, `src/components/` | [add] |

### Third-party dependencies

| Package | Use | Licence |
|---------|-----|---------|
| React, React DOM | UI | MIT |
| Vite | build and dev server | MIT |
| TypeScript | types | Apache-2.0 |
| Tailwind CSS | styling | MIT |
| Leaflet, React Leaflet | hazard map | BSD-2-Clause |
| Recharts | trend chart | MIT |
| OpenStreetMap tiles | map data | ODbL |

### Project licence

MIT. See the `LICENSE` file.

---

**Disclaimer.** RIDERGUARD is a research prototype. It is not a safety device. Do not rely on it to decide when to brake or how fast to take a curve.

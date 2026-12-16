import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertList, RiskBreakdown } from './components/AlertList';
import { CurvePanel } from './components/CurvePanel';
import { EmergencyPanel } from './components/EmergencyPanel';
import { HazardBoard } from './components/HazardBoard';
import { HazardMap } from './components/HazardMap';
import { RadarPanel } from './components/RadarPanel';
import { PhonePanel } from './components/PhonePanel';
import { RecorderPanel } from './components/RecorderPanel';
import { RiderView } from './components/RiderView';
import { SourceBar } from './components/SourceBar';
import { TrendChart } from './components/TrendChart';
import { VisionPanel } from './components/VisionPanel';
import type { TrendPoint } from './components/TrendChart';
import { HAZARDS, ROUTE, statusOf } from './engine/hazards';
import type { Hazard } from './engine/hazards';
import { buildState } from './engine/pipeline';
import { RideRecorder } from './engine/recorder';
import { LEVEL_COLOR, LEVEL_NAME } from './engine/risk';
import { BluetoothSource } from './engine/sources/bluetoothSource';
import { LiveSource } from './engine/sources/liveSource';
import { PhoneSource, requestMotionPermission } from './engine/sources/phoneSource';
import { ReplaySource, parseJsonl } from './engine/sources/replaySource';
import { SimulatedSource } from './engine/sources/simulatedSource';
import { emptyFrame } from './engine/sources/sourceTypes';
import type { SensorFrame, SensorSource, SourceMode, SourceStatus } from './engine/sources/sourceTypes';

const TRAIL_SECONDS = 65;
const DEFAULT_LIVE_URL = 'ws://127.0.0.1:8765';
const SAMPLE_LOG_URL = `${import.meta.env.BASE_URL}replay/sample.jsonl`;

export default function App() {
  const [mode, setMode] = useState<SourceMode>('sim');
  const [running, setRunning] = useState(true);
  const [frame, setFrame] = useState<SensorFrame>(emptyFrame);
  const [status, setStatus] = useState<SourceStatus>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [liveUrl, setLiveUrl] = useState(DEFAULT_LIVE_URL);
  const [logFrames, setLogFrames] = useState<SensorFrame[] | null>(null);
  const [logName, setLogName] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hazards, setHazards] = useState<Hazard[]>(HAZARDS);
  const [trail, setTrail] = useState<Array<{ ts: number; risk: number; speed: number }>>([]);

  const hazardsRef = useRef(hazards);
  hazardsRef.current = hazards;
  const simRef = useRef<SimulatedSource | null>(null);
  const recorderRef = useRef(new RideRecorder());

  // Load the bundled sample log the first time replay mode is opened.
  useEffect(() => {
    if (mode !== 'replay' || logFrames) return;
    let cancelled = false;
    fetch(SAMPLE_LOG_URL)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((text) => {
        if (cancelled) return;
        const parsed = parseJsonl(text);
        setLogFrames(parsed.frames);
        setLogName('sample.jsonl');
        if (parsed.errors.length) setStatusMessage(`${parsed.errors.length} bad lines skipped, first: ${parsed.errors[0]}`);
      })
      .catch((e) => {
        if (!cancelled) {
          setStatus('error');
          setStatusMessage(`Could not load the sample log: ${String(e)}`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mode, logFrames]);

  // One source at a time. Changing mode, log or address builds a fresh source.
  useEffect(() => {
    let source: SensorSource;
    if (mode === 'sim') {
      const sim = new SimulatedSource(() => hazardsRef.current);
      simRef.current = sim;
      source = sim;
    } else if (mode === 'replay') {
      if (!logFrames) return;
      simRef.current = null;
      source = new ReplaySource(logFrames);
    } else if (mode === 'phone') {
      simRef.current = null;
      source = new PhoneSource();
    } else if (mode === 'bluetooth') {
      simRef.current = null;
      source = new BluetoothSource();
    } else {
      simRef.current = null;
      source = new LiveSource(liveUrl);
    }
    if (!running) {
      setStatus('idle');
      setStatusMessage(
        mode === 'phone'
          ? 'Press Start sensors to allow GPS and motion access'
          : mode === 'bluetooth'
            ? 'Press Connect Bluetooth to pair with the RIDERGUARD bridge'
            : 'Paused',
      );
      return;
    }
    source.start({
      onFrame: (f) => {
        setFrame(f);
        recorderRef.current.add(f);
      },
      onStatus: (s, m) => {
        setStatus(s);
        setStatusMessage(m ?? '');
      },
    });
    return () => source.stop();
  }, [mode, running, logFrames, liveUrl]);

  // In simulated mode a hazard edit must show at once, even while paused.
  useEffect(() => {
    if (mode === 'sim') simRef.current?.emitNow();
  }, [hazards, mode]);

  const changeMode = useCallback((next: SourceMode) => {
    setMode(next);
    setFrame(emptyFrame());
    setTrail([]);
    setSelectedId(null);
    // Phone sensors and Bluetooth wait for a tap: permission and pairing need a user action.
    setRunning(next !== 'phone' && next !== 'bluetooth');
  }, []);

  const toggleRunning = useCallback(() => {
    if (mode === 'bluetooth') {
      setRunning((r) => !r);
      return;
    }
    if (mode === 'phone' && !running) {
      requestMotionPermission().then((result) => {
        if (result === 'denied') {
          setStatus('error');
          setStatusMessage('Motion sensor permission was denied. Allow it in the browser settings, then try again.');
          return;
        }
        setRunning(true);
      });
      return;
    }
    setRunning((r) => !r);
  }, [mode, running]);

  const loadLog = useCallback((file: File) => {
    file.text().then((text) => {
      const parsed = parseJsonl(text);
      setLogFrames(parsed.frames);
      setLogName(file.name);
      setFrame(emptyFrame());
      setTrail([]);
      setStatusMessage(parsed.errors.length ? `${parsed.errors.length} bad lines skipped, first: ${parsed.errors[0]}` : '');
    });
  }, []);

  const sim = useMemo(() => buildState(frame), [frame]);
  const liveProblem =
    (mode === 'live' || mode === 'phone' || mode === 'bluetooth') && (status === 'stale' || status === 'error');

  // Rolling 60 s trail for the trend chart, one point every half second.
  useEffect(() => {
    const now = performance.now() / 1000;
    setTrail((prev) => {
      const last = prev[prev.length - 1];
      if (last && now - last.ts < 0.5) return prev;
      const next = [...prev, { ts: now, risk: Math.round(sim.topRisk?.score ?? 0), speed: Math.round(sim.environment.riderSpeed) }];
      return next.filter((p) => now - p.ts <= TRAIL_SECONDS);
    });
  }, [sim]);

  const history = useMemo<TrendPoint[]>(() => {
    const now = trail.length ? trail[trail.length - 1].ts : 0;
    return trail.map((p) => ({ t: Math.round((p.ts - now) * 10) / 10, risk: p.risk, speed: p.speed }));
  }, [trail]);

  const selected = sim.risks.find((r) => r.detection.id === selectedId) ?? sim.topRisk;
  const topLevel = sim.topRisk?.level ?? 0;

  const riderPosition: [number, number] = frame.position ?? ROUTE[0];

  const activeHazards = hazards.filter((h) => statusOf(h) !== 'resolved').length;

  return (
    <div className="min-h-screen bg-slate-950 pb-10">
      <header className="sticky top-0 z-50 border-b border-slate-800 bg-slate-950">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="grid h-8 w-8 place-items-center rounded border border-slate-700 bg-slate-900 text-[11px] font-bold tracking-wide text-slate-300">
              RG
            </div>
            <div>
              <h1 className="text-base font-semibold leading-none tracking-wide text-slate-100">RIDERGUARD</h1>
              <p className="mt-1 text-[10px] uppercase tracking-[0.12em] text-slate-500">
                Multimodal road safety intelligence
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <Stat label="Phase" value={sim.phase} />
            <Stat label="Speed" value={`${sim.environment.riderSpeed.toFixed(0)} km/h`} />
            <Stat label="Light" value={`${sim.environment.ambientLight.toFixed(0)} lux`} />
            <Stat label="Hazards live" value={`${activeHazards}`} />
            <span
              className="rounded border px-2.5 py-1.5 font-semibold tnum"
              style={{
                borderColor: `${LEVEL_COLOR[topLevel]}66`,
                color: LEVEL_COLOR[topLevel],
              }}
            >
              L{topLevel} · {LEVEL_NAME[topLevel]} · {sim.topRisk ? sim.topRisk.score.toFixed(0) : 0}
            </span>
          </div>
        </div>
      </header>

      <SourceBar
        mode={mode}
        onMode={changeMode}
        status={status}
        message={statusMessage}
        running={running}
        onToggle={toggleRunning}
        liveUrl={liveUrl}
        onLiveUrl={setLiveUrl}
        logName={logName}
        onLoadLog={loadLog}
      />
      {liveProblem && (
        <div className="mx-auto mt-3 max-w-[1400px] px-4">
          <div className="rounded border border-red-900 bg-red-950/40 px-4 py-2 text-[11px] text-red-300">
            Sensor feed {status === 'stale' ? 'is stale' : 'has a problem'}: {statusMessage}. The alerts below come from
            the last data received and must not be trusted.
          </div>
        </div>
      )}

      <main className="mx-auto mt-4 grid max-w-[1400px] grid-cols-1 gap-4 px-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <RiderView sim={sim} selected={selected ?? null} onSelect={setSelectedId} />
        </div>
        <div className="lg:col-span-3">
          <VisionPanel sim={sim} selected={selected ?? null} />
        </div>
        <div className="lg:col-span-4">
          <AlertList risks={sim.risks} selectedId={selected?.detection.id ?? null} onSelect={setSelectedId} />
        </div>

        <div className="lg:col-span-4">
          <RadarPanel sim={sim} />
        </div>
        <div className="lg:col-span-4">
          <CurvePanel sim={sim} />
        </div>
        <div className="lg:col-span-4">
          <RiskBreakdown risk={selected ?? null} />
        </div>

        <div className="lg:col-span-7">
          <HazardMap
            hazards={hazards}
            riderPosition={riderPosition}
            time={sim.time}
            follow={mode === 'phone' && frame.gps ? riderPosition : null}
          />
        </div>
        <div className="lg:col-span-5">
          <HazardBoard hazards={hazards} onHazards={setHazards} />
        </div>

        <div className="lg:col-span-7">
          <TrendChart history={history} />
        </div>
        <div className="lg:col-span-5">
          <EmergencyPanel riderSpeed={sim.environment.riderSpeed} onCrashStart={() => mode !== 'live' && setRunning(false)} />
        </div>

        {mode === 'phone' && (
          <div className="lg:col-span-6">
            <PhonePanel frame={frame} />
          </div>
        )}
        <div className={mode === 'phone' ? 'lg:col-span-6' : 'lg:col-span-12'}>
          <RecorderPanel recorder={recorderRef.current} />
        </div>

        <div className="lg:col-span-12">
          <div className="rounded-lg border border-slate-800 bg-slate-900 px-4 py-3 text-[10px] leading-relaxed text-slate-500">
            <strong className="text-slate-400">Input notice.</strong> In Simulated mode the sensors are replaced by a scripted
            stream. In Replay and Live mode the engine reads recorded or streamed frames and has no way to check them. Risk weights, evidence weights and curve guide speeds are
            prototype values, not validated safety coefficients. The map tiles need an internet connection.
          </div>
        </div>
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5">
      <div className="text-[9px] uppercase tracking-wider text-slate-600">{label}</div>
      <div className="max-w-[220px] truncate tnum text-slate-300">{value}</div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { AlertList, RiskBreakdown } from './components/AlertList';
import { CurvePanel } from './components/CurvePanel';
import { EmergencyPanel } from './components/EmergencyPanel';
import { HazardBoard } from './components/HazardBoard';
import { HazardMap } from './components/HazardMap';
import { RadarPanel } from './components/RadarPanel';
import { RiderView } from './components/RiderView';
import { TrendChart } from './components/TrendChart';
import { VisionPanel } from './components/VisionPanel';
import type { TrendPoint } from './components/TrendChart';
import { HAZARDS, ROUTE, statusOf } from './engine/hazards';
import type { Hazard } from './engine/hazards';
import { LEVEL_COLOR, LEVEL_NAME } from './engine/risk';
import { LOOP_SECONDS, simulate } from './engine/simulation';

const PLAYBACK_RATE = 1;

export default function App() {
  const [clock, setClock] = useState(6);
  const [running, setRunning] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hazards, setHazards] = useState<Hazard[]>(HAZARDS);

  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const delta = ((now - last) / 1000) * PLAYBACK_RATE;
      last = now;
      setClock((c) => c + delta);
    }, 200);
    return () => window.clearInterval(id);
  }, [running]);

  const sim = useMemo(() => simulate(clock, hazards), [clock, hazards]);

  const history = useMemo<TrendPoint[]>(() => {
    const points: TrendPoint[] = [];
    for (let back = 60; back >= 0; back -= 5) {
      const s = simulate(clock - back, hazards);
      points.push({
        t: -back,
        risk: Math.round(s.topRisk?.score ?? 0),
        speed: Math.round(s.environment.riderSpeed),
      });
    }
    return points;
  }, [clock, hazards]);

  const selected = sim.risks.find((r) => r.detection.id === selectedId) ?? sim.topRisk;
  const topLevel = sim.topRisk?.level ?? 0;

  const routeIndex = Math.min(
    ROUTE.length - 1,
    Math.floor(((sim.time % LOOP_SECONDS) / LOOP_SECONDS) * ROUTE.length),
  );
  const riderPosition = ROUTE[routeIndex];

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
            <button
              onClick={() => setRunning((r) => !r)}
              className="rounded border border-slate-700 px-3 py-1.5 text-slate-300 hover:border-slate-500"
            >
              {running ? 'Pause' : 'Play'}
            </button>
          </div>
        </div>
      </header>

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
          <HazardMap hazards={hazards} riderPosition={riderPosition} time={sim.time} />
        </div>
        <div className="lg:col-span-5">
          <HazardBoard hazards={hazards} onHazards={setHazards} />
        </div>

        <div className="lg:col-span-7">
          <TrendChart history={history} />
        </div>
        <div className="lg:col-span-5">
          <EmergencyPanel riderSpeed={sim.environment.riderSpeed} onCrashStart={() => setRunning(false)} />
        </div>

        <div className="lg:col-span-12">
          <div className="rounded-lg border border-slate-800 bg-slate-900 px-4 py-3 text-[10px] leading-relaxed text-slate-500">
            <strong className="text-slate-400">Simulation notice.</strong> Hardware is simulated: camera, radar and phone
            sensors are replaced by a scripted sensor stream. Risk weights, evidence weights and curve guide speeds are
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

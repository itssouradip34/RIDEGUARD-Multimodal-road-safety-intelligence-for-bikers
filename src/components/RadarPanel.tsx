import type { SimState } from '../engine/types';
import { Card, Pill } from './Card';

export function RadarPanel({ sim }: { sim: SimState }) {
  const rear = sim.detections.filter((d) => d.module === 2);
  const speedMs = sim.environment.riderSpeed / 3.6;

  return (
    <Card
      title="Rear Radar"
      subtitle="Range and radial relative velocity"
      action={<Pill color="#a78bfa">Module 2</Pill>}
    >
      <div className="relative mb-3 h-24 overflow-hidden rounded border border-slate-800 bg-slate-950">
        <div className="absolute left-0 right-0 top-1/2 h-px bg-slate-700/70" />
        <div className="absolute bottom-1 left-1/2 top-1 w-1 -translate-x-1/2 rounded bg-slate-700/50" />
        {rear.length === 0 ? (
          <p className="absolute inset-0 grid place-items-center text-[11px] text-slate-500">No closing vehicle in 90 m</p>
        ) : null}
        {rear.map((d) => {
          const laneOffset = d.label.includes('left') ? -1 : 1;
          const x = 50 - (d.distance / 90) * 44 * laneOffset * -1;
          const y = d.label.includes('left') ? '70%' : '30%';
          const danger = d.ttc !== null && d.ttc < 2.5;
          return (
            <div key={d.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: y }}>
              <div className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${danger ? 'bg-red-500/25 text-red-300' : 'bg-slate-800 text-slate-300'}`}>
                {d.distance.toFixed(0)} m
              </div>
            </div>
          );
        })}
        <span className="absolute bottom-1 left-2 text-[9px] text-slate-600">rider ▸ forward</span>
        <span className="absolute bottom-1 right-2 text-[9px] text-slate-600">rear</span>
      </div>

      {rear.length === 0 ? (
        <p className="text-[11px] text-slate-500">Radar keeps a 120° rear watch, even in fog.</p>
      ) : (
        <div className="space-y-2">
          {rear.map((d) => (
            <div key={d.id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300">{d.label}</span>
                <span className="font-mono text-slate-400">{d.detail}</span>
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-2 text-center">
                <Metric label="Range" value={`${d.distance.toFixed(0)} m`} />
                <Metric label="Δv" value={`${(d.closing * 3.6).toFixed(0)} km/h`} />
                <Metric
                  label="TTC"
                  value={d.ttc !== null ? `${Math.max(d.ttc, 0).toFixed(1)} s` : '—'}
                  danger={d.ttc !== null && d.ttc < 2.5}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/40 p-2 font-mono text-[10px] leading-relaxed text-slate-500">
        v_rel = v_rear − v_rider = {(rear[0]?.closing ?? 0).toFixed(1)} m/s
        <br />
        TTC = d / v_rel = {rear[0] && rear[0].ttc !== null ? `${rear[0].distance.toFixed(0)} / ${rear[0].closing.toFixed(1)} = ${rear[0].ttc.toFixed(1)} s` : 'no closing'}
        <br />
        rider speed used: {speedMs.toFixed(1)} m/s
      </div>
    </Card>
  );
}

function Metric({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="rounded-md bg-slate-900/80 py-1">
      <div className="text-[9px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`font-mono text-xs ${danger ? 'text-red-400' : 'text-slate-200'}`}>{value}</div>
    </div>
  );
}

import type { SimState } from '../engine/types';
import { Card, Pill } from './Card';

export function CurvePanel({ sim }: { sim: SimState }) {
  const curve = sim.curve;
  const speed = sim.environment.riderSpeed;
  const risky = curve ? speed > curve.recommendedSpeed : false;
  const poorVisibility = sim.environment.fog > 0.3 || sim.environment.ambientLight < 40;
  const wetRoad = sim.environment.rain > 0.3;

  return (
    <Card
      title="Curve Intelligence"
      subtitle="Road geometry, speed and visibility"
      action={<Pill color="#8b5cf6">Module 3</Pill>}
    >
      {curve ? (
        <>
          <div className="mb-3 rounded border border-slate-700 bg-slate-800/40 p-2.5">
            <div className="text-[10px] uppercase tracking-wide text-slate-400">Advance warning · {curve.distance.toFixed(0)} m</div>
            <p className="mt-1 text-xs leading-snug text-slate-200">
              Sharp {curve.direction} bend in {curve.distance.toFixed(0)} m.
              {poorVisibility ? ' Poor visibility.' : ''}
              {wetRoad ? ' Wet road.' : ''}{' '}
              {risky ? `Reduce to about ${curve.recommendedSpeed.toFixed(0)} km/h.` : 'Hold current speed.'}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Metric label="Radius" value={`${curve.radius} m`} />
            <Metric label="Rider speed" value={`${speed.toFixed(0)} km/h`} />
            <Metric label="Lateral demand" value={`${curve.lateralAccel.toFixed(1)} m/s²`} danger={risky} />
            <Metric label="Guide speed" value={`${curve.recommendedSpeed.toFixed(0)} km/h`} />
          </div>
          <div className="mt-3 font-mono text-[10px] leading-relaxed text-slate-500">
            a_c = v² / R = {(speed / 3.6).toFixed(1)}² / {curve.radius} = {curve.lateralAccel.toFixed(1)} m/s²
            <br />
            v_guide = √(a_c,max × R)
          </div>
        </>
      ) : (
        <>
          <p className="text-[11px] leading-snug text-slate-500">
            No curve within 200 m. The engine keeps road geometry, lighting and reported hazards ready for the next bend.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Metric label="Ambient light" value={`${sim.environment.ambientLight.toFixed(0)} lux`} />
            <Metric label="Fog index" value={`${(sim.environment.fog * 100).toFixed(0)} %`} />
          </div>
        </>
      )}
      <p className="mt-3 border-t border-slate-800 pt-2 text-[10px] leading-snug text-slate-500">
        Guide speed is a model output. Friction, banking and surface condition change the real limit.
      </p>
    </Card>
  );
}

function Metric({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="rounded border border-slate-800 bg-slate-950 px-2 py-1.5">
      <div className="text-[9px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`font-mono text-xs ${danger ? 'text-orange-400' : 'text-slate-200'}`}>{value}</div>
    </div>
  );
}

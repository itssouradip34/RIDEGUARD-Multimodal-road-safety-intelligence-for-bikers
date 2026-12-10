import { LEVEL_COLOR, LEVEL_NAME, WEIGHTS } from '../engine/risk';
import type { RiskItem } from '../engine/types';
import { Card, Pill } from './Card';

export function AlertList({
  risks,
  selectedId,
  onSelect,
}: {
  risks: RiskItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <Card
      title="Rider Alert Queue"
      subtitle={`${risks.length} active conflicts · sorted by risk score`}
      action={<Pill color="#ef4444">Safety engine output</Pill>}
      className="flex flex-col"
    >
      <div className="flex max-h-[420px] flex-col gap-2 overflow-y-auto pr-1">
        {risks.length === 0 ? (
          <p className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-500">
            No conflicts in sensor range. The engine keeps scanning.
          </p>
        ) : null}
        {risks.map((risk) => {
          const color = LEVEL_COLOR[risk.level];
          const active = risk.detection.id === selectedId;
          return (
            <button
              key={risk.detection.id}
              onClick={() => onSelect(risk.detection.id)}
              className={`rounded-xl border p-2.5 text-left transition ${
                active ? 'border-slate-600 bg-slate-800/70' : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className="rounded px-1.5 py-0.5 text-[9px] font-bold" style={{ backgroundColor: `${color}22`, color }}>
                    L{risk.level} {LEVEL_NAME[risk.level]}
                  </span>
                  <span className="text-[11px] text-slate-500">M{risk.detection.module}</span>
                </span>
                <span className="font-mono text-sm font-semibold" style={{ color }}>
                  {risk.score.toFixed(0)}
                </span>
              </div>
              <div className="mt-1 text-xs font-medium text-slate-200">{risk.warning}</div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
                <span>{risk.detection.label}</span>
                <span>·</span>
                <span>{risk.detection.sources.join(' + ')}</span>
                {risk.detection.ttc !== null ? (
                  <>
                    <span>·</span>
                    <span>TTC {risk.detection.ttc.toFixed(1)} s</span>
                  </>
                ) : null}
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-800">
                <div className="h-full rounded-full" style={{ width: `${risk.score}%`, backgroundColor: color }} />
              </div>
            </button>
          );
        })}
      </div>
      <p className="mt-3 border-t border-slate-800 pt-2 text-[10px] leading-snug text-slate-500">
        Highest score is announced first. Lower-level items stay in the queue.
      </p>
    </Card>
  );
}

export function RiskBreakdown({ risk }: { risk: RiskItem | null }) {
  const rows = risk
    ? [
        { key: 'P', label: 'Collision probability', value: risk.p, weight: WEIGHTS.probability },
        { key: 'S', label: 'Severity', value: risk.s, weight: WEIGHTS.severity },
        { key: 'U', label: 'Urgency (time to conflict)', value: risk.u, weight: WEIGHTS.urgency },
        { key: 'V', label: 'Visibility uncertainty', value: risk.v, weight: WEIGHTS.uncertainty },
      ]
    : [];

  return (
    <Card title="Risk Score Detail" subtitle="R = w₁P + w₂S + w₃U + w₄V">
      {risk ? (
        <>
          <div className="mb-3 flex items-end justify-between">
            <div>
              <div className="font-mono text-3xl font-semibold" style={{ color: LEVEL_COLOR[risk.level] }}>
                {risk.score.toFixed(0)}
                <span className="text-sm text-slate-500">/100</span>
              </div>
              <div className="text-[11px] text-slate-500">
                L{risk.level} · {LEVEL_NAME[risk.level]}
              </div>
            </div>
            <span className="rounded-lg border border-slate-800 px-2 py-1 font-mono text-[10px] text-slate-400">
              {risk.detection.sources.join(' / ')}
            </span>
          </div>
          <div className="space-y-2">
            {rows.map((row) => (
              <div key={row.key}>
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">
                    <span className="mr-1 font-mono text-slate-500">{row.key}</span>
                    {row.label}
                  </span>
                  <span className="font-mono text-slate-300">
                    {row.value.toFixed(2)} × {row.weight.toFixed(2)}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full rounded-full bg-cyan-400/80" style={{ width: `${row.value * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 border-t border-slate-800 pt-2 text-[10px] leading-snug text-slate-500">{risk.detection.detail}</p>
        </>
      ) : (
        <p className="text-xs text-slate-500">Select an alert to see the components.</p>
      )}
    </Card>
  );
}

import type { HeadPose, RiskItem, SimState } from '../engine/types';
import { LEVEL_COLOR, LEVEL_NAME } from '../engine/risk';
import { Card, Pill } from './Card';

const POSE_LABEL: Record<HeadPose, string> = {
  road: 'Eyes on road',
  left_mirror: 'Glancing left mirror',
  right_mirror: 'Glancing right mirror',
  down: 'Looking down',
};

export function RiderView({ sim, selected, onSelect }: { sim: SimState; selected: RiskItem | null; onSelect: (id: string) => void }) {
  const size = 360;
  const c = size / 2;
  const maxRange = 140;
  const project = (bearing: number, distance: number) => {
    const r = 34 + (Math.min(distance, maxRange) / maxRange) * 124;
    const rad = (bearing * Math.PI) / 180;
    return { x: c + r * Math.sin(rad), y: c - r * Math.cos(rad), r };
  };
  const env = sim.environment;

  return (
    <Card
      title="360° Situational Awareness"
      subtitle="Camera tracks fused with rear radar and phone sensors"
      action={<Pill color="#22d3ee">Module 1 · 2 · 5</Pill>}
    >
      <div className="flex flex-col gap-4 sm:flex-row">
        <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto w-[300px] shrink-0">
          <defs>
            <radialGradient id="floor" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#151a21" />
              <stop offset="100%" stopColor="#0a0c0f" />
            </radialGradient>
            <linearGradient id="camFov" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#9aa4b2" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#9aa4b2" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="radarFov" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6b7482" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#6b7482" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          <circle cx={c} cy={c} r={158} fill="url(#floor)" stroke="#1e293b" />
          <path d={`M ${c} ${c} L ${c - 128} ${c - 96} A 158 158 0 0 1 ${c + 128} ${c - 96} Z`} fill="url(#camFov)" transform={`rotate(0 ${c} ${c})`} />
          <path d={`M ${c} ${c} L ${c - 120} ${c + 108} A 158 158 0 0 0 ${c + 120} ${c + 108} Z`} fill="url(#radarFov)" />

          {[40, 72, 104, 136].map((r) => (
            <circle key={r} cx={c} cy={c} r={r} fill="none" stroke="#1e293b" strokeDasharray="3 5" />
          ))}
          {[25, 50, 100, 140].map((m, i) => (
            <text key={m} x={c + 3} y={c - [40, 72, 104, 136][i] + 10} fill="#475569" fontSize="8">
              {m} m
            </text>
          ))}
          <text x={c} y={16} textAnchor="middle" fill="#475569" fontSize="9" letterSpacing="1">
            APEX
          </text>

          {sim.risks.map((risk, index) => {
            const { x, y } = project(risk.detection.bearing, risk.detection.distance);
            const color = LEVEL_COLOR[risk.level];
            const isSelected = selected?.detection.id === risk.detection.id;
            return (
              <g key={risk.detection.id} onClick={() => onSelect(risk.detection.id)} className="cursor-pointer">
                {isSelected ? <circle cx={x} cy={y} r={15} fill="none" stroke={color} strokeWidth={1} opacity={0.7} /> : null}
                <circle cx={x} cy={y} r={6} fill={color} opacity={0.9} />
                <circle cx={x} cy={y} r={9} fill="none" stroke={color} strokeOpacity={0.45} />
                {risk.level >= 2 ? (
                  <text x={x} y={y - 13 - (index % 2) * 9} textAnchor="middle" fill={color} fontSize="8" fontWeight="700">
                    {risk.detection.label.split(',')[0]}
                  </text>
                ) : null}
              </g>
            );
          })}

          <circle cx={c} cy={c} r={13} fill="#8b94a3" opacity={0.15} />
          <circle cx={c} cy={c} r={7} fill="#dfe4ea" />
          <path d={`M ${c} ${c - 16} L ${c - 6} ${c - 4} L ${c + 6} ${c - 4} Z`} fill="#dfe4ea" />

          <text x={c + 16} y={c + 3} fill="#94a3b8" fontSize="8">
            {env.riderSpeed.toFixed(0)} km/h
          </text>
        </svg>

        <div className="flex w-full flex-col gap-2 text-xs">
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Head pose (simulated)</span>
              <span className={env.headPose === 'road' ? 'text-slate-200' : 'text-amber-400'}>{POSE_LABEL[env.headPose]}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full ${env.headPose === 'road' ? 'bg-slate-300' : 'bg-amber-500'}`}
                style={{ width: env.headPose === 'road' ? '100%' : '55%' }}
              />
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
              {env.headPose === 'road'
                ? 'Attention on the forward scene. Visual warnings can rely on the camera.'
                : `Gaze is off the road for ${sim.lookAwayS.toFixed(1)} s. ${sim.delivery.reason}`}
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-slate-400">
              <span>Blind-spot coverage</span>
              <span className="text-slate-500">rear ±65°</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { side: 'Left', clear: !sim.detections.some((d) => d.label.toLowerCase().includes('left')) },
                { side: 'Right', clear: !sim.detections.some((d) => d.label.toLowerCase().includes('right')) },
              ].map((bl) => (
                <div
                  key={bl.side}
                  className={`rounded border px-2 py-1 text-center text-[11px] ${
                    bl.clear ? 'border-slate-700 bg-slate-800/40 text-slate-300' : 'border-red-500/40 bg-red-500/10 text-red-300'
                  }`}
                >
                  {bl.side}
                  <div className="text-[9px] uppercase tracking-wide opacity-70">{bl.clear ? 'clear' : 'occupied'}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
            <div className="mb-1 flex items-center justify-between text-slate-400">
              <span>Top priority</span>
              <span style={{ color: selected ? LEVEL_COLOR[selected.level] : '#94a3b8' }}>
                {selected ? `L${selected.level} ${LEVEL_NAME[selected.level]}` : 'none'}
              </span>
            </div>
            <p className="text-[11px] leading-snug text-slate-300">{selected?.warning ?? 'No active conflict.'}</p>
          </div>
        </div>
      </div>
    </Card>
  );
}

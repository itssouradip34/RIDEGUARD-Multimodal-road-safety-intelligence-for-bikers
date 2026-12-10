import type { Detection, RiskItem, SimState } from '../engine/types';
import { LEVEL_COLOR } from '../engine/risk';
import { Card, Pill } from './Card';
import { DELIVERY_LABEL } from '../engine/delivery';

const FRONT_W = 320;
const FRONT_H = 180;

function boxFor(d: Detection, height: number) {
  const near = 1 - Math.min(d.distance, 90) / 90;
  const baseY = 74 + near * (height - 88);
  const w = 6 + near * 30;
  const h = d.kind === 'pothole' || d.kind === 'construction' || d.kind === 'waterlogging' ? w * 0.35 : w * (d.kind === 'pedestrian' ? 2.1 : 1.5);
  return { w, h, baseY };
}

export function VisionPanel({ sim, selected }: { sim: SimState; selected: RiskItem | null }) {
  const front = sim.detections.filter((d) => Math.abs(d.bearing) <= 90);
  const rear = sim.detections.filter((d) => Math.abs(d.bearing) > 90);
  const levelOf = (d: Detection) => sim.risks.find((r) => r.detection.id === d.id)?.level ?? 0;

  const pedestrian = sim.detections.find((d) => d.kind === 'pedestrian');
  const heavy = sim.detections.find((d) => d.kind === 'truck');
  const clearance = heavy?.detail.match(/clearance ([0-9.]+) m/)?.[1];

  return (
    <Card
      title="Camera View"
      subtitle="Simulated front and rear frames"
      action={<Pill>Module 1 · 5</Pill>}
      className="flex flex-col"
    >
      <div className="relative overflow-hidden rounded border border-slate-800 bg-[#0d1116]">
        <svg viewBox={`0 0 ${FRONT_W} ${FRONT_H}`} className="block w-full">
          <rect width={FRONT_W} height={FRONT_H} fill="#0d1116" />
          <rect y={0} width={FRONT_W} height={72} fill="#11161d" />
          <path d={`M 0 ${FRONT_H} L 120 72 L 200 72 L ${FRONT_W} ${FRONT_H} Z`} fill="#161b22" />
          <path d={`M 0 ${FRONT_H} L 120 72`} stroke="#2a3038" strokeWidth="1" />
          <path d={`M ${FRONT_W} ${FRONT_H} L 200 72`} stroke="#2a3038" strokeWidth="1" />
          <path d={`M 160 72 L 160 ${FRONT_H}`} stroke="#2a3038" strokeWidth="1" strokeDasharray="6 8" />
          <path d={`M 60 ${FRONT_H} L 138 72`} stroke="#242a32" strokeWidth="1" />
          <path d={`M 260 ${FRONT_H} L 182 72`} stroke="#242a32" strokeWidth="1" />

          {front.map((d) => {
            const { w, h, baseY } = boxFor(d, FRONT_H);
            const x = FRONT_W / 2 + (d.bearing / 50) * (FRONT_W / 2 - 20);
            const color = LEVEL_COLOR[levelOf(d)];
            return (
              <g key={d.id} opacity={d.kind === 'pothole' ? 0.75 : 1}>
                <rect
                  x={x - w / 2}
                  y={baseY - h}
                  width={w}
                  height={h}
                  fill="none"
                  stroke={color}
                  strokeWidth="1.2"
                  rx={1}
                />
                <text x={x - w / 2} y={baseY - h - 3} fill={color} fontSize="6">
                  {d.kind === 'pedestrian' ? 'ped' : d.kind === 'pothole' ? 'pothole' : 'veh'} {d.distance.toFixed(0)}m
                </text>
              </g>
            );
          })}

          <text x={8} y={14} fill="#6b7482" fontSize="7" letterSpacing="1">
            FRONT CAM · SIMULATED
          </text>
          <text x={FRONT_W - 8} y={14} fill="#8b94a3" fontSize="7" textAnchor="end">
            {sim.environment.ambientLight.toFixed(0)} lux · fog {(sim.environment.fog * 100).toFixed(0)}%
          </text>
          <circle cx={FRONT_W / 2} cy={96} r={2} fill="#5d6673" />
          <path d={`M ${FRONT_W / 2 - 7} 96 h 4 M ${FRONT_W / 2 + 3} 96 h 4 M ${FRONT_W / 2} 89 v 4 M ${FRONT_W / 2} 99 v 4`} stroke="#5d6673" strokeWidth="0.8" />
        </svg>

        <div className="border-t border-slate-800">
          <svg viewBox="0 0 320 64" className="block w-full">
            <rect width={320} height={64} fill="#11161d" />
            <path d="M 0 20 L 320 20" stroke="#232830" />
            <path d="M 160 20 L 160 64" stroke="#232830" strokeDasharray="4 5" />
            {rear.map((d) => {
              const x = 160 - Math.sign(d.bearing) * ((Math.abs(d.bearing) - 140) / 45) * 120;
              const w = 8 + (1 - Math.min(d.distance, 90) / 90) * 26;
              const color = LEVEL_COLOR[levelOf(d)];
              return (
                <g key={d.id}>
                  <rect x={x - w / 2} y={46 - w * 0.6} width={w} height={w * 0.6} rx={1} fill="none" stroke={color} strokeWidth="1.2" />
                  <text x={x} y={42 - w * 0.6} fill={color} fontSize="6" textAnchor="middle">
                    {d.distance.toFixed(0)}m
                  </text>
                </g>
              );
            })}
            {rear.length === 0 ? (
              <text x={160} y={44} fill="#4b5462" fontSize="7" textAnchor="middle">
                no target in rear frame
              </text>
            ) : null}
            <text x={8} y={60} fill="#4b5462" fontSize="6.5" letterSpacing="0.8">
              REAR CAM
            </text>
          </svg>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded border border-slate-800 bg-slate-950 px-2 py-1.5">
          <div className="text-[9px] uppercase tracking-wider text-slate-500">Warning channel</div>
          <div className="text-slate-200">{DELIVERY_LABEL[sim.delivery.mode]}
            {sim.delivery.holdLeftS !== null ? ` · ${sim.delivery.holdLeftS.toFixed(1)} s` : ''}</div>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950 px-2 py-1.5">
          <div className="text-[9px] uppercase tracking-wider text-slate-500">Crossing prediction</div>
          <div className="tnum text-slate-200">
            {pedestrian ? `${pedestrian.ttc?.toFixed(1)} s to conflict` : 'no pedestrian'}
          </div>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950 px-2 py-1.5">
          <div className="text-[9px] uppercase tracking-wider text-slate-500">Heavy vehicle</div>
          <div className="tnum text-slate-200">{heavy ? `${heavy.distance.toFixed(0)} m behind left` : 'none in 90 m'}</div>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950 px-2 py-1.5">
          <div className="text-[9px] uppercase tracking-wider text-slate-500">Lateral clearance</div>
          <div className={`tnum ${clearance && Number(clearance) < 1 ? 'text-orange-400' : 'text-slate-200'}`}>
            {clearance ? `${clearance} m` : 'not measured'}
          </div>
          {clearance && Number(clearance) < 1.2 ? (
            <div className="mt-0.5 text-[9px] uppercase tracking-wide text-orange-400">unsafe overtake</div>
          ) : null}
        </div>
      </div>

      <p className="mt-2 text-[10px] leading-snug text-slate-500">
        {selected ? `Tracking ${selected.detection.label}. ` : ''}
        Frames are drawn from the simulated sensor stream. Real frames would come from YOLO and ByteTrack.
      </p>
    </Card>
  );
}

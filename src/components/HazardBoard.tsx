import { useState } from 'react';
import {
  EVIDENCE_WEIGHTS,
  HAZARDS,
  KIND_META,
  effectiveConfidence,
  nextAction,
  statusColor,
  statusLabel,
  statusOf,
} from '../engine/hazards';
import type { EvidenceKey, Hazard } from '../engine/hazards';
import { Card, Pill } from './Card';

const EVIDENCE_LABEL: Record<EvidenceKey, string> = {
  imu: 'IMU',
  gps: 'GPS',
  independentRider: '2nd rider',
  camera: 'Camera',
  recent: 'Recent',
};

export function HazardBoard({ onHazards }: { onHazards: (hazards: Hazard[]) => void }) {
  const [hazards, setHazards] = useState<Hazard[]>(HAZARDS);

  const update = (next: Hazard[]) => {
    setHazards(next);
    onHazards(next);
  };

  const confirm = (id: string) => {
    update(
      hazards.map((h) =>
        h.id === id
          ? {
              ...h,
              reports: h.reports + 1,
              ageMinutes: 0,
              status: 'under_verification',
              evidence: { ...h.evidence, camera: true, independentRider: true, recent: true },
              note: 'New rider confirmation with a camera frame. Confidence recalculated.',
            }
          : h,
      ),
    );
  };

  const reportRepair = (id: string) => {
    update(
      hazards.map((h) =>
        h.id === id
          ? { ...h, status: 'resolved', note: 'Two riders report a level surface. Warning removed from the alert radius.' }
          : h,
      ),
    );
  };

  return (
    <Card
      title="Hazard Confidence and Verification"
      subtitle="Each report carries evidence and a live confidence score"
      action={<Pill color="#fb923c">Module 4</Pill>}
      className="flex flex-col"
    >
      <div className="flex max-h-[330px] flex-col gap-2 overflow-y-auto pr-1">
        {hazards.map((h) => {
          const status = statusOf(h);
          const confidence = effectiveConfidence(h);
          const meta = KIND_META[h.kind];
          return (
            <div key={h.id} className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <i className="inline-block h-2 w-2 rounded-full" style={{ background: meta.color }} />
                    <span className="text-xs font-medium text-slate-200">{meta.label}</span>
                    <span className="font-mono text-[9px] text-slate-600">{h.id}</span>
                  </div>
                  <div className="text-[10px] text-slate-500">{h.segment}</div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm" style={{ color: statusColor(status) }}>
                    {confidence}
                    <span className="text-[9px] text-slate-600">/100</span>
                  </div>
                  <div className="text-[9px]" style={{ color: statusColor(status) }}>
                    {statusLabel(status)}
                  </div>
                </div>
              </div>

              <div className="mt-1.5 flex flex-wrap gap-1">
                {(Object.keys(EVIDENCE_WEIGHTS) as EvidenceKey[]).map((key) => (
                  <span
                    key={key}
                    className={`rounded px-1 py-0.5 text-[9px] ${
                      h.evidence[key]
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-slate-800/60 text-slate-500 line-through'
                    }`}
                    title={`${EVIDENCE_LABEL[key]} +${EVIDENCE_WEIGHTS[key]}`}
                  >
                    {EVIDENCE_LABEL[key]} +{EVIDENCE_WEIGHTS[key]}
                  </span>
                ))}
              </div>

              <p className="mt-1.5 text-[10px] leading-snug text-slate-500">{h.note}</p>
              <p className="mt-1 text-[10px] leading-snug text-slate-400">
                <span className="text-slate-500">Next: </span>
                {nextAction(h)}
              </p>

              {status !== 'resolved' ? (
                <div className="mt-2 flex gap-1.5">
                  <button
                    onClick={() => confirm(h.id)}
                    className="rounded-md bg-cyan-500/15 px-2 py-1 text-[10px] text-cyan-300 hover:bg-cyan-500/25"
                  >
                    Simulate rider confirm
                  </button>
                  <button
                    onClick={() => reportRepair(h.id)}
                    className="rounded-md bg-slate-800 px-2 py-1 text-[10px] text-slate-400 hover:bg-slate-700"
                  >
                    Report repair
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <p className="mt-2 border-t border-slate-800 pt-2 text-[10px] leading-snug text-slate-500">
        Weights are illustrative, not validated. Old reports lose the recency weight and move to review.
      </p>
    </Card>
  );
}

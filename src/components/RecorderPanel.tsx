import { useEffect, useState } from 'react';
import type { RideRecorder } from '../engine/recorder';
import { Card, Pill } from './Card';

const LABELS: Array<{ id: string; text: string }> = [
  { id: 'pothole', text: 'Pothole' },
  { id: 'speed_breaker', text: 'Speed breaker' },
  { id: 'hard_brake', text: 'Hard brake' },
  { id: 'near_miss', text: 'Near miss' },
];

function stamp(): string {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

export function RecorderPanel({ recorder }: { recorder: RideRecorder }) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 500);
    return () => window.clearInterval(id);
  }, []);

  const download = () => {
    const blob = new Blob([recorder.toJsonl()], { type: 'application/x-ndjson' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ride-${stamp()}.jsonl`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const mb = recorder.approxBytes / 1e6;
  const recent = recorder.labels.slice(-5).reverse();

  return (
    <Card
      title="Ride Recorder"
      subtitle="Saves every frame, with raw motion data, to a .jsonl file"
      action={<Pill>{recorder.recording ? 'Recording' : 'Stopped'}</Pill>}
    >
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <button
          onClick={() => (recorder.recording ? recorder.stop() : recorder.start())}
          className={`rounded border px-3 py-1.5 ${
            recorder.recording ? 'border-red-800 text-red-300' : 'border-slate-700 text-slate-300 hover:border-slate-500'
          }`}
        >
          {recorder.recording ? 'Stop recording' : 'Start recording'}
        </button>
        <button
          onClick={download}
          disabled={recorder.count === 0}
          className="rounded border border-slate-700 px-3 py-1.5 text-slate-300 hover:border-slate-500 disabled:opacity-40"
        >
          Download .jsonl
        </button>
        <button
          onClick={() => recorder.clear()}
          disabled={recorder.count === 0 || recorder.recording}
          className="rounded border border-slate-700 px-3 py-1.5 text-slate-400 hover:border-slate-500 disabled:opacity-40"
        >
          Clear
        </button>
        <span className="tnum text-slate-400">
          {recorder.count} frames · {recorder.durationS.toFixed(0)} s · {mb.toFixed(1)} MB
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {LABELS.map((l) => (
          <button
            key={l.id}
            onClick={() => recorder.mark(l.id)}
            disabled={!recorder.recording}
            className="rounded border border-slate-700 px-2 py-2 text-[11px] text-slate-300 hover:border-slate-500 disabled:opacity-40"
          >
            {l.text}
          </button>
        ))}
      </div>

      {recent.length > 0 && (
        <p className="mt-2 text-[10px] text-slate-500">
          Last labels: {recent.map((r) => `${r.label} @ ${r.time.toFixed(0)} s`).join(' · ')}
        </p>
      )}
      <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
        Never press these buttons while riding. Label with a passenger, or when stopped. Recording stops by itself after
        about two hours. The file stays in this browser tab until you download it, so download before closing the page.
      </p>
    </Card>
  );
}

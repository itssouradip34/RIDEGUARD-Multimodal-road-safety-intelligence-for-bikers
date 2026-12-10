import { useState } from 'react';
import { Card, Pill } from './Card';

const CATEGORIES = ['Puncture', 'Engine failure', 'Battery failure', 'Fuel shortage', 'Accident', 'Overheating'];

const MECHANICS = [
  { name: 'Sri Balaji Auto Works', distance: 0.8, eta: 4, phone: '+91 •••• •• 4821', open: true },
  { name: 'Two-Wheel Point Service', distance: 1.6, eta: 7, phone: '+91 •••• •• 9043', open: true },
  { name: 'Highway Motor Care', distance: 3.4, eta: 12, phone: '+91 •••• •• 1176', open: false },
];

export function EmergencyPanel() {
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState('No assistance request active.');

  const select = (category: string) => {
    setProblem(category);
    setStatus(`${category} selected. Location captured and shared with 1 emergency contact.`);
  };

  return (
    <Card
      title="Emergency Assistance"
      subtitle="Breakdown categories, nearby support and location sharing"
      action={<Pill color="#f87171">Module 6</Pill>}
    >
      <div className="grid grid-cols-2 gap-1.5">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            onClick={() => select(c)}
            className={`rounded-lg border px-2 py-1.5 text-[11px] transition ${
              problem === c
                ? 'border-red-500/50 bg-red-500/15 text-red-200'
                : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="mt-3 space-y-1.5">
        {MECHANICS.map((m, i) => (
          <div key={m.name} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/50 px-2 py-1.5">
            <div>
              <div className="text-[11px] text-slate-200">
                {i === 0 ? <span className="mr-1 text-emerald-400">★</span> : null}
                {m.name}
              </div>
              <div className="text-[10px] text-slate-500">
                {m.distance} km · {m.eta} min · {m.open ? 'open' : 'closed'} · {m.phone}
              </div>
            </div>
            <button
              onClick={() => setStatus(`Call placed to ${m.name} (simulated). ETA ${m.eta} min.`)}
              className="rounded-md bg-slate-800 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-700"
            >
              Contact
            </button>
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          onClick={() => setStatus('SOS active (simulated). Live location sent to emergency contact and nearest patrol.')}
          className="rounded-lg bg-red-500/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
        >
          SOS
        </button>
        <button
          onClick={() => setStatus('Live location link copied (simulated). Expires in 30 minutes.')}
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-600"
        >
          Share location
        </button>
      </div>
      <p className="mt-2 text-[10px] leading-snug text-slate-500">{status}</p>
    </Card>
  );
}

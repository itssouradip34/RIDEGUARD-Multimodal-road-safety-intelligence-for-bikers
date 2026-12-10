import { useEffect, useState } from 'react';
import { CRASH_PARAMS, crashStateAt } from '../engine/crash';
import { Card, Pill } from './Card';

const CATEGORIES = ['Puncture', 'Engine failure', 'Battery failure', 'Fuel shortage', 'Accident', 'Overheating'];

const MECHANICS = [
  { name: 'Sri Balaji Auto Works', distance: 0.8, eta: 4, phone: '+91 •••• •• 4821', open: true },
  { name: 'Two-Wheel Point Service', distance: 1.6, eta: 7, phone: '+91 •••• •• 9043', open: true },
  { name: 'Highway Motor Care', distance: 3.4, eta: 12, phone: '+91 •••• •• 1176', open: false },
];

interface CrashRun {
  /** performance.now() value when the simulated impact happened. */
  startedAt: number;
  /** Rider speed at impact, km/h. */
  speed: number;
  /** Seconds after impact when the rider cancelled, or null. */
  cancelledAt: number | null;
}

interface EmergencyPanelProps {
  /** Current simulated rider speed in km/h, used as the pre-impact speed. */
  riderSpeed: number;
  /** Called when a simulated crash starts, so the host can pause the demo. */
  onCrashStart?: () => void;
}

export function EmergencyPanel({ riderSpeed, onCrashStart }: EmergencyPanelProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState('No assistance request active.');
  const [autoAlert, setAutoAlert] = useState(true);
  const [crash, setCrash] = useState<CrashRun | null>(null);
  const [now, setNow] = useState(0);

  const crashState = crash
    ? crashStateAt({
        elapsed: (now - crash.startedAt) / 1000,
        preSpeedKmh: crash.speed,
        cancelledAt: crash.cancelledAt,
        autoAlert,
      })
    : null;
  const crashActive = crash !== null && !crashState?.terminal;

  useEffect(() => {
    if (!crashActive) return;
    const id = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(id);
  }, [crashActive]);

  const startCrash = () => {
    const t = performance.now();
    setNow(t);
    setCrash({ startedAt: t, speed: Math.max(riderSpeed, 10), cancelledAt: null });
    onCrashStart?.();
  };

  const cancelCrash = () => {
    setCrash((c) => (c ? { ...c, cancelledAt: (performance.now() - c.startedAt) / 1000 } : c));
  };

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
      <div className="mb-3 rounded-lg border border-slate-800 bg-slate-950/60 p-2" aria-live="polite">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-slate-300">Crash detection</span>
          <button
            onClick={() => setAutoAlert((a) => !a)}
            disabled={crashActive}
            className="rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 hover:border-slate-500 disabled:opacity-40"
          >
            Auto-alert: {autoAlert ? 'ON' : 'OFF'}
          </button>
        </div>

        {crashState === null ? (
          <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
            Monitoring (simulated IMU). A crash needs an impact of {CRASH_PARAMS.impactG} g or more, then the bike
            lying down and still. Use the button to run a scripted crash at the current rider speed.
          </p>
        ) : null}

        {crashState?.phase === 'checking' ? (
          <p className="mt-1.5 text-[11px] text-amber-300">
            Impact detected ({crashState.peakG.toFixed(1)} g). Checking that the bike is down and still…
          </p>
        ) : null}

        {crashState?.phase === 'countdown' ? (
          <div className="mt-1.5">
            <p className="text-[11px] text-red-300">
              Crash detected. Alert goes to your emergency contact in{' '}
              <span className="tnum text-base font-semibold">{Math.ceil(crashState.secondsLeft ?? 0)}</span> s.
            </p>
            <button
              onClick={cancelCrash}
              className="mt-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-white"
            >
              I'm OK. Cancel alert
            </button>
          </div>
        ) : null}

        {crashState?.phase === 'alert_sent' ? (
          <p className="mt-1.5 text-[11px] text-red-300">
            Alert sent (simulated) to 1 emergency contact with the last GPS fix. No response from the rider.
          </p>
        ) : null}

        {crashState?.phase === 'cancelled' ? (
          <p className="mt-1.5 text-[11px] text-emerald-300">Alert cancelled by the rider. No message was sent.</p>
        ) : null}

        {crashState?.phase === 'detected_no_alert' ? (
          <p className="mt-1.5 text-[11px] text-amber-300">
            Crash detected, but auto-alert is OFF. No message was sent.
          </p>
        ) : null}

        {crashState ? (
          <p className="mt-1 tnum text-[10px] text-slate-500">
            Peak {crashState.peakG.toFixed(1)} g · tilt {crashState.latest.tiltDeg.toFixed(0)}° · speed{' '}
            {crashState.latest.speedKmh.toFixed(0)} km/h
          </p>
        ) : null}

        <div className="mt-1.5">
          {crash === null || crashState?.terminal ? (
            <button
              onClick={crash === null ? startCrash : () => setCrash(null)}
              className="rounded-lg border border-slate-700 px-3 py-1 text-[11px] text-slate-300 hover:border-slate-500"
            >
              {crash === null ? 'Simulate crash' : 'Reset crash demo'}
            </button>
          ) : null}
        </div>
      </div>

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

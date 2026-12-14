import { useEffect, useRef, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, YAxis } from 'recharts';
import type { SensorFrame } from '../engine/sources/sourceTypes';
import { Card, Pill } from './Card';

const WINDOW_S = 10;
const MAX_POINTS = 700;

interface Point {
  t: number;
  v: number;
}

export function PhonePanel({ frame }: { frame: SensorFrame }) {
  const buffer = useRef<Point[]>([]);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!frame.imu?.length) return;
    const buf = buffer.current;
    for (const m of frame.imu) buf.push({ t: m.t, v: m.v });
    const newest = buf[buf.length - 1].t;
    while (buf.length > MAX_POINTS || (buf.length && newest - buf[0].t > WINDOW_S)) buf.shift();
    setTick((n) => n + 1);
  }, [frame]);

  const data = buffer.current;
  const newest = data.length ? data[data.length - 1].t : 0;
  const lastSecond = data.filter((p) => newest - p.t <= 1);
  const peak = lastSecond.reduce((m, p) => Math.max(m, Math.abs(p.v)), 0);
  const span = data.length > 1 ? data[data.length - 1].t - data[0].t : 0;
  const rate = span > 0 ? (data.length - 1) / span : 0;

  const gps = frame.gps;
  const accuracyGood = gps ? gps.accuracyM <= 20 : false;

  return (
    <Card title="Phone Sensors" subtitle="Real GPS and motion data from this device" action={<Pill>Tier 0</Pill>}>
      <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
        <Cell
          label="GPS speed"
          value={gps ? (gps.speedKmh != null ? `${gps.speedKmh.toFixed(0)} km/h` : 'not yet') : 'no fix'}
        />
        <Cell
          label="GPS accuracy"
          value={gps ? `±${gps.accuracyM.toFixed(0)} m` : 'no fix'}
          tone={gps ? (accuracyGood ? 'ok' : 'warn') : undefined}
        />
        <Cell label="Motion rate" value={rate > 0 ? `${rate.toFixed(0)} Hz` : 'none'} tone={rate > 0 ? 'ok' : 'warn'} />
        <Cell label="Peak jolt, last 1 s" value={`${peak.toFixed(1)} m/s²`} />
      </div>
      <p className="mt-2 text-[10px] text-slate-500">
        {gps ? `Position ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}` : 'Waiting for the first GPS fix. Go outdoors or near a window.'}
      </p>

      <div className="mt-3 h-36">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
            <CartesianGrid stroke="#232830" strokeDasharray="3 4" />
            <YAxis domain={[-15, 15]} tick={{ fontSize: 9, fill: '#64748b' }} />
            <ReferenceLine y={0} stroke="#475569" />
            <Line type="monotone" dataKey="v" stroke="#38bdf8" dot={false} strokeWidth={1.2} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
        Vertical jolt along the gravity axis, last 10 s. Positive means extra load on the phone. Keep the phone
        fixed in the same mount for every ride, and keep this tab in front with the screen on, or the browser
        slows the sensors down.
      </p>
    </Card>
  );
}

function Cell({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'warn' }) {
  const color = tone === 'ok' ? 'text-emerald-400' : tone === 'warn' ? 'text-amber-400' : 'text-slate-200';
  return (
    <div className="rounded border border-slate-800 bg-slate-950 px-2.5 py-2">
      <div className="text-[9px] uppercase tracking-wider text-slate-600">{label}</div>
      <div className={`tnum text-[13px] ${color}`}>{value}</div>
    </div>
  );
}

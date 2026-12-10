import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, Pill } from './Card';

export interface TrendPoint {
  t: number;
  risk: number;
  speed: number;
}

export function TrendChart({ history }: { history: TrendPoint[] }) {
  return (
    <Card
      title="Risk and Speed Trend"
      subtitle="Last 60 s before now"
      action={<Pill color="#38bdf8">Engine log</Pill>}
    >
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={history} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid stroke="#232830" strokeDasharray="3 4" />
            <XAxis
              dataKey="t"
              type="number"
              domain={[-60, 0]}
              ticks={[-60, -45, -30, -15, 0]}
              tickFormatter={(v: number) => (v === 0 ? 'now' : `${v}s`)}
              tick={{ fill: '#64748b', fontSize: 9 }}
              stroke="#232830"
              tickLine={false}
            />
            <YAxis yAxisId="risk" domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 9 }} stroke="#232830" tickLine={false} />
            <YAxis yAxisId="speed" orientation="right" domain={[0, 80]} tick={{ fill: '#475569', fontSize: 9 }} stroke="#232830" tickLine={false} />
            <Tooltip
              contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, fontSize: 11 }}
              labelStyle={{ color: '#94a3b8' }}
            />
            <Legend wrapperStyle={{ fontSize: 10, color: '#94a3b8' }} />
            <Line yAxisId="risk" type="monotone" dataKey="risk" name="Risk score" stroke="#d25454" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line yAxisId="speed" type="monotone" dataKey="speed" name="Speed km/h" stroke="#8b94a3" strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

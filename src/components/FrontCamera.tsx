import { CAMERA, CLASS_NAME, contrastAt, projectDetection, projectGroundPoint } from '../engine/camera';
import type { Projection } from '../engine/camera';
import { LEVEL_COLOR, clamp } from '../engine/risk';
import type { Detection, DetectionKind, RiskItem, SimState } from '../engine/types';

const { width: W, height: H, horizonY: HORIZON } = CAMERA;

/** Row of the bottom frame edge as a distance on the road, used to draw lane lines. */
const BOTTOM_Z = (CAMERA.focalPx * CAMERA.heightM) / (H - HORIZON);

function laneLine(lateralM: number) {
  const bottom = projectGroundPoint(lateralM, BOTTOM_Z);
  return { x1: W / 2, y1: HORIZON, x2: bottom.x, y2: H };
}

/** Unit shapes. Origin is bottom centre, x runs -0.5..0.5 and y runs -1..0, scaled to the box. */
function Shape({ kind, body, lamp }: { kind: DetectionKind; body: number; lamp: number }) {
  switch (kind) {
    case 'vehicle':
      return (
        <>
          <ellipse cx={0} cy={0} rx={0.58} ry={0.05} fill="#000" opacity={0.35} />
          <g opacity={body}>
            <rect x={-0.5} y={-0.6} width={1} height={0.5} rx={0.06} fill="#46505f" />
            <path d="M -0.4 -0.6 L -0.32 -1 L 0.32 -1 L 0.4 -0.6 Z" fill="#38414d" />
            <path d="M -0.33 -0.62 L -0.27 -0.93 L 0.27 -0.93 L 0.33 -0.62 Z" fill="#10141a" />
            <rect x={-0.46} y={-0.12} width={0.16} height={0.12} fill="#07090c" />
            <rect x={0.3} y={-0.12} width={0.16} height={0.12} fill="#07090c" />
          </g>
          <g opacity={lamp}>
            <rect x={-0.47} y={-0.5} width={0.2} height={0.09} rx={0.02} fill="#d5d9df" />
            <rect x={0.27} y={-0.5} width={0.2} height={0.09} rx={0.02} fill="#d5d9df" />
          </g>
        </>
      );
    case 'truck':
      return (
        <>
          <ellipse cx={0} cy={0} rx={0.58} ry={0.04} fill="#000" opacity={0.35} />
          <g opacity={body}>
            <rect x={-0.5} y={-1} width={1} height={0.8} fill="#3f4856" />
            <rect x={-0.005} y={-1} width={0.01} height={0.75} fill="#2c333c" />
            <rect x={-0.5} y={-0.2} width={1} height={0.07} fill="#2c333c" />
            <rect x={-0.44} y={-0.13} width={0.14} height={0.13} fill="#07090c" />
            <rect x={0.3} y={-0.13} width={0.14} height={0.13} fill="#07090c" />
          </g>
          <g opacity={lamp}>
            <rect x={-0.48} y={-0.36} width={0.14} height={0.1} rx={0.02} fill="#d5d9df" />
            <rect x={0.34} y={-0.36} width={0.14} height={0.1} rx={0.02} fill="#d5d9df" />
          </g>
        </>
      );
    case 'bus':
      return (
        <>
          <ellipse cx={0} cy={0} rx={0.58} ry={0.04} fill="#000" opacity={0.35} />
          <g opacity={body}>
            <rect x={-0.5} y={-1} width={1} height={0.85} rx={0.03} fill="#4a5462" />
            <rect x={-0.45} y={-0.92} width={0.9} height={0.28} fill="#10141a" />
            <rect x={-0.15} y={-0.92} width={0.02} height={0.28} fill="#4a5462" />
            <rect x={0.13} y={-0.92} width={0.02} height={0.28} fill="#4a5462" />
            <rect x={-0.44} y={-0.13} width={0.14} height={0.13} fill="#07090c" />
            <rect x={0.3} y={-0.13} width={0.14} height={0.13} fill="#07090c" />
          </g>
          <g opacity={lamp}>
            <rect x={-0.48} y={-0.32} width={0.13} height={0.1} rx={0.02} fill="#d5d9df" />
            <rect x={0.35} y={-0.32} width={0.13} height={0.1} rx={0.02} fill="#d5d9df" />
          </g>
        </>
      );
    case 'pedestrian':
      return (
        <g opacity={body}>
          <ellipse cx={0} cy={-0.93} rx={0.2} ry={0.06} fill="#66707e" />
          <rect x={-0.35} y={-0.86} width={0.7} height={0.42} rx={0.08} fill="#57616f" />
          <rect x={-0.3} y={-0.45} width={0.25} height={0.45} fill="#454e5b" />
          <rect x={0.05} y={-0.45} width={0.25} height={0.45} fill="#454e5b" />
        </g>
      );
    case 'two_wheeler':
      return (
        <>
          <g opacity={body}>
            <rect x={-0.06} y={-0.42} width={0.12} height={0.42} fill="#07090c" />
            <rect x={-0.22} y={-0.98} width={0.44} height={0.42} rx={0.08} fill="#57616f" />
            <ellipse cx={0} cy={-1.02} rx={0.18} ry={0.05} fill="#66707e" />
            <rect x={-0.1} y={-0.56} width={0.2} height={0.16} fill="#454e5b" />
          </g>
          <g opacity={lamp}>
            <rect x={-0.07} y={-0.5} width={0.14} height={0.06} rx={0.02} fill="#d5d9df" />
          </g>
        </>
      );
    case 'pothole':
      return (
        <>
          <ellipse cx={0} cy={-0.5} rx={0.58} ry={0.55} fill="#1d232b" opacity={body} />
          <ellipse cx={0} cy={-0.5} rx={0.46} ry={0.42} fill="#06080b" opacity={body} />
        </>
      );
    case 'speed_breaker':
      return (
        <g opacity={body}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <rect key={i} x={-0.5 + i / 7} y={-1} width={1 / 7} height={1} fill={i % 2 === 0 ? '#2a2f36' : '#bfc3ca'} />
          ))}
        </g>
      );
    case 'waterlogging':
      return (
        <g opacity={body}>
          <ellipse cx={0} cy={-0.5} rx={0.5} ry={0.5} fill="#7b8ea3" opacity={0.22} />
          <rect x={-0.3} y={-0.62} width={0.5} height={0.04} fill="#aab8c8" opacity={0.3} />
          <rect x={-0.1} y={-0.4} width={0.4} height={0.04} fill="#aab8c8" opacity={0.25} />
        </g>
      );
    case 'construction':
      return (
        <g opacity={body}>
          <rect x={-0.5} y={-1} width={0.08} height={1} fill="#3a3f47" />
          <rect x={0.42} y={-1} width={0.08} height={1} fill="#3a3f47" />
          <rect x={-0.5} y={-0.95} width={1} height={0.4} fill="#2a2f36" />
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d={`M ${-0.46 + i * 0.19} -0.55 L ${-0.36 + i * 0.19} -0.95 L ${-0.28 + i * 0.19} -0.95 L ${-0.38 + i * 0.19} -0.55 Z`} fill="#c9ccd2" opacity={0.85} />
          ))}
        </g>
      );
    case 'curve':
      return null;
  }
}

/** Text with a dark outline drawn as a separate layer, so it reads on any renderer. */
function Label({ x, y, color, anchor = 'start', children }: { x: number; y: number; color: string; anchor?: 'start' | 'middle' | 'end'; children: React.ReactNode }) {
  return (
    <>
      <text x={x} y={y} fill="none" stroke="#0d1116" strokeWidth={2.4} strokeLinejoin="round" fontSize={5.5} textAnchor={anchor}>
        {children}
      </text>
      <text x={x} y={y} fill={color} fontSize={5.5} textAnchor={anchor}>
        {children}
      </text>
    </>
  );
}

function CurveSign({ direction, distance, color }: { direction: 'left' | 'right'; distance: number; color: string }) {
  const sign = direction === 'left' ? -1 : 1;
  const x = W / 2 + sign * 26;
  return (
    <g>
      <rect x={x - 8} y={46} width={16} height={16} rx={2} fill="#151a21" stroke={color} strokeWidth={1} />
      <path d={`M ${x - sign * 3} 50 L ${x + sign * 3} 54 L ${x - sign * 3} 58`} fill="none" stroke={color} strokeWidth={1.4} />
      <Label x={x} y={44} color={color} anchor="middle">
        curve {distance.toFixed(0)} m
      </Label>
    </g>
  );
}

export function FrontCamera({ sim, selected }: { sim: SimState; selected: RiskItem | null }) {
  const env = sim.environment;
  const day = clamp(env.ambientLight / 400);
  const night = env.ambientLight < 40;
  const levelOf = (d: Detection) => sim.risks.find((r) => r.detection.id === d.id)?.level ?? 0;

  // Far objects first so near ones are drawn over them.
  const items = sim.detections
    .filter((d) => d.kind !== 'curve')
    .map((d) => ({ d, p: projectDetection(d) }))
    .filter((x): x is { d: Detection; p: Projection } => x.p !== null)
    .sort((a, b) => b.d.distance - a.d.distance);

  const curveDet = sim.detections.find((d) => d.kind === 'curve');
  const rainOn = env.rain > 0.2;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full">
      <defs>
        <linearGradient id="haze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#aab3bf" stopOpacity={0.05 + env.fog * 0.45} />
          <stop offset="1" stopColor="#aab3bf" stopOpacity={0} />
        </linearGradient>
      </defs>

      {/* scene */}
      <rect width={W} height={H} fill="#0d1116" />
      <rect width={W} height={HORIZON} fill="#141a22" />
      <path
        d={`M ${projectGroundPoint(-4.6, BOTTOM_Z).x} ${H} L ${W / 2 - 3} ${HORIZON} L ${W / 2 + 3} ${HORIZON} L ${projectGroundPoint(6.4, BOTTOM_Z).x} ${H} Z`}
        fill="#181e26"
      />
      {[-3.2, 6].map((lat) => (
        <line key={lat} {...laneLine(lat)} stroke="#303741" strokeWidth={1} />
      ))}
      <line {...laneLine(1.75)} stroke="#3a424d" strokeWidth={1} strokeDasharray="7 9" />
      <rect y={HORIZON - 4} width={W} height={64} fill="url(#haze)" />
      <rect width={W} height={H} fill="#000" opacity={(1 - day) * 0.4} />

      {rainOn
        ? Array.from({ length: 22 }, (_, i) => {
            const x = (i * 53) % W;
            const y = (sim.time * 110 + i * 37) % H;
            return <path key={i} d={`M ${x} ${y} l -2 8`} stroke="#8b94a3" strokeWidth={0.6} opacity={Math.min(env.rain, 0.6) * 0.5} />;
          })
        : null}

      {/* objects */}
      {items.map(({ d, p }) => {
        const contrast = contrastAt(d.distance, env);
        return (
          <g key={`shape-${d.id}`} transform={`translate(${p.x} ${p.baseY}) scale(${p.w} ${p.h})`}>
            <Shape kind={d.kind} body={contrast * (night ? 0.55 : 1)} lamp={night ? 1 : contrast * 0.75} />
          </g>
        );
      })}

      {curveDet && sim.curve ? <CurveSign direction={sim.curve.direction} distance={curveDet.distance} color={LEVEL_COLOR[levelOf(curveDet)]} /> : null}

      {/* detector-style boxes and labels (far first, so near labels move up out of the way) */}
      {(() => {
        const placed: Array<{ x0: number; x1: number; y: number }> = [];
        return items.map(({ d, p }) => {
          const color = LEVEL_COLOR[levelOf(d)];
          const isSelected = selected?.detection.id === d.id;
          const left = p.x - p.w / 2 - 1;
          const top = p.baseY - p.h - 1;
          const text = `${CLASS_NAME[d.kind]} ${d.distance.toFixed(0)} m · ${d.confidence.toFixed(2)}`;
          const width = text.length * 3.1;
          const below = top < 12;
          let labelY = below ? p.baseY + 8 : top - 2.5;
          while (placed.some((q) => left < q.x1 && left + width > q.x0 && Math.abs(labelY - q.y) < 7)) {
            labelY += below ? 7 : -7;
          }
          placed.push({ x0: left, x1: left + width, y: labelY });
          return (
            <g key={`box-${d.id}`}>
              <rect x={left} y={top} width={p.w + 2} height={p.h + 2} fill="none" stroke={color} strokeWidth={isSelected ? 1.8 : 1} rx={1} />
              <Label x={left} y={labelY} color={color}>
                {text}
              </Label>
            </g>
          );
        });
      })()}

      <text x={8} y={14} fill="#6b7482" fontSize={7} letterSpacing={1}>
        FRONT CAM · SIMULATED
      </text>
      <text x={W - 8} y={14} fill="#8b94a3" fontSize={7} textAnchor="end">
        {env.ambientLight.toFixed(0)} lux · fog {(env.fog * 100).toFixed(0)}%
      </text>
    </svg>
  );
}

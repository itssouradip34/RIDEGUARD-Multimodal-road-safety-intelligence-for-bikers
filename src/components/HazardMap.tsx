import { useEffect, useRef } from 'react';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { KIND_META, ROUTE, effectiveConfidence, statusColor, statusLabel, statusOf } from '../engine/hazards';
import type { Hazard } from '../engine/hazards';
import { Card, Pill } from './Card';

/** Keeps the map on the rider. Zooms in once on the first real fix, then leaves the zoom alone. */
function FollowRider({ position }: { position: [number, number] }) {
  const map = useMap();
  const first = useRef(true);
  const [lat, lng] = position;
  useEffect(() => {
    map.setView([lat, lng], first.current ? 16 : map.getZoom(), { animate: !first.current });
    first.current = false;
  }, [map, lat, lng]);
  return null;
}

export function HazardMap({
  hazards,
  riderPosition,
  time,
  follow = null,
}: {
  hazards: Hazard[];
  riderPosition: [number, number];
  time: number;
  /** A real GPS position. When set, the map follows it and the marker is labelled as GPS. */
  follow?: [number, number] | null;
}) {
  return (
    <Card
      title="Live Route and Hazard Network"
      subtitle="Crowdsourced reports with confidence and verification state"
      action={<Pill color="#34d399">Module 4</Pill>}
      className="flex flex-col"
    >
      <div className="h-[300px] overflow-hidden rounded-xl border border-slate-800">
        <MapContainer center={[12.9855, 77.6135]} zoom={14} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
          <TileLayer
            attribution='&copy; OpenStreetMap contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {follow && <FollowRider position={follow} />}
          <Polyline positions={ROUTE} pathOptions={{ color: '#c3cad6', weight: 3, opacity: 0.7 }} />
          {hazards.map((h) => {
            const status = statusOf(h);
            const confidence = effectiveConfidence(h);
            return (
              <CircleMarker
                key={h.id}
                center={h.position}
                radius={5 + confidence / 28}
                pathOptions={{
                  color: statusColor(status),
                  fillColor: statusColor(status),
                  fillOpacity: 0.75,
                  weight: 2,
                  opacity: status === 'resolved' ? 0.35 : 0.9,
                }}
              >
                <Tooltip direction="top" offset={[0, -6]}>
                  <span style={{ fontSize: 11 }}>
                    {KIND_META[h.kind].label} · {confidence}/100
                  </span>
                </Tooltip>
                <Popup>
                  <div style={{ fontSize: 11, lineHeight: 1.5 }}>
                    <strong>{h.label}</strong>
                    <br />
                    {h.segment}
                    <br />
                    Status: {statusLabel(status)} · {confidence}/100
                    <br />
                    Reports: {h.reports} · {h.ageMinutes} min ago
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}
          <CircleMarker
            center={riderPosition}
            radius={9}
            pathOptions={{ color: '#dfe4ea', fillColor: '#dfe4ea', fillOpacity: 1, weight: 3 }}
          >
            <Tooltip permanent direction="top" offset={[0, -8]}>
              <span style={{ fontSize: 10 }}>{follow ? 'You (GPS)' : `You · t+${time.toFixed(0)}s`}</span>
            </Tooltip>
          </CircleMarker>
        </MapContainer>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
        {(['high_confidence', 'under_verification', 'needs_review', 'resolved'] as const).map((s) => (
          <span key={s} className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full" style={{ background: statusColor(s) }} />
            {statusLabel(s)}
          </span>
        ))}
      </div>
    </Card>
  );
}

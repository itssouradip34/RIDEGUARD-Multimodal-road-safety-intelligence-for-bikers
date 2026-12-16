import type { SourceMode, SourceStatus } from '../engine/sources/sourceTypes';

const MODES: Array<{ id: SourceMode; label: string }> = [
  { id: 'sim', label: 'Simulated' },
  { id: 'replay', label: 'Replay log' },
  { id: 'live', label: 'Live sensors' },
  { id: 'phone', label: 'Phone sensors' },
  { id: 'bluetooth', label: 'Bluetooth' },
];

const STATUS_COLOR: Record<SourceStatus, string> = {
  idle: '#8b94a3',
  connecting: '#d6a13d',
  connected: '#4fa36b',
  stale: '#d25454',
  error: '#d25454',
  ended: '#8b94a3',
};

interface Props {
  mode: SourceMode;
  onMode: (m: SourceMode) => void;
  status: SourceStatus;
  message: string;
  running: boolean;
  onToggle: () => void;
  liveUrl: string;
  onLiveUrl: (url: string) => void;
  logName: string;
  onLoadLog: (file: File) => void;
}

export function SourceBar(p: Props) {
  const toggleLabel =
    p.mode === 'live'
      ? p.running ? 'Disconnect' : 'Connect'
      : p.mode === 'phone'
        ? p.running ? 'Stop sensors' : 'Start sensors'
        : p.mode === 'bluetooth'
          ? p.running ? 'Disconnect Bluetooth' : 'Connect Bluetooth'
          : p.running ? 'Pause' : 'Play';
  return (
    <div className="mx-auto mt-3 flex max-w-[1400px] flex-wrap items-center gap-3 px-4 text-[11px]">
      <div className="flex overflow-hidden rounded border border-slate-700">
        {MODES.map((m) => (
          <button
            key={m.id}
            onClick={() => p.onMode(m.id)}
            className={`px-3 py-1.5 ${p.mode === m.id ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {p.mode === 'live' && (
        <input
          value={p.liveUrl}
          onChange={(e) => p.onLiveUrl(e.target.value)}
          spellCheck={false}
          className="w-64 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-200"
          aria-label="Live sensor WebSocket address"
        />
      )}

      {p.mode === 'replay' && (
        <label className="cursor-pointer rounded border border-slate-700 px-3 py-1.5 text-slate-300 hover:border-slate-500">
          Load .jsonl log
          <input
            type="file"
            accept=".jsonl,.ndjson,.txt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) p.onLoadLog(file);
              e.target.value = '';
            }}
          />
        </label>
      )}

      <button
        onClick={p.onToggle}
        className="rounded border border-slate-700 px-3 py-1.5 text-slate-300 hover:border-slate-500"
      >
        {toggleLabel}
      </button>

      <span className="flex items-center gap-2 text-slate-400">
        <span className="inline-block h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[p.status] }} />
        <span className="uppercase tracking-wider" style={{ color: STATUS_COLOR[p.status] }}>
          {p.status}
        </span>
        <span className="max-w-[420px] truncate">
          {p.mode === 'replay' && p.logName ? `${p.logName} · ` : ''}
          {p.message}
        </span>
      </span>
    </div>
  );
}

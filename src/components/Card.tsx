import type { ReactNode } from 'react';

interface CardProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Card({ title, subtitle, action, className = '', children }: CardProps) {
  return (
    <section
      className={`rounded-lg border border-slate-800 bg-slate-900 p-4 ${className}`}
    >
      <header className="mb-3 flex items-start justify-between gap-3 border-b border-slate-800 pb-2.5">
        <div>
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-300">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export function Pill({ children }: { children: ReactNode; color?: string }) {
  return (
    <span className="rounded border border-slate-700 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-400">
      {children}
    </span>
  );
}

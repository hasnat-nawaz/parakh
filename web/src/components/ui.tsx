import { useEffect, useState, type ReactNode } from 'react';
import type { CardStatus, Grade } from '../../../shared/types';

export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} aria-label="Loading" />;
}

export function PageLoader({ text = 'Loading…' }: { text?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-24 text-sm text-muted">
      <Spinner /> {text}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-2xl bg-danger/8 p-4 text-sm text-danger">
      <p>{message}</p>
      {onRetry && (
        <button className="mt-3 text-sm font-medium underline" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

const GRADE_STYLE: Record<Grade, string> = {
  A: 'bg-accent text-white',
  B: 'bg-accent text-white',
  C: 'bg-accent text-white',
};

export function GradeBadge({ grade, score, size = 'md' }: { grade: Grade | null; score: number | null; size?: 'sm' | 'md' | 'lg' }) {
  if (!grade) {
    return <span className="inline-flex items-center rounded-full bg-ink/5 px-2.5 py-1 text-xs font-semibold text-muted">Not graded</span>;
  }
  if (size === 'lg') {
    return (
      <div className={`wn inline-flex items-baseline gap-2 rounded-full px-5 py-2.5 ${GRADE_STYLE[grade]}`}>
        <span className="text-3xl leading-none">{grade}</span>
        <span className="text-base opacity-90">{score ?? '–'}/10</span>
      </div>
    );
  }
  return (
    <span className={`inline-flex items-baseline gap-1 rounded-full px-2.5 py-0.5 font-semibold ${GRADE_STYLE[grade]} ${size === 'sm' ? 'text-xs' : 'text-sm'}`}>
      {grade}
      <span className="font-medium opacity-90">{score ?? '–'}/10</span>
    </span>
  );
}

const STATUS_STYLE: Record<CardStatus, string> = {
  draft: 'bg-ink/6 text-muted',
  review: 'bg-accent/12 text-accent',
  published: 'bg-sulu/50 text-fir',
};
const STATUS_LABEL: Record<CardStatus, string> = { draft: 'Draft', review: 'Needs review', published: 'Published' };

export function StatusChip({ status }: { status: CardStatus }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function BatteryBar({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-sm text-muted">Not checked</span>;
  const color = pct >= 85 ? 'bg-fir' : pct >= 70 ? 'bg-accent' : 'bg-danger';
  return (
    <div className="flex items-center gap-3">
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-ink/8">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(3, Math.min(100, pct))}%` }} />
      </div>
      <span className="w-10 text-right text-sm font-semibold tabular-nums">{pct}%</span>
    </div>
  );
}

export function Section({ title, subtitle, children, right }: { title: string; subtitle?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="panel p-5 sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export function CopyButton({ text, label = 'Copy', className = 'btn-secondary' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? 'Copied' : label}
    </button>
  );
}

/** Tiny toast: call toast('Saved') from anywhere. */
let pushToast: ((msg: string, kind?: 'ok' | 'error') => void) | null = null;
export function toast(msg: string, kind: 'ok' | 'error' = 'ok') {
  pushToast?.(msg, kind);
}
export function Toaster() {
  const [items, setItems] = useState<{ id: number; msg: string; kind: 'ok' | 'error' }[]>([]);
  useEffect(() => {
    pushToast = (msg, kind = 'ok') => {
      const id = Date.now() + Math.random();
      setItems((x) => [...x, { id, msg, kind }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), kind === 'error' ? 7000 : 3000);
    };
    return () => {
      pushToast = null;
    };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <div
          key={t.id}
          className={`sheet-in pointer-events-auto max-w-md rounded-full px-5 py-3 text-sm font-semibold shadow-[0_12px_32px_rgba(14,15,12,.18)] ${t.kind === 'error' ? 'bg-danger text-white' : 'bg-fir text-sulu'}`}
        >
          {t.msg}
        </div>
      ))}
    </div>
  );
}

export function timeAgo(iso: string | null): string {
  if (!iso) return '';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

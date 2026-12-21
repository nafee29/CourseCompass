import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { useSession } from '../lib/session';

const VARIANTS = {
  primary: 'bg-accent text-white hover:bg-accent-strong',
  plain: 'border border-edge bg-surface text-ink hover:border-accent-ink hover:bg-accent-soft',
  danger: 'border border-bad bg-surface text-bad hover:bg-bad-soft',
  onAccent: 'bg-white text-[#173a96] hover:bg-[#eef3ff]', // a button sitting on a blue hero card
};
// What the hold-to-confirm fill looks like on each kind of button.
const FILLS = {
  primary: 'rgb(6 18 56 / 0.42)',
  plain: 'color-mix(in srgb, var(--color-accent) 24%, transparent)',
  danger: 'color-mix(in srgb, var(--color-bad) 22%, transparent)',
  onAccent: 'color-mix(in srgb, var(--color-accent) 28%, transparent)',
};

const buttonClass = (variant, small) =>
  `press inline-flex items-center justify-center gap-2 rounded-full font-semibold disabled:opacity-55 disabled:pointer-events-none ${small ? 'min-h-9 px-3.5 text-sm' : 'min-h-11 px-5'} ${VARIANTS[variant]}`;

export function Button({ variant = 'primary', small, busy, className = '', children, ...props }) {
  return (
    <button type="button" {...props} disabled={props.disabled || busy} aria-busy={busy || undefined} className={`${buttonClass(variant, small)} ${className}`}>
      {busy ? 'Working…' : children}
    </button>
  );
}
export const ButtonLink = ({ variant = 'primary', small, className = '', ...props }) => <Link {...props} className={`${buttonClass(variant, small)} ${className}`} />;

// Hold to confirm: the action runs only after the button is held for `duration` ms,
// so an important step cannot happen by a stray click. Works with mouse, touch and
// keyboard (hold Space or Enter). A click from a screen reader has no "hold", so it
// confirms straight away: those users are protected by the dialog text instead.
export function HoldButton({ variant = 'primary', small, busy, disabled, onConfirm, canStart, duration = 900, className = '', children }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef();
  const fromKey = useRef(false);
  const hint = useId();
  const off = disabled || busy;

  const start = () => {
    if (off || (canStart && !canStart())) return;
    setHolding(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { setHolding(false); onConfirm(); }, duration);
  };
  const stop = () => { clearTimeout(timer.current); setHolding(false); };
  useEffect(() => () => clearTimeout(timer.current), []);
  const isKey = (e) => e.key === ' ' || e.key === 'Enter';

  return (
    <>
      <button
        type="button"
        disabled={off}
        aria-busy={busy || undefined}
        aria-describedby={hint}
        data-holding={holding || undefined}
        style={{ '--hold': `${duration}ms`, '--fill': FILLS[variant] }}
        className={`hold relative isolate overflow-hidden select-none touch-none ${buttonClass(variant, small)} ${className}`}
        onPointerDown={(e) => { if (e.button !== 0) return; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } start(); }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if (!isKey(e)) return; e.preventDefault(); if (!e.repeat) { fromKey.current = true; start(); } }}
        onKeyUp={(e) => { if (isKey(e)) { e.preventDefault(); stop(); setTimeout(() => { fromKey.current = false; }, 0); } }}
        onBlur={stop}
        onClick={(e) => {
          // detail 0 is a click without a pointer: a screen reader or a keyboard release.
          if (e.detail === 0 && !fromKey.current && !off && (!canStart || canStart())) onConfirm();
          fromKey.current = false;
        }}
      >
        <span aria-hidden className="hold-fill -z-10" />
        {busy ? 'Working…' : children}
      </button>
      <span id={hint} className="sr-only">Press and hold to confirm.</span>
    </>
  );
}

// Label, control, hint and error wired together for screen readers.
// children is a function that receives the props the control needs.
export function Field({ label, hint, error, children, className = '' }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': error || hint ? `${id}-note` : undefined })}
      {(error || hint) && <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? 'font-medium text-bad' : 'text-muted'}`}>{error || hint}</p>}
    </div>
  );
}
export const Input = ({ label, hint, error, className, ...props }) => (
  <Field {...{ label, hint, error, className }}>{(a) => <input className="ctl" {...a} {...props} />}</Field>
);
export const Select = ({ label, hint, error, className, children, ...props }) => (
  <Field {...{ label, hint, error, className }}>{(a) => <select className="ctl" {...a} {...props}>{children}</select>}</Field>
);

const TONES = {
  bad: ['bg-bad-soft text-bad', XCircle],
  warn: ['bg-warn-soft text-warn', AlertTriangle],
  good: ['bg-good-soft text-good', CheckCircle2],
  info: ['bg-accent-soft text-accent-ink', Info],
};
export function Alert({ tone = 'bad', children, className = '' }) {
  if (!children) return null;
  const [classes, Icon] = TONES[tone];
  return (
    <div role={tone === 'bad' ? 'alert' : undefined} className={`flex gap-2.5 rounded-ctl px-4 py-3 font-medium ${classes} ${className}`}>
      <Icon size={19} className="mt-px shrink-0" aria-hidden /><div className="min-w-0">{children}</div>
    </div>
  );
}

const STATUS = { DRAFT: ['Draft', 'bg-panel text-ink'], SUBMITTED: ['Waiting for advisor', 'bg-warn-soft text-warn'], APPROVED: ['Approved', 'bg-good-soft text-good'], REJECTED: ['Rejected', 'bg-bad-soft text-bad'] };
export const statusLabel = (status) => STATUS[status][0];
export const Status = ({ value }) => <span className={`inline-block rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${STATUS[value][1]}`}>{STATUS[value][0]}</span>;

// Shown only if loading takes a noticeable moment, so quick page changes never flash it.
export const Skeleton = ({ rows = 5 }) => (
  <div aria-label="Loading" role="status" className="appear-late">
    <div className="card animate-pulse space-y-3">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-9 rounded-ctl bg-panel" style={{ width: `${100 - (i % 3) * 9}%` }} />)}
    </div>
  </div>
);

export const Empty = ({ title, children }) => (
  <div className="rounded-card border border-dashed border-edge px-6 py-10 text-center">
    <h2>{title}</h2><div className="mx-auto mt-1 max-w-[52ch] text-muted">{children}</div>
  </div>
);

// Loading, error and ready states for useApi results.
export function Load({ query, rows, children }) {
  if (query.error) return <Alert>{query.error.message} <button type="button" className="underline" onClick={query.reload}>Try again</button></Alert>;
  return query.data ? children(query.data) : <Skeleton rows={rows} />;
}

export const PageHead = ({ title, children, action }) => (
  <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
    <div className="min-w-0"><h1>{title}</h1>{children && <div className="mt-1.5 max-w-[75ch] text-pretty text-muted">{children}</div>}</div>{action}
  </header>
);

export function TermSelect() {
  const { terms, term, setTerm } = useSession();
  if (!terms || terms.length < 2) return null;
  return <Select label="Term" className="w-60" value={term?.id} onChange={(e) => setTerm(e.target.value)}>{terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>;
}

// A modal for reading something (help) or confirming. Native dialog: focus handling and Esc for free.
export function Dialog({ title, children, onClose, width = 460 }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} style={{ width: `min(92vw, ${width}px)` }} className="m-auto rounded-card bg-surface p-6 text-ink shadow-[var(--shadow-pop)] backdrop:bg-[#0b0a14]/55 sm:p-7">
      <h2 className="text-xl">{title}</h2>
      {children}
    </dialog>
  );
}

// Confirmation for actions that are hard to undo: the confirm button has to be held.
export function Confirm({ title, children, confirmLabel, onConfirm, onClose, busy, error, variant = 'danger' }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="mt-2">{children}</div>
      <Alert className="mt-3">{error}</Alert>
      <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
        <Button variant="plain" onClick={onClose}>Cancel</Button>
        <HoldButton variant={variant === 'danger' ? 'danger' : 'primary'} busy={busy} onConfirm={onConfirm}>Hold to {confirmLabel.charAt(0).toLowerCase()}{confirmLabel.slice(1)}</HoldButton>
      </div>
    </Dialog>
  );
}

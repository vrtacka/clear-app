import { ChevronLeft, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { COUNT_UNITS, isCustomUnit, MASS_UNITS, normalizeUnit, unitLabel, VOLUME_UNITS } from '../domain/units';
import { today } from '../domain/dates';
import { storageMessage } from '../state/store';

/* ---------- drobný globálny stav rozhrania ---------- */
function signal<T>(initial: T) {
  let value = initial;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set: (v: T) => {
      value = v;
      subs.forEach((s) => s());
    },
    use: () => useSyncExternalStore((s) => (subs.add(s), () => subs.delete(s)), () => value),
  };
}

export type SheetSpec =
  | { type: 'day'; substanceId: string; date: string }
  | { type: 'entry'; substanceId: string; date?: string; entryId?: string }
  | { type: 'journal'; substanceId: string; date?: string; journalId?: string }
  | { type: 'fill'; substanceId: string }
  | { type: 'overview'; date: string };
export const sheets = signal<{ key: number; spec: SheetSpec }[]>([]);
let sheetKey = 0;
export const openSheet = (spec: SheetSpec) => sheets.set([...sheets.get(), { key: ++sheetKey, spec }]);
export const closeSheet = (key: number) => sheets.set(sheets.get().filter((s) => s.key !== key));

interface Ask {
  title: string;
  body: ReactNode;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}
const asking = signal<Ask | null>(null);
export const ask = (q: Omit<Ask, 'resolve'>): Promise<boolean> => new Promise((resolve) => asking.set({ ...q, resolve }));

interface ToastItem {
  id: number;
  text: string;
  kind: 'ok' | 'error' | 'info';
  action?: { label: string; run: () => void };
}
const toasts = signal<ToastItem[]>([]);
let toastId = 0;
export function toast(text: string, o: { kind?: ToastItem['kind']; action?: ToastItem['action']; ms?: number } = {}) {
  const id = ++toastId;
  toasts.set([...toasts.get().slice(-1), { id, text, kind: o.kind ?? 'ok', action: o.action }]);
  if (o.ms !== 0) setTimeout(() => dismissToast(id), o.ms ?? (o.action ? 9000 : 3200));
}
const dismissToast = (id: number) => toasts.set(toasts.get().filter((t) => t.id !== id));

/** Spustí zápis a výsledok vždy oznámi – chyba úložiska sa nikdy nestratí potichu. */
export async function attempt(job: () => Promise<unknown>, done?: string): Promise<boolean> {
  try {
    await job();
    if (done) toast(done);
    return true;
  } catch (e) {
    const known = e instanceof Error && e.constructor === Error;
    toast(known ? e.message : storageMessage(e), { kind: 'error', ms: 7000 });
    return false;
  }
}

export function Hosts() {
  const q = asking.use();
  const items = toasts.use();
  const box = useRef<HTMLDivElement>(null);
  // Toasty patria nad otvorený dialóg, preto sa zakaždým znova zaradia do vrchnej vrstvy.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el?.showPopover) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (items.length) el.showPopover();
  }, [items]);
  const answer = (ok: boolean) => {
    q?.resolve(ok);
    asking.set(null);
  };
  return (
    <>
      {q && (
        <Dialog title={q.title} onClose={() => answer(false)} small>
          <div className="dialog-body">{q.body}</div>
          <div className="stack">
            <button className={`btn ${q.danger ? 'danger' : 'primary'}`} onClick={() => answer(true)}>{q.confirm}</button>
            <button className="btn" onClick={() => answer(false)}>{q.cancel ?? 'Zrušiť'}</button>
          </div>
        </Dialog>
      )}
      <div ref={box} popover="manual" className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <span>{t.text}</span>
            {t.action && <button onClick={() => { t.action!.run(); dismissToast(t.id); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------- stavebné prvky ---------- */
export function Dialog({ title, subtitle, onClose, children, small }: { title: string; subtitle?: ReactNode; onClose: () => void; children: ReactNode; small?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} className={small ? 'sheet small' : 'sheet'} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (small && e.target === e.currentTarget) onClose(); }}>
      <div className="sheet-in">
        <header className="sheet-head">
          <div>
            <h2 id={id} tabIndex={-1} autoFocus>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {!small && <button className="icon-btn" aria-label="Zavrieť" onClick={onClose}><X size={20} /></button>}
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Page({ title, back, action, children }: { title: ReactNode; back?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="page">
      {back && <a className="back" href={`#${back}`}><ChevronLeft size={20} aria-hidden />Späť</a>}
      <header className="page-head">
        <h1>{title}</h1>
        {action}
      </header>
      {children}
    </div>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null | false; children: ReactNode }) {
  return (
    <label className={error ? 'field bad' : 'field'}>
      <span className="label">{label}</span>
      {children}
      {error ? <span className="hint err" role="alert">{error}</span> : hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function NumberInput({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string }) {
  return <input inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder} aria-label={label} onChange={(e) => onChange(e.target.value)} />;
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => <button type="button" key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

export function UnitSelect({ value, onChange, label, only }: { value: string; onChange: (u: string) => void; label: string; only?: 'measured' }) {
  const [custom, setCustom] = useState(isCustomUnit(value));
  const [text, setText] = useState(custom ? value : '');
  const group = (title: string, units: string[]) => <optgroup label={title}>{units.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}</optgroup>;
  return (
    <span className="unit">
      <select aria-label={label} value={custom ? '__custom' : value} onChange={(e) => {
        const c = e.target.value === '__custom';
        setCustom(c);
        onChange(c ? normalizeUnit(text) : e.target.value);
      }}>
        {group('Hmotnosť', MASS_UNITS)}
        {group('Objem', VOLUME_UNITS)}
        {!only && group('Počet', COUNT_UNITS)}
        <option value="__custom">Vlastná…</option>
      </select>
      {custom && <input aria-label={`${label} – vlastný názov`} placeholder="napr. dúšok" maxLength={30} value={text}
        onChange={(e) => { setText(e.target.value); onChange(normalizeUnit(e.target.value)); }} />}
    </span>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-dots" aria-hidden><i /><i /><i /><i /><i /></span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export const Section = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section className="section">
    <div className="section-head"><h2>{title}</h2>{action}</div>
    {children}
  </section>
);

/** Dnešok sa po polnoci alebo po návrate do aplikácie sám posunie. */
export function useToday(): string {
  const [date, setDate] = useState(today);
  useEffect(() => {
    const check = () => setDate(today());
    const timer = setInterval(check, 20_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return date;
}

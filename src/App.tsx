import { CalendarDays, ChartNoAxesColumn, House, Settings2, Shapes } from 'lucide-react';
import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useRoute } from './router';
import { getState, lockNow, start, useStore } from './state/store';
import { Calendar } from './pages/Calendar';
import { Dashboard } from './pages/Dashboard';
import { Journal } from './pages/Journal';
import { LockScreen } from './pages/Lock';
import { Settings } from './pages/Settings';
import { SubstanceDetail } from './pages/SubstanceDetail';
import { SubstanceForm } from './pages/SubstanceForm';
import { Substances } from './pages/Substances';
import { DaySheet, FillSheet, JournalForm, OverviewDay } from './ui/DaySheet';
import { EntryForm } from './ui/EntryForm';
import { Wordmark } from './ui/icons';
import { closeSheet, Empty, Hosts, Page, sheets } from './ui/ui';

const Stats = lazy(() => import('./pages/Stats'));
const NAV = [
  { path: '/', keys: [undefined], label: 'Dashboard', icon: House },
  { path: '/latky', keys: ['latky', 'latka', 'dennik'], label: 'Látky', icon: Shapes },
  { path: '/kalendar', keys: ['kalendar'], label: 'Kalendár', icon: CalendarDays },
  { path: '/statistiky', keys: ['statistiky'], label: 'Štatistiky', icon: ChartNoAxesColumn },
  { path: '/nastavenia', keys: ['nastavenia'], label: 'Nastavenia', icon: Settings2 },
];

function Screen({ route: [a, b, c] }: { route: string[] }) {
  switch (a) {
    case undefined: return <Dashboard />;
    case 'latky': return b === 'nova' ? <SubstanceForm key="new" /> : <Substances />;
    case 'latka': return b ? (c === 'upravit' ? <SubstanceForm key={b} id={b} /> : <SubstanceDetail key={b} id={b} />) : <Substances />;
    case 'kalendar': return <Calendar id={b} />;
    case 'statistiky': return <Suspense fallback={<Page title="Štatistiky"><p className="muted" role="status">Načítavam grafy…</p></Page>}><Stats id={b} /></Suspense>;
    case 'dennik': return <Journal id={b ?? ''} />;
    case 'nastavenia': return <Settings section={b} />;
    default: return <Page title="Stránka neexistuje"><a className="btn primary" href="#/">Prejsť na Dashboard</a></Page>;
  }
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed
      ? <Page title="Niečo sa pokazilo"><p>Túto obrazovku sa nepodarilo zobraziť. Tvoje údaje ostali uložené.</p><button className="btn primary" onClick={() => { location.hash = '/'; location.reload(); }}>Načítať znova</button></Page>
      : this.props.children;
  }
}

function SheetHost() {
  const open = sheets.use();
  const ids = useStore((s) => s.data.substances);
  return open.map(({ key, spec }) => {
    const onClose = () => closeSheet(key);
    if (spec.type === 'overview') return <OverviewDay key={key} date={spec.date} onClose={onClose} />;
    if (!ids.some((s) => s.id === spec.substanceId)) return null;
    switch (spec.type) {
      case 'day': return <DaySheet key={key} {...spec} onClose={onClose} />;
      case 'entry': return <EntryForm key={key} {...spec} onClose={onClose} />;
      case 'journal': return <JournalForm key={key} {...spec} onClose={onClose} />;
      case 'fill': return <FillSheet key={key} {...spec} onClose={onClose} />;
    }
  });
}

function useTheme() {
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const light = theme === 'light' || (theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = light ? 'light' : 'dark';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#eef0f4' : '#0f1216');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

function useAutoLock() {
  const hasLock = useStore((s) => s.hasLock);
  useEffect(() => {
    if (!hasLock) return;
    let hiddenAt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const lock = () => {
      sheets.set([]);
      void lockNow();
    };
    const change = () => {
      const limit = getState().settings.autoLockMinutes * 60_000;
      // Pri prepínaní aplikácií nemá byť obsah vidno v náhľade.
      document.documentElement.classList.toggle('veil', document.hidden);
      if (document.hidden) {
        hiddenAt = Date.now();
        if (limit === 0) lock();
        else timer = setTimeout(lock, limit);
      } else {
        clearTimeout(timer);
        // iOS časovače na pozadí zastaví, preto rozhoduje skutočne uplynutý čas.
        if (hiddenAt && Date.now() - hiddenAt >= limit) lock();
      }
    };
    document.addEventListener('visibilitychange', change);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', change);
    };
  }, [hasLock]);
}

export function App() {
  const phase = useStore((s) => s.phase);
  const error = useStore((s) => s.error);
  const route = useRoute();
  const path = route.join('/');
  useTheme();
  useAutoLock();
  useEffect(() => {
    scrollTo(0, 0);
    sheets.set(sheets.get().filter((s) => s.spec.type === 'fill'));
  }, [path]);

  if (phase === 'loading') return <div className="boot" role="status" aria-label="Načítavam"><Wordmark /></div>;
  if (phase === 'locked') return <><LockScreen /><Hosts /></>;
  if (phase === 'error') return <main className="lock"><Wordmark /><Empty title="Údaje sa nepodarilo otvoriť" action={<button className="btn primary" onClick={() => void start()}>Skúsiť znova</button>}>{error}</Empty></main>;
  return (
    <div className="shell">
      <nav className="nav" aria-label="Hlavná navigácia">
        <Wordmark />
        {NAV.map(({ path: p, keys, label, icon: Icon }) => (
          <a key={p} href={`#${p}`} aria-current={(keys as (string | undefined)[]).includes(route[0]) ? 'page' : undefined}><Icon size={23} strokeWidth={1.9} aria-hidden /><span>{label}</span></a>
        ))}
      </nav>
      <main><Boundary key={path}><Screen route={route} /></Boundary></main>
      <SheetHost />
      <Hosts />
    </div>
  );
}

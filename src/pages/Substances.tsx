import { ChevronRight, Plus } from 'lucide-react';
import { activeSubstances, archivedSubstances, setArchived, useStore } from '../state/store';
import { modeLabel } from '../ui/actions';
import { SubstanceIcon } from '../ui/icons';
import { attempt, Empty, Page, Section } from '../ui/ui';

export function Substances() {
  const data = useStore((s) => s.data);
  const active = activeSubstances(data);
  const archived = archivedSubstances(data);
  return (
    <Page title="Látky" action={active.length > 0 && <a className="btn small primary" href="#/latky/nova"><Plus size={18} aria-hidden />Pridať</a>}>
      {!active.length && <Empty title="Žiadna aktívna látka" action={<a className="btn primary" href="#/latky/nova">Pridať látku</a>}>Vyber si šablónu alebo vytvor úplne vlastnú látku.</Empty>}
      {active.length > 0 && <ul className="rows">{active.map((s) => (
        <li key={s.id}><a href={`#/latka/${s.id}`}><SubstanceIcon name={s.icon} /><span className="grow"><strong>{s.name}</strong><span className="muted">{modeLabel(s)}{s.description && `, ${s.description}`}</span></span><ChevronRight size={18} aria-hidden /></a></li>
      ))}</ul>}
      {archived.length > 0 && <Section title="Archív"><ul className="rows">{archived.map((s) => (
        <li key={s.id} className="static"><SubstanceIcon name={s.icon} /><a className="grow plain" href={`#/latka/${s.id}`}><strong>{s.name}</strong></a>
          <button className="btn small" onClick={() => attempt(() => setArchived(s.id, false), `${s.name}: obnovené`)}>Obnoviť</button></li>
      ))}</ul></Section>}
    </Page>
  );
}

import { Plus } from 'lucide-react';
import { formatWithWeekday } from '../domain/dates';
import { useStore } from '../state/store';
import { MOODS } from '../ui/DaySheet';
import { Empty, openSheet, Page } from '../ui/ui';

export function Journal({ id }: { id: string }) {
  const data = useStore((s) => s.data);
  const sub = data.substances.find((s) => s.id === id);
  if (!sub) return <Page title="Denník" back="/latky"><p>Látka neexistuje.</p></Page>;
  const list = data.journal.filter((j) => j.substanceId === id).sort((a, b) => b.localDate.localeCompare(a.localDate) || b.createdAt - a.createdAt);
  const add = () => openSheet({ type: 'journal', substanceId: id });
  return (
    <Page title="Denník" back={`/latka/${id}`} action={list.length > 0 && <button className="btn small primary" onClick={add}><Plus size={18} aria-hidden />Nový zápis</button>}>
      <p className="muted">{sub.name}</p>
      {!list.length ? <Empty title="Zatiaľ žiadny zápis" action={<button className="btn primary" onClick={add}>Napísať prvý zápis</button>}>Zaznamenaj si náladu, chuť, spúšťače a to, čo ti pomohlo.</Empty> : (
        <div className="journal">{list.map((j) => (
          <button key={j.id} className="panel" onClick={() => openSheet({ type: 'journal', substanceId: id, journalId: j.id })}>
            <strong>{formatWithWeekday(j.localDate)}</strong>
            {(j.mood || j.craving !== null) && <span className="muted">{[j.mood && MOODS[j.mood - 1], j.craving !== null && `chuť ${j.craving}/10`].filter(Boolean).join(', ')}</span>}
            {j.notes && <p>{j.notes}</p>}
            {j.triggers && <p><b>Spúšťače:</b> {j.triggers}</p>}
            {j.helped && <p><b>Pomohlo:</b> {j.helped}</p>}
            {j.observations && <p><b>Postrehy:</b> {j.observations}</p>}
          </button>
        ))}</div>
      )}
    </Page>
  );
}

import { useEffect, useRef, useState } from 'react';
import { BACKUP_VERSION, BackupError, createBackup, isEncryptedBackup, readBackup, type ParsedBackup } from '../data/backup';
import { MIN_PASSPHRASE } from '../data/crypto';
import { snapshotProblems } from '../data/validate';
import { calculate } from '../domain/calc';
import { formatDate, localDateOf, today } from '../domain/dates';
import { CURRENCIES, formatExact, formatNumber } from '../domain/format';
import Decimal from 'decimal.js';
import type { Settings as Prefs, Snapshot } from '../domain/types';
import { changePassphrase, disableLock, enableLock, getState, lockNow, replaceAll, updateSettings, useStore, wipeEverything } from '../state/store';
import { checkForUpdate, isStandalone } from '../pwa';
import { ask, attempt, Dialog, Field, Page, Section, toast } from '../ui/ui';
import { saveFile } from '../ui/files';
import { go } from '../router';

export function Settings({ section }: { section?: string }) {
  const { settings, hasLock, unreadable, data } = useStore((s) => s);
  const [dialog, setDialog] = useState<'lock-on' | 'lock-off' | 'lock-change' | 'export' | 'import' | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState<number | null>(null);
  const backupRef = useRef<HTMLDivElement>(null);
  const put = (p: Partial<Prefs>) => void attempt(() => updateSettings(p));

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted, () => undefined);
    void navigator.storage?.estimate?.().then((e) => setUsage(e.usage ?? null), () => undefined);
  }, []);
  useEffect(() => {
    if (section === 'zaloha') backupRef.current?.scrollIntoView();
  }, [section]);

  const persist = async () => {
    const ok = (await navigator.storage?.persist?.().catch(() => false)) ?? false;
    setPersisted(ok);
    toast(ok ? 'Trvalé úložisko povolené' : 'Prehliadač trvalé úložisko nepovolil. Zálohuj pravidelne.', { kind: ok ? 'ok' : 'info', ms: 6000 });
  };
  const check = () => {
    const d = getState().data;
    const wrong = d.entries.filter((e) => {
      try {
        return !new Decimal(calculate(e).value).eq(e.amount);
      } catch {
        return true;
      }
    }).length;
    const problems = snapshotProblems(d);
    if (wrong) problems.push(`Pri ${wrong} záznamoch nesedí uložený výpočet.`);
    if (unreadable) problems.push(`${unreadable} záznamov sa nepodarilo prečítať.`);
    void ask({ title: problems.length ? 'Kontrola našla problém' : 'Údaje sú v poriadku', body: problems.length ? `${problems.join(' ')} Nič sa nezmazalo.` : `Skontrolované: ${counts(d)}.`, confirm: 'Rozumiem', cancel: 'Zavrieť' });
  };
  const wipe = async () => {
    if (!(await ask({ title: 'Vymazať všetky údaje?', body: 'Zmažú sa všetky látky, záznamy, denník aj nastavenia v tomto zariadení. Bez zálohy ich nikto nevie obnoviť.', confirm: 'Pokračovať', danger: true }))) return;
    if (!(await ask({ title: 'Naozaj vymazať?', body: `Odstráni sa ${counts(data)}.`, confirm: 'Vymazať všetko', danger: true }))) return;
    if (await attempt(wipeEverything, 'Všetky údaje sú vymazané')) go('/', true);
  };
  const update = async () => {
    const r = await checkForUpdate();
    toast({ none: 'Máš najnovšiu verziu', offline: 'Si offline. Skús to znova s pripojením.', found: 'Sťahuje sa nová verzia', unsupported: 'Aktualizácie fungujú len v nasadenej aplikácii.' }[r], { kind: 'info' });
  };

  return (
    <Page title="Nastavenia">
      {unreadable > 0 && <div className="note bad"><p><strong>{unreadable} záznamov sa nepodarilo prečítať.</strong> V databáze ostali nedotknuté. Obnov poslednú zálohu, ak ti niečo chýba.</p></div>}
      <Section title="Vzhľad a formát">
        <div className="settings">
          <label><span>Téma</span><select value={settings.theme} onChange={(e) => put({ theme: e.target.value as Prefs['theme'] })}><option value="dark">Tmavá</option><option value="light">Svetlá</option><option value="system">Podľa zariadenia</option></select></label>
          <label><span>Mena<small>Mení len značku, sumy sa neprepočítajú.</small></span><select value={settings.currency} onChange={(e) => put({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
      </Section>

      <Section title="Zámok aplikácie">
        <p className="muted">{hasLock ? 'Zámok je zapnutý. Záznamy sú v zariadení uložené zašifrované.' : 'Zámok je vypnutý. Záznamy sú v zariadení uložené nezašifrované; samotný prehliadač ich nešifruje.'}</p>
        {hasLock ? <>
          <div className="settings"><label><span>Zamknúť po odchode z aplikácie</span><select value={settings.autoLockMinutes} onChange={(e) => put({ autoLockMinutes: Number(e.target.value) })}><option value={0}>Ihneď</option><option value={1}>Po 1 minúte</option><option value={5}>Po 5 minútach</option><option value={15}>Po 15 minútach</option><option value={60}>Po hodine</option></select></label></div>
          <div className="stack"><button className="btn" onClick={() => void lockNow()}>Zamknúť teraz</button><button className="btn" onClick={() => setDialog('lock-change')}>Zmeniť heslo</button><button className="btn ghost-danger" onClick={() => setDialog('lock-off')}>Vypnúť zámok</button></div>
        </> : <button className="btn" onClick={() => setDialog('lock-on')}>Zapnúť zámok</button>}
      </Section>

      <div ref={backupRef}><Section title="Zálohy">
        <p className="muted">{settings.lastBackupAt ? `Posledná záloha: ${formatDate(localDateOf(new Date(settings.lastBackupAt)))}, ${settings.lastBackupEncrypted ? 'šifrovaná' : 'nešifrovaná'}.` : 'Zatiaľ nemáš zálohu.'} Zálohu ukladáš ty, aplikácia ju nikam neposiela.</p>
        <div className="stack"><button className="btn primary" onClick={() => setDialog('export')}>Vytvoriť zálohu</button><button className="btn" onClick={() => setDialog('import')}>Obnoviť zo zálohy</button></div>
        <div className="settings"><label><span>Pripomínať zálohu</span><select value={settings.reminderDays} onChange={(e) => put({ reminderDays: Number(e.target.value), reminderSnoozedUntil: null })}><option value={7}>Každý týždeň</option><option value={14}>Každé 2 týždne</option><option value={30}>Každý mesiac</option><option value={0}>Nikdy</option></select></label></div>
      </Section></div>

      <Section title="Úložisko">
        <dl className="table">
          <div><dt>Uložené</dt><dd>{counts(data)}</dd></div>
          {usage !== null && <div><dt>Zabraté miesto vrátane aplikácie</dt><dd>{formatNumber(usage / 1_048_576, 1)}{'\u00a0'}MB</dd></div>}
          {persisted !== null && <div><dt>Trvalé úložisko</dt><dd>{persisted ? 'povolené' : 'nepovolené'}</dd></div>}
        </dl>
        <p className="hint">Aj trvalé úložisko môžeš stratiť: odstránením aplikácie z plochy, vymazaním údajov Safari alebo zásahom systému. Jedinou istotou je záloha uložená inde.</p>
        <div className="stack">{persisted === false && <button className="btn" onClick={persist}>Požiadať o trvalé úložisko</button>}<button className="btn" onClick={check}>Skontrolovať údaje</button></div>
      </Section>

      <Section title="Inštalácia na iPhone">
        {isStandalone() ? <p className="muted">CLEAR. máš nainštalovanú.</p> : <ol className="steps"><li>Otvor túto stránku v Safari.</li><li>Ťukni na Zdieľať.</li><li>Vyber Pridať na plochu.</li><li>Potvrď názov CLEAR.</li><li>Spúšťaj ju z plochy. Prvýkrát s internetom, potom funguje aj bez neho.</li></ol>}
        <button className="btn" onClick={update}>Skontrolovať aktualizáciu</button>
      </Section>

      <Section title="Súkromie">
        <p>Bez účtu, reklám, analytiky a cloudu. Látky, spotreba, denník aj výpočty ostávajú v tomto zariadení. Zo servera sa sťahujú len súbory samotnej aplikácie.</p>
        <p className="muted">Poskytovateľ hostingu (GitHub Pages) pri sťahovaní vidí bežné technické údaje, napríklad IP adresu. Tvoje záznamy nevidí.</p>
      </Section>
      <Section title="Zdravie">
        <p>CLEAR. je osobný denník, nie zdravotnícka pomôcka. Neurčuje dávky ani postup vysadenia. Pri alkohole, benzodiazepínoch či opioidoch môže náhle vysadenie ohroziť život; porozprávaj sa najprv s lekárom. V tiesni volaj 112.</p>
      </Section>
      <Section title="Vymazanie"><button className="btn ghost-danger" onClick={wipe}>Vymazať všetky údaje</button></Section>
      <p className="muted center">CLEAR. {__APP_VERSION__}</p>

      {dialog === 'export' && <ExportDialog onClose={() => setDialog(null)} hasLock={hasLock} />}
      {dialog === 'import' && <ImportDialog onClose={() => setDialog(null)} />}
      {(dialog === 'lock-on' || dialog === 'lock-off' || dialog === 'lock-change') && <LockDialog kind={dialog} onClose={() => setDialog(null)} />}
    </Page>
  );
}

const counts = (d: Snapshot) => `látky: ${formatExact(d.substances.length)}, spotreba: ${formatExact(d.entries.length)}, označené dni: ${formatExact(d.days.length)}, denník: ${formatExact(d.journal.length)}`;
const Password = ({ label, value, onChange, error, fresh, hint }: { label: string; value: string; onChange: (v: string) => void; error?: string | false | null; fresh?: boolean; hint?: string }) => (
  <Field label={label} error={error} hint={hint}><input type="password" value={value} autoComplete={fresh ? 'new-password' : 'current-password'} autoCapitalize="off" onChange={(e) => onChange(e.target.value)} /></Field>
);
const weak = (p: string) => (p.length < MIN_PASSPHRASE ? `Aspoň ${MIN_PASSPHRASE} znakov.` : null);

function LockDialog({ kind, onClose }: { kind: 'lock-on' | 'lock-off' | 'lock-change'; onClose: () => void }) {
  const [old, setOld] = useState('');
  const [pass, setPass] = useState('');
  const [again, setAgain] = useState('');
  const [aware, setAware] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const setsNew = kind !== 'lock-off';
  const ready = (kind === 'lock-on' || old) && (!setsNew || (!weak(pass) && pass === again && aware));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    try {
      if (kind === 'lock-on') await enableLock(pass);
      else if (kind === 'lock-off') await disableLock(old);
      else await changePassphrase(old, pass);
      toast({ 'lock-on': 'Zámok zapnutý, údaje sú zašifrované', 'lock-off': 'Zámok vypnutý', 'lock-change': 'Heslo zmenené' }[kind]);
      onClose();
    } catch (x) {
      setError(x instanceof Error && x.name === 'WrongPassphraseError' ? x.message : 'Zmenu sa nepodarilo uložiť. Pôvodné nastavenie ostalo.');
      setBusy(false);
    }
  };
  return (
    <Dialog title={{ 'lock-on': 'Zapnúť zámok', 'lock-off': 'Vypnúť zámok', 'lock-change': 'Zmeniť heslo' }[kind]} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        {kind !== 'lock-on' && <Password label="Súčasné heslo" value={old} onChange={setOld} error={error} />}
        {setsNew && <>
          <Password fresh label="Nové heslo" value={pass} onChange={setPass} error={pass && weak(pass)} hint="Najlepšie sú štyri a viac náhodných slov." />
          <Password fresh label="Zopakuj heslo" value={again} onChange={setAgain} error={again && again !== pass && 'Heslá sa nezhodujú.'} />
          <div className="note bad"><p><strong>Zabudnuté heslo sa nedá obnoviť.</strong> Bez neho sa k zašifrovaným údajom nedostaneš ty ani nikto iný. Pred zapnutím si urob zálohu.</p></div>
          <label className="check"><input type="checkbox" checked={aware} onChange={(e) => setAware(e.target.checked)} /><span>Rozumiem, že heslo nikto neobnoví.</span></label>
        </>}
        {kind === 'lock-off' && <p>Záznamy sa dešifrujú a ďalej budú uložené nezašifrované.</p>}
        {kind === 'lock-on' && error && <p className="hint err" role="alert">{error}</p>}
        <button className={`btn ${kind === 'lock-off' ? 'danger' : 'primary'}`} disabled={!ready || busy}>{busy ? 'Pracujem…' : { 'lock-on': 'Zapnúť zámok', 'lock-off': 'Vypnúť zámok', 'lock-change': 'Zmeniť heslo' }[kind]}</button>
      </form>
    </Dialog>
  );
}

function ExportDialog({ onClose, hasLock }: { onClose: () => void; hasLock: boolean }) {
  const [encrypted, setEncrypted] = useState(true);
  const [pass, setPass] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<string | null>(null);
  const ready = !encrypted || (!weak(pass) && pass === again);
  const name = `clear-zaloha-${today()}.json`;
  const prepare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    await attempt(async () => setFile(await createBackup(getState().data, encrypted ? pass : null)));
    setBusy(false);
  };
  // Uloženie je samostatné ťuknutie: iOS otvorí zdieľanie len ako priamu reakciu naň.
  const save = async () => {
    if (!(await saveFile(name, file!))) return;
    await attempt(() => updateSettings({ lastBackupAt: Date.now(), lastBackupVersion: BACKUP_VERSION, lastBackupEncrypted: encrypted, reminderSnoozedUntil: null }), 'Záloha odovzdaná na uloženie');
    onClose();
  };
  if (file) return (
    <Dialog title="Záloha je pripravená" subtitle={name} onClose={onClose}>
      <p>Ulož súbor mimo tohto zariadenia alebo do aplikácie Súbory. {encrypted ? 'Heslo k zálohe si odlož zvlášť; bez neho sa neotvorí.' : 'Súbor nie je šifrovaný, prečíta ho každý, kto ho získa.'}</p>
      <button className="btn primary" onClick={save}>Uložiť súbor</button>
    </Dialog>
  );
  return (
    <Dialog title="Vytvoriť zálohu" onClose={onClose}>
      <form className="form" onSubmit={prepare}>
        <p>Záloha obsahuje všetky látky, záznamy, ciele, poznámky a denník.</p>
        {hasLock ? <p className="muted">Zámok je zapnutý, preto sa dá vytvoriť len šifrovaná záloha.</p>
          : <label className="check"><input type="checkbox" checked={encrypted} onChange={(e) => setEncrypted(e.target.checked)} /><span>Zašifrovať heslom (odporúčané)</span></label>}
        {encrypted ? <>
          <Password fresh label="Heslo k zálohe" value={pass} onChange={setPass} error={pass && weak(pass)} hint="Môže byť iné než heslo zámku. Zabudnuté heslo sa nedá obnoviť." />
          <Password fresh label="Zopakuj heslo" value={again} onChange={setAgain} error={again && again !== pass && 'Heslá sa nezhodujú.'} />
        </> : <div className="note bad"><p>Nešifrovanú zálohu prečíta každý, kto sa k súboru dostane.</p></div>}
        <button className="btn primary" disabled={!ready || busy}>{busy ? 'Pripravujem…' : 'Pripraviť zálohu'}</button>
      </form>
    </Dialog>
  );
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const current = useStore((s) => s.data);
  const [text, setText] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [pass, setPass] = useState('');
  const [parsed, setParsed] = useState<ParsedBackup | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = text !== null && isEncryptedBackup(text);

  const read = async (content: string, password: string | null) => {
    setBusy(true);
    setError('');
    try {
      setParsed(await readBackup(content, password));
    } catch (e) {
      setError(e instanceof BackupError ? e.message : 'Súbor sa nepodarilo prečítať.');
    }
    setBusy(false);
  };
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setParsed(null);
    setError('');
    setFileName(file.name);
    if (file.size > 200_000_000) return setError('Súbor je príliš veľký.');
    const content = await file.text().catch(() => null);
    if (content === null) return setError('Súbor sa nepodarilo prečítať.');
    setText(content);
    if (!isEncryptedBackup(content)) await read(content, null);
  };
  const restore = async () => {
    const before = getState().data;
    const hasData = before.substances.length > 0;
    if (hasData && !(await ask({ title: 'Nahradiť súčasné údaje?', body: `Teraz máš ${counts(before)}. Obnovením ich nahradí obsah zálohy.`, confirm: 'Nahradiť údaje', danger: true }))) return;
    setBusy(true);
    if (await attempt(() => replaceAll(parsed!.data))) {
      toast('Záloha obnovená', hasData ? { ms: 20000, action: { label: 'Vrátiť pôvodné', run: () => void attempt(() => replaceAll(before), 'Pôvodné údaje sú späť') } } : {});
      onClose();
    } else setBusy(false);
  };
  const created = parsed && !Number.isNaN(Date.parse(parsed.createdAt)) ? formatDate(localDateOf(new Date(parsed.createdAt))) : null;
  return (
    <Dialog title="Obnoviť zo zálohy" onClose={onClose}>
      <div className="form">
        <label className="file btn"><input type="file" accept=".json,application/json" onChange={(e) => void pick(e.target.files?.[0])} />{fileName || 'Vybrať súbor zálohy'}</label>
        {locked && !parsed && <form className="form" onSubmit={(e) => { e.preventDefault(); void read(text, pass); }}>
          <Password label="Heslo k zálohe" value={pass} onChange={setPass} /><button className="btn primary" disabled={!pass || busy}>{busy ? 'Otváram…' : 'Otvoriť zálohu'}</button>
        </form>}
        {error && <p className="hint err" role="alert">{error}</p>}
        {parsed && <>
          <div className="note"><p><strong>Záloha je v poriadku.</strong> {created && `Vytvorená ${created}. `}Obsahuje {counts(parsed.data)}.</p></div>
          {current.substances.length > 0 && <p>Obnovenie nahradí všetko, čo je teraz v aplikácii. Pre istotu si najprv vytvor zálohu súčasného stavu.</p>}
          <button className="btn primary" disabled={busy} onClick={restore}>Obnoviť údaje</button>
        </>}
      </div>
    </Dialog>
  );
}

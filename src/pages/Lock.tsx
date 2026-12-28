import { useState } from 'react';
import { WrongPassphraseError } from '../data/crypto';
import { unlock, wipeEverything } from '../state/store';
import { Wordmark } from '../ui/icons';
import { ask, attempt, Field } from '../ui/ui';

export function LockScreen() {
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pass || busy) return;
    setBusy(true);
    setError('');
    try {
      await unlock(pass);
    } catch (x) {
      setError(x instanceof WrongPassphraseError ? 'Nesprávne heslo. Skús to znova.' : 'Údaje sa nepodarilo odomknúť.');
      setBusy(false);
    }
  };
  const forgot = async () => {
    if (!(await ask({ title: 'Zabudnuté heslo', body: 'Heslo sa nedá obnoviť. Môžeš vymazať zašifrované údaje, začať odznova a potom obnoviť zálohu, ak ju máš.', confirm: 'Vymazať údaje', danger: true }))) return;
    if (await ask({ title: 'Naozaj vymazať?', body: 'Všetky záznamy v tomto zariadení sa natrvalo stratia.', confirm: 'Vymazať všetko', danger: true })) await attempt(wipeEverything, 'Údaje sú vymazané');
  };
  return (
    <main className="lock">
      <Wordmark />
      <form className="form" onSubmit={submit}>
        <Field label="Heslo" error={error}><input type="password" autoFocus autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
        <button className="btn primary" disabled={!pass || busy}>{busy ? 'Odomykám…' : 'Odomknúť'}</button>
      </form>
      <button className="link" onClick={forgot}>Zabudnuté heslo</button>
    </main>
  );
}

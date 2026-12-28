# Privacy and security

## What leaves the device

Nothing you enter. The only requests the app makes are downloads of its own static files from GitHub Pages. The page's Content Security Policy tells the browser to block connections to any other address, and the browser tests check every request.

A backup leaves the app only when you save or share the file yourself.

GitHub, as the hosting provider, can receive ordinary request data such as IP address, time and browser type. It also shows the source code to everyone, because the repository is public.

## Without the app lock

Records are stored readable in IndexedDB. IndexedDB does not encrypt its contents. Protection then depends on the phone's own passcode and encryption.

## With the app lock

| Step | Method |
|---|---|
| Passphrase → wrapping key | PBKDF2, SHA-256, 600,000 iterations, random 16-byte salt |
| Wrapping key → data key | AES-256-GCM. The data key is random and stored only in wrapped form |
| Data key → each record | AES-256-GCM with a new random 12-byte IV, bound to the record's table and id |

The passphrase is never stored. While unlocked, the data key exists only in memory and cannot be exported by page scripts. Locking discards it together with the decrypted records.

**Encrypted:** substances, consumption, daily statuses, notes, journal, goals, prices.

**Still visible to someone who can read the browser's files:** the number of records in each table, their random ids and approximate sizes, whether the lock is on, the salt and iteration count, and settings: theme, currency, auto-lock time, backup reminders, and the date and type of the last backup.

## Limits you should know

- A forgotten passphrase cannot be recovered. A backup is the only way back.
- The lock does not protect an unlocked app, a phone with malware, or a weak passphrase.
- When you turn the lock on, old readable records are replaced. The browser may keep traces of deleted data on disk for some time, and the app cannot control that. If this matters to you, turn the lock on before entering anything.
- Whoever controls the GitHub account can publish a changed version of the app. Turn on two-factor authentication there.
- All sites at `YOUR-GITHUB-USERNAME.github.io` share one browser origin. Any other page you publish there could read this app's storage, so do not publish untrusted code under the same account.
- iOS may show a picture of the app in the app switcher. With the lock on, the app hides its content when it goes to the background, but iOS does not guarantee the timing.

## Backups

An encrypted backup uses the same methods with its own password, salt and IV. Changing a single byte makes it unreadable, and the app reports it. A plain backup has a SHA-256 checksum that finds accidental damage but does not prevent deliberate edits. When the lock is on, only encrypted backups can be made.

Restoring checks the format, version, integrity and every record before anything is written. The replacement happens in one database transaction, so it either completes or changes nothing.

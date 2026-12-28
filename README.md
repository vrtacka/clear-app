# CLEAR.

**YOUR PROGRESS. YOUR PRIVACY. YOUR RULES.**

A private tracker for abstinence and gradual reduction of any substance. It is a free Progressive Web App made for iPhone, with a Slovak interface. It has no accounts, ads, analytics or backend. Your records stay on your device, and the app works offline after the first launch.

> CLEAR. is a personal diary, not a medical device. It never suggests doses or reduction schedules. Stopping alcohol, benzodiazepines or opioids suddenly can be dangerous, so talk to a doctor first.

## Put it online (Windows 11, no programming needed)

You need [Node.js LTS](https://nodejs.org) (22.12 or newer), [Git](https://git-scm.com/download/win) and a free GitHub account.

1. On GitHub, create a new **public** repository named exactly `clear-app`. Leave it empty: no README, no .gitignore.
2. In that repository open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Unzip the project. In File Explorer open the `clear-app` folder, right-click an empty area and choose **Open in Terminal**.
4. Install and check the project:

   ```powershell
   npm ci
   npm test
   npm run build
   ```

   If PowerShell says that running scripts is disabled, type `npm.cmd` instead of `npm`.

5. Look at what will become public. The second command lists every file and fails if it finds a backup, a secret or tracking code:

   ```powershell
   git init -b main
   npm run check:privacy -- --list
   ```

6. If you agree with the list, upload it. Replace `YOUR-GITHUB-USERNAME`:

   ```powershell
   git add .
   git status
   git commit -m "CLEAR. 1.0.0"
   git remote add origin https://github.com/YOUR-GITHUB-USERNAME/clear-app.git
   git push -u origin main
   ```

   Git opens your browser to sign in to GitHub. Never type a password or token into a file or a chat. If Git asks who you are, set a name and email first. Both become public with the commit, so use the private `noreply` address from GitHub **Settings → Emails**:

   ```powershell
   git config user.name "Your name"
   git config user.email "ID+username@users.noreply.github.com"
   ```

7. Open the **Actions** tab. When *Deploy to GitHub Pages* is green, the app is at `https://YOUR-GITHUB-USERNAME.github.io/clear-app/`.

Every later push to `main` tests, builds and deploys again. The app then offers the new version and keeps your data.

**Different repository name?** Change `base` in `vite.config.ts`, `id` in `public/manifest.webmanifest`, and the addresses in `playwright.config.ts`.

## Install on iPhone

1. Open the address in **Safari**.
2. Tap **Share** (Zdieľať).
3. Choose **Add to Home Screen** (Pridať na plochu).
4. Confirm the name CLEAR.
5. Launch it from the Home Screen, the first time with internet.

Install it **before** entering data. The Home Screen app has its own storage, so records entered in the Safari tab do not appear there. A backup can move them.

Then go through the [iPhone checklist](docs/IPHONE-CHECKLIST.md) once.

## Your data

- **Storage.** Records are in IndexedDB inside the browser on your device. They are not encrypted unless you turn on the app lock.
- **What can delete it.** Removing the app from the Home Screen, clearing Safari data, or iOS itself. No web app can promise otherwise.
- **Backups.** *Nastavenia → Zálohy → Vytvoriť zálohu* makes one file with everything in it. Keep it outside the phone and use a password. Restoring checks the file first and asks before replacing anything.
- **Forgotten password.** Neither the lock nor a backup password can be recovered by anyone.
- **What GitHub can see.** The public source code, and ordinary request data such as your IP address when the app downloads its files. It never receives your records.

Details: [Privacy and security](docs/PRIVACY-AND-SECURITY.md).

## Development

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app locally at `http://localhost:5173/clear-app/` |
| `npm run build` | Checks types and builds production files into `dist` |
| `npm run preview` | Serves the production build, including offline mode |
| `npm test` | Unit tests: calculations, dates, streaks, statistics, encryption, backups |
| `npm run test:e2e` | Browser tests: whole flows, network inspection, offline, lock, updates |
| `npm run check:privacy` | Audits the files that would be published |

Browser tests need browsers once: `npx playwright install chromium webkit`. To add WebKit, which is the engine closest to Safari:

```powershell
$env:WEBKIT=1; npm run test:e2e
```

The same run is available on GitHub under **Actions → Browser tests → Run workflow**.

```
src/domain   calculations without any UI: units, doses, dates, streaks, statistics, milestones, savings
src/data     IndexedDB, encryption, backups, validation, migrations
src/state    application state and every write
src/ui       shared components and dialogs
src/pages    screens
src/sw.js    offline service worker (the file list is added during the build)
tests        unit and browser tests; demo data exists only here
```

**Changing stored data.** Never edit an existing database version. For record contents, raise `DATA_VERSION` in `src/data/migrations.ts` and add a step. The same step upgrades old backups. For tables, add `this.version(2)` in `src/data/db.ts`.

## How numbers are calculated

- Quantities are stored as decimal text and calculated with decimal arithmetic, so 3 × 0.1 is exactly 0.3.
- Each record keeps its own copy of the dose, unit and price. Changing a product's strength affects only new records.
- Units convert only within mass or within volume. Different kinds of units are never added together.
- An unrecorded day is never counted as zero or as sober, and it ends a sober streak. Today does not, until it is over.
- Averages divide by the days with a known amount, including confirmed zeros. Weekly and monthly averages are the daily average × 7 and × 30.
- Abstinence percentage is sober days ÷ recorded days.
- Each target is valid from its date, so past days are always judged by the target of that time.
- A reduction milestone counts when the average of 7 days, at least 4 of them recorded, reaches it.
- "Calculated content" is the declared content of a product, not what the body absorbed.

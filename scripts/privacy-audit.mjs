// Checks what would be uploaded: lists the files, looks for backups, secrets and tracking code.
// Usage: npm run check:privacy   (add --list to print every file)
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const walk = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => relative('.', join(f.parentPath, f.name)).replaceAll('\\', '/'));
let repo;
try {
  repo = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter((f) => f && existsSync(f));
} catch {
  repo = walk('.').filter((f) => !/^(node_modules|dist|test-results|playwright-report|\.git)\//.test(f));
}
const dist = existsSync('dist') ? walk('dist') : [];
const problems = [];

const FORBIDDEN_NAME = /(^|\/)(clear-zaloha-|\.env)|\.(pem|key|p12|sqlite|db|clear\.json)$/i;
const SECRET = /gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[0-9A-Z]{16}/;
const BACKUP = /"format"\s*:\s*"clear-backup"\s*,\s*"backupVersion"/;
const text = (f) => (/\.(png|woff2|ico)$/.test(f) ? '' : readFileSync(f, 'utf8'));
for (const f of [...repo, ...dist]) {
  if (FORBIDDEN_NAME.test(f)) problems.push(`Forbidden file: ${f}`);
  const t = text(f);
  if (SECRET.test(t)) problems.push(`Possible secret in ${f}`);
  if (BACKUP.test(t)) problems.push(`Backup contents in ${f}`);
}

// Addresses inside bundled libraries are only text in error messages or XML names, never requested.
const TEXT_ONLY = ['www.w3.org', 'react.dev', 'dexie.org', 'bit.ly', 'github.com', 'redux.js.org', 'redux-toolkit.js.org', 'goo.gl', 'mikemcl.github.io', 'recharts.github.io', 'recharts.org', 'tinyurl.com'];
for (const f of dist) {
  const t = text(f);
  for (const [, host] of t.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) if (!TEXT_ONLY.includes(host)) problems.push(`Unknown address ${host} in ${f}`);
  for (const api of ['XMLHttpRequest', 'sendBeacon', 'WebSocket(', 'EventSource(', 'RTCPeerConnection', 'google-analytics', 'gtag(']) if (t.includes(api)) problems.push(`${api} found in ${f}`);
  if (f !== 'dist/sw.js' && /(?<![.\w$])fetch\(/.test(t)) problems.push(`fetch() found in ${f}`);
}
if (dist.length && !readFileSync('dist/index.html', 'utf8').includes('Content-Security-Policy')) problems.push('dist/index.html has no Content-Security-Policy');

console.log(`Repository files: ${repo.length}, deployed files: ${dist.length || 'not built yet'}`);
if (process.argv.includes('--list')) console.log(repo.map((f) => `  ${f}`).join('\n'));
if (problems.length) {
  console.error(`\nProblems found:\n${[...new Set(problems)].map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('OK: no backups, secrets, tracking code or unexpected addresses.');

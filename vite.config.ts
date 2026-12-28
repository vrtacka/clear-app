import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

/** Prehliadač sám zablokuje akékoľvek spojenie mimo vlastnej domény aplikácie. */
const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'",
  "connect-src 'self'", "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ');

function csp(): Plugin {
  return {
    name: 'clear-csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  };
}

/** Po builde vytvorí sw.js so zoznamom všetkých súborov a verziou podľa ich obsahu. */
function serviceWorker(): Plugin {
  let out = 'dist';
  return {
    name: 'clear-service-worker',
    apply: 'build',
    configResolved: (c) => void (out = c.build.outDir),
    closeBundle() {
      const files = (readdirSync(out, { recursive: true, withFileTypes: true }))
        .filter((f) => f.isFile() && !['sw.js', '.nojekyll'].includes(f.name))
        .map((f) => relative(out, join(f.parentPath, f.name)).replaceAll('\\', '/'))
        .sort();
      const source = readFileSync('src/sw.js', 'utf8');
      const hash = createHash('sha256').update(source);
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
      writeFileSync(join(out, 'sw.js'), source.replace("clear-static-__VERSION__'", `clear-static-${hash.digest('hex').slice(0, 12)}'`).replace('FILES = __FILES__', `FILES = ${JSON.stringify(files)}`));
    },
  };
}

export default defineConfig({
  // Musí sa zhodovať s názvom repozitára na GitHube.
  base: '/clear-app/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react(), csp(), serviceWorker()],
  build: { target: 'safari16.4', modulePreload: { polyfill: false }, assetsInlineLimit: 0, chunkSizeWarningLimit: 700 },
});

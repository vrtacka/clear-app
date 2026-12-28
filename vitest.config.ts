import { defineConfig } from 'vitest/config';

// Testy bežia v slovenskom časovom pásme, kde sa mení letný čas.
process.env.TZ = 'Europe/Bratislava';
export default defineConfig({ test: { include: ['tests/unit/**/*.test.ts'], environment: 'node', testTimeout: 30_000 } });

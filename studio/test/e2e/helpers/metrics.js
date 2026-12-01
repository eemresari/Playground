// Ölçüm yazıcı (K27): test-results/f5-metrics.json içine { [anahtar]: değer } birleştirir (eşik değil, rapora).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { e2e } from '../e2e.config.js';

const file = () => resolve(e2e.appRoot, e2e.paths.metrics);

export function recordMetric(key, value) {
  const p = file();
  mkdirSync(dirname(p), { recursive: true });
  const doc = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
  doc[key] = value;
  writeFileSync(p, JSON.stringify(doc, null, 2) + '\n');
}

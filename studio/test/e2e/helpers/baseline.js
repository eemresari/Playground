// Baseline: JSON imzaları (studio/test/baselines/<ad>.json). Normal koşuda yoksa test DÜŞER, sessizce yazmaz.
// Yazma yalnız `npm run test:e2e:update` (playwright --update-snapshots=all; testInfo.config.updateSnapshots 'all'/'changed').
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { e2e } from '../e2e.config.js';

export const platformId = () => `${process.platform}-${process.arch}`;
const sharedPath = (name) => join(e2e.paths.baselines, `${name}.json`);
const platformPath = (name) => join(e2e.paths.baselines, platformId(), `${name}.json`);

/**
 * Okuma yolu: bu platformun klasörü (baselines/<platform>/) varsa o, yoksa ortak dosya (baselines/). ADR-0013 madde 5:
 * ortak baseline tutuyorsa ortak kalır; tutmayan platform kendi klasörünü `test:e2e:update` ile üretir.
 */
export const baselinePath = (name) => (existsSync(platformPath(name)) ? platformPath(name) : sharedPath(name));

export const isUpdateRun = (testInfo) => ['all', 'changed'].includes(testInfo.config.updateSnapshots);

/**
 * Baseline'ı okur. Eksikse hata. `env` ({ adapter, testInfo }) verilirse baseline'ın üretildiği platform/adapter bu
 * makineyle karşılaştırılır; uyuşmazlık testi DÜŞÜRMEZ ama annotation + konsol uyarısı verir.
 */
export function readBaseline(name, env) {
  const p = baselinePath(name);
  if (!existsSync(p)) {
    throw new Error(`Baseline yok: ${p}\n  Bilinçli üretmek için: npm run test:e2e:update (gerekçeyi faz raporuna yaz)`);
  }
  const doc = JSON.parse(readFileSync(p, 'utf8'));
  if (env) warnOnEnvMismatch(name, doc, env);
  return doc;
}

export function warnOnEnvMismatch(name, doc, { adapter, testInfo }) {
  const here = `${platformId()} / ${adapter}`;
  const there = `${doc.platform} / ${doc.adapter}`;
  if (here === there) return false;
  const msg = `UYARI: ${name} baseline'ı ${there} üzerinde üretildi, bu makine ${here}. Tutmazsa: bu makinede \`npm run test:e2e:update\` ile platforma özel baseline üret (baselines/${platformId()}/).`;
  console.warn(`[baseline] ${msg}`);
  testInfo?.annotations.push({ type: 'baseline-uyari', description: msg });
  return true;
}

const git = (args) => execFileSync('git', args, { cwd: e2e.appRoot, encoding: 'utf8', shell: false });
function gitHead() {
  try {
    return git(['rev-parse', '--short', 'HEAD']).trim();
  } catch {
    return 'bilinmiyor';
  }
}
/** Çalışma ağacı kirli mi (commit edilmemiş değişiklik ya da izlenmeyen dosya var): baseline HEAD'den üretilmemiş olabilir. */
function gitDirty() {
  try {
    // Baseline dosyalarının kendisi sayılmaz: aynı güncelleme koşusunda önce yazılan baseline ağacı kirletmesin.
    return git(['status', '--porcelain'])
      .split('\n')
      .some((l) => l.trim() && !/(^|\/)test\/baselines\//.test(l.slice(3)));
  } catch {
    return null;
  }
}

/** Üst veri + değerler + tolerans ile yazar. meta: { browser, adapter, url, scene } */
export function writeBaseline(name, { meta, values, tolerance, repeats, spread }) {
  const doc = {
    ad: name,
    commit: gitHead(),
    dirty: gitDirty(),
    tarih: new Date().toISOString(),
    platform: `${process.platform}-${process.arch}`,
    tarayici: meta.browser,
    adapter: meta.adapter,
    url: meta.url,
    sahne: meta.scene,
    seed: e2e.seed,
    tekrar: repeats,
    degerler: values,
    ...(spread ? { yayilim: spread } : {}),
    tolerans: tolerance,
  };
  // Yazma: ortak baseline başka platformda üretilmişse bu platformun klasörüne; yoksa/aynıysa ortak dosyaya
  let p = sharedPath(name);
  if (existsSync(p) && JSON.parse(readFileSync(p, 'utf8')).platform !== doc.platform) p = platformPath(name);
  else if (existsSync(platformPath(name))) p = platformPath(name);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(doc, null, 2) + '\n');
  return p;
}

/** Üst veri alanları dolu mu (E12). */
export const REQUIRED_FIELDS = ['commit', 'dirty', 'tarih', 'platform', 'tarayici', 'adapter', 'url', 'sahne', 'seed', 'degerler', 'tolerans'];
export function missingFields(doc) {
  return REQUIRED_FIELDS.filter((k) => doc[k] === undefined || doc[k] === null || doc[k] === '');
}

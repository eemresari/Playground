// U-DEP (K21): değişmezler. three 0.181.x, yeni bağımlılıklar tam sürümle sabit, Electron devDependencies'te.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
const pkg = readJson('package.json');
const all = { ...pkg.dependencies, ...pkg.devDependencies };
const EXACT = /^\d+\.\d+\.\d+$/;

describe('bağımlılıklar (U-DEP, K21)', () => {
  it('K21 U-DEP-1 kurulu three sürümü 0.181.x (ADR-0005)', () => {
    expect(readJson('node_modules/three/package.json').version).toMatch(/^0\.181\.\d+$/);
    expect(pkg.dependencies.three).toMatch(/^[\^~]?0\.181\./);
  });

  it('K21 U-DEP-2 electron, electron-builder, ws, qrcode, jsqr tam sürümle sabit (^/~ yok)', () => {
    for (const name of ['electron', 'electron-builder', 'ws', 'qrcode', 'jsqr']) {
      expect(all[name], `${name} yok`).toBeTruthy();
      expect(all[name], `${name}: ${all[name]}`).toMatch(EXACT);
    }
  });

  it('K21 U-DEP-3 electron ve electron-builder devDependencies\'te (dependencies\'te değil)', () => {
    for (const name of ['electron', 'electron-builder']) {
      expect(pkg.devDependencies?.[name], `${name} devDependencies'te değil`).toBeTruthy();
      expect(pkg.dependencies?.[name], `${name} dependencies'te`).toBeUndefined();
    }
  });

  it('K21 U-DEP-4 ana sürecin çalışma anı bağımlılıkları (ws, qrcode) dependencies\'te', () => {
    expect(pkg.dependencies.ws).toBeTruthy();
    expect(pkg.dependencies.qrcode).toBeTruthy();
  });

  it('K21 U-DEP-5 kurulu sürümler package.json ile eşleşir (electron, ws, qrcode, jsqr)', () => {
    for (const name of ['electron', 'ws', 'qrcode', 'jsqr']) {
      expect(readJson(`node_modules/${name}/package.json`).version, name).toBe(all[name]);
    }
  });

  it('F4 U-DEP-6 lab deneme paketleri devDependencies\'te, tam sürümle ve kurulu sürüm eşleşiyor', () => {
    const lab = ['meyda', 'realtime-bpm-analyzer', 'web-audio-beat-detector', 'dockview-core', 'immer', 'valibot', 'msdf-bmfont-xml'];
    for (const name of lab) {
      expect(pkg.devDependencies?.[name], `${name} devDependencies'te değil`).toMatch(EXACT);
      expect(pkg.dependencies?.[name], `${name} dependencies'te (ürüne girmemeli)`).toBeUndefined();
      expect(readJson(`node_modules/${name}/package.json`).version, name).toBe(pkg.devDependencies[name]);
    }
  });
});

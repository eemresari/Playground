// blackout.test.js: F9 T35 karartma çekirdeği (saf durum + yapı kuralları). GPU yok; piksel kontrolü e2e'de (E111).
import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createBlackout } from '../../../src/core/render/safety.js';
import { serialize } from '../../../src/core/project/file.js';
import { config, registry } from './fixtures.js';
import { createStore } from '../../../src/core/graph/index.js';

const ROOT = path.resolve(import.meta.dirname, '../../../src');

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('createBlackout', () => {
  it('açılışta kapalı; set/toggle yeni durumu döndürür', () => {
    const b = createBlackout();
    expect(b.get()).toBe(false);
    expect(b.set(true)).toBe(true);
    expect(b.get()).toBe(true);
    expect(b.toggle()).toBe(false);
    expect(b.toggle()).toBe(true);
    expect(b.set(false)).toBe(false);
  });

  it('geçersiz girdi Boolean(on) ile çevrilir', () => {
    const b = createBlackout();
    expect(b.set('evet')).toBe(true);
    expect(b.set(0)).toBe(false);
    expect(b.set(undefined)).toBe(false);
    expect(b.set({})).toBe(true);
    expect(b.set(null)).toBe(false);
  });

  it('subscribe yalnız değişimde çağrılır, abonelikten çıkılır, hatalı abone diğerlerini engellemez', () => {
    const b = createBlackout();
    const fn = vi.fn();
    const off = b.subscribe(fn);
    b.set(false); // değişim yok
    expect(fn).not.toHaveBeenCalled();
    b.set(true);
    b.toggle();
    expect(fn.mock.calls).toEqual([[true], [false]]);
    off();
    b.toggle();
    expect(fn).toHaveBeenCalledTimes(2);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const ok = vi.fn();
    b.subscribe(() => {
      throw new Error('x');
    });
    b.subscribe(ok);
    b.toggle();
    expect(ok).toHaveBeenCalledTimes(1);
    expect(() => b.subscribe(null)).toThrow(TypeError);
  });

  it('serileştirmeye girmez: karartmalı/karartmasız aynı bayt, store dirty/undo değişmez', () => {
    const store = createStore({ registry, config });
    const b = createBlackout();
    const before = serialize(store.state, { registry, config });
    const hist = store.history?.length ?? null;
    b.set(true);
    expect(serialize(store.state, { registry, config })).toBe(before);
    expect(store.history?.length ?? null).toBe(hist);
    expect(before).not.toMatch(/blackout/i);
  });

  it('config: kısayol anahtarı tanımlı', () => {
    expect(config.safety.blackout.shortcutKey).toBe('b');
  });

  it('operatör dizininde ve ctx kaynağında `blackout` dizgesi yok (ADR-0018 §4)', () => {
    const hits = walk(path.join(ROOT, 'operators'))
      .filter((f) => /\.(js|json|md|wgsl|glsl)$/.test(f))
      .filter((f) => /blackout/i.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
    const idx = readFileSync(path.join(ROOT, 'core/render/index.js'), 'utf8');
    const start = idx.indexOf('const context = Object.freeze');
    const ctxBlock = idx.slice(start, idx.indexOf('});', start));
    expect(ctxBlock).not.toMatch(/blackout/i);
  });
});

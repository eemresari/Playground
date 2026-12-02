// F9 T41: --smoke raporu (saf parça): yol türetme, sonda betiği, ok kararı/eşikler, ağ sayacı. K75–K79.
import { describe, it, expect } from 'vitest';
import { buildReport, createNetCounter, formatReport, probePaths, probeScript } from '../../../electron/lib/smokeProbe.js';
import { shell } from '../../../electron/config.js';
import { config as appConfig } from '../../../src/config.js';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const smoke = shell.smoke;
const paths = probePaths(appConfig, smoke);
const origin = 'studio://app';
const good = () => ({
  href: 'studio://app/index.html',
  webgpu: true,
  h264: 'probably',
  fps: 60,
  frames: 120,
  fetches: {
    wasm: { url: 'studio://app/w.wasm', status: 200, type: 'application/wasm' },
    model: { url: 'studio://app/m.task', status: 200, type: 'application/octet-stream' },
    draco: { url: 'studio://app/d.wasm', status: 200, type: 'application/wasm' },
    varlik: { url: 'varlik://depo/x', status: 404, type: 'text/plain' },
  },
});
const run = (over = {}) =>
  buildReport({ probe: good(), ready: true, startUrl: `${origin}/index.html`, appOrigin: origin, netRequests: 0, elapsedMs: 5000.4, smoke, paths, ...over });

describe('probePaths', () => {
  it("yollar src/config.js'ten türer ve public/ altında bulunur (dosya adları smoke config'inde)", () => {
    expect(paths.wasm).toBe('mediapipe/wasm/vision_wasm_internal.wasm');
    expect(paths.model).toBe(appConfig.models.hand.path);
    expect(paths.draco).toBe('decoders/draco/draco_decoder.wasm');
    expect(paths.varlik).toBe('varlik://depo/gecersiz-id');
    const pub = resolve(import.meta.dirname, '../../../public');
    for (const k of ['wasm', 'model', 'draco']) if (existsSync(pub)) expect(existsSync(resolve(pub, paths[k]))).toBe(true);
  });
  it('bilinmeyen model anahtarı hata verir', () => {
    expect(() => probePaths(appConfig, { probe: { ...smoke.probe, modelKey: 'yok' } })).toThrow();
  });
});

describe('probeScript', () => {
  it('geçerli, kanca dizgesi içermeyen betik; yollar ve pencere gömülü', () => {
    const src = probeScript({ paths, h264Type: smoke.probe.h264Type, fpsWindowMs: smoke.fpsWindowMs });
    expect(() => new Function(`return ${src}`)).not.toThrow();
    for (const w of shell.build.hookStrings) expect(new RegExp(`\\b${w}\\b`).test(src)).toBe(false);
    expect(src).toContain(paths.wasm);
    expect(src).toContain('requestAnimationFrame');
  });
});

describe('buildReport', () => {
  it('her şey eşikte → ok, failed boş, tek satır [smoke] JSON', () => {
    const r = run();
    expect(r.ok).toBe(true);
    expect(r.failed).toEqual([]);
    expect(r.elapsedMs).toBe(5000);
    const line = formatReport(r);
    expect(line.startsWith('[smoke] {')).toBe(true);
    expect(line.includes('\n')).toBe(false);
    expect(JSON.parse(line.slice('[smoke] '.length)).ok).toBe(true);
  });
  it('h264 maybe geçer, boş dize düşer', () => {
    expect(run({ probe: { ...good(), h264: 'maybe' } }).ok).toBe(true);
    expect(run({ probe: { ...good(), h264: '' } }).failed).toEqual(['h264']);
  });
  it('fps bilgi amaçlı: 50 uyarısız, 49.9 yalnız uyarı (ok düşmez)', () => {
    const a = run({ probe: { ...good(), fps: 50 } });
    expect(a.ok).toBe(true);
    expect(a.warnings).toEqual([]);
    const b = run({ probe: { ...good(), fps: 49.9 } });
    expect(b.ok).toBe(true);
    expect(b.failed).toEqual([]);
    expect(b.warnings).toEqual(['fps']);
  });
  it('webgpu yok, wasm yanlış content-type, model 404, draco ağ hatası', () => {
    const p = good();
    p.webgpu = false;
    p.fetches.wasm.type = 'text/plain';
    p.fetches.model.status = 404;
    p.fetches.draco = { url: 'u', status: 0, type: '', error: 'Failed to fetch' };
    expect(run({ probe: p }).failed).toEqual(['webgpu', 'wasm', 'model', 'draco']);
  });
  it('varlik: 4xx geçer; 0 (ağ hatası), 200 ve 500 düşer', () => {
    for (const [status, ok] of [[404, true], [400, true], [0, false], [200, false], [500, false]]) {
      const p = good();
      p.fetches.varlik.status = status;
      expect(run({ probe: p }).ok).toBe(ok);
    }
  });
  it('startUrl studio://app dışındaysa düşer (paketlide STUDIO_URL yok sayılmalı)', () => {
    expect(run({ startUrl: 'http://example.com/' }).failed).toEqual(['startUrl']);
    expect(run({ startUrl: 'http://localhost:5280/' }).failed).toEqual(['startUrl']);
  });
  it('dış ağ isteği (netRequests > 0) düşer', () => {
    expect(run({ netRequests: 1 }).failed).toEqual(['netRequests']);
  });
  it('hazır olmadı / sonda yok → ok:false', () => {
    const r = run({ probe: null, ready: false });
    expect(r.ok).toBe(false);
    expect(r.failed).toContain('ready');
    expect(r.fps).toBe(0);
    expect(r.wasm).toBeNull();
  });
  it('zaman aşımı → ok:false, timeout işaretli', () => {
    const r = run({ probe: null, ready: false, timedOut: true });
    expect(r.ok).toBe(false);
    expect(r.timedOut).toBe(true);
    expect(r.failed[0]).toBe('timeout');
  });
});

describe('createNetCounter', () => {
  it('studio/varlik/yerel şemalar sayılmaz; http(s)/ws sayılır; şema dökümü tutulur', () => {
    const c = createNetCounter(['studio:', 'varlik:'], smoke.probe.localSchemes);
    for (const u of ['studio://app/a.js', 'varlik://depo/x', 'data:text/plain,1', 'blob:studio://app/uuid', 'devtools://x']) c.add(u);
    expect(c.external).toBe(0);
    c.add('https://example.com/x');
    c.add('ws://localhost:1/');
    c.add('::bozuk::');
    expect(c.external).toBe(3);
    expect(c.schemes['studio:']).toBe(1);
    expect(c.schemes['https:']).toBe(1);
  });
});

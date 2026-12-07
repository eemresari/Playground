// F9 T41: --smoke raporu (saf parça): yol türetme, sonda betiği, ok kararı/eşikler, ağ sayacı. K75–K79.
import { describe, it, expect } from 'vitest';
import { buildReport, formatReport, probePaths } from '../../../electron/lib/smokeProbe.js';
import { shell } from '../../../electron/config.js';
import { config as appConfig } from '../../../src/config.js';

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
  it('webgpu yok, wasm yanlış content-type, model 404, draco ağ hatası', () => {
    const p = good();
    p.webgpu = false;
    p.fetches.wasm.type = 'text/plain';
    p.fetches.model.status = 404;
    p.fetches.draco = { url: 'u', status: 0, type: '', error: 'Failed to fetch' };
    expect(run({ probe: p }).failed).toEqual(['webgpu', 'wasm', 'model', 'draco']);
  });
  it('dış ağ isteği (netRequests > 0) düşer', () => {
    expect(run({ netRequests: 1 }).failed).toEqual(['netRequests']);
  });
});

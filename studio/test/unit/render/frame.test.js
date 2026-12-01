// frame.test.js: F5 düzeltme turu 1 (3a) — çıktı zemini operatör update'inden ve program render'ından SONRA,
// güvenlik bileşiminden ÖNCE yeniden uygulanır; güvenlik bileşimi kurulumdaki yüz ayarlarının kopyasını kullanır.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { runFrame } from '../../../src/core/render/frame.js';
import { applyClear } from '../../../src/core/render/renderer.js';
import { createSafetyComposite, createTestFaceSource } from '../../../src/core/render/safety.js';
import { config } from '../../../src/config.js';

/** setClearColor ve autoClear alanlarını kaydeden sahte renderer. */
function fakeRenderer(log) {
  return {
    autoClear: true,
    autoClearColor: true,
    color: null,
    alpha: null,
    setClearColor(c, a) {
      this.color = c;
      this.alpha = a;
      log.push('clear');
    },
  };
}

describe('(3a) runFrame zemin sırası', () => {
  it('zemin → update → zemin → program → zemin → bileşim', () => {
    const log = [];
    const renderer = fakeRenderer(log);
    runFrame({
      renderer,
      config,
      update: () => log.push('update'),
      drawProgram: () => log.push('program'),
      composite: () => log.push('composite'),
    });
    expect(log).toEqual(['clear', 'update', 'clear', 'program', 'clear', 'composite']);
  });

  it('operatör update\'te ya da program render\'ında zemini değiştirse de bileşim siyah zeminle ve temizlikle çizilir', () => {
    const log = [];
    const renderer = fakeRenderer(log);
    const seen = [];
    const tamper = () => {
      renderer.setClearColor(0xff0000, 0.5);
      renderer.autoClear = false;
      renderer.autoClearColor = false;
    };
    runFrame({
      renderer,
      config,
      update: tamper,
      drawProgram: () => {
        seen.push(['program', renderer.color, renderer.autoClear]);
        tamper(); // ör. onBeforeRender
      },
      composite: () => seen.push(['composite', renderer.color, renderer.alpha, renderer.autoClear, renderer.autoClearColor]),
    });
    expect(seen[0]).toEqual(['program', config.render.clearColor, true]);
    expect(seen[1]).toEqual(['composite', 0x000000, config.render.clearAlpha, true, true]);
  });

  it('update yoksa da sıra korunur; applyClear config\'teki saf siyahı uygular', () => {
    const log = [];
    const renderer = fakeRenderer(log);
    runFrame({ renderer, config, update: null, drawProgram: () => log.push('program'), composite: () => log.push('composite') });
    expect(log).toEqual(['clear', 'clear', 'program', 'clear', 'composite']);
    const r = fakeRenderer([]);
    r.autoClear = false;
    applyClear(r, config);
    expect([r.color, r.alpha, r.autoClear, r.autoClearColor]).toEqual([0x000000, 1, true, true]);
  });
});

describe('(3b) güvenlik bileşimi yüz ayarlarının kopyasını kullanır', () => {
  it('verilen nesne sonradan değiştirilse de kısma değişmez', () => {
    const given = { ...config.safety.face };
    const safety = createSafetyComposite({ source: new THREE.Texture(), faceConfig: given });
    const face = createTestFaceSource();
    safety.setFaceSource(face);
    face.set({ cx: 0, cy: 0, rx: 0.2, ry: 0.3 });
    safety.update(16 / 9);
    expect(safety.dim).toBeCloseTo(config.safety.face.dim, 6);
    given.dim = 0;
    given.dimMin = 0;
    safety.update(16 / 9);
    expect(safety.dim).toBeCloseTo(config.safety.face.dim, 6);
    safety.dispose();
  });
});

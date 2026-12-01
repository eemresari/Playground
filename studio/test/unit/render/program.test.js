// program.test.js: program sahnesi saf yardımcıları (drawingSize) ve createProgram boyut mantığı (Node'da WebGPU'suz).
import { describe, it, expect } from 'vitest';
import { drawingSize, createProgram } from '../../../src/core/render/program.js';
import { config } from '../../../src/config.js';

describe('drawingSize (saf)', () => {
  it('CSS boyutu × piksel oranı, yuvarlanmış tamsayı', () => {
    expect(drawingSize(1280, 720, 1)).toEqual({ w: 1280, h: 720 });
    expect(drawingSize(1280, 720, 2)).toEqual({ w: 2560, h: 1440 });
    expect(drawingSize(1000, 500, 1.5)).toEqual({ w: 1500, h: 750 });
    expect(drawingSize(101, 51, 1.25)).toEqual({ w: 126, h: 64 }); // 126.25 → 126, 63.75 → 64
  });

  it('en az 1×1: sıfır, negatif ya da çok küçük boyutlar 1\'e kıstırılır', () => {
    expect(drawingSize(0, 0, 1)).toEqual({ w: 1, h: 1 });
    expect(drawingSize(-5, 10, 1)).toEqual({ w: 1, h: 10 });
    expect(drawingSize(0.2, 0.2, 1)).toEqual({ w: 1, h: 1 });
    expect(drawingSize(100, 100, 0)).toEqual({ w: 1, h: 1 });
  });
});

describe('createProgram (three çekirdeği, GPU yok)', () => {
  it('varsayılan en-boy oranı config\'teki sanal çözünürlükten', () => {
    const p = createProgram(config);
    expect(p.outAspect).toBeCloseTo(config.output.virtualWidth / config.output.virtualHeight, 10);
    p.dispose();
  });

  it('setSize: boyut değişince true ve kamera [-aspect, aspect] × dikey [-1, 1]; aynı boyut false', () => {
    const p = createProgram(config);
    expect(p.setSize(1280, 720)).toBe(true);
    expect(p.width).toBe(1280);
    expect(p.height).toBe(720);
    expect(p.outAspect).toBeCloseTo(16 / 9, 10);
    expect(p.camera.left).toBeCloseTo(-16 / 9, 10);
    expect(p.camera.right).toBeCloseTo(16 / 9, 10);
    expect(p.camera.top).toBe(1);
    expect(p.camera.bottom).toBe(-1);
    expect(p.setSize(1280, 720)).toBe(false);
    expect(p.setSize(1000, 1000)).toBe(true);
    expect(p.outAspect).toBe(1);
    expect(p.camera.right).toBe(1);
    p.dispose();
  });
});

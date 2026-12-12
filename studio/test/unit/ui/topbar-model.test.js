// topbar-model.js: üst çubuk mod grubu, cihaz metni, fps (F14a T5). Saf.
import { describe, it, expect } from 'vitest';
import { deviceTextView, fpsText, topbarModeView } from '../../../src/ui/topbar-model.js';

describe('topbar-model', () => {
  it('mod grubu: Canlı = sahne modu, Kurulum açıkken yalnız Kurulum, çıkınca Sahne', () => {
    expect(topbarModeView({ sceneMode: false, setupOpen: false })).toEqual({ setup: false, scene: true, live: false });
    expect(topbarModeView({ sceneMode: true, setupOpen: false })).toEqual({ setup: false, scene: false, live: true });
    expect(topbarModeView({ sceneMode: false, setupOpen: true })).toEqual({ setup: true, scene: false, live: false });
  });
  it('cihaz metni düz metin; renk yalnız sorunda', () => {
    expect(deviceTextView('Ses', 'running', 'Ses: Scarlett')).toEqual({ text: 'Ses: Scarlett', tone: null });
    expect(deviceTextView('Ses', 'denied', 'Ses: Scarlett')).toEqual({ text: 'Ses: izin verilmedi', tone: 'danger' });
    expect(deviceTextView('Kamera', 'off')).toEqual({ text: 'Kamera: kapalı', tone: null });
  });
  it('Ses metni kaynağa göre: dosya, kapalı, mikrofon açıkken cihaz adı', () => {
    expect(deviceTextView('Ses', 'running', 'Ses: Scarlett', 'file')).toEqual({ text: 'Ses: Dosya', tone: null });
    expect(deviceTextView('Ses', 'off', 'Ses: Scarlett', 'mic')).toEqual({ text: 'Ses: kapalı', tone: null });
    expect(deviceTextView('Ses', 'running', 'Ses: Scarlett', 'mic')).toEqual({ text: 'Ses: Scarlett', tone: null });
  });
  it('fps metni', () => {
    expect(fpsText(null)).toBe('— fps');
    expect(fpsText({ fps: 59.6, frameMs: 16.8 })).toBe('60 fps');
  });
});

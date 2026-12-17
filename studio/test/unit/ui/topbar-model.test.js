// topbar-model.js: üst çubuk mod grubu, cihaz metni, fps (F14a T5). Saf.
import { describe, it, expect } from 'vitest';
import { cameraToggleView, deviceTextView, fpsText, sceneExitView, topbarModeView, projectRenameValue } from '../../../src/ui/topbar-model.js';

describe('topbar-model', () => {
  it('mod grubu: Canlı = sahne modu, Kurulum açıkken yalnız Kurulum, çıkınca Sahne', () => {
    expect(topbarModeView({ sceneMode: false, setupOpen: false })).toEqual({ setup: false, scene: true, live: false });
    expect(topbarModeView({ sceneMode: true, setupOpen: false })).toEqual({ setup: false, scene: false, live: true });
    expect(topbarModeView({ sceneMode: false, setupOpen: true })).toEqual({ setup: true, scene: false, live: false });
  });
  it('cihaz metni düz metin; renk yalnız sorunda', () => {
    expect(deviceTextView('Ses', 'running', 'Ses: Scarlett')).toEqual({ text: 'Ses: Scarlett', tone: null });
    expect(deviceTextView('Ses', 'running', 'Ses: Scarlett', 'mic', true)).toEqual({ text: 'Ses: Scarlett · sinyal yok', tone: null });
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

describe('sceneExitView', () => {
  const base = { sceneMode: true, lastMoveAt: 1000, now: 1500, hideMs: 2500, hover: false };
  it('sahne modu dışında gizli', () => {
    expect(sceneExitView({ ...base, sceneMode: false }).hidden).toBe(true);
    expect(sceneExitView({ ...base, sceneMode: false, hover: true }).hidden).toBe(true);
  });
  it('hiç hareket yoksa görünmez (sönük) ama gizli değil', () => {
    expect(sceneExitView({ ...base, lastMoveAt: null })).toEqual({ hidden: false, faded: true });
  });
  it('hareket sonrası görünür', () => {
    expect(sceneExitView(base)).toEqual({ hidden: false, faded: false });
  });
  it('hideMs dolunca söner; sınırda (tam hideMs) söner, bir ms önce sönmez', () => {
    expect(sceneExitView({ ...base, now: 3499 }).faded).toBe(false);
    expect(sceneExitView({ ...base, now: 3500 }).faded).toBe(true);
    expect(sceneExitView({ ...base, now: 99999 }).faded).toBe(true);
  });
  it('fare düğmenin üstündeyken sönmez', () => {
    expect(sceneExitView({ ...base, now: 99999, hover: true })).toEqual({ hidden: false, faded: false });
  });
});

describe('projectRenameValue (F16b T11)', () => {
  it('kırpar, boşluğu tekilleştirir; boş ya da aynı adda null', () => {
    expect(projectRenameValue('  Yeni   ad ', 'Eski', 120)).toBe('Yeni ad');
    expect(projectRenameValue('   ', 'Eski', 120)).toBeNull();
    expect(projectRenameValue('Eski', 'Eski', 120)).toBeNull();
  });
  it('kod noktasıyla kırpar', () => {
    expect(projectRenameValue('abcdef', 'x', 3)).toBe('abc');
  });
});

describe('cameraToggleView', () => {
  it('kapalı/sorunluyken açar, açıkken/başlarken kapatır', () => {
    expect(cameraToggleView('off')).toEqual({ action: 'start', title: 'Kamerayı aç', pressed: false });
    expect(cameraToggleView('denied')).toEqual({ action: 'start', title: 'Kamerayı yeniden dene', pressed: false });
    expect(cameraToggleView('error').action).toBe('start');
    expect(cameraToggleView('running')).toEqual({ action: 'stop', title: 'Kamerayı kapat', pressed: true });
    expect(cameraToggleView('starting').action).toBe('stop');
  });
});

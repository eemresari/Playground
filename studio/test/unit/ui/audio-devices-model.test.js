// audio-devices-model.test.js: ses cihazı seçimi modeli (F14a T6/T7). Saf; sahte settings/mediaDevices/audio.
import { describe, it, expect, vi } from 'vitest';
import { config } from '../../../src/config.js';
import {
  createAudioDevicesModel, labelFor, menuSections, parseDevices, readStored, resolveSelection, writeStored,
} from '../../../src/ui/audio-devices-model.js';

const cfg = config.inputs.audio;
const KEY = cfg.devicesKey;
const dev = (kind, deviceId, label = '') => ({ kind, deviceId, label });
const LIST = [dev('audioinput', 'a', 'USB Mikrofon'), dev('audioinput', 'b', ''), dev('audiooutput', 'x', 'Hoparlör'), dev('audiooutput', 'y', ''), dev('videoinput', 'v', 'Kamera')];
const memSettings = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k) ?? null, set: vi.fn((k, v) => (m.set(k, v), true)), m };
};

describe('parseDevices / etiket', () => {
  it('giriş ve çıkışı ayırır, video atlanır, boş etiket → "Mikrofon N"/"Çıkış N", kimliksiz ve yinelenen atlanır', () => {
    const r = parseDevices([...LIST, dev('audioinput', 'a', 'yinelenen'), dev('audioinput', '', 'kimliksiz')], cfg);
    expect(r.inputs).toEqual([{ id: 'a', label: 'USB Mikrofon' }, { id: 'b', label: 'Mikrofon 2' }]);
    expect(r.outputs).toEqual([{ id: 'x', label: 'Hoparlör' }, { id: 'y', label: 'Çıkış 2' }]);
    expect(parseDevices(null, cfg)).toEqual({ inputs: [], outputs: [] });
  });
});

describe('resolveSelection / labelFor', () => {
  const { inputs } = parseDevices(LIST, cfg);
  it('kayıt yok → varsayılan; listede var → o; yok → varsayılan + fellBack; liste boş → doğrulanamaz, kimlik korunur', () => {
    expect(resolveSelection(inputs, null)).toEqual({ id: '', device: null, fellBack: false });
    expect(resolveSelection(inputs, 'a')).toEqual({ id: 'a', device: inputs[0], fellBack: false });
    expect(resolveSelection(inputs, 'yok')).toEqual({ id: '', device: null, fellBack: true });
    expect(resolveSelection([], 'a')).toEqual({ id: 'a', device: null, fellBack: false });
  });
  it('labelFor: "Ses: <ad>" ya da "Ses: Varsayılan" (düşüş dahil)', () => {
    expect(labelFor(resolveSelection(inputs, 'a'), cfg)).toBe('Ses: USB Mikrofon');
    expect(labelFor(resolveSelection(inputs, 'yok'), cfg)).toBe('Ses: Varsayılan');
    expect(labelFor(resolveSelection(inputs, null), cfg)).toBe('Ses: Varsayılan');
  });
});

describe('kayıt (platform.settings)', () => {
  it('geçersiz/eski sürüm/bozuk kayıt → boş, sessiz; yazma sürümü ekler ve alanları birleştirir', () => {
    for (const bad of [null, 'x', 7, { version: 99, inputId: 'a' }, { inputId: 'a' }]) {
      expect(readStored(memSettings({ [KEY]: bad }), cfg)).toEqual({ inputId: null, outputId: null });
    }
    const s = memSettings();
    writeStored(s, cfg, { inputId: 'a' });
    writeStored(s, cfg, { outputId: 'x' });
    expect(s.m.get(KEY)).toEqual({ version: 1, inputId: 'a', outputId: 'x' });
    expect(readStored(null, cfg)).toEqual({ inputId: null, outputId: null });
  });
});

describe('createAudioDevicesModel', () => {
  const make = ({ stored, list = LIST, source = 'none' } = {}) => {
    const settings = memSettings(stored ? { [KEY]: stored } : {});
    const handlers = {};
    const mediaDevices = {
      enumerateDevices: vi.fn(async () => list),
      addEventListener: (t, fn) => (handlers[t] = fn),
      removeEventListener: vi.fn(),
    };
    const audio = { source, outputSupported: true, setPreferredInput: vi.fn(), setOutput: vi.fn(async () => ({ ok: true })), useMic: vi.fn(async () => ({ ok: true })) };
    const model = createAudioDevicesModel({ config, settings, mediaDevices, audio });
    return { model, settings, mediaDevices, audio, handlers };
  };

  it('açılış: kayıtlı giriş sağlayıcıya, çıkış setOutput\'a uygulanır; devicechange listeyi yeniler ve abone bilgilenir', async () => {
    const { model, audio, mediaDevices, handlers } = make({ stored: { version: 1, inputId: 'a', outputId: 'x' } });
    const seen = [];
    model.subscribe((s) => seen.push(s.inputLabel));
    const s = await model.init();
    expect(s.inputLabel).toBe('Ses: USB Mikrofon');
    expect(audio.setPreferredInput).toHaveBeenLastCalledWith('a');
    expect(audio.setOutput).toHaveBeenCalledWith('x');
    mediaDevices.enumerateDevices.mockResolvedValueOnce([dev('audioinput', 'c', 'Yeni')]);
    await handlers.devicechange();
    expect(model.state.inputs).toEqual([{ id: 'c', label: 'Yeni' }]);
    expect(seen.length).toBe(2);
  });

  it('kayıtlı cihaz listede yoksa varsayılana düşer (fellBack, "Ses: Varsayılan") ve kayıt SİLİNMEZ', async () => {
    const stored = { version: 1, inputId: 'eski', outputId: null };
    const { model, audio, settings } = make({ stored });
    await model.init();
    expect(model.state.input.fellBack).toBe(true);
    expect(model.state.inputLabel).toBe('Ses: Varsayılan');
    expect(audio.setPreferredInput).toHaveBeenLastCalledWith('');
    expect(settings.set).not.toHaveBeenCalled();
    expect(settings.m.get(KEY)).toEqual(stored);
  });

  it('selectInput kaydeder; mikrofon açıksa yeni kimlikle yeniden başlatır; selectOutput kaydeder ve setOutput çağırır', async () => {
    const { model, audio, settings } = make({ source: 'mic' });
    await model.init();
    await model.selectInput('b');
    expect(settings.m.get(KEY).inputId).toBe('b');
    expect(audio.useMic).toHaveBeenCalledWith({ deviceId: 'b' });
    await model.selectOutput('y');
    expect(settings.m.get(KEY)).toEqual({ version: 1, inputId: 'b', outputId: 'y' });
    expect(audio.setOutput).toHaveBeenLastCalledWith('y');
  });
});

describe('mikrofon hatırlanır (ADR-0044)', () => {
  const make = (stored, { source = 'none', status = 'off' } = {}) => {
    const settings = memSettings(stored ? { [KEY]: { version: 1, inputId: null, outputId: null, ...stored } } : {});
    const handlers = {};
    let fn = null;
    const audio = { source, status, outputSupported: true, setPreferredInput: vi.fn(), useMic: vi.fn(async () => ({ ok: true })), subscribe: (f) => ((fn = f), () => (fn = null)) };
    const go = (st, src) => { audio.status = st; audio.source = src; fn?.({ status: st, source: src }); };
    const mediaDevices = { enumerateDevices: vi.fn(async () => LIST), addEventListener: (t, f) => (handlers[t] = f), removeEventListener: vi.fn() };
    return { model: createAudioDevicesModel({ config, settings, mediaDevices, audio }), settings, audio, go, handlers, mediaDevices };
  };

  it('açılış: micOn true ya da (eski kayıt) cihaz seçili → başlar; micOn false ya da kayıt yok → başlamaz', async () => {
    for (const [stored, n] of [[{ micOn: true }, 1], [{ inputId: 'a' }, 1], [{ inputId: 'a', micOn: false }, 0], [null, 0]]) {
      const t = make(stored);
      await t.model.init();
      expect(t.audio.useMic, JSON.stringify(stored)).toHaveBeenCalledTimes(n);
    }
  });

  it('açınca true, kullanıcı kapatınca / dosyaya geçince false kaydedilir; hata tercihi bozmaz; cihaz seçmek mikrofonu açar', async () => {
    const t = make(null);
    await t.model.init();
    await t.model.selectInput('a');
    expect(t.audio.useMic).toHaveBeenCalledWith({ deviceId: 'a' });
    const on = () => t.settings.m.get(KEY).micOn;
    t.go('running', 'mic');
    expect(on()).toBe(true);
    t.go('denied', 'mic');
    expect(on()).toBe(true);
    t.go('off', 'none');
    expect(on()).toBe(false);
    t.go('running', 'mic');
    t.go('running', 'file');
    expect(on()).toBe(false);
    expect(t.settings.m.get(KEY).inputId).toBe('a');
    t.model.dispose();
  });

  it('çalışırken kopunca retryMs sonra ve devicechange\'de yeniden dener; seçili cihaz geri gelince ona geçer', async () => {
    vi.useFakeTimers();
    try {
      const t = make({ inputId: 'a', micOn: true });
      await t.model.init();
      t.go('running', 'mic');
      t.audio.useMic.mockClear();
      t.go('error', 'mic');
      await vi.advanceTimersByTimeAsync(cfg.devices.retryMs);
      expect(t.audio.useMic).toHaveBeenCalledTimes(1);
      await t.handlers.devicechange();
      expect(t.audio.useMic).toHaveBeenCalledTimes(2);
      t.go('running', 'mic');
      t.mediaDevices.enumerateDevices.mockResolvedValueOnce([dev('audioinput', 'b', 'Dahili')]);
      await t.handlers.devicechange();
      expect(t.audio.useMic).toHaveBeenCalledTimes(2);
      await t.handlers.devicechange();
      expect(t.audio.useMic).toHaveBeenCalledTimes(3);
      t.model.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('menuSections (üst çubuk cihaz menüsü)', () => {
  it('her bölümde Varsayılan + cihazlar; seçili işaretli; çıkış desteklenmiyorsa pasif + not', () => {
    const model = createAudioDevicesModel({ config, settings: memSettings({ [KEY]: { version: 1, inputId: 'b', outputId: null } }), mediaDevices: { enumerateDevices: async () => LIST }, audio: { outputSupported: false } });
    return model.init().then(() => {
      const [inp, out] = menuSections(model.state, cfg);
      expect(inp.options.map((o) => [o.label, o.selected])).toEqual([['Varsayılan', false], ['USB Mikrofon', false], ['Mikrofon 2', true]]);
      expect(inp.disabled).toBe(false);
      expect(out).toMatchObject({ disabled: true, note: 'Bu ortamda desteklenmiyor' });
      expect(out.options[0]).toMatchObject({ id: '', selected: true });
    });
  });
});

describe('kayıtlı cihaz listede yoksa uyarı', () => {
  it('liste doluyken bir kez (kimlik başına, sağlayıcı dedup eder); liste boşken uyarmaz', async () => {
    const audio = { reportMissingDevice: vi.fn(), setPreferredInput: vi.fn(), outputSupported: true };
    const stored = { [KEY]: { version: 1, inputId: 'yok', outputId: 'yokOut' } };
    const empty = createAudioDevicesModel({ config, settings: memSettings(stored), mediaDevices: { enumerateDevices: async () => [] }, audio });
    await empty.init();
    expect(audio.reportMissingDevice).not.toHaveBeenCalled();
    const full = createAudioDevicesModel({ config, settings: memSettings(stored), mediaDevices: { enumerateDevices: async () => LIST }, audio });
    await full.init();
    expect(audio.reportMissingDevice).toHaveBeenCalledWith('in', 'yok');
    expect(audio.reportMissingDevice).toHaveBeenCalledWith('out', 'yokOut');
  });
});

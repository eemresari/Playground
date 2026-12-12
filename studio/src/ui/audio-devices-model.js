// audio-devices-model.js: ses giriş/çıkış cihazı seçiminin modeli (F14a T6/T7). Saf: DOM/three/GPU yok, Vitest ile sınanır.
// Cihaz kimliği KULLANICI AYARIDIR, proje değil (makineye özgü): `platform.settings` anahtarı `config.inputs.audio.devicesKey`,
// değer `{ version, inputId, outputId }` (geçersiz ya da farklı sürüm → boş, sessiz; üzerine yalnız bir seçimde yazılır).
// Kayıtlı kimlik listede yoksa varsayılana düşülür (`fellBack: true`) ama kayıt SİLİNMEZ: cihaz geri takılınca yeniden kullanılır.
// Kaynaklar enjekte: settings ({ get, set } | null), mediaDevices (enumerateDevices + addEventListener('devicechange')),
// audio (core/inputs/audio.js: setPreferredInput, setOutput, outputSupported, source, useMic).
// Sayılar/yazılar config.inputs.audio.{devicesKey, devices}'tan.

/** @typedef {{ id: string, label: string }} AudioDevice */
/** @typedef {{ id: string, device: AudioDevice | null, fellBack: boolean }} Selection  id '' = sistem varsayılanı */

const str = (v) => (typeof v === 'string' && v.length ? v : null);

/**
 * `enumerateDevices()` sonucundan giriş/çıkış listeleri. Kimliği boş olanlar (izin öncesi) atlanır; aynı kimlik bir kez.
 * Etiket boşsa yedek "<Mikrofon|Çıkış> N" (N, o listedeki sıra, 1'den).
 * @param {Array<{ kind: string, deviceId: string, label?: string }>} list
 * @param {{ devices: { fallbackLabels: { input: string, output: string } } }} cfg  config.inputs.audio
 * @returns {{ inputs: AudioDevice[], outputs: AudioDevice[] }}
 */
export function parseDevices(list, cfg) {
  const out = { inputs: [], outputs: [] };
  const seen = { audioinput: new Set(), audiooutput: new Set() };
  const names = { audioinput: ['inputs', cfg.devices.fallbackLabels.input], audiooutput: ['outputs', cfg.devices.fallbackLabels.output] };
  for (const d of Array.isArray(list) ? list : []) {
    const entry = names[d?.kind];
    if (!entry || !str(d.deviceId) || seen[d.kind].has(d.deviceId)) continue;
    seen[d.kind].add(d.deviceId);
    const target = out[entry[0]];
    const label = typeof d.label === 'string' && d.label.trim() ? d.label.trim() : `${entry[1]} ${target.length + 1}`;
    target.push({ id: d.deviceId, label });
  }
  return out;
}

/**
 * Kayıtlı kimliği listeye göre çözer.
 *  - kayıt yok → varsayılan (`id: ''`), düşüş değil
 *  - liste boş (izin öncesi kimlik görünmez) → doğrulanamaz: kayıtlı kimlik korunur (sağlayıcı dener), düşüş değil
 *  - listede var → o cihaz · yok → varsayılan + `fellBack: true`
 * @param {AudioDevice[]} list
 * @param {string | null | undefined} storedId
 * @returns {Selection}
 */
export function resolveSelection(list, storedId) {
  const id = str(storedId);
  if (!id) return { id: '', device: null, fellBack: false };
  if (!list.length) return { id, device: null, fellBack: false };
  const device = list.find((d) => d.id === id);
  return device ? { id, device, fellBack: false } : { id: '', device: null, fellBack: true };
}

/** Üst çubuk metni: "Ses: <ad>" ya da "Ses: Varsayılan" (varsayılan, düşüş ya da adı bilinmeyen kimlik). */
export function labelFor(selection, cfg) {
  const name = selection?.device?.label ?? cfg.devices.defaultName;
  return `${cfg.devices.labelPrefix}: ${name}`;
}

/**
 * Üst çubuk cihaz menüsü bölümleri (saf). Her bölümde ilk seçenek "Varsayılan" (id ''); seçili olan `selected`.
 * Çıkış desteklenmiyorsa bölüm `disabled` + `note`.
 * @param {ReturnType<ReturnType<typeof createAudioDevicesModel>['state']>} state  model durumu
 * @param {object} cfg  config.inputs.audio
 * @returns {Array<{ key: 'input'|'output', title: string, disabled: boolean, note: string | null, options: Array<{ id: string, label: string, selected: boolean }> }>}
 */
export function menuSections(state, cfg) {
  const { defaultName, menu } = cfg.devices;
  const options = (list, sel) => [
    { id: '', label: defaultName, selected: sel.id === '' },
    ...list.map((d) => ({ id: d.id, label: d.label, selected: sel.id === d.id })),
  ];
  return [
    { key: 'input', title: menu.inputTitle, disabled: false, note: null, options: options(state.inputs, state.input) },
    { key: 'output', title: menu.outputTitle, disabled: !state.outputSupported, note: state.outputSupported ? null : menu.unsupported, options: options(state.outputs, state.output) },
  ];
}

/** Kayıtlı ayar → `{ inputId, outputId }` (string | null). Yok/bozuk/farklı sürüm → ikisi de null. */
export function readStored(settings, cfg) {
  let v = null;
  try {
    v = settings?.get?.(cfg.devicesKey) ?? null;
  } catch {
    v = null;
  }
  if (!v || typeof v !== 'object' || v.version !== cfg.devices.version) return { inputId: null, outputId: null };
  return { inputId: str(v.inputId), outputId: str(v.outputId) };
}

/**
 * Kaydı günceller: `patch` ({ inputId?, outputId? }) mevcut kayıtla birleşir. `null`/'' = varsayılanı seç (anahtar yine yazılır).
 * @returns {{ inputId: string | null, outputId: string | null }} yazılan değer
 */
export function writeStored(settings, cfg, patch) {
  const next = { ...readStored(settings, cfg), ...patch };
  const value = { version: cfg.devices.version, inputId: str(next.inputId), outputId: str(next.outputId) };
  settings?.set?.(cfg.devicesKey, value);
  return { inputId: value.inputId, outputId: value.outputId };
}

/**
 * @param {object} o
 * @param {object} o.config  tam config (`inputs.audio`)
 * @param {{ get(k: string): any, set(k: string, v: any): any } | null} [o.settings]  platform.settings
 * @param {MediaDevices} [o.mediaDevices]  varsayılan navigator.mediaDevices
 * @param {object | null} [o.audio]  ses sağlayıcısı (setPreferredInput, setOutput, outputSupported, source, useMic, reportMissingDevice?)
 */
export function createAudioDevicesModel({ config, settings = null, mediaDevices = globalThis.navigator?.mediaDevices, audio = null }) {
  const cfg = config.inputs.audio;
  const listeners = new Set();
  let lists = { inputs: [], outputs: [] };
  let stored = readStored(settings, cfg);
  let disposed = false;
  let offDeviceChange = null;
  let refreshGen = 0;

  const state = () => {
    const input = resolveSelection(lists.inputs, stored.inputId);
    const output = resolveSelection(lists.outputs, stored.outputId);
    return Object.freeze({
      inputs: lists.inputs,
      outputs: lists.outputs,
      input,
      output,
      inputLabel: labelFor(input, cfg),
      outputLabel: labelFor(output, cfg),
      outputSupported: audio ? audio.outputSupported !== false : false,
    });
  };

  const emit = () => {
    const s = state();
    for (const fn of [...listeners]) {
      try {
        fn(s);
      } catch {
        /* abone hatası modeli durdurmaz */
      }
    }
  };

  /** Sağlayıcıya geçerli seçimi iletir (düşüşte '' → varsayılan; kayıt yine korunur). */
  function apply() {
    const s = state();
    audio?.setPreferredInput?.(s.input.id);
    return s;
  }

  async function refresh() {
    const my = ++refreshGen;
    let list = [];
    try {
      list = (await mediaDevices?.enumerateDevices?.()) ?? [];
    } catch {
      list = [];
    }
    if (disposed || my !== refreshGen) return state();
    lists = parseDevices(list, cfg);
    apply();
    // Kayıtlı kimlik (boş olmayan) listede yoksa varsayılana düşüldü: sağlayıcı kimlik başına bir kez uyarır (getUserMedia/setSinkId
    // uyarısıyla aynı anahtar). Liste boşken `resolveSelection` düşüş saymaz, uyarı çıkmaz. Kayıt silinmez.
    const s = state();
    if (s.input.fellBack) audio?.reportMissingDevice?.('in', stored.inputId);
    if (s.output.fellBack) audio?.reportMissingDevice?.('out', stored.outputId);
    emit();
    return state();
  }

  return {
    /** Anlık durum: { inputs, outputs, input, output, inputLabel, outputLabel, outputSupported } (donmuş). */
    get state() {
      return state();
    },

    /** Açılış: kayıtlı seçimi sağlayıcıya uygular (giriş tercihi + çıkış), listeyi okur, `devicechange`'i izler. */
    async init() {
      stored = readStored(settings, cfg);
      apply();
      if (stored.outputId) void audio?.setOutput?.(stored.outputId);
      if (mediaDevices?.addEventListener && !offDeviceChange) {
        const on = () => void refresh();
        mediaDevices.addEventListener('devicechange', on);
        offDeviceChange = () => mediaDevices.removeEventListener?.('devicechange', on);
      }
      return refresh();
    },

    /** Listeyi yeniden okur (izin verildikten sonra etiketler dolar; `devicechange` da bunu çağırır). */
    refresh,

    /** Giriş cihazını seçer ('' / null = varsayılan): kaydeder; mikrofon açıksa yeni cihazla yeniden başlatır. */
    async selectInput(id) {
      stored = writeStored(settings, cfg, { inputId: str(id) });
      apply();
      emit();
      if (audio?.source === 'mic') await audio.useMic({ deviceId: state().input.id });
    },

    /** Çıkış cihazını seçer ('' / null = varsayılan): kaydeder, sağlayıcıya uygular (yalnız dosya kaynağını etkiler). */
    async selectOutput(id) {
      stored = writeStored(settings, cfg, { outputId: str(id) });
      emit();
      await audio?.setOutput?.(state().output.id);
    },

    /** Değişimlere abone ol: fn(state); aboneliği bırakan işlev döner. */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    dispose() {
      disposed = true;
      offDeviceChange?.();
      offDeviceChange = null;
      listeners.clear();
    },
  };
}

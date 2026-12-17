// audio-devices-model.js: ses giriş/çıkış cihazı seçiminin modeli (F14a T6/T7). Saf: DOM/three/GPU yok, Vitest ile sınanır.
// Cihaz kimliği KULLANICI AYARIDIR, proje değil (makineye özgü): `platform.settings` anahtarı `config.inputs.audio.devicesKey`,
// değer `{ version, inputId, outputId, micOn? }` (geçersiz ya da farklı sürüm → boş, sessiz; üzerine yalnız bir seçimde yazılır).
// Kayıtlı kimlik listede yoksa varsayılana düşülür (`fellBack: true`) ama kayıt SİLİNMEZ: cihaz geri takılınca yeniden kullanılır.
// `micOn` (ADR-0044): kullanıcı mikrofonu açık bıraktıysa true; `init()` açılışta mikrofonu yeniden başlatır. Alan yoksa (eski kayıt)
// bir giriş cihazı seçilmişse açık sayılır. Kopan mikrofon `retryMs` sonra ve her `devicechange`'de yeniden denenir.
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

/** Kayıtlı ayar → `{ inputId, outputId, micOn? }` (kimlikler string | null; micOn yalnız kayıtta boolean ise). Yok/bozuk/farklı sürüm → ikisi de null. */
export function readStored(settings, cfg) {
  let v = null;
  try {
    v = settings?.get?.(cfg.devicesKey) ?? null;
  } catch {
    v = null;
  }
  if (!v || typeof v !== 'object' || v.version !== cfg.devices.version) return { inputId: null, outputId: null };
  return { inputId: str(v.inputId), outputId: str(v.outputId), ...(typeof v.micOn === 'boolean' ? { micOn: v.micOn } : {}) };
}

/**
 * Kaydı günceller: `patch` ({ inputId?, outputId?, micOn? }) mevcut kayıtla birleşir. `null`/'' = varsayılanı seç (anahtar yine yazılır).
 * @returns {{ inputId: string | null, outputId: string | null }} yazılan değer
 */
export function writeStored(settings, cfg, patch) {
  const next = { ...readStored(settings, cfg), ...patch };
  const value = { version: cfg.devices.version, inputId: str(next.inputId), outputId: str(next.outputId), ...(typeof next.micOn === 'boolean' ? { micOn: next.micOn } : {}) };
  settings?.set?.(cfg.devicesKey, value);
  const { version: _v, ...rest } = value;
  return rest;
}

/**
 * @param {object} o
 * @param {object} o.config  tam config (`inputs.audio`)
 * @param {{ get(k: string): any, set(k: string, v: any): any } | null} [o.settings]  platform.settings
 * @param {MediaDevices} [o.mediaDevices]  varsayılan navigator.mediaDevices
 * @param {object | null} [o.audio]  ses sağlayıcısı (setPreferredInput, setOutput, outputSupported, source, status, subscribe?, useMic, reportMissingDevice?)
 */
export function createAudioDevicesModel({ config, settings = null, mediaDevices = globalThis.navigator?.mediaDevices, audio = null }) {
  const cfg = config.inputs.audio;
  const listeners = new Set();
  let lists = { inputs: [], outputs: [] };
  let stored = readStored(settings, cfg);
  let disposed = false;
  let offDeviceChange = null;
  let refreshGen = 0;
  let lastStatus = audio?.status ?? 'off';
  let retryTimer = null;

  const wantsMic = () => stored.micOn ?? !!stored.inputId;
  const rememberMic = (micOn) => {
    if (stored.micOn !== micOn) stored = writeStored(settings, cfg, { micOn });
  };
  /** Kopmuş mikrofonu (source 'mic', status 'error') yeniden açar; izin reddinde ve kullanıcı kapattıysa denemez. */
  const retryMic = () => {
    if (!disposed && wantsMic() && audio?.source === 'mic' && audio.status === 'error') void audio.useMic?.();
  };
  // Kullanıcının son tercihi: mikrofon açıldı → hatırla; kapattı ya da dosyaya geçti → açılışta başlatma. Hata tercihi değiştirmez.
  const offAudio = audio?.subscribe?.(({ status, source }) => {
    const was = lastStatus;
    lastStatus = status;
    if (status === 'running') rememberMic(source === 'mic');
    else if (status === 'off') rememberMic(false);
    else if (status === 'error' && was === 'running' && source === 'mic') {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(retryMic, cfg.devices.retryMs);
    }
  });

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

    /** Açılış: kayıtlı seçimi sağlayıcıya uygular (giriş tercihi + çıkış), listeyi okur, `devicechange`'i izler, açık bırakılmış mikrofonu başlatır. */
    async init() {
      stored = readStored(settings, cfg);
      apply();
      if (stored.outputId) void audio?.setOutput?.(stored.outputId);
      if (mediaDevices?.addEventListener && !offDeviceChange) {
        const on = async () => {
          const missing = state().input.fellBack;
          const s = await refresh();
          // Seçili cihaz geri geldi: varsayılana düşmüş mikrofonu ona geçir. Kopmuşsa yeniden dene.
          if (missing && !s.input.fellBack && s.input.id && audio?.source === 'mic' && audio.status === 'running') void audio.useMic?.();
          else retryMic();
        };
        mediaDevices.addEventListener('devicechange', on);
        offDeviceChange = () => mediaDevices.removeEventListener?.('devicechange', on);
      }
      const s = await refresh();
      if (!disposed && wantsMic() && audio?.source === 'none') void audio.useMic?.(); // son oturumda açıktı (ADR-0044)
      return s;
    },

    /** Listeyi yeniden okur (izin verildikten sonra etiketler dolar; `devicechange` da bunu çağırır). */
    refresh,

    /** Giriş cihazını seçer ('' / null = varsayılan): kaydeder ve mikrofonu o cihazla açar (dosya çalıyorsa yalnız kaydeder). */
    async selectInput(id) {
      stored = writeStored(settings, cfg, { inputId: str(id) });
      apply();
      emit();
      if (audio && audio.source !== 'file') await audio.useMic?.({ deviceId: state().input.id });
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
      clearTimeout(retryTimer);
      offAudio?.();
      offDeviceChange?.();
      offDeviceChange = null;
      listeners.clear();
    },
  };
}

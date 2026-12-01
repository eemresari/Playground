// step-projector.js: Kurulum sihirbazı, Projektör adımı (F8b2 T25c). Durum (bağlı/kapalı, çözünürlük), Aç/Kapat, ekran seçimi.
// Sözleşme (wizard.js çağırır): createStep({ model, deps, config }) → { element, onShow(), onHide(), dispose() }.
// Projektörün durum aboneliği yok: `ui.tick` ile yoklanır (yalnız adım görünürken). Ekran seçimi `deps.displays` varsa (masaüstü): liste +
// `select(id)`; `onChange` ile yenilenir. Yoksa (tarayıcı) yalnız not. Kalıcılık: seçim başarılıysa `studyo.kurulum.projector.displayId`
// (`model.settings()` + core/calib/setup.js yardımcıları; diğer bölümler korunur). Adım ilk gösterilişinde kayıtlı kimlik listedeyse `select`
// edilir, yoksa dokunulmaz ve tek uyarı notu gösterilir. NOT: açılışta kayıtlı ekranı uygulama sihirbaz açılmadan da gerekir; bu adım yalnız
// yedektir (asıl yer main.js açılışı).
// Test seçicileri: [data-step-body=projektor] · .su-badge[data-role=status] (data-state ok|off) · [data-role=size] · [data-action=projector-open|projector-close] ·
//   .su-device[data-display-id] (aria-checked/data-selected) · [data-role=displays-note|warn|error].
// Katman: three/platform içe aktarılmaz; yalnız `deps` (projector, displays, ui) ve `model`.
import { el, setText } from '../dom.js';
import { makeSetup, readSetup } from '../../core/calib/setup.js';

export function createStep({ model, deps, config }) {
  const { projector, displays, ui } = deps;

  const badge = el('span', { className: 'su-badge', dataset: { role: 'status', state: 'off' }, role: 'status', textContent: 'Kapalı' });
  const size = el('span', { className: 'su-size', dataset: { role: 'size' } });
  const openBtn = el('button', { type: 'button', className: 'btn', textContent: 'Aç', dataset: { action: 'projector-open' }, onclick: () => projector.open() });
  const closeBtn = el('button', { type: 'button', className: 'btn', textContent: 'Kapat', dataset: { action: 'projector-close' }, onclick: () => projector.close() });
  const message = el('p', { className: 'su-note', dataset: { role: 'message' }, hidden: true });
  const list = el('div', { className: 'su-devices', role: 'radiogroup', 'aria-label': 'Projektör ekranları', hidden: !displays });
  const note = el('p', {
    className: 'su-note',
    dataset: { role: 'displays-note' },
    textContent: 'Ekran seçimi yalnız masaüstü uygulamada.',
    hidden: !!displays,
  });
  const warn = el('p', { className: 'su-note', dataset: { role: 'warn' }, hidden: true });
  const errorNote = el('p', { className: 'su-note', dataset: { role: 'error' }, hidden: true });
  const element = el(
    'div',
    { className: 'su-body', dataset: { stepBody: 'projektor' } },
    el('div', { className: 'su-row' }, badge, size, openBtn, closeBtn),
    message,
    list,
    note,
    warn,
    errorNote,
  );

  let unsubTick = null;
  let unsubDisplays = null;
  let token = 0;
  let restored = false; // kayıtlı ekran yalnız adımın ilk gösterilişinde bir kez uygulanır
  let items = [];

  const key = config.setup.settingsKey;
  const storedId = () => {
    const raw = model.settings()?.get(key) ?? null;
    return readSetup(raw, config).setup.projector?.displayId ?? null;
  };
  function saveId(id) {
    const settings = model.settings();
    if (!settings) return false;
    const { setup } = readSetup(settings.get(key) ?? null, config);
    return settings.set(key, makeSetup({ ...setup, projector: { displayId: id } }, config)) !== false;
  }

  function renderState() {
    const on = !!projector.connected;
    badge.dataset.state = on ? 'ok' : 'off';
    setText(badge, on ? 'Bağlı' : 'Kapalı');
    const s = on ? projector.size() : null;
    setText(size, s ? `${Math.round(s.w)}×${Math.round(s.h)}` : '');
    openBtn.disabled = on;
    closeBtn.disabled = !on;
    const msg = !on ? projector.message : null;
    message.hidden = !msg;
    setText(message, msg ? String(msg) : '');
  }

  function renderList() {
    list.replaceChildren(
      ...items.map((d) =>
        el('button', {
          type: 'button',
          className: 'su-device',
          role: 'radio',
          'aria-checked': d.active ? 'true' : 'false',
          textContent: `${d.label} · ${d.width}×${d.height}${d.primary ? ' · birincil' : ''}`,
          dataset: { displayId: String(d.id), ...(d.active ? { selected: '1' } : {}) },
          onclick: () => choose(d.id),
        }),
      ),
    );
  }

  async function refresh() {
    if (!displays) return;
    const my = ++token;
    let found = [];
    try {
      found = (await displays.list()) ?? [];
    } catch {
      found = [];
    }
    if (my !== token) return;
    items = found;
    renderList();
    if (!restored) {
      restored = true;
      await restore();
    }
  }

  async function restore() {
    const id = storedId();
    if (id === null) return;
    const hit = items.find((d) => d.id === id);
    if (!hit) {
      warn.hidden = false;
      setText(warn, 'Kayıtlı projektör ekranı bulunamadı; seçimi yeniden yapın.');
      return;
    }
    // Etkin olsa da seçilir: tercih kayıtlı ekrana sabitlenir (yeni ekran takılınca varsayılan seçim kaymasın).
    const r = await displays.select(id);
    if (r?.ok) await refresh();
  }

  async function choose(id) {
    errorNote.hidden = true;
    const r = await displays.select(id);
    if (!r?.ok) {
      errorNote.hidden = false;
      setText(errorNote, 'Ekran seçilemedi.');
      return;
    }
    warn.hidden = true;
    if (!saveId(id)) {
      errorNote.hidden = false;
      setText(errorNote, 'Ekran seçildi ama kurulum ayarına yazılamadı.');
    }
    await refresh();
  }

  return {
    element,
    onShow() {
      renderState();
      unsubTick = ui.tick(renderState);
      if (displays) {
        unsubDisplays = displays.onChange(() => refresh());
        refresh();
      }
    },
    onHide() {
      token++;
      unsubTick?.();
      unsubTick = null;
      unsubDisplays?.();
      unsubDisplays = null;
    },
    dispose() {
      this.onHide();
      element.remove();
    },
  };
}

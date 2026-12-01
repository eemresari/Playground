// step-camera.js: Kurulum sihirbazı, Kamera adımı (F8b2 T25c). Aygıt listesi (seçim kamerayı açar), durum rozeti, canlı önizleme.
// Sözleşme (wizard.js çağırır): createStep({ model, deps, config }) → { element, onShow(), onHide(), dispose() }.
// Sihirbaz açılınca kamera KENDİLİĞİNDEN AÇILMAZ: yalnız kullanıcı bir aygıt seçince (ya da "Başlat") açılır. Önizleme gizli <video> karesini
// `ui.tick` ile en çok `config.ui.setup.previewHz` sıklığında canvas'a çizer. onHide/dispose: abonelik ve tick bırakılır.
// Test seçicileri: [data-step-body=kamera] · .su-badge[data-role=status] (data-state) · .su-device[data-device-id] (aria-checked/data-selected) ·
//   canvas.su-view[data-role=preview] · [data-action=camera-start|camera-stop] · [data-role=error|empty].
// Katman: three/platform içe aktarılmaz; yalnız `deps` (camera, ui).
import { el, setText } from '../dom.js';

const STATUS_TEXT = Object.freeze({
  off: 'Kapalı',
  starting: 'Başlıyor…',
  running: 'Çalışıyor',
  denied: 'İzin reddedildi',
  error: 'Hata',
});

export function createStep({ model: _model, deps, config }) {
  const { camera, ui } = deps;
  const minGapMs = 1000 / Math.max(1, config.ui.setup.previewHz);

  const badge = el('span', { className: 'su-badge', dataset: { role: 'status', state: 'off' }, role: 'status', textContent: STATUS_TEXT.off });
  const list = el('div', { className: 'su-devices', role: 'radiogroup', 'aria-label': 'Kamera aygıtları' });
  const empty = el('p', { className: 'su-note', dataset: { role: 'empty' }, textContent: 'Kamera bulunamadı.', hidden: true });
  const errorNote = el('p', { className: 'su-note', dataset: { role: 'error' }, hidden: true });
  const startBtn = el('button', { type: 'button', className: 'btn', textContent: 'Başlat', dataset: { action: 'camera-start' }, onclick: () => start(selectedId()) });
  const stopBtn = el('button', { type: 'button', className: 'btn', textContent: 'Durdur', dataset: { action: 'camera-stop' }, onclick: () => camera.stop() });
  const view = el('canvas', { className: 'su-view', dataset: { role: 'preview' }, 'aria-label': 'Kamera önizlemesi' });
  const element = el(
    'div',
    { className: 'su-body', dataset: { stepBody: 'kamera' } },
    el('div', { className: 'su-row' }, badge, startBtn, stopBtn),
    list,
    empty,
    errorNote,
    view,
  );

  let devices = [];
  let chosen = null; // kullanıcının seçtiği, henüz çalışmayan aygıt
  let unsub = null;
  let untick = null;
  let lastDraw = -Infinity;
  let token = 0; // eski (gecikmiş) listeleme yanıtlarını atar
  let ctx = null;

  const selectedId = () => (camera.status === 'running' || camera.status === 'starting' ? camera.deviceId : null) ?? chosen ?? devices[0]?.deviceId ?? null;

  function start(id) {
    chosen = id;
    renderList();
    Promise.resolve(camera.start(id ?? undefined)).catch(() => {}); // sonuç `status`/`error` aboneliğiyle görünür
  }

  function renderList() {
    const sel = selectedId();
    list.replaceChildren(
      ...devices.map((d) => {
        const on = d.deviceId === sel;
        return el('button', {
          type: 'button',
          className: 'su-device',
          role: 'radio',
          'aria-checked': on ? 'true' : 'false',
          textContent: d.label,
          dataset: { deviceId: d.deviceId, ...(on ? { selected: '1' } : {}) },
          onclick: () => start(d.deviceId),
        });
      }),
    );
    empty.hidden = devices.length > 0;
  }

  function renderStatus() {
    const s = camera.status;
    badge.dataset.state = s;
    setText(badge, STATUS_TEXT[s] ?? s);
    const msg = s === 'denied' || s === 'error' ? camera.error : null;
    errorNote.hidden = !msg;
    setText(errorNote, msg ? String(msg.message ?? msg) : '');
    startBtn.disabled = s === 'starting' || s === 'running';
    stopBtn.disabled = s === 'off';
    renderList();
  }

  async function refreshDevices() {
    const my = ++token;
    let found = [];
    try {
      found = (await camera.devices()) ?? [];
    } catch {
      found = [];
    }
    if (my !== token) return;
    devices = found;
    renderList();
  }

  let lastStatus = null;
  function onCamera() {
    const s = camera.status;
    renderStatus();
    if (s === 'running' && lastStatus !== 'running') refreshDevices(); // izinden sonra etiketler dolar
    lastStatus = s;
  }

  function draw(now) {
    if (camera.status !== 'running' || now - lastDraw < minGapMs) return;
    const v = camera.video;
    if (!v || v.readyState < 2) return;
    const w = v.videoWidth || camera.size?.w || 0;
    const h = v.videoHeight || camera.size?.h || 0;
    if (!w || !h) return;
    lastDraw = now;
    if (view.width !== w) view.width = w;
    if (view.height !== h) view.height = h;
    ctx ??= view.getContext('2d');
    ctx?.drawImage(v, 0, 0, w, h);
  }

  return {
    element,
    onShow() {
      lastStatus = camera.status;
      renderStatus();
      refreshDevices();
      unsub = camera.subscribe(onCamera);
      untick = ui.tick(draw);
    },
    onHide() {
      token++;
      unsub?.();
      unsub = null;
      untick?.();
      untick = null;
    },
    dispose() {
      this.onHide();
      element.remove();
    },
  };
}

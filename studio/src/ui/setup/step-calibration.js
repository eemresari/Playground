// step-calibration.js: Kurulum sihirbazı, Kalibrasyon adımı (F8b2 T25d): Otomatik / Manuel (4 nokta) seçimi.
// Sözleşme (wizard.js çağırır): createStep({ model, deps, config }) → { element, onShow(), onHide(), dispose() }.
//   onShow: model/kalibrasyon/kamera abonelikleri ve önizleme ui.tick'i kurulur; onHide: hepsi bırakılır, gösterilen nokta kapanır, otomatik ölçüm sürüyorsa iptal.
// Sınıf adları ve katman kuralları: wizard.js başındaki liste. `deps`: { camera, calibration, ui, config }; three/platform içe aktarılmaz.
// Manuel: solda kamera önizleme (canvas) + 4 kamera tutamacı, sağda siyah projektör çerçevesi + 4 projektör tutamacı. Tutamaç: sürükleme (pointer) ya da
//   ok tuşu (Shift büyük adım); noktalar model.manual'da (oturum durumu). "Uygula" → calibration.setPoints; hata > acceptPx ise REDDEDİLİR:
//   setPoints(..., { maxErrorPx: acceptPx }) sınırı aşan çözümü uygulamaz, önceki kalibrasyon bellekte geri gelir (ayar deposuna yazılmaz).
// Karartma (F9 T37, K68): `deps.blackout` açıkken otomatik kalibrasyon başlamaz ("Karartma açık" mesajı); karartmayı bu adım kaldırmaz.
// Seçiciler: data-action = mode-manuel | mode-otomatik | apply | save | reset | auto | cancel | dot (onay kutusu); data-handle = cam-0..3 | proj-0..3.
import { el, setText } from '../dom.js';

const KINDS = Object.freeze([
  { kind: 'cam', label: 'Kamera' },
  { kind: 'proj', label: 'Projektör' },
]);
export const BLACKOUT_MSG = 'Karartma açık: otomatik kalibrasyon başlatılamaz. Önce karartmayı kaldırın (B).'; // core/calib/service.js BLACKOUT_MSG ile aynı (katman sınırı: ui/setup core'u içe aktarmaz; eşitlik testle)
const ARROWS = Object.freeze({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] });

export function createStep({ model, deps, config }) {
  const { calibration, camera, ui, blackout = null } = deps;
  const blackoutOn = () => Boolean(blackout?.get?.());
  const C = config.calibration;
  const S = config.ui.setup;
  const out = config.output;

  const element = el('div', { className: 'su-body', dataset: { stepBody: 'kalibrasyon' } });
  const handles = { cam: [], proj: [] };
  let activeProj = 0; // "noktayı göster" için son seçilen projektör noktası
  let unsubs = [];
  let lastDraw = -Infinity;
  let ctx = null;
  let result = null; // { state: 'ok'|'warn', text }

  // ---- görünüm yüzeyleri ve tutamaçlar ----
  const place = (node, [u, v]) => {
    node.style.left = `${u * 100}%`;
    node.style.top = `${v * 100}%`;
  };
  const canvas = el('canvas', { className: 'su-preview', 'aria-label': 'Kamera önizleme' });
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  const views = {
    cam: el('div', { className: 'su-view', dataset: { view: 'cam' } }, canvas),
    proj: el('div', { className: 'su-view', dataset: { view: 'proj' } }),
  };
  for (const v of Object.values(views)) v.style.position = 'relative'; // çerçeve rengi (siyah) ve boyutu setup.css'te
  views.proj.style.aspectRatio = `${out.virtualWidth} / ${out.virtualHeight}`;

  const uvOf = (kind, e) => {
    const r = views[kind].getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] : null;
  };
  for (const { kind, label } of KINDS) {
    for (let i = 0; i < C.defaultPoints.length; i++) {
      const b = el('button', {
        type: 'button',
        className: 'su-handle',
        textContent: String(i + 1),
        'aria-label': `${label} noktası ${i + 1}`,
        dataset: { handle: `${kind}-${i}` },
      });
      b.style.touchAction = 'none'; // konum yüzdeyle (left/top); ortalama ve mutlak konum setup.css'te (translate)
      b.style.setProperty('--su-handle-color', C.colors[i % C.colors.length]);
      let dragging = false;
      b.addEventListener('focus', () => selectProj(kind, i));
      b.addEventListener('pointerdown', (e) => {
        dragging = true;
        b.setPointerCapture?.(e.pointerId);
        selectProj(kind, i);
        b.focus();
        e.preventDefault();
      });
      b.addEventListener('pointermove', (e) => {
        const uv = dragging ? uvOf(kind, e) : null;
        if (uv) model.manual.setPoint(kind, i, uv);
      });
      const stop = (e) => {
        dragging = false;
        b.releasePointerCapture?.(e.pointerId);
      };
      b.addEventListener('pointerup', stop);
      b.addEventListener('pointercancel', stop);
      b.addEventListener('keydown', (e) => {
        const d = ARROWS[e.key];
        if (!d) return;
        e.preventDefault();
        model.manual.nudge(kind, i, d[0], d[1], e.shiftKey);
      });
      handles[kind].push(b);
      views[kind].append(b);
    }
  }
  function selectProj(kind, i) {
    if (kind === 'proj' && activeProj !== i) {
      activeProj = i;
      syncDot();
    }
  }

  // ---- denetimler ----
  const btn = (action, text, onclick) => el('button', { type: 'button', className: 'btn', textContent: text, dataset: { action }, onclick });
  const modeManual = btn('mode-manuel', 'Manuel', () => model.setMode('manuel'));
  const modeAuto = btn('mode-otomatik', 'Otomatik', () => {
    dotBox.checked = false; // manuele dönünce nokta kendiliğinden yeniden yanmasın
    model.setMode('otomatik');
  });
  const dotBox = el('input', { type: 'checkbox', dataset: { action: 'dot' }, onchange: () => syncDot() });
  const applyBtn = btn('apply', 'Uygula', () => apply());
  const saveBtn = btn('save', 'Kaydet', () => {
    const r = calibration.save();
    show(r.ok ? 'ok' : 'warn', r.ok ? 'Kaydedildi.' : `Kaydedilemedi: ${r.message}`);
  });
  const resetBtn = btn('reset', 'Sıfırla', () => {
    calibration.clearDot?.();
    dotBox.checked = false;
    calibration.reset();
    model.manual.reset();
    show('ok', 'Kalibrasyon sıfırlandı.');
  });
  const autoBtn = btn('auto', 'Otomatik kalibrasyonu başlat', () => runAuto());
  const cancelBtn = btn('cancel', 'İptal', () => calibration.cancel());
  const hint = el('p', { className: 'su-hint' });
  const progress = el('progress', { className: 'su-progress', max: 1, value: 0 });
  const progressText = el('span', { className: 'su-progress-text' });
  const badge = el('span', { className: 'su-badge', dataset: { state: 'off' }, role: 'status', 'aria-live': 'polite' });
  const resultText = el('span', { className: 'su-result' });

  const manualPanel = el(
    'div',
    { className: 'su-manual', dataset: { panel: 'manuel' } },
    el('div', { className: 'su-views' }, views.cam, views.proj),
    el('label', {}, dotBox, ' Projektörde noktayı göster'),
    el('div', { className: 'su-actions' }, applyBtn, saveBtn, resetBtn),
  );
  const autoPanel = el(
    'div',
    { className: 'su-auto', dataset: { panel: 'otomatik' } },
    hint,
    el('div', { className: 'su-actions' }, autoBtn, cancelBtn),
    progress,
    progressText,
  );
  element.append(el('div', { className: 'su-modes', role: 'group', 'aria-label': 'Kalibrasyon yöntemi' }, modeAuto, modeManual), manualPanel, autoPanel, el('div', { className: 'su-status' }, badge, resultText));

  function show(state, text) {
    result = text ? { state, text } : null;
    render();
  }

  // ---- eylemler ----
  function apply() {
    if (!model.manual.canApply() || calibration.status.busy) return;
    const { cam, proj } = model.manual.points();
    // Servis sınırı aşan çözümü uygulamaz: önceki kalibrasyon bellekte geri gelir, ayar deposuna yazılmaz (K48/K50).
    const r = calibration.setPoints(proj, cam, camera?.size?.w > 0 ? camera.size : undefined, { maxErrorPx: C.acceptPx });
    const err = r.errorPx;
    if (r.ok && model.manual.accept(err)) return show('ok', `Kabul edildi: hata ${err.toFixed(2)} px (sınır ${C.acceptPx} px). Kalıcı olması için Kaydet.`);
    if (r.code !== 'rejected') return show('warn', `Uygulanamadı: ${r.message}`);
    show('warn', `Reddedildi: hata ${Number.isFinite(err) ? err.toFixed(2) : '?'} px > ${C.acceptPx} px. Önceki kalibrasyon korundu.`);
  }

  async function runAuto() {
    if (blackoutOn()) return show('warn', BLACKOUT_MSG); // karartma kendiliğinden kalkmaz, ölçüm başlamaz
    show('ok', '');
    const r = await calibration.runAuto();
    if (r.ok) show('ok', `${r.found}/${r.total} nokta bulundu, hata ${r.errorPx.toFixed(2)} px.`);
    else if (r.code === 'abort') show('warn', 'İptal edildi.');
    else show('warn', r.message ?? 'Kalibrasyon başarısız.');
  }

  function syncDot() {
    if (!dotBox.checked || model.mode() !== 'manuel') return calibration.clearDot?.();
    const [u, v] = model.manual.points().proj[activeProj];
    calibration.showDot?.(u, v);
  }

  // ---- durumdan görünüme ----
  function render() {
    const mode = model.mode();
    const busy = Boolean(calibration.status.busy);
    const camOn = camera?.status === 'running';
    modeManual.setAttribute('aria-pressed', String(mode === 'manuel'));
    modeAuto.setAttribute('aria-pressed', String(mode === 'otomatik'));
    manualPanel.hidden = mode !== 'manuel';
    autoPanel.hidden = mode !== 'otomatik';
    for (const kind of ['cam', 'proj']) model.manual.points()[kind].forEach((p, i) => place(handles[kind][i], p));
    applyBtn.disabled = !model.manual.canApply() || busy;
    autoBtn.disabled = !camOn || busy || blackoutOn();
    cancelBtn.disabled = !busy;
    setText(hint, blackoutOn() ? BLACKOUT_MSG : camOn ? 'Projektör kameranın göreceği yerde, oda loşken çalıştırın.' : 'Önce kamerayı açın.');
    const p = calibration.status.progress;
    progress.hidden = progressText.hidden = !busy;
    if (busy && p) {
      progress.max = Math.max(1, p.total);
      progress.value = p.index;
      setText(progressText, p.phase === 'point' ? `Nokta ${p.index}/${p.total}` : p.phase === 'solve' ? 'Çözülüyor…' : 'Hazırlanıyor…');
    }
    if (busy) setText(resultText, '');
    else setText(resultText, result?.text ?? '');
    badge.hidden = busy || !result;
    if (result) badge.dataset.state = result.state;
    if (busy) calibration.clearDot?.();
  }

  function drawPreview(nowMs) {
    if (model.mode() !== 'manuel' || nowMs - lastDraw < 1000 / S.previewHz) return;
    lastDraw = nowMs;
    const size = camera?.size;
    const ready = camera?.status === 'running' && camera.video && size?.w > 0;
    ctx ??= canvas.getContext?.('2d') ?? null;
    if (!ctx) return;
    const w = ready ? size.w : config.inputs.camera.width;
    const h = ready ? size.h : config.inputs.camera.height;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    views.cam.style.aspectRatio = `${w} / ${h}`;
    ctx.clearRect(0, 0, w, h);
    if (ready) {
      try {
        ctx.drawImage(camera.video, 0, 0, w, h);
      } catch {
        /* kare henüz hazır değil */
      }
    }
  }

  return {
    element,
    onShow() {
      this.onHide();
      for (const src of [model, calibration, camera]) {
        const un = src?.subscribe?.(() => {
          render();
          syncDot();
        });
        if (typeof un === 'function') unsubs.push(un);
      }
      const ub = blackout?.subscribe?.(() => render());
      if (typeof ub === 'function') unsubs.push(ub);
      const t = ui?.tick?.(drawPreview);
      if (typeof t === 'function') unsubs.push(t);
      lastDraw = -Infinity;
      render();
    },
    onHide() {
      for (const un of unsubs.splice(0)) un();
      dotBox.checked = false;
      calibration.clearDot?.();
      if (calibration.status.busy) calibration.cancel();
    },
    dispose() {
      this.onHide();
      element.remove();
    },
  };
}

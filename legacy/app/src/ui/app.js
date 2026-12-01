// app.js — kontrol penceresi arayüzü (onaylanan tasarım: Stüdyo + Kurulum).
// Stüdyo: efekt kütüphanesi | önizleme + Tetikle/Sıfırla/Dondur | gizlenebilir panel (katmanlar, ayarlar, durum).
// Kurulum: projektör penceresi, kamera/maske, kalibrasyon, yüz koruma, önizleme simülasyonu, sahne.

import { config } from '../config.js';
import { effects } from '../effects/registry.js';
import { SEG_MODELS } from '../input/segmenter.js';
import { h, makeControl, inferControl, disclosure, button } from './controls.js';
import { icons } from './icons.js';
import { POSTFX_CONTROLS } from '../engine/postfx.js';

const VIEWS = [
  ['out', 'Çıktı'],
  ['sim', 'Simülasyon'],
  ['mask', 'Maske'],
  ['align', 'Hizalama'],
];
const VIEW_CAPTIONS = {
  out: 'Projektöre giden görüntü: saf siyah zemin, yalnızca efekt ışığı.',
  sim: 'Kamera görüntüsü üstünde projeksiyon simülasyonu.',
  mask: 'Segmentasyon maskesi (teşhis).',
  align: 'Projektöre de gider: kalibrasyonla projektör uzayına çevrilmiş maske.',
};
// Eski klavye düzeni korunur: 1 önizleme, 2 maske, 3 hizalama, 4 projektör çıktısı.
const VIEW_KEYS = { 1: 'sim', 2: 'mask', 3: 'align', 4: 'out' };
const MODEL_INFO = {
  selfie: ['Selfie', 'Önerilen. Kişiye kırpma ile tüm vücutta en temiz sonuç.'],
  multiclass: ['Multiclass', '6 sınıflı; tam karede arka planda pus üretebilir.'],
  poseLite: ['Pose Lite', 'Maske + iskelet tek modelde, hızlı.'],
  poseFull: ['Pose Full', 'Maske + iskelet, daha doğru, daha yavaş.'],
  poseHeavy: ['Pose Heavy', 'En doğru iskelet, en yavaş.'],
};
const R = config.ui.ranges;
const rng = (k) => ({ min: R[k][0], max: R[k][1], step: R[k][2] });

export class ControlUI {
  /** Ayrı tutulan arayüz durumu (sahneye girmez). */
  ui = loadUi();
  /** Kaldırılan katmanların ayarları (oturum içinde geri eklenince geri gelsin). */
  #removed = new Map();
  #refresh = { settings: [], setup: [], post: [] };

  /** @param {HTMLElement} root */
  constructor(root) {
    this.root = root;
    this.canvas = h('canvas', { class: 'preview-canvas', 'aria-label': 'Önizleme' });
    root.append(this.#buildShell());
  }

  /**
   * Motor hazır olunca bağlanır.
   * @param {import('../engine/engine.js').Engine} engine
   * @param {import('../engine/scene.js').SceneStore} scene
   */
  attach(engine, scene) {
    this.e = engine;
    this.scene = scene;
    this.#buildSetup();
    this.#buildPostFx();
    engine.on('layers', () => this.#onLayers());
    engine.on('params', (src) => this.#onParams(src));
    engine.on('stats', (s) => this.#onStats(s));
    engine.on('output', () => this.#renderStatus());
    engine.on('key', (ev) => this.#onKey(ev));
    engine.on('error', (msg) => this.toast(msg));
    engine.on('ready', () => this.#renderSetupDynamic());
    window.addEventListener('keydown', (ev) => this.#onKey(ev));
    this.#onLayers();
    this.#onParams();
    this.#renderStatus();
    this.#faceLoop();
  }

  // ===========================================================================================
  // İskelet
  // ===========================================================================================

  #buildShell() {
    const tab = (id, label) =>
      h('button', { type: 'button', class: 'tab', onclick: () => this.setTab(id), 'data-tab': id }, label);
    this.tabs = [tab('studio', 'Stüdyo'), tab('setup', 'Kurulum')];
    this.statusEl = h('div', { class: 'status-pill' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', { class: 'status-text' }, 'Projektör penceresi kapalı'));
    this.panelBtn = button('Paneli gizle', () => this.togglePanel(), { icon: icons.panel, kbd: 'H' });
    const header = h(
      'header',
      { class: 'topbar' },
      h('div', { class: 'brand' }, h('span', { class: 'brand-ico', html: icons.brand, 'aria-hidden': 'true' }), h('span', {}, 'Projeksiyon Stüdyosu')),
      h('nav', { class: 'tabs', 'aria-label': 'Bölümler' }, ...this.tabs),
      h('div', { class: 'spacer' }),
      this.statusEl,
      button('Çıktı penceresi', () => this.e?.output.open(), { icon: icons.monitor, title: 'Projektör penceresini aç' }),
      this.panelBtn
    );

    // --- Stüdyo --------------------------------------------------------------------------------
    this.libList = h('div', { class: 'lib-list' });
    const library = h(
      'section',
      { class: 'library', 'aria-labelledby': 'lib-h' },
      h('div', { class: 'sec-head' }, h('h2', { id: 'lib-h', class: 'eyebrow' }, 'Efekt kütüphanesi'), h('span', { class: 'muted' }, `${effects.size} efekt`)),
      this.libList,
      h('div', { class: 'lib-new' }, h('span', { class: 'lib-new-title' }, 'Yeni efekt'), h('span', {}, 'effects/ klasörüne bir efekt klasörü eklenince burada kendiliğinden görünür.'))
    );

    this.viewBtns = VIEWS.map(([id, label]) => h('button', { type: 'button', class: 'seg-btn', onclick: () => this.e.setView(id) }, label));
    this.viewCaption = h('span', { class: 'muted' });
    this.phaseEl = h('div', { class: 'phase' });
    this.faceRing = h('div', { class: 'face-ring', hidden: true }, h('span', {}, 'yüz koruma'));
    this.freezeBtn = button('Maskeyi dondur', () => this.e.setFrozen(!this.e.params.frozen), { icon: icons.freeze, kbd: 'F' });
    this.activeCount = h('span', { class: 'muted' });
    this.viewport = h('div', { class: 'viewport' }, this.canvas, this.phaseEl, this.faceRing);
    const stage = h(
      'section',
      { class: 'stage', 'aria-label': 'Önizleme' },
      h('div', { class: 'stage-bar' }, h('div', { class: 'seg', role: 'group', 'aria-label': 'Önizleme görünümü' }, ...this.viewBtns), this.viewCaption),
      this.viewport,
      h(
        'div',
        { class: 'stage-actions' },
        button('Tetikle', () => this.e.trigger(), { variant: 'btn--primary btn--lg', icon: icons.play, kbd: 'Space' }),
        button('Sıfırla', () => this.e.reset(), { variant: 'btn--lg', icon: icons.reset, kbd: 'R' }),
        this.freezeBtn,
        h('div', { class: 'spacer' }),
        this.activeCount
      )
    );
    this.freezeBtn.classList.add('btn--lg');

    this.layerList = h('div', { class: 'layer-list' });
    this.settingsTitle = h('h2', { id: 'set-h', class: 'card-title' }, 'Ayarlar');
    this.settingsReset = button('Varsayılana dön', () => this.#resetSelected(), { variant: 'btn--sm btn--ghost' });
    this.settingsBody = h('div', { class: 'settings-body' });
    this.statsGrid = h('div', { class: 'stats-grid' });
    this.layerStats = h('div', { class: 'layer-stats' });
    this.postBody = h('div', { class: 'settings-body' });
    const panel = h(
      'aside',
      { class: 'panel', 'aria-label': 'Katmanlar, ayarlar ve durum' },
      h('section', { class: 'card', 'aria-labelledby': 'ly-h' }, h('div', { class: 'sec-head' }, h('h2', { id: 'ly-h', class: 'eyebrow' }, 'Katmanlar'), h('span', { class: 'muted' }, 'toplamsal karışım')), this.layerList),
      h('section', { class: 'card', 'aria-labelledby': 'pfx-h' }, h('div', { class: 'sec-head' }, h('h2', { id: 'pfx-h', class: 'eyebrow' }, 'Son İşlem'), h('span', { class: 'muted' }, 'tüm katmanlara')), this.postBody),
      h('section', { class: 'card', 'aria-labelledby': 'set-h' }, h('div', { class: 'sec-head' }, this.settingsTitle, this.settingsReset), this.settingsBody),
      h('section', { class: 'card', 'aria-labelledby': 'stat-h' }, h('div', { class: 'sec-head' }, h('h2', { id: 'stat-h', class: 'eyebrow' }, 'Durum'), h('span', { class: 'muted' }, `${config.hud.statsIntervalMs / 1000} sn'de bir`)), this.statsGrid, this.layerStats)
    );
    this.studio = h('main', { class: 'studio', 'data-tab-panel': 'studio' }, library, stage, panel);
    this.setup = h('main', { class: 'setup', 'data-tab-panel': 'setup', hidden: true });
    this.toastEl = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite', hidden: true });

    const app = h('div', { class: 'app' }, header, this.studio, this.setup, this.toastEl);
    this.app = app;
    this.#applyUiState();
    return app;
  }

  setTab(id) {
    this.ui.tab = id;
    saveUi(this.ui);
    this.#applyUiState();
  }

  togglePanel(on = !this.ui.panel) {
    this.ui.panel = on;
    saveUi(this.ui);
    this.#applyUiState();
  }

  #applyUiState() {
    const tab = this.ui.tab === 'setup' ? 'setup' : 'studio';
    for (const t of this.tabs) t.setAttribute('aria-current', t.dataset.tab === tab ? 'page' : 'false');
    if (this.studio) this.studio.hidden = tab !== 'studio';
    if (this.setup) this.setup.hidden = tab !== 'setup';
    this.app?.classList.toggle('panel-closed', !this.ui.panel);
    this.panelBtn.querySelector('span:not(.ico)').textContent = this.ui.panel ? 'Paneli gizle' : 'Paneli göster';
    this.panelBtn.setAttribute('aria-pressed', String(this.ui.panel));
  }

  toast(msg, ms = 4000) {
    if (!msg) return;
    this.toastEl.textContent = msg;
    this.toastEl.hidden = false;
    clearTimeout(this.#toastT);
    this.#toastT = setTimeout(() => (this.toastEl.hidden = true), ms);
  }
  #toastT = 0;

  // ===========================================================================================
  // Kütüphane + katmanlar + ayarlar
  // ===========================================================================================

  #onLayers() {
    const L = this.e.layers;
    if (!L.get(this.ui.selected)) this.ui.selected = L.list[0]?.id ?? null;
    this.#renderLibrary();
    this.#renderLayers();
    if (this.#settingsFor !== this.ui.selected) this.#renderSettings();
    const on = L.list.filter((l) => l.enabled).length;
    this.activeCount.textContent = `Aktif katman: ${on} / ${L.list.length}`;
  }

  async #toggleEffect(id) {
    const L = this.e.layers;
    if (L.get(id)) {
      this.#removed.set(id, L.serialize().find((x) => x.id === id));
      L.remove(id);
    } else {
      this.ui.selected = id;
      this.togglePanel(true);
      await L.add(id, this.#removed.get(id));
      this.ui.selected = id;
      this.#renderSettings();
    }
    saveUi(this.ui);
  }

  #renderLibrary() {
    const L = this.e.layers;
    this.libList.replaceChildren(
      ...[...effects.values()].map((m) => {
        const inLayer = !!L.get(m.id);
        return h(
          'button',
          {
            type: 'button',
            class: `lib-card${inLayer && this.ui.selected === m.id ? ' is-selected' : ''}`,
            'aria-pressed': String(inLayer),
            title: inLayer ? 'Katmandan çıkar' : 'Katmana ekle',
            onclick: () => this.#toggleEffect(m.id),
          },
          h('span', { class: 'lib-thumb', html: m.thumbnail || '', 'aria-hidden': 'true' }),
          h(
            'span',
            { class: 'lib-body' },
            h('span', { class: 'lib-title' }, h('span', { class: 'lib-name' }, m.name), h('span', { class: `badge${inLayer ? ' badge--on' : ''}` }, inLayer ? 'Katmanda' : 'Ekle')),
            h('span', { class: 'lib-desc' }, m.description),
            m.tags?.length && h('span', { class: 'lib-tags' }, m.tags.join(' · '))
          )
        );
      })
    );
  }

  #renderLayers() {
    const L = this.e.layers;
    if (!L.list.length) {
      this.layerList.replaceChildren(h('p', { class: 'muted' }, 'Kütüphaneden bir efekt seçerek katman ekle.'));
      return;
    }
    this.layerList.replaceChildren(
      ...L.list.map((l) => {
        const sel = this.ui.selected === l.id;
        const cb = h('input', { type: 'checkbox', class: 'switch', checked: l.enabled, 'aria-label': `${l.manifest.name} açık`, onchange: (ev) => L.setEnabled(l.id, ev.target.checked) });
        const opOut = h('output', { class: 'ctl-value' }, `${Math.round(l.opacity * 100)}%`);
        const op = h('input', {
          type: 'range', min: 0, max: 1, step: 0.01, value: l.opacity, 'aria-label': `${l.manifest.name} opaklık`,
          oninput: (ev) => {
            L.setOpacity(l.id, Number(ev.target.value), false);
            opOut.textContent = `${Math.round(l.opacity * 100)}%`;
            this.e.emit('params', 'ui');
          },
        });
        return h(
          'div',
          { class: `layer${sel ? ' is-selected' : ''}${l.enabled ? '' : ' is-off'}` },
          h(
            'div',
            { class: 'layer-head' },
            cb,
            h('button', { type: 'button', class: 'layer-name', 'aria-pressed': String(sel), onclick: () => this.#select(l.id) }, l.manifest.name),
            opOut,
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': `${l.manifest.name} katmanını kaldır`, title: 'Kaldır', html: icons.close, onclick: () => this.#toggleEffect(l.id) })
          ),
          h('label', { class: 'layer-op' }, h('span', {}, 'Opaklık'), op)
        );
      })
    );
  }

  #select(id) {
    this.ui.selected = id;
    saveUi(this.ui);
    this.#renderLibrary();
    this.#renderLayers();
    this.#renderSettings();
  }

  #settingsFor = undefined;
  #renderSettings() {
    const l = this.e.layers.get(this.ui.selected);
    this.#settingsFor = this.ui.selected;
    this.#refresh.settings = [];
    this.settingsReset.hidden = !l;
    if (!l) {
      this.settingsTitle.textContent = 'Ayarlar';
      this.settingsBody.replaceChildren(h('p', { class: 'muted' }, 'Ayarlarını görmek için bir katman seç.'));
      return;
    }
    const m = l.manifest;
    const params = l.instance.params;
    this.settingsTitle.textContent = `${m.name} · ayarlar`;
    const onChange = () => {
      l.instance.applyParams();
      this.e.emit('params', 'ui');
    };
    const ctl = (c, compact) => {
      const r = makeControl(compact ? inferControl(c, params, m.ranges) : c.type ? c : inferControl(c, params, m.ranges), params, onChange, { compact });
      this.#refresh.settings.push(r.refresh);
      return r.el;
    };
    // type: 'group' → Temel ayarlar içinde katlanır alt bölüm (ör. Gommage › Kontur).
    const basicItem = (c) =>
      c.type === 'group'
        ? disclosure(c.title, c.meta ?? `${c.items.length}`, () => h('div', { class: 'basic basic--group' }, ...c.items.map((it) => ctl(it, false))), { cls: 'disc--group disc--basic' })
        : ctl(c, false);
    const basic = h('div', { class: 'basic' }, ...m.basic.map(basicItem));
    const advCount = m.advanced.reduce((n, g) => n + g.items.length, 0);
    const adv =
      m.advanced.length &&
      disclosure('Gelişmiş', `${advCount} parametre`, () =>
        m.advanced.map((g) => disclosure(g.title, `${g.items.length}`, () => h('div', { class: 'adv-rows' }, ...g.items.map((it) => ctl(it, true))), { cls: 'disc--group' }))
      , { cls: 'disc--adv' });
    this.settingsBody.replaceChildren(basic, adv || '');
  }

  /** Stüdyo › Son İşlem: bloom, anamorfik, iz, gren (engine/postfx.js şeması). Kapalı grupların ayarları katlanır. */
  #buildPostFx() {
    const pf = this.e.postfx;
    this.#refresh.post = [];
    const onChange = (c) => {
      pf.apply();
      if (c.type === 'toggle') this.#refresh.post.forEach((f) => f());
      this.e.emit('params', 'ui');
    };
    const groups = POSTFX_CONTROLS.map((g) => {
      const [toggle, ...rest] = g.items;
      const t = makeControl(toggle, pf.params, onChange);
      t.el.title = g.hint;
      const body = h('div', { class: 'adv-rows' }, ...rest.map((c) => {
        const r = makeControl(c, pf.params, onChange, { compact: true });
        this.#refresh.post.push(r.refresh);
        return r.el;
      }));
      const refresh = () => {
        t.refresh();
        body.hidden = !getEnabled(pf.params, toggle.key);
      };
      this.#refresh.post.push(refresh);
      refresh();
      return h('div', { class: 'basic' }, t.el, body);
    });
    this.postBody.replaceChildren(...groups);
  }

  #resetSelected() {
    const id = this.ui.selected;
    if (!id) return;
    this.e.layers.resetParams(id);
    this.#refresh.settings.forEach((f) => f());
  }

  #onParams(src) {
    const v = this.e.params.view;
    VIEWS.forEach(([id], i) => this.viewBtns[i].setAttribute('aria-pressed', String(id === v)));
    this.viewCaption.textContent = VIEW_CAPTIONS[v];
    this.freezeBtn.setAttribute('aria-pressed', String(this.e.params.frozen));
    this.freezeBtn.querySelector('span:not(.ico)').textContent = this.e.params.frozen ? 'Maske donduruldu' : 'Maskeyi dondur';
    if (src === 'ui') return; // değişiklik zaten bu kontrolden geldi
    this.#refresh.settings.forEach((f) => f());
    this.#refresh.setup.forEach((f) => f());
    this.#refresh.post.forEach((f) => f());
  }

  // ===========================================================================================
  // Durum
  // ===========================================================================================

  #onStats(s) {
    const card = (label, value, sub, tone = '') => h('div', { class: `stat${tone ? ` stat--${tone}` : ''}` }, h('span', { class: 'stat-label' }, label), h('span', { class: 'stat-value' }, value), h('span', { class: 'stat-sub' }, sub));
    const c = s.calib;
    const lat = s.latency;
    this.statsGrid.replaceChildren(
      card('Render', `${s.fps.toFixed(0)} fps`, `kare ${s.frameMs.toFixed(1)} ms`),
      card('Segmentasyon', `${s.segFps.toFixed(0)} fps`, `${s.model} · ${s.delegate} · ${s.segMs.toFixed(1)} ms`),
      card('Yüz koruma', s.face, s.face === 'kapalı' ? 'göz güvenliği kapalı!' : `kısma %${Math.round(config.face.dim * 100)} · ${s.faceMs.toFixed(1)} ms`, s.face === 'kapalı' ? 'warn' : s.face === 'bulundu' ? 'ok' : ''),
      card('Kalibrasyon', c ? `${c.errorPx.toFixed(2)} px` : 'yok', c ? `${c.method} · ${c.points} nokta${c.mismatch ? ' · boyut uyuşmuyor' : ''}` : 'Kurulum › kalibrasyon', c?.mismatch ? 'warn' : ''),
      card('Gecikme', lat ? `${lat.median.toFixed(0)} ms` : '—', lat ? 'ekran → kamera, tur' : 'Kurulum › gecikme ölç'),
      card('Kamera', s.camera.split(' · ')[0], `${s.crop} · maske ${s.mask}`)
    );
    this.layerStats.replaceChildren(
      ...s.layers.filter((l) => l.enabled).map((l) =>
        h('div', { class: 'ls-row' }, h('span', { class: 'ls-name' }, l.name), h('span', {}, [...l.stats.map((x) => `${x.label.toLowerCase()} ${x.value}`), l.phase].filter(Boolean).join(' · ')))
      )
    );
    const first = s.layers.find((l) => l.enabled && l.phase);
    this.phaseEl.textContent = this.e.params.view === 'align' ? 'hizalama kontrolü' : first ? `aşama  ${first.phase}` : s.layers.length ? '' : 'katman yok';
    this.phaseEl.hidden = !this.phaseEl.textContent;
    this.#renderStatus();
    this.#updateSetupStatus(s);
  }

  #renderStatus() {
    const o = this.e?.output;
    const dot = this.statusEl.querySelector('.dot');
    const txt = this.statusEl.querySelector('.status-text');
    if (o?.connected) {
      const s = o.size();
      const fs = o.fullscreen;
      txt.textContent = `Projektör · ${s.w}×${s.h} · ${fs ? 'tam ekran' : 'pencere'}`;
      dot.dataset.tone = fs ? 'ok' : 'warn';
    } else {
      txt.textContent = 'Projektör penceresi kapalı';
      dot.dataset.tone = '';
    }
  }

  /** Simülasyonda yüz koruma elipsini önizlemenin üstüne çizer. */
  #faceLoop() {
    const tick = () => {
      requestAnimationFrame(tick);
      const e = this.e;
      const f = e.face.face;
      const show = e.params.view === 'sim' && config.face.enabled && f.valid && !this.studio.hidden;
      this.faceRing.hidden = !show;
      if (!show) return;
      const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
      const ca = e.previewContentAspect();
      const s = ca > cw / ch ? cw / ca / ch : 1; // içerik yüksekliği / canvas yüksekliği
      const w = ch * s * ca, hgt = ch * s;
      const left = (cw - w) / 2, top = (ch - hgt) / 2;
      const cx = e.params.mirror ? 1 - f.cx : f.cx;
      const rx = (f.rx / e.camAspect) * w, ry = f.ry * hgt;
      Object.assign(this.faceRing.style, { left: `${left + cx * w - rx}px`, top: `${top + f.cy * hgt - ry}px`, width: `${2 * rx}px`, height: `${2 * ry}px` });
    };
    tick();
  }

  // ===========================================================================================
  // Klavye (kontrol + projektör penceresi)
  // ===========================================================================================

  #onKey(ev) {
    const t = ev.target;
    const tag = t?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      if (ev.key === 'Escape') t.blur();
      return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const e = this.e;
    const k = ev.key;
    if (VIEW_KEYS[k]) return e.setView(VIEW_KEYS[k]);
    const nudge = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, -1, 0], ArrowDown: [0, 1, 0], '+': [0, 0, 1], '-': [0, 0, -1] }[k];
    if (nudge) {
      ev.preventDefault();
      return e.nudge(...nudge, ev.shiftKey);
    }
    if (ev.repeat) return;
    switch (k.toLowerCase()) {
      case ' ':
        ev.preventDefault();
        return e.trigger();
      case 'r':
        return e.reset();
      case 'f':
        return e.setFrozen(!e.params.frozen);
      case 'c':
        e.calibUI.toggle();
        return this.#renderCalibButtons();
      case 'v':
        if (e.calibUI.active) e.calibUI.cyclePip();
        return;
      case 'h':
        return this.togglePanel();
      case 'escape':
        e.calibUI.abort();
        if (e.calibUI.active) e.calibUI.toggle(false);
        return this.#renderCalibButtons();
    }
  }

  // ===========================================================================================
  // Kurulum sekmesi
  // ===========================================================================================

  #setupCtl(c, obj, after) {
    const r = makeControl(c, obj, () => {
      this.e.applyParams();
      after?.();
      this.e.emit('params', 'ui');
    });
    this.#refresh.setup.push(r.refresh);
    return r.el;
  }

  #buildSetup() {
    const e = this.e;
    const P = e.params;
    const step = (n, tone = '') => h('span', { class: `step-num${tone ? ` step-num--${tone}` : ''}`, 'aria-hidden': 'true' }, n);
    const cardHead = (n, id, title, tone) => h('div', { class: 'card-head' }, n && step(n, tone), h('h2', { id, class: 'card-title' }, title));

    // 1) Projektör penceresi
    this.screenSel = h('select', { id: 'out-screen', onchange: (ev) => e.output.setScreen(ev.target.value) });
    this.outMsg = h('p', { class: 'note', role: 'status' });
    const projector = h(
      'section',
      { class: 'card', 'aria-labelledby': 'pj-h' },
      cardHead('1', 'pj-h', 'Projektör penceresi', 'ok'),
      h('div', { class: 'ctl' }, h('label', { for: 'out-screen' }, 'Çıktı ekranı'), h('div', { class: 'row' }, this.screenSel, button('Ekranları algıla', async () => {
        await e.output.detectScreens();
        this.#renderScreens();
      }, { variant: 'btn--sm' }))),
      h(
        'div',
        { class: 'row' },
        button('Çıktı penceresini aç', () => e.output.open(), { icon: icons.monitor }),
        button('Tam ekran', () => e.output.requestFullscreen().then(() => this.#updateSetupStatus(e.stats)), { icon: icons.expand }),
        button('Kapat', () => e.output.close(), { variant: 'btn--ghost' })
      ),
      this.outMsg,
      h('p', { class: 'note' }, 'Projektör penceresi her zaman saf siyahtır; arayüz yalnızca kontrol penceresinde görünür. Tam ekran için projektör penceresinde çift tıkla.')
    );

    // 2) Kamera ve maske
    this.camSel = h('select', { id: 'cam-sel', onchange: (ev) => e.setCamera(ev.target.value) });
    this.modelBtns = h('div', { class: 'seg seg--wrap', role: 'group', 'aria-labelledby': 'model-l' });
    this.modelHint = h('p', { class: 'ctl-hint' });
    const camera = h(
      'section',
      { class: 'card', 'aria-labelledby': 'cm-h' },
      cardHead('2', 'cm-h', 'Kamera ve maske', 'ok'),
      h('div', { class: 'ctl' }, h('label', { for: 'cam-sel' }, 'Kamera'), this.camSel),
      h('div', { class: 'ctl' }, h('span', { id: 'model-l', class: 'ctl-label' }, 'Segmentasyon modeli'), this.modelBtns, this.modelHint),
      h(
        'div',
        { class: 'grid2' },
        this.#setupCtl({ key: 'brightness', label: 'Girdi parlaklığı', ...rng('brightness') }, P),
        this.#setupCtl({ key: 'contrast', label: 'Girdi kontrastı', ...rng('contrast') }, P),
        this.#setupCtl({ key: 'emaAlpha', label: 'Maske yumuşatma (α)', hint: '1 = yumuşatma yok; küçüldükçe daha yumuşak, daha gecikmeli.', ...rng('emaAlpha') }, P),
        this.#setupCtl({ key: 'maskLo', label: 'Maske eşiği (alt)', hint: 'Düşürmek maskeyi genişletir.', ...rng('maskLo') }, P),
        this.#setupCtl({ key: 'maskHi', label: 'Maske eşiği (üst)', ...rng('maskHi') }, P),
        h(
          'div',
          { class: 'toggles' },
          this.#setupCtl({ type: 'toggle', key: 'invert', label: 'Maskeyi çevir' }, P),
          this.#setupCtl({ type: 'toggle', key: 'mirror', label: 'Önizlemede ayna' }, P),
          this.#setupCtl({ type: 'toggle', key: 'frozen', label: 'Maskeyi dondur (F)' }, P)
        )
      ),
      h('p', { class: 'note' }, 'Karanlık odada kişi zor algılanıyorsa girdi parlaklığını artır; bu ayar yalnızca modele giden kareyi etkiler.')
    );

    // 3) Kalibrasyon
    this.calibStatus = h('div', { class: 'mono-box' });
    this.calibMsg = h('p', { class: 'note', role: 'status' });
    this.manualBtn = button('Manuel modu aç', () => {
      e.calibUI.toggle();
      this.#renderCalibButtons();
    }, { variant: 'btn--primary' });
    const N = e.calib.nudge;
    const stepsDef = [
      ['auto', '1', 'Otomatik kalibrasyon', 'önerilen', 'Projektör 5×4 noktayı sırayla yansıtır, kamera her birini bulur. Oda karanlık, kişi kadraj dışında olmalı. Esc iptal eder.', () => [button('Başlat', async () => {
        await e.calibUI.runAuto();
        e.applyParams();
        e.emit('params');
      }, { variant: 'btn--primary' })]],
      ['manual', '2', 'Manuel kalibrasyon', 'C tuşu', 'Projektörde 4 artı belirir; köşedeki kamera penceresinde aynı numaralı halkayı artının göründüğü yere sürükle (fareyi projektör ekranına götür). V: kamera penceresini taşı.', () => [this.manualBtn]],
      ['check', '3', 'Hizalamayı kontrol et', 'görünüm 3', 'Maske projektör uzayına çevrilip duvara yansıtılır. Kişi duvarın önünde durup kenarların oturduğunu kontrol eder.', () => [
        button('Hizalama görünümüne geç', () => e.setView('align'), { variant: 'btn--primary' }),
        this.#setupCtl({ key: 'checkVideo', label: 'Kamera görüntüsü (geri besleme olur, dikkat)', ...rng('checkVideo') }, P),
      ]],
      ['nudge', '4', 'İnce ayar', 'ok tuşları', 'Kişi duvardan önde durduğu için kalan kaymayı düzelt. Klavyede ok tuşları ve + / −, Shift ile büyük adım.', () => [
        h('div', { class: 'grid3' },
          this.#setupCtl({ key: 'x', label: 'Kaydır x (← →)', ...rng('nudgeXY'), format: 'signed' }, N, () => e.calib.save()),
          this.#setupCtl({ key: 'y', label: 'Kaydır y (↑ ↓)', ...rng('nudgeXY'), format: 'signed' }, N, () => e.calib.save()),
          this.#setupCtl({ key: 'scale', label: 'Ölçek (+ / −)', ...rng('nudgeScale') }, N, () => e.calib.save())),
      ]],
    ];
    const steps = h('ol', { class: 'steps' }, ...stepsDef.map(([id, n, title, tag, body, actions], i) =>
      h('li', { class: 'step' }, disclosure(h('span', { class: 'step-title' }, h('span', { class: 'step-n' }, n), title), tag, () => [h('p', { class: 'muted' }, body), h('div', { class: 'row row--wrap' }, ...actions())], { open: i === 0, cls: 'disc--step' }))
    ));
    const calibration = h(
      'section',
      { class: 'card card--wide', 'aria-labelledby': 'cb-h' },
      cardHead('3', 'cb-h', 'Kamera ↔ projektör kalibrasyonu', 'accent'),
      this.calibStatus,
      steps,
      this.calibMsg,
      h(
        'div',
        { class: 'row row--wrap row--sep' },
        button('Gecikme ölç', () => e.calibUI.measureLatency()),
        button('Dışa aktar (JSON)', () => e.calib.download()),
        button('İçe aktar', () => e.calib.upload().then(() => {
          e.applyParams();
          e.emit('params');
        }).catch((err) => this.toast(`içe aktarma: ${err.message}`))),
        h('div', { class: 'spacer' }),
        button('Kalibrasyonu sil', () => {
          if (!confirm('Kalibrasyon silinsin mi?')) return;
          e.calib.reset();
          e.applyParams();
          e.emit('params');
        }, { variant: 'btn--danger' })
      )
    );

    // 4) Yüz koruma
    this.faceNote = h('p', { class: 'callout' });
    const F = config.face;
    const face = h(
      'section',
      { class: 'card', 'aria-labelledby': 'fc-h' },
      cardHead('', 'fc-h', 'Yüz koruma'),
      this.#setupCtl({ type: 'toggle', key: 'enabled', label: 'Açık' }, F, () => this.#renderFaceNote()),
      this.faceNote,
      this.#setupCtl({ key: 'dim', label: 'Yüzde ışık kısma', ...rng('faceDim'), min: config.face.dimMin, format: 'pct' }, F),
      this.#setupCtl({ key: 'scaleX', label: 'Koruma alanı genişliği', ...rng('faceScale') }, F),
      this.#setupCtl({ key: 'aspectY', label: 'Koruma alanı boyu', ...rng('faceScale') }, F),
      this.#setupCtl({ key: 'spawnMargin', label: 'Parçacık yasak payı', hint: 'Elipsin bu oran dışına kadar parçacık doğmaz.', ...rng('faceMargin') }, F),
      h('p', { class: 'note' }, 'Tüm efekt katmanlarına uygulanır; bir efekt bunu kapatamaz. Açılışta her zaman açıktır.')
    );

    // 5) Önizleme simülasyonu + sahne
    const sim = h(
      'section',
      { class: 'card', 'aria-labelledby': 'sim-h' },
      cardHead('', 'sim-h', 'Önizleme simülasyonu'),
      this.#setupCtl({ key: 'desaturate', label: 'Kamera desatürasyonu', ...rng('desaturate'), format: 'pct' }, P),
      this.#setupCtl({ key: 'gain', label: 'Işık kazancı', ...rng('gain'), format: 'x' }, P),
      this.#setupCtl({ key: 'ambient', label: 'Oda ışığı', hint: '0 = tam karanlık oda.', ...rng('ambient'), format: 'pct' }, P),
      h('p', { class: 'note' }, 'Yalnızca kontrol penceresindeki Simülasyon görünümünü etkiler; projektör çıktısı değişmez.')
    );
    const sceneCard = h(
      'section',
      { class: 'card', 'aria-labelledby': 'sc-h' },
      cardHead('', 'sc-h', 'Sahne'),
      h('p', { class: 'muted' }, 'Aktif katmanlar ve tüm ayarları otomatik kaydedilir. Başka bir bilgisayara taşımak ya da saklamak için dışa aktar.'),
      h(
        'div',
        { class: 'row row--wrap' },
        button('Dışa aktar (JSON)', () => this.scene.download()),
        button('İçe aktar', () => this.scene.upload().catch((err) => this.toast(`sahne: ${err.message}`))),
        button('Tümünü varsayılana dön', () => {
          if (confirm('Tüm katmanlar ve ayarlar varsayılana dönsün mü? (Kalibrasyon korunur.)')) this.scene.resetAll();
        }, { variant: 'btn--danger' })
      )
    );

    this.setup.replaceChildren(
      h(
        'div',
        { class: 'setup-inner' },
        h('div', { class: 'setup-head' }, h('h1', {}, 'Kurulum'), h('p', { class: 'muted' }, 'Bir kez yapılır, tüm efektler için geçerlidir. Sırayla ilerle: projektör → kamera → kalibrasyon.')),
        h('div', { class: 'setup-grid' }, h('div', { class: 'col' }, projector, camera), h('div', { class: 'col col--wide' }, calibration), h('div', { class: 'col' }, face, sim, sceneCard))
      )
    );
    this.#renderFaceNote();
    this.#renderSetupDynamic();
    this.#renderCalibButtons();
  }

  #renderScreens() {
    const o = this.e.output;
    const opts = o.screens.length ? o.screens.map((s) => h('option', { value: s.id, selected: s.id === o.screenId }, s.label)) : [h('option', { value: '' }, 'Varsayılan (pencereyi elle taşı)')];
    this.screenSel.replaceChildren(...opts);
    this.outMsg.textContent = o.message;
  }

  /** Motor hazır olduktan sonra değişen listeler: kameralar, modeller, ekranlar. */
  #renderSetupDynamic() {
    const e = this.e;
    if (!this.camSel) return;
    const cams = e.cameras.length ? e.cameras : [{ id: '', label: e.cam.source === 'file' ? 'Video dosyası' : 'Kamera bulunamadı' }];
    this.camSel.replaceChildren(...cams.map((c) => h('option', { value: c.id, selected: c.id === e.params.cameraId }, c.label || 'Kamera')));
    this.camSel.disabled = !e.cameras.length;
    this.modelBtns.replaceChildren(
      ...Object.keys(SEG_MODELS).map((m) => {
        const b = h('button', { type: 'button', class: 'seg-btn', 'aria-pressed': String(e.params.model === m), title: SEG_MODELS[m] }, MODEL_INFO[m]?.[0] ?? m);
        b.addEventListener('click', async () => {
          this.modelHint.textContent = 'model yükleniyor…';
          try {
            await e.setModel(m);
          } catch (err) {
            this.toast(`model: ${err.message}`);
          }
          this.#renderSetupDynamic();
        });
        return b;
      })
    );
    this.modelHint.textContent = MODEL_INFO[e.params.model]?.[1] ?? '';
    this.#renderScreens();
  }

  #renderFaceNote() {
    const on = config.face.enabled;
    this.faceNote.textContent = on ? 'Göz güvenliği: yüzden parçacık doğmaz, yüze düşen ışık kısılır.' : 'Uyarı: yüz koruma kapalı. Projektör ışığı doğrudan gözlere gelebilir.';
    this.faceNote.dataset.tone = on ? 'ok' : 'warn';
  }

  #renderCalibButtons() {
    if (!this.manualBtn) return;
    this.manualBtn.querySelector('span:not(.ico)').textContent = this.e.calibUI.active ? 'Manuel modu kapat' : 'Manuel modu aç';
  }

  #updateSetupStatus(s) {
    if (!this.calibStatus) return;
    const c = s?.calib;
    const n = this.e.calib.nudge;
    const nd = n.x || n.y || n.scale !== 1 ? ` · ince ayar x${(n.x * 100).toFixed(1)}% y${(n.y * 100).toFixed(1)}% ×${n.scale.toFixed(3)}` : '';
    this.calibStatus.textContent = c
      ? `${c.method} · ${c.points} nokta · hata ${c.errorPx.toFixed(2)} px${nd}${c.mismatch ? ' · UYARI: projektör boyutu kalibrasyondakinden farklı' : ''}`
      : `kalibrasyon yok (birim dönüşüm)${nd}`;
    this.calibMsg.textContent = s?.calibMessage ?? '';
    this.outMsg.textContent = this.e.output.message;
    this.#renderCalibButtons();
  }
}

function getEnabled(obj, path) {
  return !!path.split('.').reduce((o, k) => o?.[k], obj);
}

function loadUi() {
  const def = { panel: true, tab: 'studio', selected: null };
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(config.ui.panelStorageKey) || '{}') };
  } catch {
    return def;
  }
}
function saveUi(ui) {
  try {
    localStorage.setItem(config.ui.panelStorageKey, JSON.stringify(ui));
  } catch {
    /* yok say */
  }
}

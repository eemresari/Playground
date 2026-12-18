// giris.js: giriş ekranı, tam pencere modal <dialog> (F12d; tasarım GirisOdak.dc.html "C · Seç, önizle, karıştır", ADR-0011/0034).
// Saf DOM modülü: durum giris-model.js'te; çekirdek/platform bilgisi yok, her şey parametreyle gelir. Yerel <dialog> (showModal);
// klavye yalnız dialog'un kendi keydown'unda (genel dinleyici yok). Renkler CSS'te token'dan (giris.css), burada renk sabiti yok.
// İki bölüm (ADR-0039 §5): solda Projeler (açık proje `current` ilk, son projeler, Dosyadan aç…), sağda Yeni proje (tür + başlangıç kutuları).
// Kapanış kuralı: onStart ve onClose önce diyaloğu kapatır (Esc ve açık proje satırı = onClose); onOpen ve onOpenRecent kapatmaz
// (dosya seçimi iptal/hata olabilir, başarıda main.js openFlow/newProject kapatır; menüden açılan proje de ekranı kapatır).
import { el, setAttr, setText, uniqueId } from '../dom.js';
import { absoluteWhen, createGirisModel, emptyRecentText, orderRecent, relativeWhen, turLabel } from './giris-model.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BARS = [22, 40, 64, 90, 70, 110, 84, 52, 96, 120, 76, 48, 30, 58, 36];

/**
 * @param {object} o
 * @param {Document} o.document
 * @param {{id:string,title:string,desc:string,key:string,signal:string|null,defaults:string[]}[]} o.types
 * @param {{id:string,label:string,signal:string|null}[]} o.items
 * @param {(ids:string[]) => {camera?:boolean,segmentation?:boolean,hand?:boolean,audio?:boolean}} o.derive
 * @param {(tur:string, ids:string[]) => boolean} o.isMixed
 * @param {number} [o.nameMaxLength] proje adı alanının azami uzunluğu
 * @returns {{ open(opts:object): void, close(): void, readonly isOpen: boolean, readonly element: HTMLDialogElement }}
 */
export function createGiris({ document: doc = globalThis.document, types, items, derive, isMixed, nameMaxLength = 120 }) {
  const model = createGirisModel({ types, items, derive, isMixed });
  const svg = (tag, attrs = {}, ...kids) => {
    const n = doc.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    for (const c of kids) n.append(c);
    return n;
  };
  const sig = (s) => s ?? 'none';

  // --- Önizleme SVG'si (320×150): her tür için bir grup, görünürlük data-on ile (giris.css) ---------------------------
  const beden = svg('g', { 'data-prev': 'beden' },
    svg('g', { class: 'gr-glow' }, svg('circle', { cx: 160, cy: 38, r: 16 }), svg('path', { d: 'M128 150v-62q0-26 32-26t32 26v62' })),
    svg('g', { class: 'gr-line' }, svg('circle', { cx: 160, cy: 38, r: 16 }), svg('path', { d: 'M128 150v-62q0-26 32-26t32 26v62' })));
  const elG = svg('g', { 'data-prev': 'el' },
    svg('path', { class: 'gr-line', d: 'M160 130v-40M160 90l-22-46M160 90l-6-56M160 90l12-54M160 90l26-44M160 110l-36-8' }),
    ...[[160, 130], [138, 44], [154, 34], [172, 36], [186, 46], [124, 102], [160, 90]].map(([cx, cy]) => svg('circle', { class: 'gr-fill', cx, cy, r: 4 })));
  const bars = svg('g', { 'data-prev': 'ses' },
    ...BARS.map((h, i) => svg('rect', { x: 44 + i * 16, y: 130 - h, width: 10, height: h, rx: 2, opacity: (0.45 + h / 240).toFixed(2) })));
  const dots = svg('g', { 'data-prev': 'bos' },
    ...Array.from({ length: 60 }, (_, i) => svg('circle', { cx: 30 + (i % 12) * 24, cy: 27 + Math.floor(i / 12) * 24, r: 1.6 })));
  const preview = svg('svg', { viewBox: '0 0 320 150', 'aria-hidden': 'true', focusable: 'false' }, beden, elG, bars, dots);

  // --- Tür düğmeleri ---------------------------------------------------------------------------------------------------
  const turBtns = new Map();
  for (const t of types) {
    const btn = el('button', { type: 'button', className: 'gr-tur', 'aria-pressed': 'false', dataset: { signal: sig(t.signal), testid: `giris-tur-${t.id}` }, 'aria-keyshortcuts': t.key },
      el('span', { className: 'gr-tur-text' }, el('strong', { textContent: t.title }), el('span', { textContent: t.desc })),
      el('kbd', { textContent: t.key }));
    btn.addEventListener('click', () => select(t.id));
    turBtns.set(t.id, btn);
  }
  const acKbd = el('kbd', { textContent: '' });
  const acBtn = el('button', { type: 'button', className: 'gr-ac', dataset: { testid: 'giris-ac', enter: 'native' }, 'aria-keyshortcuts': 'Control+O Meta+O' },
    'Dosyadan aç…', acKbd);

  // --- Kutular (başlangıçta açılanlar) ---------------------------------------------------------------------------------
  const itemBtns = new Map();
  for (const it of items) {
    const btn = el('button', { type: 'button', className: 'gr-oge', 'aria-pressed': 'false', dataset: { signal: sig(it.signal), testid: `giris-oge-${it.id}`, enter: 'native' } },
      el('span', { className: 'gr-box', 'aria-hidden': 'true' }, svg('svg', { viewBox: '0 0 24 24', width: 12, height: 12, 'aria-hidden': 'true' }, svg('path', { d: 'M5 12l5 5 9-10' }))),
      it.label);
    btn.addEventListener('click', () => {
      model.toggle(it.id);
      render();
    });
    itemBtns.set(it.id, btn);
  }

  const mixEl = el('span', { className: 'gr-mix', 'aria-live': 'polite', dataset: { testid: 'giris-karma' } });
  const durumEl = el('p', { className: 'gr-durum', 'aria-live': 'polite', dataset: { testid: 'giris-durum' } });
  const startText = el('span');
  const startBtn = el('button', { type: 'button', className: 'gr-baslat', dataset: { testid: 'giris-baslat' }, 'aria-keyshortcuts': 'Enter' }, startText, el('kbd', { textContent: '↵', 'aria-hidden': 'true' }));
  startBtn.addEventListener('click', () => start());
  // Proje adı (isteğe bağlı): boşsa main.js tür başlığından otomatik ad verir. Yazarken tür kısayolları (1-4) çalışmaz.
  const nameId = uniqueId('giris-ad');
  const nameInput = el('input', { type: 'text', id: nameId, className: 'gr-ad-input', maxLength: nameMaxLength, autocomplete: 'off', spellcheck: false,
    placeholder: 'Boş bırakırsan otomatik ad verilir', dataset: { testid: 'giris-ad' } });
  const nameRow = el('div', { className: 'gr-ad' }, el('label', { htmlFor: nameId, textContent: 'Proje adı' }), nameInput);

  const versionEl = el('span', { className: 'gr-ver' });

  const recentList = el('ul', { className: 'gr-son-liste' });
  const bosEl = el('p', { className: 'gr-bos', dataset: { testid: 'giris-bos' }, hidden: true });
  const projId = uniqueId('giris-projeler');
  // Projeler bölümü (sol) her zaman görünür: açık proje + son projeler + "Dosyadan aç…"; liste boşsa boş durum metni
  const projeler = el('section', { className: 'gr-projeler', 'aria-labelledby': projId, dataset: { testid: 'giris-projeler' } },
    el('div', { className: 'gr-pr-ust' }, el('h2', { id: projId, textContent: 'Projeler' }), acBtn),
    recentList, bosEl,
    el('p', { className: 'gr-drop-ipucu', dataset: { testid: 'giris-drop-hint' }, textContent: 'Bir .studyo dosyasını buraya sürükleyip açabilirsin.' }));

  const titleId = uniqueId('giris-title');
  const yeniId = uniqueId('giris-yeni');
  const element = el('dialog', { className: 'gr-dialog', 'aria-labelledby': titleId, dataset: { testid: 'giris' } },
    el('header', { className: 'gr-ust' },
      svg('svg', { viewBox: '0 0 24 24', width: 18, height: 18, class: 'gr-logo', 'aria-hidden': 'true' }, svg('circle', { cx: 12, cy: 12, r: 9 }), svg('circle', { cx: 12, cy: 12, r: 3 })),
      el('strong', { textContent: 'Stüdyo' }), versionEl),
    el('h1', { id: titleId, className: 'gr-sr', textContent: 'Stüdyo: proje aç ya da yeni proje başlat' }),
    el('div', { className: 'gr-govde' },
      projeler,
      el('section', { className: 'gr-yeni', 'aria-labelledby': yeniId, dataset: { testid: 'giris-yeni' } },
        el('h2', { id: yeniId, className: 'gr-yeni-baslik', textContent: 'Yeni proje' }),
        nameRow,
        el('div', { className: 'gr-orta' },
          el('div', { className: 'gr-turler', role: 'group', 'aria-label': 'Proje türü' }, ...turBtns.values()),
          el('div', { className: 'gr-onizleme-kart' },
            el('div', { className: 'gr-sahne' }, preview, el('span', { className: 'gr-not', textContent: 'örnek görünüm · çıktı zemini saf siyah' })),
            el('div', { className: 'gr-baslik' }, el('h3', { textContent: 'Başlangıçta açılanlar' }), mixEl),
            el('div', { className: 'gr-ogeler' }, ...itemBtns.values()),
            durumEl,
            el('div', { className: 'gr-alt' },
              el('span', { className: 'gr-ipucu', textContent: 'Tür kilit değil. Kutuları değiştir ya da sonra Kütüphane\'den ekle.' }), startBtn))))));

  let opts = {};
  let opener = null;
  const isOpen = () => element.hasAttribute('open');

  function render() {
    const cur = model.tur;
    for (const [id, btn] of turBtns) setAttr(btn, 'aria-pressed', String(id === cur.id));
    for (const [id, btn] of itemBtns) setAttr(btn, 'aria-pressed', String(model.isOn(id)));
    const audio = model.hasAudio();
    setAttr(beden, 'data-on', String(cur.id === 'beden'));
    setAttr(elG, 'data-on', String(cur.id === 'etkilesim'));
    setAttr(bars, 'data-on', String(audio));
    setAttr(dots, 'data-on', String(cur.id === 'bos' && !audio));
    const mixed = model.mixed();
    setText(mixEl, mixed ? 'karma · türden farklı' : 'türün varsayılanı');
    setAttr(mixEl, 'data-mixed', String(mixed));
    setText(durumEl, model.derivedLabel());
    setText(startText, model.startLabel());
  }

  function select(id) {
    if (model.select(id)) render();
  }

  function shut() {
    if (!isOpen()) return;
    if (typeof element.close === 'function') element.close();
    else element.removeAttribute('open');
    restoreFocus();
  }
  function restoreFocus() {
    const o = opener;
    opener = null;
    if (o?.isConnected) o.focus();
  }
  const start = (id) => {
    const payload = model.payload(id);
    const name = nameInput.value.trim();
    if (name) payload.name = name;
    shut();
    opts.onStart?.(payload);
  };
  const close = () => {
    shut();
    opts.onClose?.();
  };

  // Aç / son proje: sürerken ikinci çağrı yok (çift tıklama ana süreçteki açma jetonunu ezmesin). Başarıda kapatma çağıranda.
  let busy = false;
  async function guarded(fn) {
    if (busy || typeof fn !== 'function') return;
    busy = true;
    try {
      await fn();
    } finally {
      busy = false;
    }
  }
  element.addEventListener('keydown', (e) => {
    const native = !!e.target?.closest?.('[data-enter="native"]');
    const a = model.keyAction(e, { nativeEnter: native });
    if (!a) return;
    if (a.type === 'tur' && e.target === nameInput) return; // ad yazılırken rakamlar türü değiştirmesin
    e.preventDefault();
    e.stopPropagation();
    if (a.type === 'tur') select(a.id);
    else if (a.type === 'baslat') start();
    else if (a.type === 'ac') guarded(opts.onOpen);
    else if (a.type === 'kapat') close(); // Esc yalnız kapatır: mevcut proje (boş olsa da) ve geçmişi korunur
  });
  // Native Esc (cancel) kapanışı biz yönetiriz: kapatma yalnız onClose/onStart ile
  element.addEventListener('cancel', (e) => e.preventDefault());
  acBtn.addEventListener('click', () => guarded(opts.onOpen));

  function fill(o) {
    opts = o ?? {};
    const mac = /Mac|iPhone|iPad/.test(doc.defaultView?.navigator?.platform ?? '');
    const mod = mac ? '⌘' : 'Ctrl+';
    setText(acKbd, `${mod}O`);
    setText(versionEl, opts.version ?? '');
    versionEl.hidden = !opts.version;
    const recent = orderRecent(opts.recent);
    bosEl.hidden = recent.length > 0;
    setText(bosEl, emptyRecentText(opts.kind));
    recentList.replaceChildren(...recent.map((r, i) => {
      const cur = !!r.current;
      const btn = el('button', { type: 'button', className: 'gr-son-oge', dataset: { signal: sig(types.find((t) => t.id === r.tur)?.signal), testid: `giris-son-${i}`, enter: 'native' } },
        el('span', { className: 'gr-son-nokta', 'aria-hidden': 'true' }),
        el('span', { className: 'gr-son-ad', textContent: r.name }),
        ...(cur ? [el('span', { className: 'gr-son-acik', textContent: 'açık' })] : []),
        el('span', { className: 'gr-son-tur', textContent: turLabel(types, r.tur) }),
        el('span', { className: 'gr-son-zaman', title: absoluteWhen(r.at), textContent: relativeWhen(r.at) }));
      if (cur) {
        btn.dataset.current = 'true';
        btn.setAttribute('aria-current', 'true');
      }
      // Açık proje satırı yalnız ekranı kapatır (zaten açık); diğerleri açılır, kapatma başarıda çağıranda
      btn.addEventListener('click', () => (cur ? close() : guarded(() => opts.onOpenRecent?.(r.path))));
      return el('li', {}, btn);
    }));
  }

  return {
    element,
    get isOpen() {
      return isOpen();
    },
    open(o) {
      if (isOpen()) return;
      opener = doc.activeElement instanceof doc.defaultView?.HTMLElement ? doc.activeElement : null;
      model.select(types[0].id);
      nameInput.value = '';
      fill(o);
      render();
      if (!element.isConnected) doc.body.append(element);
      if (typeof element.showModal === 'function') element.showModal();
      else element.setAttribute('open', '');
      turBtns.get(model.tur.id)?.focus();
    },
    close: shut,
  };
}

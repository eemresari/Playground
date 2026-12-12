// palette.js: komut paleti + kısayol kartı (F12c T5; ADR-0032 §6, maket calisma-alani-v2.html `.dlg`).
// İki katman: (1) SAF model (`paletteItems`, `filterItems`; DOM'suz, Vitest ile sınanır), (2) DOM (`createPalette`, `createShortcutCard`).
// İkisi de yerel <dialog> + `showModal` (örtük dialog rolü): açıkken genel kısayollar `hasOpenDialog` (`dialog[open]`) ile susar.
// Esc kapatır; kapanışta odak açılıştaki öğeye döner (komut çalışmadan ÖNCE geri verilir, komut odağı kendi alabilir).
// Bağlama (app.js, T7): öğe `kind` + `target` ile komutu eşler; `onRun(item)` palet kapandıktan sonra çağrılır.
import { el, uniqueId } from './dom.js';
import { closeOnBackdrop } from './dialog-dismiss.js';
import { foldText } from './outliner-model.js';
import { detectMac } from './shortcuts.js';

/** Boş sorguda sıra: komutlar, paneller, operatör ekleme. */
const KIND_RANK = Object.freeze({ command: 0, panel: 1, add: 2 });

/** Yerleşik komutlar (`target` = komut adı; app.js bağlar). */
export const PALETTE_COMMANDS = Object.freeze([
  Object.freeze({ target: 'settings', label: 'Ayarlar', hint: 'Görünüm ve Vision düzeni', keywords: ['ayar', 'tercih', 'görünüm', 'settings'] }),
  Object.freeze({ target: 'setup', label: 'Kurulum sihirbazı', hint: 'Projektör, kalibrasyon, kamera', keywords: ['kurulum', 'sihirbaz', 'setup', 'projektör', 'kalibrasyon'] }),
  Object.freeze({ target: 'shortcuts', label: 'Kısayollar', hint: 'Klavye kısayol kartı', keywords: ['kısayol', 'klavye', 'tuş', 'yardım', 'help'] }),
  Object.freeze({ target: 'sceneMode', label: 'Sahne modu', hint: 'Panelleri gizle / göster', keywords: ['sahne', 'tam ekran', 'panel', 'tab'] }),
]);

/**
 * Palet öğeleri: komutlar + sütun bölümleri (aç/kat) + her operatör için "Ekle: <ad>" + `extra`.
 * Öğe: `{ id, label, hint, kind: 'add'|'panel'|'command', target, keywords: string[], run? }`.
 * `id`: `command:<ad>` / `panel:<bölüm>` / `add:<operatör>`; `target`: komut adı / bölüm kimliği / operatör kimliği.
 * Sıra: komut, panel, ekle (her kendi içinde girdi sırası); `extra` kendi `kind`'ına göre aynı sıraya girer.
 * @param {{ manifests?: { id: string, name?: string, kind?: string, category?: string, description?: string, tags?: string[] }[],
 *   sections?: { id: string, label: string }[], extra?: object[] }} o
 */
export function paletteItems({ manifests = [], sections = [], extra = [] } = {}) {
  const commands = PALETTE_COMMANDS.map((c) => ({ id: `command:${c.target}`, label: c.label, hint: c.hint, kind: 'command', target: c.target, keywords: [...c.keywords] }));
  const panels = sections.map((s) => ({
    id: `panel:${s.id}`, label: `Panel: ${s.label}`, hint: 'Aç / kat', kind: 'panel', target: s.id, keywords: [s.label, s.id, 'panel', 'bölüm', 'aç', 'kat', 'kapat'],
  }));
  const adds = manifests.map((m) => ({
    id: `add:${m.id}`,
    label: `Ekle: ${m.name ?? m.id}`,
    hint: m.description ?? '',
    kind: 'add',
    target: m.id,
    keywords: [m.id, m.kind, m.category, ...(m.tags ?? [])].filter(Boolean),
  }));
  const all = [...commands, ...panels, ...adds, ...extra.map((x) => ({ keywords: [], hint: '', kind: 'command', ...x }))];
  return all.map((it, i) => ({ it, i })).sort((a, b) => (KIND_RANK[a.it.kind] ?? 9) - (KIND_RANK[b.it.kind] ?? 9) || a.i - b.i).map((x) => x.it);
}

/** Terim için eşleşme katmanı: 0 etiket başı, 1 kelime başı, 2 etiket içinde, 3 ipucu/anahtar sözcükte, -1 yok. */
function termTier(term, label, rest) {
  const core = label.includes(': ') ? label.slice(label.indexOf(': ') + 2) : label; // "Ekle: Bloom" → "bloom" da etiket başı sayılır
  if (label.startsWith(term) || core.startsWith(term)) return 0;
  if (label.split(/[^a-z0-9]+/).some((w) => w.startsWith(term))) return 1;
  if (label.includes(term)) return 2;
  return rest.includes(term) ? 3 : -1;
}

/**
 * Sorguya göre süzer + sıralar. Katlamalı (Türkçe büyük/küçük, aksan: "isik" "Işık"ı bulur), boşlukla ayrılmış her terim eşleşmeli.
 * Sıra: etiket başı < kelime başı < içinde < ipucu/anahtar sözcük (terimlerin en kötüsü); eşitlikte girdi sırası. Boş sorgu = tüm liste.
 */
export function filterItems(items, query = '') {
  const terms = foldText(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...items];
  const scored = [];
  items.forEach((it, i) => {
    const label = foldText(it.label);
    const rest = foldText([it.hint, ...(it.keywords ?? [])].join(' '));
    let worst = 0;
    for (const t of terms) {
      const tier = termTier(t, label, rest);
      if (tier < 0) return;
      worst = Math.max(worst, tier);
    }
    scored.push({ it, i, tier: worst });
  });
  return scored.sort((a, b) => a.tier - b.tier || a.i - b.i).map((x) => x.it);
}

// ---- DOM ------------------------------------------------------------------------------------------------------------

/** Ortak modal davranışı: showModal, Esc, dış tık, odak dönüşü. */
function modal(element, { focusTarget, onOpen }) {
  let opener = null;
  const isOpen = () => element.hasAttribute('open');
  const restore = () => {
    const o = opener;
    opener = null;
    if (o?.isConnected && typeof o.focus === 'function') o.focus();
  };
  function close() {
    if (!isOpen()) return;
    if (typeof element.close === 'function') element.close();
    else element.removeAttribute('open');
    restore(); // eşzamanlı: onRun odağı sonra kendi alabilir
  }
  function open(from = null) {
    if (isOpen()) return;
    opener = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    onOpen?.();
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
    focusTarget().focus();
  }
  element.addEventListener('close', restore); // yerel kapanış yolları (closedby, Esc)
  element.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close();
  });
  closeOnBackdrop(element, close); // `closedby` yedeği
  return { open, close, isOpen };
}

/**
 * Komut paleti. Sınıflar: `dlg palette` (dialog), `pal-search` (input + `kbd`), `pal-list` (`role=listbox`),
 * `pal-item` (`role=option`, `aria-selected`, `data-kind`, `data-id`) > `pal-label` + `pal-hint`, `pal-empty`, `pal-foot`.
 * @param {{ getItems: () => object[], onRun: (item: object) => void }} o
 * @returns {{ element: HTMLDialogElement, open(from?: HTMLElement|null): void, close(): void, isOpen(): boolean, dispose(): void }}
 */
export function createPalette({ getItems, onRun }) {
  const listId = uniqueId('pal-list');
  const input = el('input', {
    type: 'text', className: 'pal-input', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': listId, 'aria-autocomplete': 'list',
    'aria-label': 'Komut ara', placeholder: 'Ara: operatör ekle, panel, ayar', autocomplete: 'off', spellcheck: false,
  });
  const list = el('div', { id: listId, className: 'pal-list', role: 'listbox', 'aria-label': 'Sonuçlar' });
  const empty = el('div', { className: 'pal-empty', role: 'status', hidden: true, textContent: 'Sonuç yok' });
  const element = el('dialog', { className: 'dlg palette', 'aria-label': 'Komut paleti', closedby: 'any' },
    el('div', { className: 'pal-search' }, input, el('kbd', { textContent: 'Esc' })),
    list, empty,
    el('div', { className: 'pal-foot' },
      el('span', {}, el('kbd', { textContent: '↑' }), ' ', el('kbd', { textContent: '↓' }), ' gez'),
      el('span', {}, el('kbd', { textContent: '↵' }), ' çalıştır'),
      el('span', {}, el('kbd', { textContent: 'Esc' }), ' kapat')));

  let all = [];
  let results = [];
  let active = 0;

  function paintActive() {
    [...list.children].forEach((opt, i) => {
      const on = i === active;
      opt.setAttribute('aria-selected', String(on));
      if (on) {
        input.setAttribute('aria-activedescendant', opt.id);
        opt.scrollIntoView?.({ block: 'nearest' });
      }
    });
    if (results.length === 0) input.removeAttribute('aria-activedescendant');
  }
  function render() {
    list.replaceChildren(...results.map((it, i) => {
      const opt = el('div', { id: `${listId}-opt-${i}`, className: 'pal-item', role: 'option', 'aria-selected': 'false', dataset: { kind: it.kind, id: it.id } },
        el('span', { className: 'pal-label', textContent: it.label }),
        it.hint ? el('span', { className: 'pal-hint', textContent: it.hint }) : null);
      opt.addEventListener('mousedown', (e) => e.preventDefault()); // odak input'ta kalsın
      opt.addEventListener('mousemove', () => { if (active !== i) { active = i; paintActive(); } });
      opt.addEventListener('click', () => run(i));
      return opt;
    }));
    empty.hidden = results.length > 0;
    input.setAttribute('aria-expanded', String(results.length > 0));
    paintActive();
  }
  function refilter() {
    results = filterItems(all, input.value);
    active = 0;
    render();
  }
  const m = modal(element, {
    focusTarget: () => input,
    onOpen: () => {
      all = getItems();
      input.value = '';
      refilter();
    },
  });
  function run(i) {
    const it = results[i];
    if (!it) return;
    m.close();
    onRun(it);
  }
  input.addEventListener('input', refilter);
  element.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const n = results.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (n > 0) {
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
        paintActive();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(active);
    }
  });

  return {
    element,
    open: m.open,
    close: m.close,
    isOpen: m.isOpen,
    dispose() {
      m.close();
      element.remove();
    },
  };
}

/** `Mod` jetonu: Mac'te ⌘, değilse Ctrl; `Shift` Mac'te ⇧. */
export function keyLabel(token, isMac) {
  if (token === 'Mod') return isMac ? '⌘' : 'Ctrl';
  if (token === 'Shift' && isMac) return '⇧';
  return token;
}

/**
 * Kısayol kartı. `help`: shortcuts.js `SHORTCUT_HELP` (`{ group, label, keys, actions }`). Sınıflar: `dlg shortcuts-card` (dialog),
 * `dlg-h` (başlık + kapat `icon-btn`), `keys` (`dl`; grup başına, `h2.keys-group` başlığı) > `div` > `dt` (açıklama) + `dd` > `kbd`.
 * @param {readonly { group: string, label: string, keys: readonly string[] }[]} help
 * @param {{ isMac?: boolean }} [o]
 */
export function createShortcutCard(help, { isMac = detectMac() } = {}) {
  const titleId = uniqueId('shortcuts-title');
  const closeBtn = el('button', { type: 'button', className: 'icon-btn', 'aria-label': 'Kapat' }, el('span', { 'aria-hidden': 'true', textContent: '×' }));
  const groups = [];
  for (const h of help) {
    let g = groups.find((x) => x.name === h.group);
    if (!g) groups.push((g = { name: h.group, rows: [] }));
    g.rows.push(el('div', {},
      el('dt', { textContent: h.label }),
      el('dd', {}, ...h.keys.map((k) => (k === '–' ? document.createTextNode('–') : el('kbd', { textContent: keyLabel(k, isMac) }))))));
  }
  const element = el('dialog', { className: 'dlg shortcuts-card', 'aria-labelledby': titleId, closedby: 'any' },
    el('div', { className: 'dlg-h' }, el('h1', { id: titleId, textContent: 'Kısayollar' }), closeBtn),
    ...groups.flatMap((g) => [el('h2', { className: 'keys-group', textContent: g.name }), el('dl', { className: 'keys' }, ...g.rows)]));
  const m = modal(element, { focusTarget: () => closeBtn });
  closeBtn.addEventListener('click', m.close);
  return { element, open: m.open, close: m.close, isOpen: m.isOpen, dispose() { m.close(); element.remove(); } };
}

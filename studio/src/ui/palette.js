// palette.js: komut modeli + kısayol kartı (F12c T5; ADR-0032 §6, maket calisma-alani-v2.html `.dlg`).
// F14c2 C3a: komut paleti ayrı diyalog olmaktan çıktı; komutlar Kütüphane yan panelinde (ui/library-dock.js) yazınca görünür.
// Burada: (1) SAF model (`PALETTE_COMMANDS`, `paletteItems`, `filterItems`; DOM'suz, Vitest ile sınanır), (2) DOM (`createShortcutCard`).
// Kısayol kartı yerel <dialog> + `showModal`: açıkken genel kısayollar `hasOpenDialog` (`dialog[open]`) ile susar.
// Esc kapatır; kapanışta odak açılıştaki öğeye döner. Bağlama (app.js): komut `target` ile eşlenir.
import { el, uniqueId } from './dom.js';
import { closeOnBackdrop } from './dialog-dismiss.js';
import { foldText } from './outliner-model.js';
import { detectMac } from './shortcuts.js';

/** Yerleşik komutlar (`target` = komut adı; app.js bağlar). */
export const PALETTE_COMMANDS = Object.freeze([
  Object.freeze({ target: 'settings', label: 'Ayarlar', hint: 'Görünüm ve Vision düzeni', keywords: ['ayar', 'tercih', 'görünüm', 'settings'] }),
  Object.freeze({ target: 'setup', label: 'Kurulum sihirbazı', hint: 'Projektör, kalibrasyon, kamera', keywords: ['kurulum', 'sihirbaz', 'setup', 'projektör', 'kalibrasyon'] }),
  Object.freeze({ target: 'shortcuts', label: 'Kısayollar', hint: 'Klavye kısayol kartı', keywords: ['kısayol', 'klavye', 'tuş', 'yardım', 'help'] }),
  Object.freeze({ target: 'sceneMode', label: 'Sahne modu', hint: 'Panelleri gizle / göster', keywords: ['sahne', 'tam ekran', 'panel', 'tab'] }),
]);

/**
 * Komut öğeleri: yerleşik komutlar + `extra` (girdi sırası). Operatör ekleme ve panel açma öğeleri yok (C3a: ekleme Kütüphane ızgarasında).
 * Öğe: `{ id, label, hint, kind: 'command', target, keywords: string[], run? }`; `id`: `command:<ad>`, `target`: komut adı.
 * @param {{ extra?: object[] }} [o]
 */
export function paletteItems({ extra = [] } = {}) {
  const commands = PALETTE_COMMANDS.map((c) => ({ id: `command:${c.target}`, label: c.label, hint: c.hint, kind: 'command', target: c.target, keywords: [...c.keywords] }));
  return [...commands, ...extra.map((x) => ({ keywords: [], hint: '', kind: 'command', ...x }))];
}

/** Terim için eşleşme katmanı: 0 etiket başı, 1 kelime başı, 2 etiket içinde, 3 ipucu/anahtar sözcükte, -1 yok. */
function termTier(term, label, rest) {
  const core = label.includes(': ') ? label.slice(label.indexOf(': ') + 2) : label; // "Önek: Ad" → "ad" da etiket başı sayılır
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

/** "Ekle ⌘K" katmanı komut bölümü: boş (yalnız boşluk) sorguda gizli → []; yazınca `filterItems` sonucu. Saf. */
export function filterCommands(items, query = '') {
  return foldText(query).trim() === '' ? [] : filterItems(items, query);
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

/** `Mod` jetonu: Mac'te ⌘, değilse Ctrl; `Shift` Mac'te ⇧. */
export function keyLabel(token, isMac) {
  if (token === 'Mod') return isMac ? '⌘' : 'Ctrl';
  if (token === 'Shift' && isMac) return '⇧';
  return token;
}

/** Ekle düğmesi / katman kısayol etiketi: Mac'te `⌘K`, değilse `Ctrl+K`. */
export function addShortcutLabel(isMac) {
  return isMac ? `${keyLabel('Mod', true)}K` : `${keyLabel('Mod', false)}+K`;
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

// shortcuts.js: klavye kısayolları (F5, F6 T6). Eşleme saf ve DOM'suz (Vitest ile sınanabilir); bağlama ayrı işlevde.
//
//   Cmd/Ctrl+Z geri al · Shift+Cmd/Ctrl+Z ya da Ctrl+Y (Mac dışı) yinele · Cmd/Ctrl+N yeni · Cmd/Ctrl+O aç ·
//   Cmd/Ctrl+S kaydet · Shift+Cmd/Ctrl+S farklı kaydet · Delete/Backspace seçili düğümü sil · F2 yeniden adlandır ·
//   Esc seçimi kapat · `1`-`6` önizleme görünümü (Simülasyon, Maske, Hizalama, Çıktı, Düzenle, Yüzeyler) · `M` ayna · Shift+`1`-`7` katman aç/kapa
//   (Kamera…El, Sahne; fiziksel `Digit1..7`, klavye düzeninden bağımsız; F8b1). `V` bağlanmaz. `Space` seçili düğümü tetikler, `R`
//   sıfırlar (F8b2; değiştiricisiz, odak yalnız gövde/canvas: odaktaki düğmeyi Space tıklatır, Cmd+R yenileme geçer).
// `B` karartma (F9 T36; tuş config.safety.blackout.shortcutKey): değiştiricisiz, tekrarsız; odak/diyalog kısıtı YOK (düğme, kaydırıcı,
// canvas odağında ve açık diyalogda da çalışır), yalnız metin alanında yazım sürer. Projektör penceresi aynı eşlemeyi kullanır (projector.js).
// `Tab` sahne modu (F12b T7, ADR-0032 §3): GİRİŞ yalnız odak gövde/canvas'tayken (açılışta gövde odağında ilk Tab moda girer;
// düğme, bağlantı, kontrol odaktayken normal odak gezintisi sürer, segment düğmeleri Tab ile gezilir). ÇIKIŞ (mod açıkken) odak
// metin alanı/select/contenteditable değilse her yerden (ör. araç çubuğu düğmesi odaktayken de). İkisi de açık diyalog yokken,
// değiştiricisiz ve tekrarsız.
// `Cmd/Ctrl+\` yan sütunu (Sahne + Inspector) gizle/göster (F14b2; metin alanında etkisiz, açık diyalogda çalışmaz).
// `Cmd/Ctrl+K` komut paleti (F12c T5): metin alanında da çalışır; açık diyalog varken açılmaz. `?` kısayol kartı: yalnız odak metin
// alanı değilken, açık diyalog yokken, tekrarsız; `e.key === '?'` (Shift ile üretilir, `shortcutFor`'ın Shift reddinden ayrı koşul;
// Shift+rakam katman kısayolu önce çözülür, bu yüzden `?`'i Shift+rakamla üreten düzenlerde kart paletten açılır).
// Cmd/Ctrl+C / V / D kopyala, yapıştır, çoğalt (F19c C3, ADR-0043): odak metin alanındayken yerel kopyala/yapıştır çalışır (uygulama
// kısayolu devreye girmez); açık diyalog, açık menü ve Canlı modda yok sayılır. Electron'da menü sahibidir (MENU_SHORTCUTS).
// Electron'da menü hızlandırıcıları MENU_SHORTCUTS'u çağırır; sayfa onları bağlamaz (çift tetiklenme olmasın). Delete,
// F2 ve Esc menüye bağlanmaz (Delete metin alanını çalardı; F6-plan T6): her iki platformda sayfa dinler.
// Odak düzenlenebilir alandaysa EDIT_SHORTCUTS çalışmaz (metin alanının kendi geri alı/silmesi kalır). Bir panel olayı
// kendisi işlediyse (`defaultPrevented`, ör. Outliner listesi Delete/F2, bağlama menüsü Esc) kısayol atlanır.
// Silme kapsamı (F15a T6): Delete/Backspace odak metin alanı/select/contenteditable değilse HER yerde (düğme, kaydırıcı,
// Outliner listesi, canvas, gövde) seçili nesneyi siler; Canlı modda (sahne modu) ve açık diyalog varken silmez. Outliner
// listesi Delete'i ayrıca işlemez, bu dinleyiciye düşer (tek ileti: `deletedMessage`). Tetikle/Sıfırla (Space/R) eski kapsamda
// kalır: yalnız gövde/canvas odağı (düğmede Space tıklamadır).
import { config } from '../config.js';

/** Önizleme/Vision kısayolları (F8b1): görünüm `1`-`6` (config.ui.preview.views sırası; 6 = Yüzeyler, F20b2), ayna `M`, katman Shift+`1`-`7` (7 = Sahne). */
export const VIEW_SHORTCUTS = Object.freeze(['viewSimulation', 'viewMask', 'viewAlign', 'viewOutput', 'viewEdit', 'viewSurfaces']);
export const LAYER_SHORTCUTS = Object.freeze(['toggleLayer1', 'toggleLayer2', 'toggleLayer3', 'toggleLayer4', 'toggleLayer5', 'toggleLayer6', 'toggleLayer7']);
export const PREVIEW_SHORTCUTS = Object.freeze([...VIEW_SHORTCUTS, 'toggleMirror', ...LAYER_SHORTCUTS]);

/** Seçili düğümün Tetikle/Sıfırla kısayolları (F8b2): `Space`, `R`; değiştirici yok, tekrar yok, odak gövde/canvas. */
export const ACTION_SHORTCUTS = Object.freeze(['triggerSelection', 'resetSelection']);

/** Kopyala / yapıştır / çoğalt (F19c C3): Cmd/Ctrl+C, V, D. */
export const CLIPBOARD_SHORTCUTS = Object.freeze(['copySelection', 'pasteClipboard', 'duplicateSelection']);

/** Odak düzenlenebilir alandayken atlanan kısayollar (graph, seçim ve önizleme eylemleri). */
export const EDIT_SHORTCUTS = Object.freeze(['undo', 'redo', ...CLIPBOARD_SHORTCUTS, 'deleteSelection', 'renameSelection', 'clearSelection', ...ACTION_SHORTCUTS, ...PREVIEW_SHORTCUTS, 'toggleBlackout', 'toggleSceneMode', 'toggleColumn']);

/** Palet ve kısayol kartı kısayolları (F12c): açık diyalog varken çalışmaz; `openShortcuts` ayrıca metin alanında çalışmaz. */
export const OVERLAY_SHORTCUTS = Object.freeze(['openPalette', 'openShortcuts']);

/**
 * Kısayol kartı verisi (F12c T5, `ui/palette.js createShortcutCard`): her kısayol eylemi en az bir satırda (`actions`).
 * `keys`: gösterim jetonları, `Mod` = ⌘ (Mac) / Ctrl, `–` = aralık. Tek doğruluk kaynağı: yeni kısayol eklenince buraya da eklenir (birim test kapsamayı sınar).
 */
export const SHORTCUT_HELP = Object.freeze([
  { group: 'Genel', label: 'Ekle ve komutlar', keys: ['Mod', 'K'], actions: ['openPalette'] },
  { group: 'Genel', label: 'Kısayol kartı', keys: ['?'], actions: ['openShortcuts'] },
  { group: 'Genel', label: 'Sahne modu', keys: ['Tab'], actions: ['toggleSceneMode'] },
  { group: 'Genel', label: 'Paneli gizle / göster', keys: ['Mod', '\\'], actions: ['toggleColumn'] },
  { group: 'Genel', label: 'Karartma', keys: [config.safety.blackout.shortcutKey.toUpperCase()], actions: ['toggleBlackout'] },
  { group: 'Dosya', label: 'Yeni proje', keys: ['Mod', 'N'], actions: ['newProject'] },
  { group: 'Dosya', label: 'Aç', keys: ['Mod', 'O'], actions: ['openProject'] },
  { group: 'Dosya', label: 'Kaydet', keys: ['Mod', 'S'], actions: ['saveProject'] },
  { group: 'Dosya', label: 'Farklı kaydet', keys: ['Shift', 'Mod', 'S'], actions: ['saveProjectAs'] },
  { group: 'Düzen', label: 'Geri al', keys: ['Mod', 'Z'], actions: ['undo'] },
  { group: 'Düzen', label: 'Yinele', keys: ['Shift', 'Mod', 'Z'], actions: ['redo'] },
  { group: 'Düzen', label: 'Kopyala', keys: ['Mod', 'C'], actions: ['copySelection'] },
  { group: 'Düzen', label: 'Yapıştır', keys: ['Mod', 'V'], actions: ['pasteClipboard'] },
  { group: 'Düzen', label: 'Çoğalt', keys: ['Mod', 'D'], actions: ['duplicateSelection'] },
  { group: 'Düzen', label: 'Seçili nesneyi sil', keys: ['Delete'], actions: ['deleteSelection'] },
  { group: 'Düzen', label: 'Yeniden adlandır', keys: ['F2'], actions: ['renameSelection'] },
  { group: 'Düzen', label: 'Seçimi kapat', keys: ['Esc'], actions: ['clearSelection'] },
  { group: 'Düzen', label: 'Seçili nesneyi tetikle', keys: ['Space'], actions: ['triggerSelection'] },
  { group: 'Düzen', label: 'Seçili nesneyi sıfırla', keys: ['R'], actions: ['resetSelection'] },
  { group: 'Önizleme', label: 'Görünüm (Simülasyon, Maske, Hizalama, Çıktı, Düzenle, Yüzeyler)', keys: ['1', '–', '6'], actions: [...VIEW_SHORTCUTS] },
  { group: 'Önizleme', label: 'Yüzeyler: seçili köşeyi 1 px oynat (Shift ile 10 px)', keys: ['←', '→', '↑', '↓'], actions: [] },
  { group: 'Önizleme', label: 'Yüzeyler: sonraki yüzey (Shift ile önceki; bu görünümde Tab Canlı’yı açmaz)', keys: ['Tab'], actions: [] },
  { group: 'Önizleme', label: 'Yüzeyler: test deseni', keys: ['T'], actions: [] },
  { group: 'Önizleme', label: 'Ayna', keys: ['M'], actions: ['toggleMirror'] },
  { group: 'Önizleme', label: 'Katman aç / kapa (Kamera … El, Sahne)', keys: ['Shift', '1', '–', '7'], actions: [...LAYER_SHORTCUTS] },
]);

/** Electron'da menü hızlandırıcısı olan kısayollar (electron/main.js Dosya/Düzen menüleri). */
export const MENU_SHORTCUTS = Object.freeze(['undo', 'redo', 'newProject', 'openProject', 'saveProject', 'saveProjectAs', ...CLIPBOARD_SHORTCUTS]);

/** Geriye dönük ad (F5): graph'ı değiştiren kısayollar. */
export const GRAPH_SHORTCUTS = Object.freeze(['undo', 'redo']);

/** Basılı tutulunca yinelenen kısayollar (diğerleri tek kez). */
const REPEATABLE = new Set(['undo', 'redo']);

/** Delete/Backspace'in seçili nesneyi silebildiği odak öğeleri (etiket adı). */
const DELETE_SCOPE_TAGS = ['BODY', 'HTML', 'CANVAS'];

/** Seçim kısayollarının diyalog açıkken çalışmadığı ad kümesi. */
const SELECTION_SHORTCUTS = [...CLIPBOARD_SHORTCUTS, 'toggleColumn', 'deleteSelection', 'renameSelection', 'clearSelection', ...ACTION_SHORTCUTS, ...PREVIEW_SHORTCUTS,
  'undo', 'redo', 'saveProject', 'saveProjectAs', 'openProject', 'newProject']; // proje/geri al da arkada çalışmaz; karartma (B) bilerek yok (güvenlik)

/** Yalnız gövde/canvas odağında çalışan, açık diyalogda çalışmayan, tekrarlanmayan kısayollar. */
const FOCUS_FREE_SHORTCUTS = ['toggleSceneMode'];

const NON_TEXT_INPUTS = ['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image'];

/** Harf: önce `key` (Latin tek harf), değilse fiziksel `code` (KeyZ → z; Latin olmayan klavye düzenleri). */
function letterOf(e) {
  const k = typeof e.key === 'string' ? e.key.toLowerCase() : '';
  if (/^[a-z]$/.test(k)) return k;
  const m = /^Key([A-Z])$/.exec(e.code ?? '');
  return m ? m[1].toLowerCase() : '';
}

/** Rakam tuşu (0-9): önce fiziksel `code` (Digit1; AZERTY/Shift ile `key` rakam olmaz), yoksa `key`. Yoksa null. */
function digitOf(e) {
  const m = /^Digit([0-9])$/.exec(e.code ?? '');
  if (m) return Number(m[1]);
  return typeof e.key === 'string' && /^[0-9]$/.test(e.key) ? Number(e.key) : null;
}

/** Karartma tuşu mu: değiştiricisiz (Shift/Cmd/Ctrl/Alt yok), tekrar (`repeat`) değil. Projektör penceresi de bunu kullanır. */
export function isBlackoutKey(e) {
  if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.repeat) return false;
  return letterOf(e) === config.safety.blackout.shortcutKey;
}

/**
 * Klavye olayı → kısayol adı ya da null.
 * @param {{ key?: string, code?: string, metaKey?: boolean, ctrlKey?: boolean, shiftKey?: boolean, altKey?: boolean }} e
 * @param {{ isMac: boolean }} opts
 * @returns {'undo'|'redo'|'copySelection'|'pasteClipboard'|'duplicateSelection'|'newProject'|'saveProject'|'saveProjectAs'|'openProject'|'deleteSelection'|
 *   'renameSelection'|'clearSelection'|'toggleSceneMode'|'openPalette'|'openShortcuts'|'triggerSelection'|'resetSelection'|'viewSimulation'|'viewMask'|'viewAlign'|'viewOutput'|'viewEdit'|'viewSurfaces'|'toggleMirror'|'toggleLayer1'..'toggleLayer7'|'toggleBlackout'|'toggleColumn'|null}
 */
export function shortcutFor(e, { isMac }) {
  if (e.altKey) return null;
  const plain = !e.metaKey && !e.ctrlKey;
  if (plain) {
    const d = digitOf(e);
    if (d !== null) {
      if (e.shiftKey) return d >= 1 && d <= LAYER_SHORTCUTS.length ? LAYER_SHORTCUTS[d - 1] : null;
      return d >= 1 && d <= VIEW_SHORTCUTS.length ? VIEW_SHORTCUTS[d - 1] : null;
    }
    if (e.key === '?') return 'openShortcuts'; // Shift serbest: `?` çoğu düzende Shift ile üretilir (aşağıdaki Shift reddinden ayrı)
    if (e.shiftKey) return null; // Shift+Tab: geriye odak gezintisi
    if (letterOf(e) === config.safety.blackout.shortcutKey) return 'toggleBlackout';
    if (letterOf(e) === 'm') return 'toggleMirror';
    if (letterOf(e) === 'r') return 'resetSelection';
    if (e.key === ' ' || e.code === 'Space') return 'triggerSelection';
    if (e.key === 'Delete' || e.key === 'Backspace') return 'deleteSelection';
    if (e.key === 'F2') return 'renameSelection';
    if (e.key === 'Escape') return 'clearSelection';
    if (e.key === 'Tab') return 'toggleSceneMode';
    return null;
  }
  const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (!mod) return null;
  const k = letterOf(e);
  if (k === 'z') return e.shiftKey ? 'redo' : 'undo';
  if (k === 'y' && !isMac && !e.shiftKey) return 'redo';
  if (k === 's') return e.shiftKey ? 'saveProjectAs' : 'saveProject';
  if (k === 'o' && !e.shiftKey) return 'openProject';
  if (k === 'n' && !e.shiftKey) return 'newProject';
  if (k === 'k' && !e.shiftKey) return 'openPalette';
  if (k === 'c' && !e.shiftKey) return 'copySelection';
  if (k === 'v' && !e.shiftKey) return 'pasteClipboard';
  if (k === 'd' && !e.shiftKey) return 'duplicateSelection';
  if ((e.key === '\\' || e.code === 'Backslash') && !e.shiftKey) return 'toggleColumn'; // F14b2: ⌘\ / Ctrl+\ yan sütunu (Sahne + Inspector) gizle/göster
  return null;
}

/** Odak düzenlenebilir alanda mı (input/textarea/select/contenteditable). electron/lib/studioApi.js ile aynı kural. */
export function isEditable(el) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const t = el.tagName;
  return t === 'TEXTAREA' || t === 'SELECT' || (t === 'INPUT' && !NON_TEXT_INPUTS.includes(el.type));
}

/** Odak Delete/Backspace ile silmeye uygun mu: yok (gövde odağı), gövde/kök ya da Önizleme canvas'ı. */
export function inDeleteScope(el) {
  return !el || DELETE_SCOPE_TAGS.includes(el.tagName);
}

/** Silme sonrası durum iletisi (F15a T6): "Silindi: <ad> · Geri al ⌘Z" (Mac dışı Ctrl+Z). */
export function deletedMessage(name, isMac = detectMac()) {
  return `Silindi: ${name} · Geri al ${isMac ? '⌘Z' : 'Ctrl+Z'}`;
}

/** Açık diyalog var mı: açık <dialog> ya da role=dialog taşıyan dialog dışı öğe. */
export function hasOpenDialog(doc = globalThis.document) {
  return Boolean(doc?.querySelector?.('dialog[open], [role="dialog"]:not(dialog):not([hidden])')); // kapalı <dialog> ve gizli kart (projektör çipi) sayılmaz
}

/** Açık menü/popover var mı: görünür `role=menu` ya da genişletilmiş `aria-haspopup` tetikleyicisi (düzen/ses menüsü, bağlama menüsü). */
export function hasOpenMenu(doc = globalThis.document) {
  return Boolean(doc?.querySelector?.('[role="menu"]:not([hidden]), [aria-haspopup][aria-expanded="true"]'));
}

/** Belgede seçili düz metin var mı (diyalog hata metni, salt-okunur etiket): ⌘C yerel kopyaya gider. Düzenlenebilir alanı çağıran ayrıca eler. */
export function hasTextSelection(doc = globalThis.document) {
  const sel = typeof doc?.getSelection === 'function' ? doc.getSelection() : globalThis.getSelection?.();
  return Boolean(sel && !sel.isCollapsed && sel.toString() !== '');
}

/** Odak değer kaydırıcıda mı (`role=slider`, ör. alan-kaydırıcı): Backspace değeri siler, nesneyi değil. */
export function isSliderFocus(el) {
  return el?.getAttribute?.('role') === 'slider';
}

/** Mac mi (Cmd mi Ctrl mi). */
export function detectMac(nav = globalThis.navigator) {
  const p = nav?.userAgentData?.platform || nav?.platform || '';
  return /mac/i.test(p);
}

/**
 * Kısayolları pencereye bağlar.
 * @param {{ target: EventTarget, commands: Record<string, () => unknown>, isMac?: boolean, skip?: readonly string[],
 *   activeElement?: () => Element | null, dialogOpen?: () => boolean, sceneMode?: () => boolean, menuOpen?: () => boolean,
 *   maskView?: () => boolean, textSelection?: () => boolean }} o  `sceneMode`: sahne modu açık mı (Tab çıkışı)  `menuOpen`: açık menü/popover (Delete silmez)
 *   `maskView`: Vision Maske görünümü (sol sütun "Katmanlar"; Delete sahne düğümünü silmez)  `skip`: bu sayfada bağlanmayacak adlar
 *   (Electron: MENU_SHORTCUTS)
 * @returns {() => void} bağı kaldırır
 */
export function bindShortcuts({
  target,
  commands,
  isMac = detectMac(),
  skip = [],
  activeElement = () => globalThis.document?.activeElement,
  dialogOpen = () => hasOpenDialog(),
  sceneMode = () => false,
  menuOpen = () => hasOpenMenu(),
  maskView = () => false,
  textSelection = () => hasTextSelection(),
}) {
  const onKey = (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    const name = shortcutFor(e, { isMac });
    if (!name || skip.includes(name)) return;
    if (EDIT_SHORTCUTS.includes(name) && isEditable(activeElement())) return;
    if (SELECTION_SHORTCUTS.includes(name) && dialogOpen()) return;
    if (OVERLAY_SHORTCUTS.includes(name) && dialogOpen()) return; // palet/kart başka diyaloğun üstüne binmez
    if (name === 'openShortcuts' && isEditable(activeElement())) return; // `?` yazılırken kart açılmaz (Cmd/Ctrl+K metin alanında da çalışır)
    // Tab: giriş yalnız gövde/canvas odağında (aksi halde normal gezinti); çıkış düzenlenebilir alan dışında her yerden
    if (FOCUS_FREE_SHORTCUTS.includes(name) && (e.repeat || dialogOpen() || (!sceneMode() && !inDeleteScope(activeElement())))) return;
    if (name === 'deleteSelection' && sceneMode()) return; // F15a T6: Canlı'da silme yok (gösteri güvenliği); metin alanı/diyalog yukarıda elendi
    if (name === 'deleteSelection') {
      if (e.key === 'Backspace' && isSliderFocus(activeElement())) return; // alan-kaydırıcıda Backspace değeri siler; Delete nesneyi siler
      if (menuOpen() || maskView()) return; // açık menü/popover ya da Maske görünümü (Katmanlar sütunu): sahne düğümü silinmez
    }
    if (name === 'copySelection' && textSelection()) return; // seçili düz metin: yerel kopya (preventDefault yok)
    if (CLIPBOARD_SHORTCUTS.includes(name) && (sceneMode() || menuOpen())) return; // Canlı'da ve açık menüde kopyala/yapıştır/çoğalt yok (Delete kuralıyla aynı kapsam)
    if (ACTION_SHORTCUTS.includes(name) && !inDeleteScope(activeElement())) return;
    const fn = commands[name];
    if (typeof fn !== 'function') return;
    e.preventDefault();
    if (e.repeat && !REPEATABLE.has(name)) return; // basılı tutulan Cmd+S / Delete tek kez
    fn();
  };
  target.addEventListener('keydown', onKey);
  return () => target.removeEventListener('keydown', onKey);
}

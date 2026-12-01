// shortcuts.js: klavye kısayolları (F5, F6 T6). Eşleme saf ve DOM'suz (Vitest ile sınanabilir); bağlama ayrı işlevde.
//
//   Cmd/Ctrl+Z geri al · Shift+Cmd/Ctrl+Z ya da Ctrl+Y (Mac dışı) yinele · Cmd/Ctrl+N yeni · Cmd/Ctrl+O aç ·
//   Cmd/Ctrl+S kaydet · Shift+Cmd/Ctrl+S farklı kaydet · Delete/Backspace seçili düğümü sil · F2 yeniden adlandır ·
//   Esc seçimi kapat.
// Electron'da menü hızlandırıcıları MENU_SHORTCUTS'u çağırır; sayfa onları bağlamaz (çift tetiklenme olmasın). Delete,
// F2 ve Esc menüye bağlanmaz (Delete metin alanını çalardı; F6-plan T6): her iki platformda sayfa dinler.
// Odak düzenlenebilir alandaysa EDIT_SHORTCUTS çalışmaz (metin alanının kendi geri alı/silmesi kalır). Bir panel olayı
// kendisi işlediyse (`defaultPrevented`, ör. Outliner listesi Delete/F2, bağlama menüsü Esc) kısayol atlanır.
// Silme kapsamı (tek kural): Delete/Backspace yalnız odak gövdede ya da Önizleme canvas'ındayken (Outliner listesi
// tuşu kendi işler) seçili nesneyi siler; kaydırıcı, Kütüphane, düğme, onay kutusu, bağla diyaloğu vb. odaktayken
// silmez. Açık diyalog varken seçim kısayolları çalışmaz (diyalog Esc'i kendi işler).

/** Odak düzenlenebilir alandayken atlanan kısayollar (graph ve seçim eylemleri). */
export const EDIT_SHORTCUTS = Object.freeze(['undo', 'redo', 'deleteSelection', 'renameSelection', 'clearSelection']);

/** Electron'da menü hızlandırıcısı olan kısayollar (electron/main.js Dosya/Düzen menüleri). */
export const MENU_SHORTCUTS = Object.freeze(['undo', 'redo', 'newProject', 'openProject', 'saveProject', 'saveProjectAs']);

/** Geriye dönük ad (F5): graph'ı değiştiren kısayollar. */
export const GRAPH_SHORTCUTS = Object.freeze(['undo', 'redo']);

/** Basılı tutulunca yinelenen kısayollar (diğerleri tek kez). */
const REPEATABLE = new Set(['undo', 'redo']);

/** Delete/Backspace'in seçili nesneyi silebildiği odak öğeleri (etiket adı). */
const DELETE_SCOPE_TAGS = ['BODY', 'HTML', 'CANVAS'];

/** Seçim kısayollarının diyalog açıkken çalışmadığı ad kümesi. */
const SELECTION_SHORTCUTS = ['deleteSelection', 'renameSelection', 'clearSelection'];

const NON_TEXT_INPUTS = ['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image'];

/** Harf: önce `key` (Latin tek harf), değilse fiziksel `code` (KeyZ → z; Latin olmayan klavye düzenleri). */
function letterOf(e) {
  const k = typeof e.key === 'string' ? e.key.toLowerCase() : '';
  if (/^[a-z]$/.test(k)) return k;
  const m = /^Key([A-Z])$/.exec(e.code ?? '');
  return m ? m[1].toLowerCase() : '';
}

/**
 * Klavye olayı → kısayol adı ya da null.
 * @param {{ key?: string, code?: string, metaKey?: boolean, ctrlKey?: boolean, shiftKey?: boolean, altKey?: boolean }} e
 * @param {{ isMac: boolean }} opts
 * @returns {'undo'|'redo'|'newProject'|'saveProject'|'saveProjectAs'|'openProject'|'deleteSelection'|
 *   'renameSelection'|'clearSelection'|null}
 */
export function shortcutFor(e, { isMac }) {
  if (e.altKey) return null;
  const plain = !e.metaKey && !e.ctrlKey;
  if (plain) {
    if (e.shiftKey) return null;
    if (e.key === 'Delete' || e.key === 'Backspace') return 'deleteSelection';
    if (e.key === 'F2') return 'renameSelection';
    if (e.key === 'Escape') return 'clearSelection';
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

/** Açık diyalog var mı (role=dialog). */
export function hasOpenDialog(doc = globalThis.document) {
  return Boolean(doc?.querySelector?.('[role="dialog"]'));
}

/** Mac mi (Cmd mi Ctrl mi). */
export function detectMac(nav = globalThis.navigator) {
  const p = nav?.userAgentData?.platform || nav?.platform || '';
  return /mac/i.test(p);
}

/**
 * Kısayolları pencereye bağlar.
 * @param {{ target: EventTarget, commands: Record<string, () => unknown>, isMac?: boolean, skip?: readonly string[],
 *   activeElement?: () => Element | null, dialogOpen?: () => boolean }} o  `skip`: bu sayfada bağlanmayacak adlar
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
}) {
  const onKey = (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    const name = shortcutFor(e, { isMac });
    if (!name || skip.includes(name)) return;
    if (EDIT_SHORTCUTS.includes(name) && isEditable(activeElement())) return;
    if (SELECTION_SHORTCUTS.includes(name) && dialogOpen()) return;
    if (name === 'deleteSelection' && !inDeleteScope(activeElement())) return;
    const fn = commands[name];
    if (typeof fn !== 'function') return;
    e.preventDefault();
    if (e.repeat && !REPEATABLE.has(name)) return; // basılı tutulan Cmd+S / Delete tek kez
    fn();
  };
  target.addEventListener('keydown', onKey);
  return () => target.removeEventListener('keydown', onKey);
}

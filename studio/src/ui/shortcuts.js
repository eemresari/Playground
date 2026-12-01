// shortcuts.js: klavye kısayolları (tarayıcıda; Electron'da menü hızlandırıcıları aynı komutları çağırır, sayfa bu
// dinleyiciyi bağlamaz → çift tetiklenme yok). Eşleme saf ve DOM'suz (Vitest ile sınanabilir); bağlama ayrı işlevde.
//
//   Cmd/Ctrl+Z geri al · Shift+Cmd/Ctrl+Z ya da Ctrl+Y (Mac dışı) yinele · Cmd/Ctrl+S kaydet ·
//   Shift+Cmd/Ctrl+S farklı kaydet · Cmd/Ctrl+O aç.
// Odak düzenlenebilir alandaysa graph komutları (geri al/yinele) çalışmaz: metin alanının kendi geri alı kalır.

/** Graph'ı değiştiren kısayollar (düzenlenebilir alanda atlanır). */
export const GRAPH_SHORTCUTS = Object.freeze(['undo', 'redo']);

const NON_TEXT_INPUTS = ['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image'];

/** Harf: önce `key` (Latin tek harf), değilse fiziksel `code` (KeyZ → z; Latin olmayan klavye düzenleri). */
function letterOf(e) {
  const k = typeof e.key === 'string' ? e.key.toLowerCase() : '';
  if (/^[a-z]$/.test(k)) return k;
  const m = /^Key([A-Z])$/.exec(e.code ?? '');
  return m ? m[1].toLowerCase() : '';
}

/**
 * Klavye olayı → komut adı ya da null.
 * @param {{ key?: string, code?: string, metaKey?: boolean, ctrlKey?: boolean, shiftKey?: boolean, altKey?: boolean }} e
 * @param {{ isMac: boolean }} opts
 * @returns {'undo'|'redo'|'saveProject'|'saveProjectAs'|'openProject'|null}
 */
export function shortcutFor(e, { isMac }) {
  if (e.altKey) return null;
  const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (!mod) return null;
  const k = letterOf(e);
  if (k === 'z') return e.shiftKey ? 'redo' : 'undo';
  if (k === 'y' && !isMac && !e.shiftKey) return 'redo';
  if (k === 's') return e.shiftKey ? 'saveProjectAs' : 'saveProject';
  if (k === 'o' && !e.shiftKey) return 'openProject';
  return null;
}

/** Odak düzenlenebilir alanda mı (input/textarea/select/contenteditable). electron/lib/studioApi.js ile aynı kural. */
export function isEditable(el) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const t = el.tagName;
  return t === 'TEXTAREA' || t === 'SELECT' || (t === 'INPUT' && !NON_TEXT_INPUTS.includes(el.type));
}

/** Mac mi (Cmd mi Ctrl mi). */
export function detectMac(nav = globalThis.navigator) {
  const p = nav?.userAgentData?.platform || nav?.platform || '';
  return /mac/i.test(p);
}

/**
 * Kısayolları pencereye bağlar.
 * @param {{ target: EventTarget, commands: Record<string, () => unknown>, isMac?: boolean,
 *   activeElement?: () => Element | null }} o
 * @returns {() => void} bağı kaldırır
 */
export function bindShortcuts({ target, commands, isMac = detectMac(), activeElement = () => globalThis.document?.activeElement }) {
  const onKey = (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    const name = shortcutFor(e, { isMac });
    if (!name) return;
    if (GRAPH_SHORTCUTS.includes(name) && isEditable(activeElement())) return;
    const fn = commands[name];
    if (typeof fn !== 'function') return;
    e.preventDefault();
    if (e.repeat && name !== 'undo' && name !== 'redo') return; // basılı tutulan Cmd+S tek kayıt
    fn();
  };
  target.addEventListener('keydown', onKey);
  return () => target.removeEventListener('keydown', onKey);
}

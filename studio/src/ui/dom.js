// dom.js: arayüzün küçük DOM yardımcıları (F6 T2). `el()` F5 teknik kabuğundan (ui/shell.js) taşındı; T6'da T3b'nin
// controls/el.js'iyle tek modülde birleşti (boş değer atlanır, ARIA/data öznitelik olarak).
// Çatısız vanilla ESM (ADR-0015): durum → DOM eşlemesi elle; gereksiz yazımı önlemek için `setText`/`setAttr`.

/**
 * Öğe kurar. `props`: `null`/`undefined` değer atlanır; `dataset` nesnesi dataset'e (içindeki null/undefined da atlanır), `on<olay>` işlevi dinleyiciye,
 * `aria-*`, `role` ve `data-*` öznitelik olarak; öğenin özelliği olan anahtar özelliğe, kalanı öznitelik olarak yazılır.
 * `null`/`undefined`/`false` çocuklar atlanır. (T3b'nin controls/el.js'iyle birleştirildi, F6 T6.)
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {...(Node|string|null|undefined|false)} children
 * @returns {HTMLElement}
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null) continue;
    if (k === 'dataset') { for (const [dk, dv] of Object.entries(v)) if (dv != null) node.dataset[dk] = dv; }
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k.startsWith('aria-') || k === 'role' || k.startsWith('data-')) node.setAttribute(k, String(v));
    else if (k in node) node[k] = v;
    else node.setAttribute(k, String(v));
  }
  for (const c of children) if (c != null && c !== false) node.append(c);
  return node;
}

let uid = 0;
/** Belge içinde benzersiz kimlik (aria-labelledby/for için). */
export const uniqueId = (prefix) => `${prefix}-${++uid}`;

/** Metni yalnız değiştiyse yazar (kare başı güncellemelerde düzen/erişilebilirlik gürültüsü olmasın). */
export function setText(node, text) {
  const s = String(text);
  if (node.textContent !== s) node.textContent = s;
}

/** Özniteliği yalnız değiştiyse yazar; `null`/`false` kaldırır. */
export function setAttr(node, name, value) {
  if (value === null || value === undefined || value === false) {
    if (node.hasAttribute(name)) node.removeAttribute(name);
    return;
  }
  const s = value === true ? '' : String(value);
  if (node.getAttribute(name) !== s) node.setAttribute(name, s);
}

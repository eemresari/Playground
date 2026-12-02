// fake-dom.js: Vitest (node ortamı) için en küçük DOM taklidi; ui/dom.js `el()` ile kurulan paneller için.
// Yalnız testlerin ihtiyacı olan yüzey: öznitelik, dataset, classList, dinleyici, append/replaceChildren, textContent.
class FakeEl {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attrs = new Map();
    this.dataset = {};
    this.listeners = new Map();
    this._style = { setProperty() {}, cssText: '' };
    this._text = '';
    this._classes = new Set();
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
    this.title = '';
    this.type = '';
    this.value = 0;
    this.max = 0;
    this.classList = {
      toggle: (c, force) => (force ?? !this._classes.has(c) ? this._classes.add(c) : this._classes.delete(c)),
      contains: (c) => this._classes.has(c),
      add: (c) => this._classes.add(c),
      remove: (c) => this._classes.delete(c),
    };
  }
  get style() {
    return this._style;
  }
  set style(v) {
    this._style.cssText = String(v); // gerçek DOM'da `el.style = 'a:b'` cssText yazar
  }
  get className() {
    return [...this._classes].join(' ');
  }
  set className(v) {
    this._classes = new Set(String(v).split(/\s+/).filter(Boolean));
  }
  get textContent() {
    return this.children.length ? this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') : this._text;
  }
  set textContent(v) {
    this.children = [];
    this._text = String(v);
  }
  append(...nodes) {
    for (const n of nodes) this.children.push(n);
  }
  replaceChildren(...nodes) {
    this.children = [...nodes];
  }
  remove() {}
  setAttribute(k, v) {
    this.attrs.set(k, String(v));
  }
  getAttribute(k) {
    return this.attrs.has(k) ? this.attrs.get(k) : null;
  }
  hasAttribute(k) {
    return this.attrs.has(k);
  }
  removeAttribute(k) {
    this.attrs.delete(k);
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  click() {
    if (this.disabled) return;
    for (const fn of this.listeners.get('click') ?? []) fn({ target: this });
  }
  getContext() {
    return null;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  /** Alt ağaçta koşula uyan ilk öğe. */
  find(pred) {
    if (pred(this)) return this;
    for (const c of this.children) {
      const f = typeof c === 'string' ? null : c.find(pred);
      if (f) return f;
    }
    return null;
  }
}

/** globalThis.document'i kurar; geri alma işlevini döndürür. */
export function installFakeDom() {
  const saved = globalThis.document;
  globalThis.document = { createElement: (tag) => new FakeEl(tag), title: '' };
  return () => {
    globalThis.document = saved;
  };
}

// layers.js — katman yığını. Her katman bir efektin örneğidir; ışıkları toplamsal birleşir
// (projeksiyon ışığı fiziksel olarak toplanır), parçacık nesneleri projektör sahnesine eklenir.
// Opaklık ve açık/kapalı uniform'dur → değişince shader yeniden derlenmez; katman ekle/çıkar derler.

import { uniform, vec3 } from 'three/tsl';
import { effects } from '../effects/registry.js';
import { assignDeep, clone } from './params.js';

export class LayerStack {
  /** @type {{id:string, manifest:object, instance:object, uOpacity:any, uEnabled:any, opacity:number, enabled:boolean}[]} */
  list = [];
  #pending = new Set();

  /** @param {import('./engine.js').Engine} engine */
  constructor(engine) {
    this.engine = engine;
  }

  has(id) {
    return this.list.some((l) => l.id === id) || this.#pending.has(id);
  }

  get(id) {
    return this.list.find((l) => l.id === id) ?? null;
  }

  /**
   * @param {string} id efekt kimliği
   * @param {{enabled?:boolean, opacity?:number, params?:object}} [saved] sahne kaydından
   */
  async add(id, saved) {
    if (this.has(id)) return null;
    const manifest = effects.get(id);
    if (!manifest) {
      console.warn(`[katman] bilinmeyen efekt: ${id}`);
      return null;
    }
    this.#pending.add(id);
    try {
      const uOpacity = uniform(1);
      const uEnabled = uniform(1);
      const ctx = { ...this.engine.ctx, layerOpacity: uOpacity.mul(uEnabled) };
      const instance = await manifest.create(ctx);
      const layer = { id, manifest, instance, uOpacity, uEnabled, opacity: 1, enabled: true };
      if (saved?.params) assignDeep(instance.params, saved.params);
      instance.applyParams();
      for (const o of instance.objects ?? []) this.engine.effectScene.add(o);
      this.list.push(layer);
      this.setOpacity(id, saved?.opacity ?? 1, false);
      this.setEnabled(id, saved?.enabled ?? true, false);
      this.engine.rebuildCompose();
      this.engine.emit('layers');
      return layer;
    } catch (e) {
      console.error(`[katman] ${id} oluşturulamadı:`, e);
      this.engine.emit('error', `${manifest.name}: ${e.message ?? e}`);
      return null;
    } finally {
      this.#pending.delete(id);
    }
  }

  remove(id) {
    const i = this.list.findIndex((l) => l.id === id);
    if (i < 0) return;
    const [l] = this.list.splice(i, 1);
    for (const o of l.instance.objects ?? []) o.removeFromParent();
    l.instance.dispose();
    this.engine.rebuildCompose();
    this.engine.emit('layers');
  }

  setEnabled(id, on, notify = true) {
    const l = this.get(id);
    if (!l) return;
    l.enabled = on;
    l.uEnabled.value = on ? 1 : 0;
    for (const o of l.instance.objects ?? []) o.visible = on;
    if (notify) this.engine.emit('layers');
  }

  setOpacity(id, v, notify = true) {
    const l = this.get(id);
    if (!l) return;
    l.opacity = v;
    l.uOpacity.value = v;
    if (notify) this.engine.emit('layers');
  }

  /** Parametreleri varsayılana döndürür (yerinde: shader/panel aynı nesneye bağlı). */
  resetParams(id) {
    const l = this.get(id);
    if (!l) return;
    assignDeep(l.instance.params, l.manifest.defaults());
    l.instance.applyParams();
    this.engine.emit('params', id);
  }

  /** Gövde quad'ına toplam ışık: Σ katman.light × opaklık × açık. */
  composeNode() {
    let sum = null;
    for (const l of this.list) {
      if (!l.instance.light) continue;
      const t = l.instance.light.mul(l.uOpacity.mul(l.uEnabled));
      sum = sum ? sum.add(t) : t;
    }
    return sum ?? vec3(0);
  }

  update(frame) {
    for (const l of this.list) if (l.enabled) l.instance.update(frame);
  }

  trigger() {
    for (const l of this.list) if (l.enabled) l.instance.trigger?.();
  }

  reset() {
    for (const l of this.list) l.instance.reset?.();
  }

  serialize() {
    return this.list.map((l) => ({ id: l.id, enabled: l.enabled, opacity: l.opacity, params: clone(l.instance.params) }));
  }

  clear() {
    for (const l of [...this.list]) this.remove(l.id);
  }
}

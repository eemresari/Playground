// dnd.js: sürükle-bırak yönlendirici ve hedef bağlayıcı (F9b-1, ADR-0017 komut yolu, ADR-0026).
//   createDropRouter({ store, importer, selection, notify, placeParams?, onProject? }) → { handle(dataTransfer, { at }?) → Promise<{ kind, added }> }
//     operator: `node.add` (Kütüphane "Sahneye ekle" ile aynı komut, tek geri al) + yeni düğüm seçilir.
//       `at` (dünya noktası, F9b-3b K142) ve `placeParams(operatorId, at)` varsa params aynı tek komuta girer (bırakılan nokta);
//       `at` null / placeParams yok / `{}` → varsayılan konum (K88).
//     files   : `importer.importDrop(File[])` (mevcut içe aktarma; reddedilen dosya iletisini içe aktarıcı verir).
//     proje : bırakılan dosyalar arasında `.<config.project.extension>` varsa yalnız `onProject(file)` çağrılır (F14c C5a; ilk proje,
//       kalan dosyalar yok sayılır + uyarı); `onProject` yoksa uyarı. Proje yoksa yukarıdaki importer yolu değişmez.
//     isLive (F15b T2): `() => boolean`; Canlı'da operatör ve proje olmayan dosya bırakması yok sayılır (`notify('warn', LIVE_DROP_MESSAGE)`,
//       `{ ignored: true }`). `.studyo` kuralı değişmez (onProject kendi Canlı reddini verir).
//     fx (F19b2, ADR-0042): bırakılan operatör fx ise `handle(dt, { hitId })` `resolveFxDrop` ile hedef kararını verir: hitId yok → tüm çıktı
//       (bugünkü gibi); nesne → `node.add { targets }` (aynı tek komut); reddedilen (beden efekti vb.) → düğüm yok + `notify('warn', neden)`;
//       nesne zaten bir katmandaysa kümenin tümüne katılır + `notify('info', 'Katmana eklendi: N nesne')`.
//     surface (F20b2 Y19b): `handle(dt, { surface, aspect })` (aspect: yüzey en-boyu, `placeParams` üçüncü argümanı) yüzey içeriği görünümünde bırakılanı o yüzeye atar: operatör `node.add { surface }` (tek geri al),
//       dosya içe aktarma sonrası `node.setSurface` (ek tek adım); fx nesne hedefi aramaz (yüzey fx'i olur); beden ışığı yüzeye girmez (ana katman + bilgi).
//     none / bilinmeyen id / boş taşıma: `notify('warn', …)`, düğüm yok.
//   attachDropTarget(el, { router, locate?, hit?, accept?, onOver?, onMove? }) → detach()
//     hit(clientX, clientY) → string|null: bırakma noktasındaki nesne kimliği (drop'ta çağrılır, `{ hitId }` olarak iletilir; fx hedefi).
//     onMove(e, kind): kabul edilen her dragover'da (fx imleç vurgusu); accept(kind, e) ikinci argüman olay.
//     locate(clientX, clientY) → { x, y } | null: bırakma noktasının dünya karşılığı (yalnız drop anında çağrılır); sonuç `{ at }` olarak iletilir.
//     accept(kind) → boolean (varsayılan: kind !== 'none'); onOver(over: boolean, kind) vurgu değişiminde.
//     dragenter/dragover bir çocuk `attachDropTarget` hedefince üstlenildiyse (`claimedDrag`; `defaultPrevented` değil: dockview
//     stage dragover'ını zaten preventDefault eder) dış hedef vurgusu kalkar; bırakma `defaultPrevented` ise (çocuk alan üstlendi) işlenmez, yalnız vurgu temizlenir.
//     Vurgu: config.ui.dnd.overClass + data-drop-over="true". dragover yalnız sınıf/öznitelik yazar (düzen okuması yok).
// `three`/`core/render` içe aktarılmaz; renk yok (stil CSS'te).
import { config } from '../config.js';
import { dispatchAddWithAdopt } from '../core/graph/palette.js';
import { classifyDragTypes, resolveOperator, splitDropFiles } from './dnd-model.js';
import { resolveFxDrop } from './fx-target-model.js';
import { fxLostOnAssign, fxLostMessage } from './surface-model.js';

/** Bir çocuk bırakma hedefinin kabul ettiği dragenter/dragover olayları (dış hedef çift vurgulamasın; F19b2). */
const claimedDrag = new WeakSet();

let surfaceDropSeq = 0; // yüzeye bırakma oturumu sayacı (coalesceKey)

export const LIVE_DROP_MESSAGE = 'Canlı modda nesne eklenmez: önce Sahne moduna dön.';

/**
 * @param {object} o
 * @param {{ dispatch: Function, registry: object }} o.store
 * @param {{ importDrop?: Function }|null} [o.importer]
 * @param {{ set?: (id: string|null) => void }|null} [o.selection]
 * @param {(level: string, message: string) => void} [o.notify]
 * @param {((operatorId: string, at: { x: number, y: number }) => Record<string, number>) | null} [o.placeParams]
 * @param {((file: File) => unknown) | null} [o.onProject] `.studyo` bırakıldığında (File içeriği çağıranda okunur)
 * @param {(() => boolean) | null} [o.isLive] Canlı mod mu (operatör/dosya bırakması yok sayılır)
 */
export function createDropRouter({ store, importer = null, selection = null, notify = () => {}, placeParams = null, onProject = null, isLive = null }) {
  const mime = config.ui.dnd.operatorMime;

  async function handle(dt, { at = null, hitId = null, surface = null, aspect = null } = {}) {
    const kind = classifyDragTypes(dt?.types, mime);
    try {
      if (kind === 'operator') {
        if (isLive?.()) {
          notify('warn', LIVE_DROP_MESSAGE);
          return { kind, added: [], ignored: true };
        }
        const raw = dt.getData?.(mime);
        const id = resolveOperator(store.registry, raw);
        if (!id) {
          notify('warn', `Bilinmeyen nesne türü: ${typeof raw === 'string' && raw.trim() ? raw.trim() : 'boş'}`);
          return { kind, added: [] };
        }
        const params = at && placeParams ? placeParams(id, at, aspect) : null;
        const cmd = { type: 'node.add', operator: id };
        if (params && Object.keys(params).length > 0) cmd.params = params;
        let joinedCount = 0;
        if (store.registry.entry(id)?.manifest?.kind === 'fx') {
          const drop = resolveFxDrop(store.state, store.registry, surface ? null : hitId); // yüzey içeriği görünümünde fx nesneye değil yüzeye girer
          if (drop.rejected) {
            notify('warn', `Efekt eklenmedi: ${drop.reason}`);
            return { kind, added: [], rejected: true };
          }
          if (drop.targets) cmd.targets = drop.targets;
          if (drop.joined) joinedCount = drop.targets.length;
        }
        if (surface && !cmd.targets && (store.state.surfaces ?? []).some((s) => s.id === surface)) {
          const entry = store.registry.entry(id);
          const opKind = entry?.manifest?.kind;
          if (opKind === 'object' || opKind === 'fx') {
            if (entry.bodyLight === true) notify('info', 'Beden ışığı yüzeye atanamaz; ana katmana eklendi');
            else cmd.surface = surface; // aynı tek komut = tek geri al adımı
          }
        }
        const r = dispatchAddWithAdopt(store, cmd, config.palette.type); // palet: nesne renkleri çekilir, tek geri al (ADR-0037 §4)
        if (!r.ok) {
          notify('warn', `Eklenemedi: ${r.error?.message ?? ''}`);
          return { kind, added: [] };
        }
        selection?.set?.(r.id);
        if (joinedCount > 0) notify('info', `Katmana eklendi: ${joinedCount} nesne`);
        return { kind, added: [r.id] };
      }
      if (kind === 'files') {
        const files = Array.from(dt.files ?? []); // eşzamanlı oku: await sonrası DataTransfer boşalır
        if (files.length === 0) {
          notify('warn', 'Bırakılan öğe dosya olarak okunamadı (klasör ya da desteklenmeyen kaynak)');
          return { kind, added: [] };
        }
        const { project, rest } = splitDropFiles(files, config.project.extension);
        if (project) {
          if (!onProject) {
            notify('warn', 'Bu pencerede proje açılamıyor');
            return { kind: 'project', added: [] };
          }
          if (rest.length > 0) notify('warn', `Proje açılırken ${rest.length} dosya yok sayıldı (proje ile dosya birlikte bırakılamaz)`);
          await onProject(project);
          return { kind: 'project', added: [] };
        }
        if (isLive?.()) {
          notify('warn', LIVE_DROP_MESSAGE);
          return { kind, added: [], ignored: true };
        }
        if (!importer?.importDrop) {
          notify('warn', 'Bu pencerede içe aktarma kullanılamıyor');
          return { kind, added: [] };
        }
        const res = await importer.importDrop(files);
        // Yüzey içeriği görünümü: içe aktarma (kendi geri al adımı) bitince yeni nesneler yüzeye atanır; hepsi tek ek adım (aynı coalesceKey)
        if (surface && res?.added?.length) {
          const key = `${config.ui.edit.content.dropCoalescePrefix}:${++surfaceDropSeq}`;
          let failed = 0;
          let lost = 0;
          for (const nid of res.added) {
            lost += fxLostOnAssign(store.state, nid, surface).length; // komut nesneyi fx hedeflerinden çıkarır: dispatch öncesi durumdan say
            const r = store.dispatch({ type: 'node.setSurface', id: nid, surface }, { coalesceKey: key });
            if (r && r.ok === false) failed++;
          }
          if (failed > 0) notify('warn', `${failed} nesne yüzeye taşınamadı`);
          const lostMsg = fxLostMessage(lost);
          if (lostMsg) notify('info', lostMsg);
        }
        return { kind, added: res?.added ?? [] };
      }
      return { kind: 'none', added: [] };
    } catch (err) {
      notify('warn', `Bırakma başarısız: ${err?.message ?? err}`);
      return { kind, added: [] };
    }
  }

  return { handle };
}

/**
 * Yönlendiriciyi sarar: `before(dt)` her bırakmada eşzamanlı (DataTransfer boşalmadan) çağrılır; `after(result)` bitince.
 * @param {{ handle: Function }} router
 * @param {{ before?: (dt: object) => void, after?: (result: { kind: string, added: string[] }) => void }} hooks
 */
export function withDropHooks(router, { before = null, after = null } = {}) {
  return {
    async handle(dt, opts) {
      before?.(dt);
      const res = await router.handle(dt, opts);
      after?.(res);
      return res;
    },
  };
}

/**
 * @param {HTMLElement} el
 * @param {{ router: { handle: Function }, locate?: (clientX: number, clientY: number) => ({ x: number, y: number } | null), hit?: (clientX: number, clientY: number) => (string | null), accept?: (kind: string, e?: Event) => boolean, onOver?: (over: boolean, kind: string) => void, onMove?: (e: Event, kind: string) => void }} o
 * @returns {() => void}
 */
export function attachDropTarget(el, { router, locate = null, hit = null, accept = (k) => k !== 'none', onOver = null, onMove = null }) {
  const { operatorMime, overClass } = config.ui.dnd;
  const win = el.ownerDocument?.defaultView ?? globalThis.window ?? null;
  let depth = 0;
  let over = false;

  const kindOf = (e) => classifyDragTypes(e.dataTransfer?.types, operatorMime);
  const accepts = (e) => {
    const kind = kindOf(e);
    return kind !== 'none' && accept(kind, e) ? kind : null;
  };

  function setOver(on, kind = 'none') {
    if (on === over) return;
    over = on;
    if (on) {
      el.classList.add(overClass);
      el.setAttribute('data-drop-over', 'true');
      win?.addEventListener('dragend', clear, true);
      win?.addEventListener('keydown', onKey, true);
    } else {
      el.classList.remove(overClass);
      el.removeAttribute('data-drop-over');
      win?.removeEventListener('dragend', clear, true);
      win?.removeEventListener('keydown', onKey, true);
    }
    onOver?.(on, kind);
  }
  function clear() {
    depth = 0;
    setOver(false);
  }
  function onKey(e) {
    if (e.key === 'Escape') clear();
  }

  // İçerideki çocuk hedef olayı zaten üstlendiyse (claimedDrag) dış hedef vurgulanmaz: çift vurgu olmasın (F19b2)
  function onEnter(e) {
    if (claimedDrag.has(e)) return clear();
    const kind = accepts(e);
    if (!kind) return;
    e.preventDefault();
    claimedDrag.add(e);
    depth += 1;
    setOver(true, kind);
  }
  function onDragOver(e) {
    if (claimedDrag.has(e)) return clear();
    const kind = accepts(e);
    if (!kind) return;
    e.preventDefault();
    claimedDrag.add(e);
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    onMove?.(e, kind);
    if (!over) {
      // sayaç kaçtıysa (ör. Esc sonrası) vurguyu geri getir; derinlik ≥ 1 ki ilk çocuk dragleave'i vurguyu erken kaldırmasın
      depth = Math.max(depth, 1);
      setOver(true, kind);
    }
  }
  function onLeave(e) {
    if (!over) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) setOver(false);
  }
  function onDrop(e) {
    const kind = accepts(e);
    if (!kind) return;
    if (e.defaultPrevented) { // içerideki çocuk hedef/alan bırakmayı zaten üstlendi: yalnız (kabarcıkla kurulan) vurguyu temizle
      clear();
      return;
    }
    e.preventDefault();
    clear();
    // router hata yollarını kendisi bildirir (notify); burada yalnız işlenmemiş ret kalmasın
    let at = null;
    try {
      at = locate?.(e.clientX, e.clientY) ?? null;
    } catch {
      at = null;
    }
    let hitId = null;
    try {
      hitId = hit?.(e.clientX, e.clientY) ?? null;
    } catch {
      hitId = null;
    }
    Promise.resolve(router.handle(e.dataTransfer, { at, hitId })).catch(() => {});
  }

  el.addEventListener('dragenter', onEnter);
  el.addEventListener('dragover', onDragOver);
  el.addEventListener('dragleave', onLeave);
  el.addEventListener('drop', onDrop);
  return () => {
    el.removeEventListener('dragenter', onEnter);
    el.removeEventListener('dragover', onDragOver);
    el.removeEventListener('dragleave', onLeave);
    el.removeEventListener('drop', onDrop);
    clear();
  };
}

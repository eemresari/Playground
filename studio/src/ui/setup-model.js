// setup-model.js: kurulum sihirbazının durum modeli (F8b2 T25a; plan kararı 1). Saf: DOM/three/GPU yok, Vitest ile sınanır.
// Sihirbaz proje dosyasına ve geri al geçmişine yazmaz; bu model yalnız OTURUM durumunu tutar (etkin adım, kalibrasyon modu, manuel noktalar)
// ve tamamlanma bilgisini kaynaklardan TÜRETİR (kendi bayrağı yok):
//   kamera = camera.status === 'running' · projektör = projector.connected · kalibrasyon = calibration.status.state !== 'none'.
// Kaynaklar (hepsi enjekte): camera (status, subscribe?), calibration (hizmet: status, subscribe?), projector (nesne ya da `() => nesne|null`:
// connected), displays (platform.displays | null; model yalnız taşır), settings (platform.settings | null; model yalnız taşır).
// Sayılar config'ten: `config.ui.setup` (adımlar, adım boyu, varsayılan mod) ve `config.calibration` (defaultPoints, minPairs, acceptPx).

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const isPoint = (p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);

/**
 * @param {object} o
 * @param {object} o.config  tam config (`ui.setup`, `calibration`)
 * @param {{ status: string, subscribe?: (fn: Function) => () => void }} o.camera
 * @param {{ status: { state: string }, subscribe?: (fn: Function) => () => void }} o.calibration
 * @param {object | (() => object | null) | null} [o.projector]  `{ connected }` ya da onu döndüren işlev
 * @param {object | null} [o.displays]  platform.displays (taşınır; adım modülleri okur)
 * @param {object | null} [o.settings]  platform.settings (taşınır)
 */
export function createSetupModel({ config, camera, calibration, projector = null, displays = null, settings = null }) {
  const S = config.ui.setup;
  const C = config.calibration;
  const ids = S.steps.map((s) => s.id);
  const steps = Object.freeze(S.steps.map((s) => Object.freeze({ ...s })));
  const listeners = new Set();
  let index = 0;
  let mode = S.defaultMode;
  const points = {
    cam: C.defaultPoints.map((p) => [...p]),
    proj: C.defaultPoints.map((p) => [...p]),
  };
  let unsubs = [];

  const emit = () => {
    for (const fn of [...listeners]) {
      try {
        fn();
      } catch {
        /* abone hatası modeli durdurmaz */
      }
    }
  };
  const resolveProjector = () => (typeof projector === 'function' ? projector() : projector);

  /** Kaynak değişimleri (kamera durumu, kalibrasyon durumu) yalnız abone varken dinlenir: sızıntı olmasın. */
  function attach() {
    if (unsubs.length) return;
    for (const src of [camera, calibration]) {
      const un = src?.subscribe?.(emit);
      if (typeof un === 'function') unsubs.push(un);
    }
  }
  function detach() {
    for (const un of unsubs.splice(0)) un();
  }

  function goto(i) {
    const next = Math.min(steps.length - 1, Math.max(0, i));
    if (next === index) return false;
    index = next;
    emit();
    return true;
  }

  const pointsOf = (kind) => {
    const list = points[kind];
    if (!list) throw new RangeError(`kind 'cam' ya da 'proj' olmalı: ${kind}`);
    return list;
  };

  function setPoint(kind, i, uv) {
    const list = pointsOf(kind);
    if (!Number.isInteger(i) || i < 0 || i >= list.length || !isPoint(uv)) return false;
    const p = [clamp01(uv[0]), clamp01(uv[1])];
    if (p[0] === list[i][0] && p[1] === list[i][1]) return true;
    list[i] = p;
    emit();
    return true;
  }

  return {
    /** Adım listesi (donmuş): [{ id, label }] */
    steps: () => steps,
    /** Etkin adımın kimliği. */
    step: () => ids[index],
    /** Etkin adımın sırası (0 tabanlı). */
    index: () => index,
    /** Adım kimliği ya da sırası; geçersiz → false. Değişim olursa true. */
    setStep(idOrIndex) {
      const i = typeof idOrIndex === 'number' ? idOrIndex : ids.indexOf(idOrIndex);
      if (!Number.isInteger(i) || i < 0 || i >= steps.length) return false;
      return goto(i);
    },
    next: () => goto(index + 1),
    back: () => goto(index - 1),
    /** "Atla": tamamlanmayı beklemeden sonraki adım (son adımda etkisiz). */
    skip: () => goto(index + 1),
    isFirst: () => index === 0,
    isLast: () => index === steps.length - 1,

    /** Adım tamamlandı mı (kaynaktan türetilir). */
    complete(id) {
      switch (id) {
        case 'kamera':
          return camera?.status === 'running';
        case 'projektor':
          return Boolean(resolveProjector()?.connected);
        case 'kalibrasyon':
          return (calibration?.status?.state ?? 'none') !== 'none';
        default:
          return false;
      }
    },

    mode: () => mode,
    setMode(m) {
      if (m !== 'manuel' && m !== 'otomatik') return false;
      if (m === mode) return true;
      mode = m;
      emit();
      return true;
    },

    manual: {
      /** { cam, proj }: her biri [[u, v] × defaultPoints.length] (kopya). */
      points: () => ({ cam: points.cam.map((p) => [...p]), proj: points.proj.map((p) => [...p]) }),
      /** Noktayı [0,1]'e kıstırarak yazar; geçersiz giriş → false. */
      setPoint,
      /** Ok tuşu adımı: dx/dy ∈ {-1,0,1} yönü; adım `handleStep`, `big` (Shift) ise `handleBigStep`. */
      nudge(kind, i, dx, dy, big = false) {
        const list = pointsOf(kind);
        if (!Number.isInteger(i) || i < 0 || i >= list.length) return false;
        const step = big ? S.handleBigStep : S.handleStep;
        const [u, v] = list[i];
        return setPoint(kind, i, [u + Math.sign(dx || 0) * step, v + Math.sign(dy || 0) * step]);
      },
      /** "Uygula" etkin mi: en az `minPairs` çift ve her iki listede de tüm noktalar sonlu. */
      canApply: () => points.cam.length >= C.minPairs && points.cam.length === points.proj.length && points.cam.every(isPoint) && points.proj.every(isPoint),
      /** Uygulanan çözümün hatası kabul sınırında mı (`calibration.acceptPx`). */
      accept: (errorPx) => Number.isFinite(errorPx) && errorPx <= C.acceptPx,
      /** Noktaları `config.calibration.defaultPoints`'e döndürür. */
      reset() {
        points.cam = C.defaultPoints.map((p) => [...p]);
        points.proj = C.defaultPoints.map((p) => [...p]);
        emit();
      },
    },

    /** Taşınan kaynaklar (adım modülleri `deps` üzerinden de alabilir). */
    displays: () => displays,
    settings: () => settings,

    subscribe(fn) {
      listeners.add(fn);
      attach();
      return () => {
        listeners.delete(fn);
        if (listeners.size === 0) detach();
      };
    },
  };
}

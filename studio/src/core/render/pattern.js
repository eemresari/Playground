// pattern.js: kalibrasyon desen modu (ADR-0023 §6). Otomatik kalibrasyon ve gecikme ölçümünde projektöre nokta / düz renk çizer.
//
// Sıra (render/index.js `drawProgram`): program sahnesi → (son işlem) → DESEN → güvenlik bileşimi. Yani desen program sahnesinin
// ÖNÜNDE (opak siyah zemin + nokta ya da düz renk, operatör içeriğini örter), güvenlik bileşiminin GERİSİNDE çizilir: yüz kısması
// desenin üstüne de uygulanır ve atlanamaz. Desen yalnız program hedefine yazar; canvas'a, clearColor'a ya da güvenlik geçişine
// erişimi yoktur, operatör bağlamına (ctx) girmez. Kapalıyken (`off`, varsayılan) hiçbir çizim yapılmaz ve program hedefine dokunulmaz.
//
// Denetim (`control`, yalnız çalıştırıcılar için; main.js `r.pattern`):
//   dot(u, v, radiusPx)  siyah zemin + beyaz nokta; (u, v) projektör uv'si, satır 0 üstte (kalibrasyon uzayı)
//   fill(level)          düz gri (0..1; 1 = beyaz flaş)
//   black()              düz siyah (zemin)
//   off()                desen modunu kapatır (program içeriği geri gelir)
// Hepsi `Promise<number>` döner: değişikliğin çizildiği ilk karenin zamanı (`now`, ms); gecikme ölçümü flaş anını buradan alır.
// Saf durum (`state`) GPU'suz test edilir; GPU yüzü `render(renderer, program)` ilk çizimde sahneyi kurar.

import * as THREE from 'three/webgpu';

const clamp01 = (x) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

/** Nokta: projektör uv'si (v aşağı) → program dünyası (dikey [-1, 1], yatay [-aspect, aspect], y yukarı). Saf. */
export function uvToWorld(u, v, aspect) {
  return { x: (2 * u - 1) * aspect, y: 1 - 2 * v };
}

/** Piksel yarıçapı → dünya birimi (hedef yüksekliği 2 birim). Saf. */
export function pxToWorld(px, heightPx) {
  return (px * 2) / Math.max(1, heightPx);
}

/**
 * @param {object} [o]
 * @param {() => number} [o.now]  zaman saati (varsayılan performance.now; render ve probe aynı saatte olmalı)
 */
export function createPattern({ now = () => performance.now() } = {}) {
  /** @type {{ mode: 'off'|'fill'|'dot', level: number, u: number, v: number, radiusPx: number }} */
  const state = { mode: 'off', level: 0, u: 0.5, v: 0.5, radiusPx: 0 };
  /** @type {((t: number) => void)[]} */
  let waiters = [];
  let built = null;

  const change = () => new Promise((res) => waiters.push(res));

  const control = Object.freeze({
    dot(u, v, radiusPx) {
      if (![u, v, radiusPx].every(Number.isFinite) || radiusPx <= 0) throw new TypeError('dot(u, v, radiusPx): sonlu, radiusPx > 0');
      Object.assign(state, { mode: 'dot', level: 0, u: clamp01(u), v: clamp01(v), radiusPx });
      return change();
    },
    fill(level) {
      Object.assign(state, { mode: 'fill', level: clamp01(level) });
      return change();
    },
    black() {
      Object.assign(state, { mode: 'fill', level: 0 });
      return change();
    },
    off() {
      state.mode = 'off';
      return change();
    },
    get active() {
      return state.mode !== 'off';
    },
    get mode() {
      return state.mode;
    },
  });

  function build() {
    const mat = () => new THREE.MeshBasicNodeMaterial({ color: 0xffffff, depthTest: false, depthWrite: false });
    const fillMat = mat();
    const dotMat = mat();
    const fillMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fillMat);
    const dotMesh = new THREE.Mesh(new THREE.CircleGeometry(1, 48), dotMat);
    for (const m of [fillMesh, dotMesh]) m.frustumCulled = false;
    fillMesh.renderOrder = 0;
    dotMesh.renderOrder = 1;
    const scene = new THREE.Scene();
    scene.add(fillMesh, dotMesh);
    return { scene, fillMesh, fillMat, dotMesh, dotMat };
  }

  /** Sahneyi durumla eşler (GPU'suz çağrılabilir; testler için dışa açık). */
  function sync(aspect, heightPx) {
    built ??= build();
    const { fillMesh, fillMat, dotMesh } = built;
    fillMesh.scale.set(aspect, 1, 1);
    fillMat.color.setScalar(state.mode === 'fill' ? state.level : 0);
    dotMesh.visible = state.mode === 'dot';
    if (dotMesh.visible) {
      const p = uvToWorld(state.u, state.v, aspect);
      const r = pxToWorld(state.radiusPx, heightPx);
      dotMesh.position.set(p.x, p.y, 0);
      dotMesh.scale.set(r, r, 1);
    }
    return built;
  }

  return {
    control,
    state,
    sync,

    /**
     * Program hedefine (program sahnesi ve son işlemden sonra, güvenlik bileşiminden önce) çizer. Kapalıyken çizmez ama bekleyen
     * "gösterildi" sözlerini bu karede çözer (off() de bir karede etkili olur).
     * @param {{ setRenderTarget: Function, render: Function }} renderer
     * @param {{ scene?: object, camera: object, target: object, outAspect: number, height: number }} program
     * @returns {boolean} çizim yapıldı mı
     */
    render(renderer, program) {
      let drew = false;
      if (state.mode !== 'off') {
        const { scene } = sync(program.outAspect, program.height);
        renderer.setRenderTarget(program.target);
        renderer.render(scene, program.camera);
        renderer.setRenderTarget(null);
        drew = true;
      }
      if (waiters.length) {
        const t = now();
        const ws = waiters;
        waiters = [];
        for (const r of ws) r(t);
      }
      return drew;
    },

    dispose() {
      if (built) {
        built.fillMesh.geometry.dispose();
        built.dotMesh.geometry.dispose();
        built.fillMat.dispose();
        built.dotMat.dispose();
        built = null;
      }
      state.mode = 'off';
      const ws = waiters;
      waiters = [];
      for (const r of ws) r(now());
    },
  };
}

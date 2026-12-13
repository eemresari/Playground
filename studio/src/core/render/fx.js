// fx.js: çıktı efekti (`kind: 'fx'`) zinciri (ADR-0030; F10a1 T90). Saf platform modülü: renderer'a, program hedefine ve TSL'ye
// bağlıdır, graph/bridge/safety'yi bilmez (T91 bağlar). Çıktı DOM'suzdur; yüz koruma/karartma bu modülden SONRA (safety.js) gelir.
//
// Konum: program render → (postfx) → BU ZİNCİR → kalibrasyon deseni → güvenlik bileşimi. Zincir boşsa ya da hepsi atlanmışsa
// `active=false`, hiçbir hedef/geçiş kurulmaz ve çıktı bayt bayt aynıdır (K184).
//
// Zincir derleme kararı: HER halka kendi ara hedefine çizilir (iki hedefli ping-pong). Sebep: addon düğümlerinin çoğu
// (afterImage, gaussianBlur, anamorphic, sobel, chromaticAberration) `updateBefore`'da girdinin `TextureNode.value`'sunu okur;
// girdi ifade (önceki halkanın düğümü) olursa kırılır ve çok geçişli düğümler tek fragmentta art arda güvenilir değildir.
// Halka girdisi her zaman bir doku düğümüdür. Geçiş sayısı = halka sayısı (+1 yalnız tek halkada: sonuç program hedefine geri yazılır).
//   halka 0: program hedefi → rt[0] ; halka k: rt[(k-1)%2] → rt[k%2] ; SON halka (n>1): → program hedefi (kopya yok).
// Hedef kimliği derleme anında yalnız girdiye bağlıdır; çıktı hedefi çizim anında seçilir (başarısız halka konumu kaydırmaz).
//
// Siyah sınıfı koruması (ADR-0030 §4) halkanın TSL çıktısına sarılır, sonra `mix(girdi, korumalı, mix)`:
//   zero: rgb dokunulmaz · halo: in + max(out - in - blackFloor, 0) · lifts: mix(in, out, smoothstep(0, blackEps, max(in.rgb))).
// Sayılar `config.fx`; renk sabiti yok.

import * as THREE from 'three/webgpu';
import { texture, uniform, vec4, max, mix, smoothstep, clamp } from 'three/tsl';

/** `config.fx` doku tipi adı → three tipi. Saf. */
export function fxTargetType(name) {
  if (name === 'half-float') return THREE.HalfFloatType;
  if (name === 'unsigned-byte') return THREE.UnsignedByteType;
  throw new Error(`fx: bilinmeyen doku tipi '${name}' ('half-float' | 'unsigned-byte')`);
}

/** Karışım değeri: sayı olmayan/eksik → 1 (varsayılan), aralık 0..1. Saf. */
export function fxMixValue(m, fallback = 1) {
  return typeof m === 'number' && Number.isFinite(m) ? Math.min(1, Math.max(0, m)) : fallback;
}

/**
 * Halka zincire girer mi: `enabled` ve (manifestte `fx.gate` varsa) o bool parametre `true` (`gate`: anahtar, `gateValue`: değer; F15c3). `mix` derleme anahtarına GİRMEZ (inceleme: sinyale bağlı `mix` 0'a inince yeniden derleme
 * kare takılması ve iz sıfırlaması yapıyordu; ADR-0030 §2 "parametre değişimi derleme yapmaz"). `mix = 0` halka girdisini aynen geçirir;
 * tüm halkalar `mix = 0` ise `active` false olur ve geçiş hiç çizilmez. Saf.
 */
export function fxEligible(item) {
  return item.enabled !== false && (item.gate == null || item.gateValue === true);
}

/**
 * Siyah sınıfı korumasının SKALER referansı (TSL formülünün birebir aynısı; birim test + belge). `inp`/`out`: [r,g,b] lineer.
 * @returns {number[]} korumalı rgb (karışımdan önce)
 */
export function fxProtectRef(black, inp, rawOut, fx) {
  const out = rawOut.map((v) => Math.max(v, 0)); // negatif kıskaç (T88: bleach HDR'de, dotScreen karanlıkta negatif üretir)
  if (black === 'zero') return out.slice(0, 3);
  if (black === 'halo') return inp.map((v, i) => v + Math.max(out[i] - v - fx.blackFloor, 0));
  if (black === 'lifts') {
    const m = Math.max(inp[0], inp[1], inp[2]);
    const t = Math.min(1, Math.max(0, m / fx.blackEps));
    const k = t * t * (3 - 2 * t); // smoothstep(0, blackEps, m)
    return inp.map((v, i) => v + (out[i] - v) * k);
  }
  throw new Error(`fx: bilinmeyen siyah sınıfı '${black}'`);
}

/** Siyah sınıfı koruması (TSL). `input`: halka girdisi (doku düğümü), `raw`: efekt çıktısı. Dönüş vec4 (alfa girdiden). */
export function fxProtect(black, input, raw, fx) {
  const inp = input.rgb;
  const out = max(raw.rgb, 0); // negatif kıskaç (T88: bleach HDR'de, dotScreen karanlıkta negatif üretir; blur sonrakilere yayar)
  let rgb;
  if (black === 'zero') rgb = out;
  else if (black === 'halo') rgb = inp.add(max(out.sub(inp).sub(fx.blackFloor), 0));
  else if (black === 'lifts') rgb = mix(inp, out, smoothstep(0, fx.blackEps, max(max(inp.r, inp.g), inp.b)));
  else throw new Error(`fx: bilinmeyen siyah sınıfı '${black}'`);
  return vec4(rgb, input.a);
}

function quadOf(name, fragmentNode) {
  const material = new THREE.NodeMaterial();
  material.name = name;
  material.depthTest = false;
  material.depthWrite = false;
  material.fragmentNode = fragmentNode;
  return { material, quad: new THREE.QuadMesh(material) };
}

/**
 * @param {object} o
 * @param {object} o.config platform config (`fx`)
 * @param {{ target: THREE.RenderTarget, width: number, height: number }} o.program program hedefi (girdi ve çıktı)
 * @param {object} [o.renderer] (ayrılmış; çizim `render(renderer)` ile verilir)
 * @param {THREE.RenderTarget[] | (() => THREE.RenderTarget[])} [o.pingpong] dışarıdan paylaşılan ara hedef çifti (F19b1: hedefli fx
 *   katmanları ve tüm-çıktı zinciri aynı çifti sırayla kullanır). Verilirse bu örnek onu yaratmaz, bırakmaz, yalnız boyutunu program
 *   boyutuna izler; sahibi çiftin ömründen sorumludur. İşlev verilirse çift her (yeniden) derlemede ondan alınır (sahibi boştayken çifti
 *   bırakıp sonra yenisini verebilir; zincir boşalınca bu örnek eski çifti tutmaz)
 * @param {() => number} [o.now] saniye saati (varsayılan performance.now); `env.time` bundan beslenir
 */
export function createFx({ config, program, pingpong: shared = null, now = () => performance.now() / 1000 }) {
  const fx = config.fx;
  const mixDefault = config.fxParams?.mix?.default ?? 1;
  const rtOpts = { type: fxTargetType(fx.targetType), depthBuffer: false };
  const fbOpts = { type: fxTargetType(fx.feedbackType), depthBuffer: false };

  const U = {
    time: uniform(0),
    aspect: uniform(1),
    size: uniform(new THREE.Vector2(1, 1)),
  };
  const mixes = new Map(); // id → uniform (kimlik başına, derlemeler arası kalıcı)
  const failed = new WeakSet(); // build/update atan örnekler (yeniden denenmez)
  const warned = new Set();
  const ids = new WeakMap(); // örnek → sayı (derleme anahtarı)
  let idSeq = 0;

  let items = [];
  let key = '';
  let chain = []; // { id, instance, input, material, quad, fbRT, copy }
  let pingpong = null; // [rt0, rt1] (dışarıdan verildiyse paylaşımlı: derlemede alınır; bu örnek yaratmaz/bırakmaz)
  let blit = null; // tek halkada rt[0] → program hedefi
  let builds = 0;
  let skipped = 0;
  let sizeKey = '';
  let disposed = false;
  const clearPending = new Set(); // temizlenecek feedback hedefleri (ilk kullanım, boyut değişimi)

  function warnOnce(id, what, e) {
    const k = `${id}:${what}`;
    if (warned.has(k)) return;
    warned.add(k);
    console.warn(`[fx] '${id}' ${what} hatası, halka atlandı:`, e?.message ?? e);
  }

  function instId(instance) {
    if (!ids.has(instance)) ids.set(instance, ++idSeq);
    return ids.get(instance);
  }

  function mixUniform(id) {
    let u = mixes.get(id);
    if (!u) mixes.set(id, (u = uniform(mixDefault)));
    return u;
  }

  function releaseChain() {
    for (const h of chain) {
      h.material.dispose();
      h.copy?.material.dispose();
      h.fbRT?.dispose();
    }
    chain = [];
    blit?.material.dispose();
    blit = null;
    clearPending.clear();
  }

  function releasePingpong() {
    if (!pingpong) return;
    if (!shared) for (const rt of pingpong) rt.dispose();
    pingpong = null;
  }

  /** Uygulanacak halkalar: `enabled` ve `mix > 0`, sıra korunur, en çok `maxActive`; fazlası `skipped`. */
  function select(list) {
    const eligible = list.filter((h) => fxEligible(h) && !failed.has(h.instance)); // bozuk halka maxActive'i doldurmaz
    return { picked: eligible.slice(0, fx.maxActive), over: Math.max(0, eligible.length - fx.maxActive) };
  }

  function keyOf(picked) {
    return picked.map((h) => `${h.id}#${instId(h.instance)}|${h.black}|${h.feedback ? 1 : 0}`).join(';');
  }

  function syncSize() {
    const w = program.width;
    const h = program.height;
    const k = `${w}x${h}`;
    if (k === sizeKey) return;
    sizeKey = k;
    U.aspect.value = w / h;
    U.size.value.set(w, h);
    pingpong?.forEach((rt) => rt.setSize(w, h));
    for (const c of chain) {
      if (c.fbRT) {
        c.fbRT.setSize(w, h);
        clearPending.add(c.fbRT); // boyut değişince önceki kare sıfırlanır (ADR-0030 §5)
      }
    }
  }

  function rebuild(picked) {
    const w = program.width;
    const h = program.height;
    releaseChain();
    if (picked.length === 0) {
      releasePingpong();
      return;
    }
    if (shared) pingpong = typeof shared === 'function' ? shared() : shared;
    else pingpong ??= [new THREE.RenderTarget(w, h, rtOpts), new THREE.RenderTarget(w, h, rtOpts)];
    const sharedEnv = { time: U.time, aspect: U.aspect, size: U.size };
    const built = [];
    for (const item of picked) {
      if (failed.has(item.instance)) continue;
      const pos = built.length;
      const input = texture(pos === 0 ? program.target.texture : pingpong[(pos - 1) % 2].texture);
      let fbRT = null;
      try {
        const env = { ...sharedEnv };
        if (item.feedback) {
          fbRT = new THREE.RenderTarget(w, h, fbOpts);
          env.previous = texture(fbRT.texture);
        }
        const raw = item.instance.build(input, env);
        if (!raw || !raw.isNode) throw new Error('build bir TSL düğümü döndürmedi');
        const m = mixUniform(item.id);
        const protectedOut = fxProtect(item.black, input, raw, fx);
        const { material, quad } = quadOf(`FX:${item.id}`, clamp(mix(input, protectedOut, m), 0, 1));
        // [0,1] kıskacı (E161, göz güvenliği): HDR çıktı (Bloom lineer 1'in ~22 katı) güvenlik bileşiminin yüz kısmasını (×dim) aşıp
        // 255'e doyuyordu. Zincir güvenlik bileşimine hiçbir zaman 1'den büyük değer vermez; safety.js değişmez.
        material.needsUpdate = true;
        built.push({ id: item.id, instance: item.instance, input, material, quad, fbRT, copy: null });
        if (fbRT) clearPending.add(fbRT);
      } catch (e) {
        failed.add(item.instance);
        fbRT?.dispose();
        warnOnce(item.id, 'build', e);
      }
    }
    chain = built;
    // Geri besleme kopyası: korumalı ve karışımlı çıktı → fbRT (çıktı hedefi konumdan bilinir)
    const n = chain.length;
    chain.forEach((c, i) => {
      if (!c.fbRT) return;
      const out = i === n - 1 && n > 1 ? program.target : pingpong[i % 2];
      c.copy = quadOf(`FXPrev:${c.id}`, texture(out.texture));
    });
    if (n === 1) blit = quadOf('FXBlit', texture(pingpong[0].texture));
    if (n === 0) releasePingpong();
    builds++;
  }

  const api = {
    /**
     * Zinciri ayarlar (sıra = dizi sırası). Derleme anahtarı (kimlik+örnek, siyah sınıfı, feedback, uygulanan küme/sıra) değişince
     * +1 derleme; yalnız `mix` değeri değişirse uniform. Kare başına bir kez çağrılabilir.
     * @param {{ id: string, instance: object, enabled?: boolean, gate?: string, gateValue?: boolean, mix?: number, black: 'zero'|'halo'|'lifts', feedback?: boolean }[]} list
     */
    setChain(list) {
      if (disposed) return;
      items = list;
      const { picked, over } = select(list);
      skipped = over;
      for (const it of picked) mixUniform(it.id).value = fxMixValue(it.mix, mixDefault);
      const k = keyOf(picked);
      if (k !== key) {
        key = k;
        rebuild(picked);
      }
    },

    /** En az bir halka uygulanıyor mu (değilse `render` hiçbir şey çizmez). */
    get active() {
      return chain.length > 0 && chain.some((c) => mixes.get(c.id).value > 0);
    },

    /** Örnekleri `update(frame)` ile besler; atan örnek zincirden çıkar (sonraki derlemede atlanır) ve bir kez uyarılır. */
    update(frame) {
      let dropped = false;
      for (const c of chain) {
        if (!c.instance.update || failed.has(c.instance)) continue;
        try {
          c.instance.update(frame);
        } catch (e) {
          failed.add(c.instance);
          warnOnce(c.id, 'update', e);
          dropped = true;
        }
      }
      if (dropped) {
        key = '';
        this.setChain(items);
      }
    },

    /**
     * program hedefi → halkalar → program hedefi. Çağıran: aktif canvas hedefi (postfx emsali: pass'ler çizim tamponu boyutunu
     * kullanır). Bittiğinde render hedefi null'a döner.
     */
    render(renderer) {
      if (disposed || !api.active) return;
      syncSize();
      U.time.value = now();
      for (const rt of clearPending) {
        renderer.setRenderTarget(rt);
        renderer.clear();
      }
      clearPending.clear();
      const n = chain.length;
      for (let i = 0; i < n; i++) {
        const c = chain[i];
        const out = i === n - 1 && n > 1 ? program.target : pingpong[i % 2];
        renderer.setRenderTarget(out);
        c.quad.render(renderer);
        if (c.copy) {
          renderer.setRenderTarget(c.fbRT);
          c.copy.quad.render(renderer);
        }
      }
      if (blit) {
        renderer.setRenderTarget(program.target);
        blit.quad.render(renderer);
      }
      renderer.setRenderTarget(null);
    },

    /** Teşhis: `builds` zincir derleme sayısı, `active` uygulanan halka, `skipped` `maxActive` aşımıyla atlananlar. */
    stats() {
      return { builds, active: chain.length, skipped };
    },

    /** Kendi kaynaklarını bırakır (halka örneklerini sahibi, bridge, dispose eder). */
    dispose() {
      if (disposed) return;
      disposed = true;
      releaseChain();
      releasePingpong();
    },
  };
  return api;
}

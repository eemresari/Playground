// types.js — efekt sözleşmesi (yalnızca JSDoc; çalışma zamanında kod yok). Ayrıntılı rehber: effects/README.md.

/**
 * Bir efektin kütüphane tanımı (effects/<id>/index.js default export).
 * @typedef {object} EffectManifest
 * @property {string} id               klasör adıyla aynı olmalı (sahne kaydı bu anahtarla tutulur)
 * @property {string} name             kütüphanede görünen ad
 * @property {string} description      bir cümle
 * @property {string[]} [tags]
 * @property {string} [thumbnail]      satır içi SVG (?raw import) — kütüphane kartı
 * @property {number} [order]          kütüphanede sıra (küçük önce)
 * @property {() => object} defaults   varsayılan parametre nesnesi (her çağrıda yeni kopya)
 * @property {(Control|{type:'group', title:string, meta?:string, items:Control[]})[]} basic
 *   "Temel" ayarlar (5–8 tane, anlaşılır). type:'group' = katlanır alt bölüm (içindekiler tam boy kontrol).
 * @property {{title:string, items:(string|Control)[]}[]} advanced  "Gelişmiş" gruplar; string = parametre yolu
 * @property {Object<string, [number, number, number]>} [ranges]   gelişmiş slider aralıkları (yolun son parçasına göre)
 * @property {(ctx: EffectContext) => (EffectInstance|Promise<EffectInstance>)} create
 */

/**
 * Panel kontrolü. key = parametre nesnesinde "a.b.c" yolu.
 * @typedef {object} Control
 * @property {'range'|'toggle'|'segmented'|'select'|'color'|'palette'} [type]  verilmezse değerin türünden çıkarılır
 * @property {string} key
 * @property {string} [label]
 * @property {string} [hint]
 * @property {number} [min] @property {number} [max] @property {number} [step]
 * @property {'x'|'pct'|'px'|'signed'|'deg'|'s'} [format]
 * @property {{label:string, value:any, colors?:string[]}[]} [options]
 */

/**
 * Platformun efekte verdiği bağlam. Tüm dünya koordinatları PROJEKTÖR uzayında: dikeyde [-1, 1],
 * yatayda [-outAspect, outAspect]. Önizleme bu görüntüden üretilir; efekt önizlemeyi bilmez.
 * @typedef {object} EffectContext
 * @property {import('three/webgpu').WebGPURenderer} renderer
 * @property {object} nodes  TSL düğümleri (gövde quad'ı, projektör uzayında):
 *   maskUV (vec2, maske/kamera uzayı, v aşağı), maskTex / distTex (paylaşılan texture düğümü: .sample(uv)),
 *   mask (eşiklenmiş gövde 0..1), maskLo / maskHi (uniform), camAspect (uniform), time
 * @property {{world: Node, dim: Node, soft: Node}} faceU  yüz koruma uniform'ları (parçacıklar için, dünya elipsi)
 * @property {Node} layerOpacity  katman opaklığı × açık/kapalı — efektin TÜM materyallerinin opaklığı bununla çarpılmalı
 * @property {import('../input/maskStore.js').MaskStore} store
 * @property {import('../engine/distanceField.js').DistanceField} dist
 * @property {THREE.Texture} perlinTexture
 * @property {{data:Float32Array,width:number,height:number}} perlinCPU
 * @property {(url:string, repeat?:boolean) => Promise<THREE.Texture>} loadTexture
 * @property {(url:string) => Promise<object>} loadGLTF
 * @property {() => number} maskThreshold   gövde eşiği (CPU, maske değeri)
 * @property {() => number} camAspect @property {() => number} outAspect
 * @property {(u:number, v:number, out:{x:number,y:number}) => boolean} maskToWorld
 * @property {(u:number, v:number, n:{x:number,y:number}, aspect:number, base:{x:number,y:number}, out:{x:number,y:number}) => {x:number,y:number}} maskDirToWorld
 * @property {(u:number, v:number, n:{x:number,y:number}, aspect:number, outsetPx:number, maxPx:number, out:{u:number,v:number}) => boolean} snapToEdge
 * @property {(u:number, v:number, margin?:number) => boolean} faceContains  yüz elipsinde mi (spawn yasağı)
 */

/**
 * create(ctx) dönüşü.
 * @typedef {object} EffectInstance
 * @property {object} params                 panelin bağlandığı canlı parametre nesnesi (defaults() yapısında)
 * @property {Node} [light]                  gövde quad'ına toplamsal ışık katkısı (rgb, projektör uzayı)
 * @property {import('three/webgpu').Object3D[]} [objects]  projektör dünyasına eklenecek nesneler
 * @property {(frame:{dt:number, now:number, camAspect:number, outAspect:number}) => void} update
 * @property {() => void} applyParams        params değişince
 * @property {() => void} [trigger]          Tetikle (Space)
 * @property {() => void} [reset]            Sıfırla (R)
 * @property {() => string} [phase]          önizleme rozeti (ör. "SÜREKLİ")
 * @property {() => {label:string, value:string}[]} [stats]
 * @property {() => void} dispose
 */

export {};

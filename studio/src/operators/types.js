// types.js: operatör sözleşmesi (yalnızca JSDoc; çalışma zamanında kod yok). Karar: ADR-0018. Rehber: README.md.

/**
 * Parametre belirtimi. Tek kaynak: şema, varsayılan, Inspector ve bağlanabilirlik bundan okunur.
 * Sayılar operatörün config.js'inden gelir.
 * @typedef {NumberParam | BoolParam | ColorParam | EnumParam | TextParam | AssetParam} ParamSpec
 *
 * @typedef {object} NumberParam
 * @property {'number'} type
 * @property {number} min @property {number} max @property {number} default
 * @property {number} [step] @property {string} [unit] @property {string} label
 * @property {'temel'|'gelismis'} [group]
 * @property {boolean} [bindable]   false değilse F7'de sinyale bağlanabilir
 *
 * @typedef {object} BoolParam
 * @property {'bool'} type @property {boolean} default @property {string} label @property {'temel'|'gelismis'} [group]
 *
 * @typedef {object} ColorParam
 * @property {'color'} type @property {string} default   '#rrggbb'
 * @property {string} label @property {'temel'|'gelismis'} [group]
 *
 * @typedef {object} EnumParam
 * @property {'enum'} type @property {{value: string|number, label: string}[]} options
 * @property {string|number} default @property {string} label @property {'temel'|'gelismis'} [group]
 *
 * @typedef {object} TextParam
 * @property {'text'} type @property {string} default @property {number} maxLength
 * @property {string} label @property {'temel'|'gelismis'} [group]
 *
 * Kullanıcı varlığı (ADR-0020 §7). Değer '' (varlık yok) ya da varlık kimliği (sha256, 64 küçük onaltılık hane).
 * `default` YAZILMAZ: varsayılan her zaman ''. Bağlanamaz (`bindable` yok sayılır). Operatör varlığı yalnız
 * `ctx.assets` ile yükler; URL üretmez, `platform/` içe aktarmaz.
 * @typedef {object} AssetParam
 * @property {'asset'} type
 * @property {'image'|'video'|'model'} accept   kabul edilen varlık türü (config `assets.kinds`)
 * @property {string} label @property {'temel'|'gelismis'} [group]
 */

/**
 * Operatör tanımı (operators/<id>/index.js default export).
 * `opacity` platformun ortak parametresidir (core config `objectParams`); operatör aynı adı tanımlayamaz.
 * @typedef {object} OperatorManifest
 * @property {string} id            klasör adıyla aynı; düğümün `type`'ı; sonradan değişmez
 * @property {'object'|'signal'|'operator'} kind
 * @property {string} name          kütüphane kartı adı (Türkçe)
 * @property {string} description   bir cümle
 * @property {string[]} [tags]
 * @property {number} [order]       küçük önce
 * @property {string} [thumbnail]   satır içi SVG (?raw), 200x96 viewBox
 * @property {Object<string, ParamSpec>} params   anahtar deseni ^[a-z][A-Za-z0-9_.]*$
 * @property {Object<string, {label: string, min: number, max: number}>} [outputs]   yalnız signal
 * @property {('body'|'camera'|'audio'|'hand'|'pose')[]} [needs]   F7/F8
 * @property {(ctx: OperatorContext) => (OperatorInstance | Promise<OperatorInstance>)} create
 */

/**
 * Düğüme bağlı varlık yükleyicileri (`ctx.assets`). Reddedilen söz `AssetError { code, message }` taşır
 * (`missing` | `decode` | `too-large` | `unsupported`). Her başarılı ya da başarısız istek `release` ile bırakılır;
 * çözülmeden bırakılan isteğin sonucu gelince kendiliğinden bırakılır.
 * @typedef {object} OperatorAssets
 * @property {(id: string) => Promise<{ texture: object, width: number, height: number }>} texture
 *   paylaşımlı, başvuru sayımlı, SRGB
 * @property {(id: string) => Promise<{ texture: object, video: HTMLVideoElement, width: number, height: number }>} video
 *   düğüm başına `<video>` (sessiz, döngü), oynatma başlatılmış
 * @property {(id: string) => Promise<{ scene: object, animations: object[] }>} gltf
 *   ayrıştırma paylaşımlı; klonun materyalleri düğüme özel, opaklığı `ctx.opacity` ile çarpılmış
 * @property {(id: string) => void} release
 * @property {(id: string, err: unknown) => void} fail
 *   yüklenen varlık operatörde kullanılamadıysa (ör. model yerleştirme hatası): durum `error`/`decode`, istek bırakılır
 * @property {(size: { width: number, height: number }) => object} placeholder
 *   eksik/hatalı varlık yer tutucusu (çerçeve + çapraz, opaklık × `ctx.opacity`)
 * @property {(id: string) => Promise<object>} font   MSDF atlası (F6a)
 */

/**
 * Platformun operatöre verdiği bağlam. Dünya koordinatları PROJEKTÖR uzayında: dikeyde [-1, 1] (y yukarı),
 * yatayda [-outAspect, outAspect].
 * @typedef {object} OperatorContext
 * @property {import('three/webgpu').WebGPURenderer} renderer
 *   yalnız kaynak/compute için; clearColor, çıktı hedefleri ve setRenderTarget yasak (ADR-0018 §4)
 * @property {import('three/webgpu').Node} opacity
 *   TSL uniform: düğümün opacity x enabled değeri. Her materyalin opaklığı bununla çarpılır
 *   (`material.opacityNode = ctx.opacity`)
 * @property {{ outAspect: () => number }} space
 * @property {OperatorAssets} [assets]   yerel varlık yükleyicileri (F6; ADR-0020 §9)
 * @property {{ world: import('three/webgpu').Node, dim: import('three/webgpu').Node, soft: import('three/webgpu').Node }} [face]
 *   yüz elipsi uniform'ları: spawn yasağı / ek yumuşak kısma için, zorunlu değil (asıl koruma platformda)
 * @property {object} [body]     needs 'body' ise (F8)
 */

/**
 * create dönüşü. `object` ve `signal` türüne göre alanlar.
 * @typedef {object} OperatorInstance
 * @property {import('three/webgpu').Object3D[]} [objects]   object: program sahnesine eklenir
 * @property {import('three/webgpu').Node} [light]           object + needs body (F8)
 * @property {(frame: Frame) => void} [update]               her kare; enabled:false iken çağrılmaz
 * @property {(params: Readonly<Record<string, any>>, changed?: string[] | Set<string>) => void} setParams
 *   params: donmuş düz nesne, çözülmüş değerler. İlk çağrı create'ten hemen sonra, changed verilmez ya da tüm
 *   anahtarlarla. Sonraki çağrılarda changed = değişen anahtarlar; yalnız onları uygula.
 * @property {() => Object<string, number>} [read]   signal: { [output]: number } döner
 * @property {() => void} [trigger]
 * @property {() => void} [reset]
 * @property {() => ({label: string, value: string}[])} [stats]
 * @property {() => void} dispose           geometri/materyal/texture'ın tümünü bırakır
 */

/**
 * @typedef {object} Frame
 * @property {number} dt        saniye
 * @property {number} now       saniye
 * @property {number} outAspect
 */

export {};

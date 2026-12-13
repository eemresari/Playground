// types.js: operatör sözleşmesi (yalnızca JSDoc; çalışma zamanında kod yok). Karar: ADR-0018. Rehber: README.md.

/**
 * Parametre belirtimi. Tek kaynak: şema, varsayılan, Inspector ve bağlanabilirlik bundan okunur.
 * Sayılar operatörün config.js'inden gelir.
 * @typedef {NumberParam | BoolParam | ColorParam | EnumParam | TextParam | AssetParam | NodeParam} ParamSpec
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
 * Düğüm başvurusu (F9b-4). Değer '' ("Kamera bedeni") ya da başka bir düğümün kimliği. `default` YAZILMAZ (her zaman ''),
 * bağlanamaz. Kural 10: değer var olan, `accept`'e uyan (`maskSource` = hedef manifesti `maskSource` taşır), kendisi
 * olmayan düğüm olmalı; hedef silinirse başvuru kendiliğinden '' olur.
 * @typedef {object} NodeParam
 * @property {'node'} type
 * @property {'maskSource'} accept
 * @property {string} label @property {'temel'|'gelismis'} [group]
 */

/**
 * Beden maskesi kaynağı beyanı (F9b-4): nesne, başka düğümlerin `node` (`accept:'maskSource'`) parametresinde seçilebilir.
 * `asset` = aynı manifestteki `accept:'image'` varlık parametresinin anahtarı; `edit` (`pos`, `size.h`) şarttır.
 * @typedef {object} MaskSource
 * @property {string} asset
 */

/**
 * Operatör tanımı (operators/<id>/index.js default export).
 * `opacity` platformun `object` parametresidir (core config `objectParams`), `mix` platformun `fx` parametresidir
 * (core config `fxParams`, ADR-0030); operatör aynı adları tanımlayamaz (`fx` için `opacity` de yok).
 * @typedef {object} OperatorManifest
 * @property {string} id            klasör adıyla aynı; düğümün `type`'ı; sonradan değişmez
 * @property {'object'|'signal'|'operator'|'fx'} kind   `operator` ayrılmış (Node görünümü, örneği yok); `fx` = çıktı efekti (ADR-0030)
 * @property {string} name          kütüphane kartı adı (Türkçe)
 * @property {string} description   bir cümle
 * @property {string[]} [tags]
 * @property {number} [order]       küçük önce
 * @property {string} [thumbnail]   satır içi SVG (?raw), 200x96 viewBox
 * @property {Object<string, ParamSpec>} params   anahtar deseni ^[a-z][A-Za-z0-9_.]*$
 * @property {Object<string, {label: string, min: number, max: number}>} [outputs]   yalnız signal
 * @property {('body'|'camera'|'audio'|'hand'|'pose'|'lyrics')[]} [needs]   F7/F8
 * @property {FxDeclaration} [fx]   yalnız `kind: 'fx'` (zorunlu): siyah sınıfı ve geri besleme; `fx` için `needs`, `edit`, `maskSource` yasak (ADR-0030)
 * @property {boolean} [single]   sahnede en çok bir örnek (ADR-0037 §1): ikinci `node.add` ve dosyadaki ikinci örnek reddedilir/ayıklanır (ör. `palet`)
 * @property {boolean} [bodyLight]   nesne beden ışığı verir (`instance.light`; tek gövde quad'ında toplanır, ADR-0021): fx hedefi OLAMAZ (ADR-0042 §6; `fromLegacyEffect` işaretler)
 * @property {MaskSource} [maskSource]   bu nesne beden maskesi kaynağı olabilir (F9b-4; `edit` şart)
 * @property {OperatorEdit} [edit]   Düzenle görünümünde sürükle/boyutlandır beyanı (ADR-0029); yoksa nesne yalnız Inspector'dan düzenlenir
 * @property {(ctx: OperatorContext) => (OperatorInstance | Promise<OperatorInstance>)} create   `fx` için bağlam `{ assets }`
 *   (renderer, opacity, face, inputs, body yok); dönüş `FxInstance`
 */

/**
 * `fx` manifest beyanı (ADR-0030 §1, §4, §5). `black`: siyah girdide çıktının nasıl korunacağı: `zero` = piksel başı siyah → siyah
 * (platform dokunmaz, test kanıtlar), `halo` = ışık yayar (eklenen ışıktan `config.fx.blackFloor` çıkarılır), `lifts` = siyahı
 * kaldırabilir (girdi parlaklığı ≈ 0 iken `config.fx.blackEps` ile 0'a doğru karıştırılır). `feedback`: true ise platform fx başına
 * bir önceki-kare hedefi verir (`env.previous`). `gate`: `bool` parametre anahtarı; parametre `false` iken halka zincire girmez ve
 * `maxActive` sınırına sayılmaz (F15c3; ör. palet `eslestir`).
 * @typedef {object} FxDeclaration
 * @property {'zero'|'halo'|'lifts'} black
 * @property {boolean} [feedback]
 * @property {string} [gate]
 */

/**
 * `fx` örneğinin `build` ortamı (ADR-0030 §1). Renderer, çıktı hedefleri, yüz uniform'ları ve safety YOKTUR.
 * @typedef {object} FxEnv
 * @property {import('three/webgpu').Node} time      saniye (TSL düğümü)
 * @property {import('three/webgpu').Node} aspect    çıktı en/boy (TSL düğümü)
 * @property {import('three/webgpu').Node} size      çıktı piksel boyutu, vec2 (TSL düğümü)
 * @property {import('three/webgpu').Node} [previous] yalnız `feedback: true`: önceki karenin (koruma sonrası) doku düğümü
 */

/**
 * `kind: 'fx'` örneği (`create` dönüşü; ADR-0030 §1). Sıra: `build` zincir kurulurken (kimlik/tür/enabled/sıra değişince), `setParams` parametre
 * değişince (yalnız uniform; derleme yok), `update` her kare (isteğe bağlı), `dispose` düğüm silinince ya da zincirden çıkınca.
 * `build`/`update` atarsa platform o halkayı atlar ve bir kez `console.warn` verir.
 * @typedef {object} FxInstance
 * @property {(input: import('three/webgpu').Node, env: FxEnv) => import('three/webgpu').Node} build
 *   `input`: önceki halkanın çıktısı (TSL doku düğümü, vec4); dönüş efekt çıktısı (vec4). Platform siyah sınıfı korumasını ve `mix`'i uygular
 * @property {(params: Readonly<Record<string, any>>, changed?: string[] | Set<string>) => void} setParams
 *   `mix` dahil çözülmüş değerler; ilk çağrı `create`'ten hemen sonra; sonra yalnız değişenler
 * @property {(frame: Frame) => void} [update]
 * @property {() => void} dispose
 */

/**
 * Düzenle görünümü beyanı (ADR-0029 §4). Tüm anahtarlar manifestte var olan `number` parametrelerdir.
 * `pos`: dünya konumu (x, y); `rotation`: derece parametresi ya da null (döndürülmez);
 * `size`: boyutlandırma anahtarları: `{ w?, h? }` (en/boy), `{ s }` (tek ölçek/boyut; w/h ile karışmaz).
 * @typedef {object} OperatorEdit
 * @property {[string, string]} pos
 * @property {string | null} rotation
 * @property {{ w?: string, h?: string } | { s: string }} size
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
 * @property {OperatorInputs} [inputs]   `needs` ile istenen girdi sağlayıcıları (yalnız istenenler; ADR-0019 §2, ADR-0021 §4)
 * @property {BodyContext} [body]        yalnız `needs: ['body']` (ADR-0021 §3); donmuş, okuma amaçlı
 * @property {BuiltinAssets} [builtin]   yalnız `needs: ['body']`: uygulama içi doku/model (public/textures, public/models)
 */

/**
 * `ctx.inputs` (yalnız manifest `needs`'inde olanlar). Kaynak kendiliğinden açılmaz; veri yok/izin yok/el görünmüyor →
 * `frame()` null (bağlı parametreler taban değerde, ADR-0019 §1). Koordinatlar kamera uzayı [0,1] (u sağa, v aşağı), 1€ filtreli,
 * kare başına bir kez hesaplanır, donmuş.
 * @typedef {object} OperatorInputs
 * @property {{ status: string, source: string, frame: () => (null | object),
 *   raw: () => (null | { wave: Float32Array, spectrum: Uint8Array, sampleRate: number }) }} [audio]
 *   ses sağlayıcısı (ADR-0019 §2). `raw()` (ADR-0028): null (running değil) | dalga formu (-1..1, fftSize) + spektrum
 *   (bayt 0..255, fftSize/2 kutu) + sampleRate; sağlayıcının tamponlarıdır: salt okunur, her karede çağır, referans saklama
 * @property {{ status: string, size: { width: number, height: number } | null }} [camera]
 *   yalnız durum ve boyut; video öğesi operatöre verilmez
 * @property {{ frame: () => (null | { hands: { handedness: string, score: number, landmarks: { x: number, y: number, z: number }[] }[] }) }} [hand]
 *   hands[].landmarks: 21 nokta
 * @property {{ frame: () => (null | { score: number, landmarks: { x: number, y: number, z: number, visibility: number }[] }) }} [pose]
 *   landmarks: 33 nokta
 */

/**
 * `ctx.body` (ADR-0021 §3). Dünya = projektör uzayı; maske uzayı = kamera karesi (u sağa, v aşağı, satır 0 üstte).
 * Gövde quad'ına ışık yazmak için create dönüşündeki `light` kullanılır; yüz kısması platformdadır (operatör uygulamaz).
 * @typedef {object} BodyContext
 * @property {import('three/webgpu').Node} maskUV      projektör pikselinin maske uv'si (H ile; kamera kapsamı dışında `inside` 0)
 * @property {import('three/webgpu').Node} maskTex     paylaşılan texture düğümü: `.sample(uv).r`
 * @property {import('three/webgpu').Node} distTex     iç kenar uzaklığı (0 kenar, 1 en iç); `.sample(uv).r`
 * @property {import('three/webgpu').Node} mask        eşiklenmiş gövde 0..1 (smoothstep(maskLo, maskHi, maskTex))
 * @property {import('three/webgpu').Node} maskLo      uniform (config.mask.lo)
 * @property {import('three/webgpu').Node} maskHi      uniform (config.mask.hi)
 * @property {import('three/webgpu').Node} camAspect   uniform: kamera en/boy (TSL düğümü)
 * @property {import('three/webgpu').Node} time        saniye (TSL `time`)
 * @property {{ width: number, height: number, cpu: Float32Array, version: number, bbox: { empty: boolean, x0: number, y0: number, x1: number, y1: number }, hasMask: boolean }} store
 *   CPU maske (EMA uygulanmış 0..1); `bbox` kişi sınır kutusu
 * @property {{ width: number, height: number, dist: Float32Array, scale: number, sample: (u: number, v: number) => number, outward: (u: number, v: number, aspect: number, out: {x: number, y: number}) => {x: number, y: number} }} dist
 *   CPU kenar alanı (GPU ile aynı bilinear)
 * @property {{ texture: import('three/webgpu').Texture, cpu: { data: Float32Array, width: number, height: number } } | null} perlin
 *   perlin dokusu ve R kanalı CPU kopyası (köprü create'ten önce yükler; yüklenemediyse null)
 * @property {(u: number, v: number, out: {x: number, y: number}) => boolean} maskToWorld   maske uv → dünya; false: projektörün arkasında
 * @property {(u: number, v: number, n: {x: number, y: number}, aspect: number, base: {x: number, y: number}, out: {x: number, y: number}) => {x: number, y: number}} maskDirToWorld
 * @property {(u: number, v: number, n: {x: number, y: number}, aspect: number, outsetPx: number, maxPx: number, out: {u: number, v: number}) => boolean} snapToEdge
 * @property {(u: number, v: number, margin?: number) => boolean} faceContains   yüz elipsinde mi (spawn yasağı; varsayılan pay config safety.vision.spawnMargin)
 * @property {() => number} maskThreshold   gövde eşiği (CPU, maske değeri)
 * @property {() => number} camAspectValue  kamera en/boy (sayı; `camAspect` düğümünün değeri)
 * @property {() => number} outAspect       çıktı en/boy (sayı)
 */

/**
 * `ctx.builtin`: uygulama içi varlık (kullanıcı varlıklarından ayrı; `ctx.assets` değil). Ad yalnız dosya adıdır
 * (`petal.glb`, `dustParticle.png`; yol/URL yok). Her çağrı YENİ nesne döndürür; sahibi (operatör) `dispose` eder.
 * @typedef {object} BuiltinAssets
 * @property {(name: string, opts?: { repeat?: boolean }) => Promise<import('three/webgpu').Texture>} texture
 *   public/textures/<ad>; veri dokusu (renk uzayı yok, lineer, mipmap yok; repeat: tekrarlı sarma)
 * @property {(name: string) => Promise<{ scene: import('three/webgpu').Object3D, animations: object[] }>} gltf   public/models/<ad>
 */

/**
 * create dönüşü. `object` ve `signal` türüne göre alanlar.
 * @typedef {object} OperatorInstance
 * @property {import('three/webgpu').Object3D[]} [objects]   object: program sahnesine eklenir
 * @property {import('three/webgpu').Node} [light]           object + needs body: gövde quad'ına toplamsal rgb ışık (vec3, projektör
 *   uzayı); platform `light × ctx.opacity` toplar. Eklenince/silinince/enabled değişince quad yeniden derlenir
 * @property {(frame: Frame) => void} [update]               her kare; enabled:false iken çağrılmaz
 * @property {(params: Readonly<Record<string, any>>, changed?: string[] | Set<string>) => void} setParams
 *   params: donmuş düz nesne, çözülmüş değerler. İlk çağrı create'ten hemen sonra, changed verilmez ya da tüm
 *   anahtarlarla. Sonraki çağrılarda changed = değişen anahtarlar; yalnız onları uygula.
 * @property {() => Object<string, number>} [read]   signal: { [output]: number } döner
 * @property {() => void} [trigger]
 * @property {() => void} [reset]
 * @property {() => string} [phase]   evre adı (beden efektleri; köprü `phase(id)`)
 * @property {() => ({label: string, value: string}[])} [stats]
 * @property {() => ({ w: number, h: number, ox?: number, oy?: number })} [bounds]   isteğe bağlı (ADR-0029): dünya biriminde sınır kutusu, döndürmeden önce,
 *   (x, y) merkezli (isteğe bağlı `ox`/`oy`: merkezin (x,y)'ye göre yerel ofseti, döndürmeden önce, varsayılan 0; ör. sol/sağ hizalı metin); yoksa platform `edit.size` anahtarlarından türetir. Sonlu pozitif; `dispose` sonrası da fırlatmaz
 * @property {() => void} dispose           geometri/materyal/texture'ın tümünü bırakır
 */

/**
 * @typedef {object} Frame
 * @property {number} dt        saniye
 * @property {number} now       saniye
 * @property {number} outAspect
 */

export {};

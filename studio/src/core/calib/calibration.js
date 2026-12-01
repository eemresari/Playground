// calibration.js: kamera ↔ projektör kalibrasyon durumu (ADR-0023). Saf: three/DOM/platform yok (saklama `main.js`'te enjekte edilen
// `settings` ile, setup.js biçimiyle). legacy/app/src/calib/calibration.js'ten uyarlandı.
// Uzaylar (ikisi de [0,1], u sağa, v aşağı):
//   proj: projektör çıktısı · cam: kamera karesi = maske uzayı (aynasız ham görüntü)
// H: proj → cam (shader her projektör pikseli için maskeyi buradan okur). Hinv: cam → proj (spawn).
// İnce ayar (nudge): kalibrasyon duvar düzleminde yapılır; kişi duvarın önünde durduğu için (paralaks) kalan kaymayı projektör
// uzayında kaydırma + ölçekle düzeltir. Etkin dönüşüm: Heff = H · N, kullanılan budur.
//
// Legacy'den farklar: localStorage/indirme/yükleme yok (kayıt setup.js + platform/settings); `screenSize` enjekte edilir (window yok);
// `fromJSON` atomik (hata durumu bozmaz) ve ADR-0023 §3'e göre noktaları doğrular (sonlu, [0,1], ≥ minPairs, tekil değil);
// `toJSON` H taşımaz (dosyadaki H zaten yok sayılırdı) ve tarihi dışarıdan alır; `nudgeBy` (ok tuşu adımı) buraya taşındı.

import { config as defaultConfig } from '../../config.js';
import { IDENTITY, invert, multiply, solveHomography, residuals } from './homography.js';

export const CALIBRATION_VERSION = 1;
const copyPts = (pts) => pts.map((p) => [p[0], p[1]]);

export class Calibration {
  /** Eşleşen noktalar (manuel: 4, otomatik: ızgara). */
  proj;
  cam;
  H = [...IDENTITY];
  Hinv = [...IDENTITY];
  valid = false;
  /** Ortalama yeniden izdüşüm hatası, kamera pikseli (otomatikte anlamlı; 4 noktada ~0). */
  errorPx = 0;
  /** Kalibrasyonun yapıldığı projektör ve kamera boyutu (uyumsuzluk uyarısı için). */
  screen = { w: 0, h: 0 };
  camSize = { w: 0, h: 0 };
  method = 'yok';
  /** Dosyadan yüklenen kalibrasyonun tarihi (ISO metin); yoksa ''. */
  date = '';
  /** Her değişimde (çözüm, ince ayar, sıfırlama, yükleme) artar. */
  version = 0;
  /** İnce ayar: x/y projektör uv'si (+ sağa/aşağı), scale merkezden büyütme. */
  nudge = { x: 0, y: 0, scale: 1 };
  /** Etkin dönüşümler (nudge dahil). */
  Heff = [...IDENTITY];
  HinvEff = [...IDENTITY];

  #cfg;
  #screenSize;

  /**
   * @param {{ config?: object, screenSize?: () => {w:number,h:number} }} [opts]
   *   config: `config.calibration`; screenSize: projektör çıktısının CSS piksel boyutu (motor bağlar; yoksa 0×0).
   */
  constructor({ config = defaultConfig.calibration, screenSize = () => ({ w: 0, h: 0 }) } = {}) {
    this.#cfg = config;
    this.#screenSize = screenSize;
    this.proj = copyPts(config.defaultPoints);
    this.cam = copyPts(config.defaultPoints);
    this.updateEffective();
  }

  /** Projektör boyutu kaynağını değiştir (projektör penceresi açılıp kapanınca). */
  setScreenSize(fn) {
    this.#screenSize = fn;
  }

  /** N: çıktı pikseli p → kalibre projektör uv'si p' = c + (p - o - c)/s (içerik o kadar kayar, s kadar büyür). */
  updateEffective() {
    const { x, y, scale } = this.nudge;
    const s = scale > 1e-3 ? scale : 1;
    const c = 0.5;
    const N = [1 / s, 0, c - (x + c) / s, 0, 1 / s, c - (y + c) / s, 0, 0, 1];
    const He = multiply(this.H, N);
    const Hi = invert(He);
    if (!Hi) return;
    this.Heff = He;
    this.HinvEff = Hi;
  }

  /** Nokta çiftlerini yerleştirir (çözmeden). */
  setPoints(proj, cam) {
    this.proj = copyPts(proj);
    this.cam = copyPts(cam);
  }

  /**
   * Noktalardan H'yi hesaplar. Başarısızsa (dejenere) önceki H korunur, false döner.
   * @param {{w:number,h:number}} camSize kamera piksel boyutu (hata raporu için)
   */
  solve(camSize, method = this.method) {
    const H = solveHomography(this.proj, this.cam, this.#cfg.singularRelDet);
    const Hinv = H && invert(H);
    if (!H || !Hinv) return false;
    this.H = H;
    this.Hinv = Hinv;
    this.valid = true;
    this.method = method;
    this.screen = { ...this.#screenSize() };
    this.camSize = { w: camSize.w, h: camSize.h };
    const r = residuals(H, this.proj, this.cam);
    const s = Math.max(camSize.w, camSize.h) || 1;
    this.errorPx = r.length ? (r.reduce((a, b) => a + b, 0) / r.length) * s : 0;
    this.updateEffective();
    this.version++;
    return true;
  }

  /**
   * İnce ayar adımı (ok tuşları, +/−; legacy `engine.nudge`): dx/dy/ds ∈ {-1, 0, 1}, big: Shift (× bigStep).
   * Ölçek `scaleMin` altına inmez.
   */
  nudgeBy(dx, dy, ds, big = false) {
    const N = this.#cfg.nudge;
    const k = big ? N.bigStep : 1;
    this.nudge.x += dx * N.step * k;
    this.nudge.y += dy * N.step * k;
    this.nudge.scale = Math.max(N.scaleMin, this.nudge.scale + ds * N.scaleStep * k);
    this.updateEffective();
    this.version++;
  }

  /** İnce ayarı doğrudan yazar (kısmi; sonlu olmayan alan yok sayılır, ölçek `scaleMin` altına inmez). */
  setNudge(n) {
    if (Number.isFinite(n.x)) this.nudge.x = n.x;
    if (Number.isFinite(n.y)) this.nudge.y = n.y;
    if (Number.isFinite(n.scale)) this.nudge.scale = Math.max(this.#cfg.nudge.scaleMin, n.scale);
    this.updateEffective();
    this.version++;
  }

  reset() {
    this.proj = copyPts(this.#cfg.defaultPoints);
    this.cam = copyPts(this.#cfg.defaultPoints);
    this.H = [...IDENTITY];
    this.Hinv = [...IDENTITY];
    this.valid = false;
    this.errorPx = 0;
    this.method = 'yok';
    this.date = '';
    Object.assign(this.nudge, { x: 0, y: 0, scale: 1 }); // yerinde: panel bu nesneye bağlı
    this.updateEffective();
    this.version++;
  }

  /** Projektör çıktısının boyutu kalibrasyondakinden farklı mı (ör. tam ekran değil)? */
  get screenMismatch() {
    const s = this.#screenSize();
    return this.valid && (this.screen.w !== s.w || this.screen.h !== s.h);
  }

  /** setup.js `calibration` bölümü biçimi (ADR-0023 §1). H taşınmaz: yüklemede noktalardan yeniden hesaplanır. */
  toJSON(date = new Date().toISOString()) {
    return {
      version: CALIBRATION_VERSION,
      proj: copyPts(this.proj),
      cam: copyPts(this.cam),
      nudge: { ...this.nudge },
      errorPx: this.errorPx,
      screen: { ...this.screen },
      camSize: { ...this.camSize },
      method: this.method,
      date,
    };
  }

  /**
   * JSON'dan yükler; noktalardan H yeniden hesaplanır (dosyadaki H'ye güvenilmez). Geçersizse hata fırlatır ve durum DEĞİŞMEZ.
   * Doğrulama: noktalar sonlu ve [0,1] içinde, eşit sayıda, ≥ `minPairs`, çözüm tekil değil.
   */
  fromJSON(o) {
    const min = this.#cfg.minPairs;
    if (!o || !Array.isArray(o.proj) || !Array.isArray(o.cam) || o.proj.length < min || o.proj.length !== o.cam.length) {
      throw new Error('Geçersiz kalibrasyon dosyası');
    }
    const parse = (pts) =>
      pts.map((p) => {
        const x = Array.isArray(p) && typeof p[0] === 'number' ? p[0] : NaN;
        const y = Array.isArray(p) && typeof p[1] === 'number' ? p[1] : NaN;
        if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) throw new Error('Kalibrasyon noktası [0,1] dışında ya da sonlu değil');
        return [x, y];
      });
    const proj = parse(o.proj), cam = parse(o.cam);
    const H = solveHomography(proj, cam, this.#cfg.singularRelDet);
    const Hinv = H && invert(H);
    if (!H || !Hinv) throw new Error('Kalibrasyon noktaları dejenere');
    const size = (s) => (s && Number.isFinite(s.w) && Number.isFinite(s.h) ? { w: s.w, h: s.h } : null);
    const n = o.nudge ?? {};
    this.proj = proj;
    this.cam = cam;
    this.H = H;
    this.Hinv = Hinv;
    this.valid = true;
    this.errorPx = Number.isFinite(Number(o.errorPx)) ? Math.max(0, Number(o.errorPx)) : 0;
    this.screen = size(o.screen) ?? { ...this.#screenSize() };
    this.camSize = size(o.camSize) ?? { w: 0, h: 0 };
    this.method = typeof o.method === 'string' && o.method ? o.method : 'dosya';
    this.date = typeof o.date === 'string' ? o.date : '';
    Object.assign(this.nudge, {
      x: Number(n.x) || 0,
      y: Number(n.y) || 0,
      scale: Math.max(this.#cfg.nudge.scaleMin, Number(n.scale) || 1),
    });
    this.updateEffective();
    this.version++;
  }
}

/** @param {{ config?: object, screenSize?: () => {w:number,h:number} }} [opts] */
export function createCalibration(opts) {
  return new Calibration(opts);
}

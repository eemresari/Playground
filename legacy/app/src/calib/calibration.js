// calibration.js — kamera ↔ projektör kalibrasyon durumu.
// Uzaylar (ikisi de [0,1], u sağa, v aşağı):
//   proj: projektör çıktısı (tarayıcı penceresi / tam ekran)
//   cam : kamera karesi = maske uzayı (aynasız ham görüntü)
// H: proj → cam (shader her projektör pikseli için maskeyi buradan okur). Hinv: cam → proj (spawn).
// İnce ayar (nudge): kalibrasyon duvar düzleminde yapılır; kişi duvarın önünde durduğu için (paralaks) kalan
// kaymayı projektör uzayında kaydırma + ölçekle düzeltir. Etkin dönüşüm: Heff = H · N, kullanılan budur.

import { config } from '../config.js';
import { IDENTITY, invert, multiply, solveHomography, residuals } from './homography.js';

export class Calibration {
  /** Eşleşen noktalar (manuel: 4, otomatik: ızgara). */
  proj = config.calibration.defaultPoints.map((p) => [...p]);
  cam = config.calibration.defaultPoints.map((p) => [...p]);
  H = [...IDENTITY];
  Hinv = [...IDENTITY];
  valid = false;
  /** Ortalama yeniden izdüşüm hatası, kamera pikseli (otomatikte anlamlı; 4 noktada ~0). */
  errorPx = 0;
  /** Kalibrasyonun yapıldığı pencere ve kamera boyutu (uyumsuzluk uyarısı için). */
  screen = { w: 0, h: 0 };
  camSize = { w: 0, h: 0 };
  method = 'yok';
  /** Her değişimde artar. */
  version = 0;
  /** İnce ayar: x/y projektör uv'si (+ sağa/aşağı), scale merkezden büyütme. */
  nudge = { x: 0, y: 0, scale: 1 };
  /**
   * Projektör çıktısının CSS piksel boyutu. Motor bunu projektör penceresine bağlar (pencere yoksa sanal boyut);
   * kalibrasyon bu boyutta yapılır ve uyuşmazlık uyarısı buna göre verilir.
   * @type {() => {w:number,h:number}}
   */
  screenSize = () => ({ w: window.innerWidth, h: window.innerHeight });
  /** Etkin dönüşümler (nudge dahil). updateEffective() ile güncellenir. */
  Heff = [...IDENTITY];
  HinvEff = [...IDENTITY];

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

  constructor() {
    this.load();
    this.updateEffective();
  }

  /**
   * Noktalardan H'yi hesaplar. Başarısızsa (dejenere) önceki H korunur, false döner.
   * @param {{w:number,h:number}} camSize kamera piksel boyutu (hata raporu için)
   */
  solve(camSize, method = this.method) {
    const H = solveHomography(this.proj, this.cam);
    const Hinv = H && invert(H);
    if (!H || !Hinv) return false;
    this.H = H;
    this.Hinv = Hinv;
    this.valid = true;
    this.method = method;
    this.screen = this.screenSize();
    this.camSize = { w: camSize.w, h: camSize.h };
    const r = residuals(H, this.proj, this.cam);
    const s = Math.max(camSize.w, camSize.h) || 1;
    this.errorPx = r.length ? (r.reduce((a, b) => a + b, 0) / r.length) * s : 0;
    this.updateEffective();
    this.version++;
    this.save();
    return true;
  }

  reset() {
    this.proj = config.calibration.defaultPoints.map((p) => [...p]);
    this.cam = config.calibration.defaultPoints.map((p) => [...p]);
    this.H = [...IDENTITY];
    this.Hinv = [...IDENTITY];
    this.valid = false;
    this.errorPx = 0;
    this.method = 'yok';
    Object.assign(this.nudge, { x: 0, y: 0, scale: 1 }); // yerinde: panel bu nesneye bağlı
    this.updateEffective();
    this.version++;
    try {
      localStorage.removeItem(config.calibration.storageKey);
    } catch {
      /* yok say */
    }
  }

  /** Projektör çıktısının boyutu kalibrasyondakinden farklı mı (ör. tam ekran değil)? */
  get screenMismatch() {
    const s = this.screenSize();
    return this.valid && (this.screen.w !== s.w || this.screen.h !== s.h);
  }

  toJSON() {
    return {
      version: 1,
      proj: this.proj,
      cam: this.cam,
      H: this.H,
      errorPx: this.errorPx,
      screen: this.screen,
      camSize: this.camSize,
      method: this.method,
      nudge: this.nudge,
      date: new Date().toISOString(),
    };
  }

  /** JSON'dan yükler; noktalardan H yeniden hesaplanır (dosyadaki H'ye güvenilmez). */
  fromJSON(o) {
    if (!o || !Array.isArray(o.proj) || !Array.isArray(o.cam) || o.proj.length < 4) {
      throw new Error('Geçersiz kalibrasyon dosyası');
    }
    this.proj = o.proj.map((p) => [Number(p[0]), Number(p[1])]);
    this.cam = o.cam.map((p) => [Number(p[0]), Number(p[1])]);
    const H = solveHomography(this.proj, this.cam);
    const Hinv = H && invert(H);
    if (!H || !Hinv) throw new Error('Kalibrasyon noktaları dejenere');
    this.H = H;
    this.Hinv = Hinv;
    this.valid = true;
    this.errorPx = Number(o.errorPx) || 0;
    this.screen = o.screen ?? this.screenSize();
    this.camSize = o.camSize ?? { w: 0, h: 0 };
    this.method = o.method ?? 'dosya';
    const n = o.nudge ?? {};
    Object.assign(this.nudge, { x: Number(n.x) || 0, y: Number(n.y) || 0, scale: Number(n.scale) || 1 });
    this.updateEffective();
    this.version++;
  }

  save() {
    try {
      localStorage.setItem(config.calibration.storageKey, JSON.stringify(this.toJSON()));
    } catch {
      /* yok say */
    }
  }

  load() {
    try {
      const s = localStorage.getItem(config.calibration.storageKey);
      if (s) this.fromJSON(JSON.parse(s));
    } catch (e) {
      console.warn('[calib] kayıtlı kalibrasyon okunamadı:', e);
    }
  }

  download() {
    const blob = new Blob([JSON.stringify(this.toJSON(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'calibration.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /** Dosya seçtirir ve yükler. */
  upload() {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.onchange = async () => {
        try {
          const f = input.files?.[0];
          if (!f) return resolve(false);
          this.fromJSON(JSON.parse(await f.text()));
          this.save();
          resolve(true);
        } catch (e) {
          reject(e);
        }
      };
      input.click();
    });
  }
}

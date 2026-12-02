// service.js: kalibrasyon hizmeti (ADR-0023). `Calibration` durumunu, kurulum kaydını (setup.js; kullanıcı ayarı `studyo.kurulum`),
// otomatik kalibrasyon çalıştırıcısını (runner.js) ve gecikme ölçümünü (latency.js) tek yüzde toplar; main.js bunu
// `window.studio.calibration` arkasına bağlar. Saf: three/DOM/platform yok; ayar deposu, kamera, desen, probe fabrikası ve
// çalıştırıcılar ENJEKTE edilir (Node'da sahtelerle sınanır).
//
// Kayıt kuralları (ADR-0023 §1-3): kalibrasyon ve gecikme proje dosyasına girmez; yalnız `settings` anahtarına (kurulumun kamera ve
// segmentasyon bölümleri korunur). Otomatik kalibrasyon ve gecikme ölçümü BAŞARILI olunca kendiliğinden kaydedilir (kalite
// kapısı runner/solver'da: hata > maxErrorPx ise kalibrasyona dokunulmaz, kayıt yok). Elle (setPoints, nudge) değişiklik
// `save()` ile kaydedilir. Kalibrasyon yoksa birim matris (Calibration varsayılanı) ve `status.state: 'none'`.
// Sonuçlar hiçbir zaman fırlatmaz: `{ ok: true, ... }` ya da `{ ok: false, code, message }`.

import { config as defaultConfig } from '../../config.js';
import { exportSetupText, importSetupText, makeSetup, readSetup } from './setup.js';
import { createCamProbe } from './probe.js';
import { createRunGuard, runAutoCalibration } from './runner.js';
import { measureLatency } from './latency.js';

const noop = () => {};

/**
 * @param {object} o
 * @param {object} o.calibration  `Calibration` (calibration.js); body.js ve faceSource.js aynı nesneyi okur (Heff/HinvEff)
 * @param {object} [o.config]  tam config (`calibration`, `latency`, `setup`, `inputs.camera`)
 * @param {{ get(key: string): any, set(key: string, value: any): boolean } | null} [o.settings]
 * @param {(level: 'info'|'warn'|'error', message: string) => void} [o.notify]
 * @param {{ status: string, video: any, size?: { w: number, h: number } }} o.camera  createCameraInput (yalnız okunur)
 * @param {{ black: Function, dot: Function, fill: Function, off: Function }} o.pattern  render/pattern.js denetimi (`r.pattern`)
 * @param {(video: any, width: number) => object} [o.makeProbe]  varsayılan createCamProbe
 * @param {typeof runAutoCalibration} [o.runAuto]
 * @param {typeof measureLatency} [o.measure]
 * @param {ReturnType<typeof createRunGuard>} [o.guard]
 * @param {{ get(): boolean } | null} [o.blackout]  karartma durumu (render `r.blackout`); açıkken runAuto/measureLatency reddedilir
 * @param {() => string} [o.nowIso]  kayıt tarihi (varsayılan şimdiki zaman)
 */
/** Karartma açıkken ölçüm başlatılmaz (K68; UI korumasıyla aynı ileti): desen gösteren ölçüm karartmayı delmesin. */
export const BLACKOUT_MSG = 'Karartma açık: otomatik kalibrasyon başlatılamaz. Önce karartmayı kaldırın (B).';

export function createCalibrationService({
  calibration,
  config = defaultConfig,
  settings = null,
  notify = noop,
  camera,
  pattern,
  makeProbe = (video, width) => createCamProbe({ video, width }),
  runAuto = runAutoCalibration,
  measure = measureLatency,
  guard = createRunGuard(),
  blackout = null,
  nowIso = () => new Date().toISOString(),
}) {
  const key = config.setup.settingsKey;
  const listeners = new Set();
  let latencyMs = null;
  let progress = null;
  let last = null; // son çalıştırma sonucu özeti { kind, ok, code?, message? }
  let warnedSetup = false;
  let dotShown = false; // showDot ile açılan desen (clearDot yalnız bunu kapatır)
  // Ölçüm sürerken karartma açılırsa kamera siyah projektörü görür, sonuç boşa gider: süren çalıştırma iptal edilir.
  blackout?.subscribe?.((on) => {
    if (on && guard.busy) guard.cancel();
  });

  const emit = () => {
    for (const fn of listeners) {
      try {
        fn();
      } catch {
        /* abone hatası hizmeti durdurmaz */
      }
    }
  };

  /** Ayar deposundan kurulum (bozuksa varsayılan + tek uyarı). */
  function readStored() {
    const { setup, warning } = readSetup(settings?.get(key) ?? null, config);
    if (warning && !warnedSetup) {
      warnedSetup = true;
      notify('warn', warning);
    }
    return setup;
  }

  /** Şimdiki durumun kurulum karşılığı (kamera/segmentasyon kayıttan, kalibrasyon ve gecikme bellekten). */
  function currentSetup() {
    return makeSetup(
      { ...readStored(), calibration: calibration.valid ? calibration.toJSON(nowIso()) : null, latencyMs },
      config,
    );
  }

  function persist() {
    if (!settings) return { ok: false, code: 'no-settings', message: 'ayar deposu yok; kalibrasyon kaydedilemedi' };
    try {
      if (settings.set(key, currentSetup()) === false) return { ok: false, code: 'write', message: 'kurulum ayarı yazılamadı' };
    } catch (err) {
      return { ok: false, code: 'write', message: String(err?.message ?? err) };
    }
    return { ok: true };
  }

  function status() {
    const n = calibration.nudge;
    return Object.freeze({
      state: calibration.valid ? 'ok' : 'none', // 'none': kalibrasyon yok, birim matris (ADR-0022 §4)
      valid: calibration.valid,
      method: calibration.method,
      errorPx: calibration.errorPx,
      date: calibration.date,
      version: calibration.version,
      nudge: Object.freeze({ x: n.x, y: n.y, scale: n.scale }),
      screenMismatch: calibration.screenMismatch,
      latencyMs,
      busy: guard.busy,
      progress,
      last,
    });
  }

  const cameraReady = () => camera?.status === 'running' && !!camera.video;
  const noCamera = () => ({ ok: false, code: 'no-camera', message: 'Kamera açık değil; önce kamerayı açın.' });

  /** Tek seferde bir çalıştırma (guard); durum değişimi abonelere bildirilir. */
  async function run(kind, fn) {
    if (blackout?.get?.()) return { ok: false, code: 'blackout', message: BLACKOUT_MSG };
    if (!cameraReady()) return noCamera();
    if (guard.busy) return { ok: false, code: 'busy', message: 'başka bir ölçüm sürüyor' };
    progress = null;
    const result = await guard.run(async (signal) => {
      emit(); // busy başladı
      return fn(signal);
    });
    progress = null;
    last = Object.freeze({ kind, ok: result.ok, ...(result.ok ? {} : { code: result.code, message: result.message }) });
    emit();
    return result;
  }

  return {
    /** Salt okunur anlık durum (yeni donmuş nesne). */
    get status() {
      return status();
    },

    get busy() {
      return guard.busy;
    },

    /** Durum değiştiğinde (çalıştırma başladı/bitti/ilerledi, yükleme, sıfırlama, ince ayar) çağrılır. */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /**
     * Ayar deposundan yükler: kalibrasyon (H noktalardan yeniden hesaplanır) ve gecikme. Kayıt yok/boşsa mevcut durum korunur.
     * @returns {{ ok: boolean, loaded: boolean, message?: string }}
     */
    load() {
      const setup = readStored();
      latencyMs = setup.latencyMs ?? null;
      if (!setup.calibration) {
        emit();
        return { ok: true, loaded: false };
      }
      try {
        calibration.fromJSON(setup.calibration);
      } catch (err) {
        const message = `Kayıtlı kalibrasyon yüklenemedi: ${err.message}`;
        notify('warn', message);
        emit();
        return { ok: false, loaded: false, message };
      }
      emit();
      return { ok: true, loaded: true };
    },

    /** Şimdiki kalibrasyonu ve gecikmeyi kaydeder (kurulumun diğer bölümleri korunur). */
    save() {
      return persist();
    },

    /** Kalibrasyonu ve gecikmeyi sıfırlar (birim matris, "Kalibrasyon yok") ve kaydı da günceller. */
    reset() {
      calibration.reset();
      latencyMs = null;
      last = null;
      const saved = persist();
      emit();
      return { ok: true, saved: saved.ok };
    },

    /**
     * Elle nokta çiftleri (manuel kalibrasyon): atomik doğrulama (calibration.fromJSON: sonlu, [0,1], ≥ minPairs, tekil değil),
     * hata durumda mevcut durum DEĞİŞMEZ. İnce ayar korunur. Kaydetmez (`save()`).
     * @param {number[][]} proj projektör uv noktaları
     * @param {number[][]} cam kamera uv noktaları
     * @param {{ w: number, h: number }} [camSize] kamera piksel boyutu (yoksa kameranın, o da yoksa config boyutu)
     */
    setPoints(proj, cam, camSize, { maxErrorPx } = {}) {
      const s = camSize ?? (camera?.size?.w > 0 ? camera.size : { w: config.inputs.camera.width, h: config.inputs.camera.height });
      const n = calibration.nudge;
      const prev = calibration.valid ? calibration.toJSON(calibration.date) : null; // reddedilirse yalnız bellekte geri dönülür, kayıt yok
      try {
        calibration.fromJSON({ proj, cam, nudge: { x: n.x, y: n.y, scale: n.scale }, camSize: s, method: 'manuel', date: nowIso() });
      } catch (err) {
        return { ok: false, code: 'invalid', message: err.message };
      }
      // fromJSON errorPx'i hesaplamaz (dosyadakini okur): ortalama yeniden izdüşüm hatası noktalardan çözülür.
      // Not: tam 4 nokta çiftinde homografi tam oturur, hata ~0; sınır >4 noktada anlam taşır.
      calibration.solve(s, 'manuel');
      const errorPx = calibration.errorPx;
      if (Number.isFinite(maxErrorPx) && !(errorPx <= maxErrorPx)) {
        if (prev) calibration.fromJSON(prev);
        else calibration.reset();
        emit();
        return { ok: false, code: 'rejected', errorPx, message: `hata ${errorPx} px > ${maxErrorPx} px` };
      }
      emit();
      return { ok: true, errorPx };
    },

    /**
     * İnce ayar adımı (ok tuşları/+−; Calibration.nudgeBy): dx/dy/ds ∈ {-1, 0, 1}, big: Shift. Kaydetmez (`save()`).
     * @returns {{ x: number, y: number, scale: number }} yeni ince ayar
     */
    nudge(dx = 0, dy = 0, ds = 0, big = false) {
      calibration.nudgeBy(Math.sign(dx) || 0, Math.sign(dy) || 0, Math.sign(ds) || 0, Boolean(big));
      emit();
      return { ...calibration.nudge };
    },

    /** Otomatik kalibrasyon (kamera açık olmalı). Başarıda kaydedilir; kalite kapısı runner/solver'dadır. */
    runAuto() {
      return run('auto', async (signal) => {
        const r = await runAuto({
          makeProbe: (w) => makeProbe(camera.video, w),
          pattern,
          calibration,
          config: config.calibration,
          signal,
          onProgress: (p) => {
            progress = p;
            emit();
          },
        });
        if (r.ok) {
          const saved = persist();
          if (!saved.ok) notify('warn', `Kalibrasyon uygulandı ama kaydedilemedi: ${saved.message}`);
          notify('info', `Kalibrasyon tamam: ${r.found}/${r.total} nokta, hata ${r.errorPx.toFixed(2)} px.`);
        } else if (r.code !== 'abort') {
          notify('warn', `Kalibrasyon başarısız: ${r.message}`);
        }
        return r;
      });
    },

    /** Gecikme ölçümü (kamera açık olmalı; projektör kameranın göreceği yerde). Başarıda medyan `latencyMs` olarak kaydedilir. */
    measureLatency() {
      return run('latency', async (signal) => {
        const r = await measure({
          makeProbe: (w) => makeProbe(camera.video, w),
          pattern,
          config: config.latency,
          signal,
          onProgress: (p) => {
            progress = p;
            emit();
          },
        });
        if (r.ok) {
          latencyMs = r.median;
          const saved = persist();
          if (!saved.ok) notify('warn', `Gecikme ölçüldü ama kaydedilemedi: ${saved.message}`);
          notify('info', `Gecikme: ${Math.round(r.median)} ms (${r.n} deneme).`);
        } else if (r.code !== 'abort') {
          notify('warn', `Gecikme ölçülemedi: ${r.message}`);
        }
        return r;
      });
    },

    /** Sürmekte olan çalıştırmayı iptal eder (Esc / İptal düğmesi). Yoksa etkisiz. */
    cancel() {
      guard.cancel();
    },

    /**
     * Projektörde tek nokta gösterir (manuel kalibrasyon yardımı; F8b2 T25a). Yalnız çalıştırma yokken (`!busy`); runner'ın desen yolu
     * (`pattern.black()` zemin + `pattern.dot`). (u, v) projektör uv'si, yarıçap piksel (varsayılan `calibration.auto.dotRadius`).
     * @returns {{ ok: true } | { ok: false, code: 'busy' | 'invalid', message: string }}
     */
    showDot(u, v, radiusPx = config.calibration.auto.dotRadius) {
      if (guard.busy) return { ok: false, code: 'busy', message: 'başka bir ölçüm sürüyor' };
      if (![u, v, radiusPx].every(Number.isFinite) || radiusPx <= 0) return { ok: false, code: 'invalid', message: 'nokta konumu ya da yarıçapı geçersiz' };
      pattern.black();
      pattern.dot(u, v, radiusPx);
      dotShown = true;
      return { ok: true };
    },

    /** `showDot` ile açılan deseni kapatır (program içeriği geri gelir). Çalıştırma sürerken ya da nokta yokken etkisiz (runner kendi desenini yönetir). */
    clearDot() {
      if (!dotShown || guard.busy) return;
      dotShown = false;
      pattern.off();
    },

    /** Servisi bırakır: gösterilen nokta kapanır. */
    dispose() {
      listeners.clear();
      this.clearDot();
    },

    /** Kurulumun dışa aktarma metni (JSON; kalibrasyon ve gecikme dahil). */
    exportText() {
      return exportSetupText(currentSetup(), config);
    },

    /**
     * Kurulum metnini içe aktarır (ADR-0023 §3): boyut, JSON ve şema doğrulaması; geçersizse hiçbir şey değişmez. Başarıda ayar
     * deposuna yazılır; kalibrasyon noktalardan yeniden hesaplanır (dosyadaki H yok sayılır), kalibrasyonsuz dosya mevcut
     * kalibrasyonu sıfırlar. Kamera aygıtı ve segmentasyon kayıtta değişir (sonraki kamera açılışında/F8b ekranlarında geçerli).
     * @param {string} text
     */
    importText(text) {
      const parsed = importSetupText(text, config);
      if (!parsed.ok) return { ok: false, code: parsed.errors[0]?.code ?? 'invalid', message: parsed.errors[0]?.message ?? 'geçersiz kurulum', errors: parsed.errors };
      const setup = parsed.value;
      if (setup.calibration) {
        try {
          calibration.fromJSON(setup.calibration);
        } catch (err) {
          return { ok: false, code: 'invalid', message: `Kalibrasyon bölümü geçersiz: ${err.message}` };
        }
      } else {
        calibration.reset();
      }
      latencyMs = setup.latencyMs ?? null;
      last = null;
      let saved = { ok: false };
      try {
        saved = { ok: settings ? settings.set(key, makeSetup(setup, config)) !== false : false };
      } catch {
        /* kayıt başarısız: durum bellekte uygulandı */
      }
      emit();
      return { ok: true, calibration: Boolean(setup.calibration), saved: saved.ok };
    },
  };
}

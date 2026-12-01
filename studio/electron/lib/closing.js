// closing.js — kontrol penceresinin kapanışı (saf; Electron'suz → Vitest ile test edilir). Önce renderer'dan otomatik
// kaydı boşaltması istenir (flush), sonra pencere kapanır. Boşaltma yanıtlamasa, reddedilse ya da eşzamanlı hata
// atsa bile pencere YİNE kapanır (kapanmayan pencere kalmaz).

/**
 * @param {object} o
 * @param {() => Promise<boolean>} o.flush true: renderer bitirdi · false: zaman aşımı/pencere yok
 * @param {() => void} o.close pencereyi gerçekten kapatır
 * @param {number} o.timeoutMs yalnız ileti için
 * @param {(msg: string) => void} o.log
 * @param {(msg: string) => void} o.fail
 * @param {() => number} [o.now]
 * @returns {Promise<void>}
 */
export function flushThenClose({ flush, close, timeoutMs, log, fail, now = () => performance.now() }) {
  const t = now();
  return Promise.resolve()
    .then(flush)
    .then(
      (done) => {
        if (!done) log(`kapanış: otomatik kayıt boşaltması ${timeoutMs} ms içinde yanıtlanmadı`);
        else log(`kapanış: otomatik kayıt boşaltıldı ${Math.round(now() - t)} ms`);
      },
      (e) => fail(`kapanış: otomatik kayıt boşaltılamadı: ${e?.message ?? e}`),
    )
    .finally(() => {
      try {
        close();
      } catch (e) {
        fail(`kapanış: pencere kapatılamadı: ${e?.message ?? e}`);
      }
    });
}

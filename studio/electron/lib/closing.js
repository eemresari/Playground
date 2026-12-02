// closing.js — kontrol penceresinin kapanışı (saf; Electron'suz → Vitest ile test edilir). Önce renderer'dan otomatik
// kaydı boşaltması istenir (flush), sonra pencere kapanır. Boşaltma yanıtlamasa, reddedilse ya da eşzamanlı hata
// atsa bile pencere YİNE kapanır (kapanmayan pencere kalmaz).
// F9 T39: kapanışta kaydedilmemiş değişiklik onayı kararı (decideClose / afterConfirm) da burada, saf.

/**
 * Kontrol penceresi `close` olayında ne yapılır.
 * @param {{ dirty: boolean, smoke: boolean, forced: boolean, busy: boolean }} s
 *   dirty: renderer'ın yansıyan kirli bayrağı (onay kapalıysa false verilir) · smoke: --smoke koşusu ·
 *   forced: kapanış zaten onaylandı/yürütülüyor (bizim win.close()) · busy: bir kapanış dizisi sürüyor (diyalog/flush)
 * @returns {'close'|'confirm'|'ignore'} close: onaysız kapan (flush yolu) · confirm: diyalog sor · ignore: olayı yut
 */
export function decideClose({ dirty, smoke, forced, busy }) {
  if (forced || smoke) return 'close';
  if (busy) return 'ignore';
  return dirty ? 'confirm' : 'close';
}

/**
 * `before-quit` (Cmd+Q, menü Çık, app.quit) ne yapar. app.quit tüm pencerelere close gönderir; kontrol penceresinin
 * close'u engellense bile projektör kapanırdı (canlı çıktı kaybolur). Bu yüzden quit, kontrol penceresinin `close`
 * kararına yönlendirilir: quit iptal edilir, yalnız o pencere kapanmayı dener; kapanırsa window-all-closed yeniden quit eder.
 * @param {{ smoke: boolean, confirm: boolean, hasControlWindow: boolean }} s
 * @returns {'redirect'|'proceed'} redirect: preventDefault + kontrol penceresine close · proceed: quit sürer
 */
export function decideQuit({ smoke, confirm, hasControlWindow }) {
  return !smoke && confirm && hasControlWindow ? 'redirect' : 'proceed';
}

/**
 * Diyalog yanıtından sonra: Kaydetme → kapan; Kaydet → yalnız kayıt gerçekten temizlendiyse kapan (iptal/hata → açık kal);
 * Vazgeç ve bilinmeyen yanıt → açık kal.
 * @param {'save'|'discard'|'cancel'|string} choice
 * @param {boolean} savedClean Kaydet sonrası yansıyan bayrak temiz mi
 * @returns {'close'|'stay'}
 */
export function afterConfirm(choice, savedClean) {
  if (choice === 'discard') return 'close';
  if (choice === 'save') return savedClean === true ? 'close' : 'stay';
  return 'stay';
}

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

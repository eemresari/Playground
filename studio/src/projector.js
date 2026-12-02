// projector.js: projektör sayfasının (projector.html) kendi betiği. Satır içi betik yok (üretim CSP'si
// script-src 'self'). Motor kontrol penceresinde çalışır ve bu sayfanın canvas'ına çizer; burada yalnız tam ekran
// ve karartma tuşu (F9 T36).
import { isBlackoutKey } from './ui/shortcuts.js';

// Tam ekran bu pencerede kullanıcı hareketi ister: çift tık.
addEventListener('dblclick', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
});

// Karartma: projektör odaktayken `B` kontrol penceresindeki komutu çağırır. Pencere window.open ile aynı origin'den açılır
// (kontrol penceresi bu sayfanın canvas'ına zaten document üzerinden çizer), opener erişimi o yüzden açıktır. Erişim
// yoksa (opener kapandı, çapraz origin SecurityError) sessizce geçilir.
addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.isComposing || !isBlackoutKey(e)) return;
  try {
    const toggle = window.opener?.studio?.commands?.toggleBlackout;
    if (typeof toggle !== 'function') return;
    e.preventDefault();
    toggle();
  } catch {
    /* opener erişilemez */
  }
});

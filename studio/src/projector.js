// projector.js: projektör sayfasının (projector.html) kendi betiği. Satır içi betik yok (üretim CSP'si
// script-src 'self'). Motor kontrol penceresinde çalışır ve bu sayfanın canvas'ına çizer; burada yalnız tam ekran.
// Tam ekran bu pencerede kullanıcı hareketi ister: çift tık.
addEventListener('dblclick', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
});

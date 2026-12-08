// Diyalog dış tıklaması (F12c): <dialog> kökü hem backdrop hem de içerik boşluğudur (100vh çekmecede kısa içerik), bu yüzden
// hedef yetmez: tıklama koordinatı diyaloğun kutusunun DIŞINDA olmalı ve basış da dışarıda başlamış olmalı
// (içeride başlayıp dışarıda biten sürükleme, ör. metin seçimi, kapatmaz).

/** Nokta diyalog kutusunun dışında mı (saf). */
export function isOutsideRect(rect, x, y) {
  return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
}

/**
 * Dış tıklamada `close` çağırır.
 * @param {HTMLElement} dialog
 * @param {() => void} close
 * @returns {() => void} dinleyicileri kaldırır
 */
export function closeOnBackdrop(dialog, close) {
  let armed = false;
  const outside = (e) => e.target === dialog && isOutsideRect(dialog.getBoundingClientRect(), e.clientX, e.clientY);
  const onDown = (e) => {
    armed = outside(e);
  };
  const onClick = (e) => {
    const was = armed;
    armed = false;
    if (was && outside(e)) close();
  };
  dialog.addEventListener('pointerdown', onDown);
  dialog.addEventListener('click', onClick);
  return () => {
    dialog.removeEventListener('pointerdown', onDown);
    dialog.removeEventListener('click', onClick);
  };
}

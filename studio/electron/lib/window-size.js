// window-size.js: kontrol penceresi boyutunu ekranın çalışma alanına kıstırır (F15b2, ADR-0038). Saf; Electron içe aktarılmaz.

/**
 * İstenen boyutu `workArea` (screen.getPrimaryDisplay().workArea) içine sığdırır. Genişlik/yükseklik çalışma alanını
 * aşmaz; `minWidth/minHeight` da çalışma alanından büyük olamaz (pencere ekrana sığmayan alt sınırla açılmasın).
 * Geçersiz/eksik çalışma alanında girdi aynen döner.
 * @param {{ width: number, height: number, minWidth: number, minHeight: number }} want
 * Konum çalışma alanında ortalanır (`x`,`y`): macOS konumsuz pencereyi kaydırıp sağ kenarda kırpabiliyor (F15b2 ölçümü:
 * 1740 istenen, x=221'de 1579'a kırpıldı). Çalışma alanı yoksa konum verilmez.
 * @param {{ x?: number, y?: number, width: number, height: number } | null | undefined} workArea
 * @returns {{ width: number, height: number, minWidth: number, minHeight: number, x?: number, y?: number }}
 */
export function fitWindowSize(want, workArea) {
  const ok = (n) => Number.isFinite(n) && n > 0;
  if (!workArea || !ok(workArea.width) || !ok(workArea.height)) return { ...want };
  const width = Math.min(want.width, workArea.width);
  const height = Math.min(want.height, workArea.height);
  const ox = Number.isFinite(workArea.x) ? workArea.x : 0;
  const oy = Number.isFinite(workArea.y) ? workArea.y : 0;
  return {
    x: Math.round(ox + (workArea.width - width) / 2),
    y: Math.round(oy + (workArea.height - height) / 2),
    width,
    height,
    minWidth: Math.min(want.minWidth, width),
    minHeight: Math.min(want.minHeight, height),
  };
}

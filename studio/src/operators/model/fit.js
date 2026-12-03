// model/fit.js: modeli `size` yüksekliğine ölçekleyip merkezleme hesabı. Saf (three yok), Node'da test edilir.

/**
 * @param {{ min: {x:number,y:number,z:number}, max: {x:number,y:number,z:number} } | null} box sınırlayıcı kutu
 * @param {number} minExtent bunun altındaki kutu boş sayılır
 * @returns {{ ok: boolean, unit: number, center: [number, number, number] }}
 *   `unit`: modelin 1 dünya birimi yüksekliğe gelmesi için ölçek (yükseklik ~0 ise en büyük kenar kullanılır).
 */
export function fitUnit(box, minExtent) {
  if (!box || ![box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].every(Number.isFinite)) {
    return { ok: false, unit: 1, center: [0, 0, 0] };
  }
  const sx = box.max.x - box.min.x;
  const sy = box.max.y - box.min.y;
  const sz = box.max.z - box.min.z;
  const ref = sy > minExtent ? sy : Math.max(sx, sz);
  if (!(ref > minExtent)) return { ok: false, unit: 1, center: [0, 0, 0] };
  return {
    ok: true,
    unit: 1 / ref,
    center: [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2],
  };
}

/**
 * Kutunun (model uzayı, merkezli, boyut [dx,dy,dz]) Euler XYZ (rx, ry; rz = 0) dönüşünden sonra ekran (x,y) düzlemindeki
 * eksen hizalı izdüşüm boyutu. R = Rx·Ry: satır 0 = [cy, 0, sy]; satır 1 = [sx·sy, cx, -sx·cy]. Saf, kare başı maliyeti 6 çarpım.
 * @param {[number, number, number]} dims
 * @param {number} rx radyan
 * @param {number} ry radyan
 * @returns {{ w: number, h: number }}
 */
export function projectExtent(dims, rx, ry) {
  const [dx, dy, dz] = dims;
  const sx = Math.sin(rx), cx = Math.cos(rx), sy = Math.sin(ry), cy = Math.cos(ry);
  return {
    w: Math.abs(cy) * dx + Math.abs(sy) * dz,
    h: Math.abs(sx * sy) * dx + Math.abs(cx) * dy + Math.abs(sx * cy) * dz,
  };
}

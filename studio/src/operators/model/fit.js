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

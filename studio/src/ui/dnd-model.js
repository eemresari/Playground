// dnd-model.js: sürükle-bırak saf mantığı (F9b-1, ADR-0026 çekirdek). DOM'suz, `three`/`core/render` yok.
//   classifyDragTypes(types, operatorMime) → 'files' | 'operator' | 'none'
//     `dataTransfer.types` (dragover'da değer okunamaz, yalnız türler) → hedefin kabul edeceği sınıf.
//     Dockview sekmesi, Outliner `text/plain` sıralama vb. 'none': hiçbir hedef bunları kabul etmez.
//   isFxDragTypes(types, fxMime?) → boolean   fx kartı sürükleniyor mu (F19b2: nesne üstü vurgusu / hedefli bırakma)
//   readOperatorId(raw) → string | null          MIME verisinden temiz operatör id'si
//   resolveOperator(registry, raw) → string | null   kayıtta varsa id, yoksa null (bilinmeyen id düğüm üretmez)
//   isProjectName(name, ext) → boolean            dosya adı `.<ext>` ile bitiyor mu (büyük/küçük harf duyarsız; yalnız uzantı, ad boş olamaz)
//   splitDropFiles(files, ext) → { project, rest }  bırakılan dosyalar: ilk proje dosyası (yoksa null) ve kalanlar (F14c C5a)
//   strayDropVerdict(files, ext?) → 'project' | 'reject' | 'none'   hedef dışına düşen dosyalar (F15b T2): .studyo varsa 'project', başka dosya 'reject', boşsa 'none'
//   libraryDockAccepts(kind, dragging) → boolean   Kütüphane paneli bırakma hedefi: dosya ve operatör; kendi sürüklemesi sürerken (dragging) hedef değil
// Spike (C5a): `dragover` korumalı modda `DataTransfer.files` boş, `items[i].getAsFile()` null döner; yalnız `types: ['Files']` ve
//   items kind/type okunur (HTML DnD spec "protected mode"; Chromium'da böyle). Dosya adı/uzantısı yalnız `drop`'ta görünür; bu yüzden
//   `classifyDragTypes` değişmez ('project' sınıfı yok) ve ayrım drop'ta `File.name` ile yapılır. (Spec bilgisidir; sentetik olay
//   gerçek korumalı modu üretmediği için bu ortamda ayrıca ölçülmedi.)
import { config } from '../config.js';

/** @param {Iterable<string>|ArrayLike<string>|null|undefined} types @param {string} operatorMime */
export function classifyDragTypes(types, operatorMime) {
  const list = types ? Array.from(types) : [];
  if (list.includes('Files')) return 'files';
  if (operatorMime && list.includes(operatorMime)) return 'operator';
  return 'none';
}

/** fx kartı sürükleniyor mu (dragover'da yalnız türler okunur): ek MIME `config.ui.dnd.fxMime` (F19b2, ADR-0042). */
export function isFxDragTypes(types, fxMime = config.ui.dnd.fxMime) {
  return Boolean(fxMime) && (types ? Array.from(types) : []).includes(fxMime);
}

/** @param {unknown} raw */
export function readOperatorId(raw) {
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  return id.length > 0 && id.length <= config.ui.dnd.maxIdLength ? id : null;
}

/** @param {{ entry?: (id: string) => unknown }|null|undefined} registry @param {unknown} raw */
export function resolveOperator(registry, raw) {
  const id = readOperatorId(raw);
  if (!id || typeof registry?.entry !== 'function') return null;
  return registry.entry(id) ? id : null;
}

/** @param {unknown} name @param {string} ext uzantı, noktasız (config.project.extension) */
export function isProjectName(name, ext) {
  if (typeof name !== 'string' || typeof ext !== 'string' || ext.length === 0) return false;
  const tail = `.${ext}`.toLowerCase();
  const n = name.toLowerCase();
  return n.length > tail.length && n.endsWith(tail);
}

/** @param {ArrayLike<{ name?: string }>|null|undefined} files @param {string} ext */
export function splitDropFiles(files, ext) {
  const list = files ? Array.from(files) : [];
  let project = null;
  const rest = [];
  for (const f of list) {
    if (!project && isProjectName(f?.name, ext)) project = f;
    else rest.push(f);
  }
  return { project, rest };
}

/** @param {ArrayLike<{ name?: string }>|null|undefined} files @param {string} [ext] */
export function strayDropVerdict(files, ext = config.project.extension) {
  const list = files ? Array.from(files) : [];
  if (list.length === 0) return 'none';
  return splitDropFiles(list, ext).project ? 'project' : 'reject';
}

/** @param {string} kind classifyDragTypes sonucu @param {boolean} dragging panelin kendi Kütüphane sürüklemesi sürüyor mu */
export function libraryDockAccepts(kind, dragging) {
  if (dragging) return false;
  return kind === 'files' || kind === 'operator';
}

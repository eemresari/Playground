# Stüdyo

Projeksiyon, kamera, ses ve hareketle çalışan yaratıcı teknoloji stüdyosunun arayüz dili. Karanlık projektör odasında,
uzun oturumlarda ve canlı performansta kullanılır.

Köken: Konsol yönünün renkleri (serin grafit, kobalt vurgu, sinyal renkleri) ile Sahne yönünün biçimi (Manrope,
iri yuvarlak kontroller, ferah satırlar). Seçim: Emre, 2026-11-30.

## İlkeler

1. **Karanlık oda.** Tek tema, koyu. Büyük beyaz alan yok, parlak dolgu yalnız birincil eylemde (`accent`).
   Arayüz zemini `bg`; **projektör çıktısı her zaman saf siyah `#000000`**, arayüz renkleri çıktıya taşınmaz.
2. **Sinyal rengi anlam taşır.** Her sinyal kaynağının tek bir rengi var: ses `sig-audio`, el `sig-hand`, beden
   `sig-pose`, telefon `sig-phone`, LFO `sig-lfo`. Bir parametre bir sinyale bağlanınca dolgusu o rengi alır. Bu
   renkler başka bir şey için kullanılmaz.
3. **Durum ≠ vurgu.** `ok` / `warn` / `danger` yalnız durum içindir. `danger` ayrıca Karart (blackout) düğmesinindir.
4. **İri ve sakin.** Kontroller `control-h` (32px) yüksekliğinde, köşeler `radius-ctl` (6px; çip ve segment `radius-pill`). Etiketler normal
   harfle, `label` stilinde. Değerler mono (`value`), rakamlar tabular.
5. **Kısayollar görünür.** Düğmede tuş etiketi gösterilir: `Tetikle Space`, `Sıfırla R`, `Karart B`.

## Renk

| Token | Kullanım |
|---|---|
| `bg` · `panel` · `raised` | Zemin → panel → kontrol yüzeyi, her adım biraz daha açık |
| `line` · `line-2` | Panel kenarı · kontrol kenarı |
| `text` · `strong` · `muted` | Gövde · başlık ve değer · etiket ve ipucu |
| `accent` · `accent-ink` · `accent-soft` | Birincil eylem ve odak · accent üstü metin · seçili satır |
| `ok` · `warn` · `danger` | Durum ışıkları, hata |
| `sig-*` | Sinyal kaynakları (ilke 2) |

## Yazı

- **Manrope** (`ui`): başlıklar 700, gövde 400, etiket 500.
- **DM Mono** (`mono`): değer, ölçüm, kısayol, bağ ayrıntısı.
- Uygulamada fontlar yerel dosyadan yüklenir (çevrimdışı kuralı, ADR-0006). Bu sistemde Google Fonts'tan.

## Boşluk ve köşe

Boşluk 6'nın katları: `space-1` 6 · `space-2` 12 · `space-3` 18 · `space-4` 24 · `space-5` 32.
Köşe: `radius-ctl` 6 (kontrol; eski ad `radius-sm`), `radius-panel` 10 (panel; eski ad `radius-md`), `radius-pill` (çip, segment, anahtar).

## Bileşenler

- **Button:** birincil (`accent`), ikincil (`raised`), tehlike (Karart). Tuş etiketi sağda.
- **Segmented:** görünüm seçimi (Simülasyon / Maske / Hizalama / Çıktı).
- **Param:** parametre satırı. Bağlı değilken `accent` dolgu ve "+ Bağla". Bağlıyken dolgu sinyal renginde, altında
  bağ satırı: kaynak çipi, canlı seviye, aralık ve yumuşatma.
- **SignalChip:** sinyal kaynağı etiketi.
- **StatusLight:** kamera, projektör, segmentasyon, kumanda durumu.

## Yazım

Türkçe, kısa, eylem bildiren etiketler: "Bağla", "Tetikle", "Karart", "Kalibre et". Teknik terim kullanıcının bildiği
adla: "segmentasyon" yerine durumda "Maske" de olabilir; kalibrasyonda "Hizalama".

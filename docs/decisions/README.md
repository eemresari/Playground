# Karar logu (ADR)

Mimariyi, araçları ya da çalışma biçimini etkileyen her karar burada numaralı bir dosya olarak tutulur.
Yeni karar için `/adr` skill'ini kullan. Şablon: `0000-sablon.md`.

## Kurallar

1. **Durumlar:** `Önerildi` → `Kabul` | `Reddedildi`. Sonradan değişen karar: yeni ADR açılır, eskisi
   `Yerini aldı: NNNN` olur.
2. **Kabul edilmiş ADR'nin kararı değiştirilmez.** Sadece durum satırı ve "İlgili" bağlantıları güncellenebilir.
3. Mimariyi etkileyen kod, dayandığı ADR **Kabul** olmadan yazılmaz.
4. `ARCHITECTURE.md` yalnız kabul edilmiş ADR'lerden türetilir. `ROADMAP.md` fazları ADR'lere atıf yapar.
5. Dosya adı: `NNNN-kisa-baslik.md` (4 hane, küçük harf, Türkçe karakter yok).
6. ADR'yi kullanıcı kabul eder. Claude `Önerildi` olarak yazar, kullanıcı onayıyla `Kabul` yapar.

## İndeks

| No | Başlık | Durum | Tarih |
|---|---|---|---|
| [0001](0001-karar-logu.md) | Karar logu süreci | Kabul | 2026-11-30 |
| [0002](0002-calisma-ortami.md) | Çalışma ortamı: web çekirdek + Electron kabuk | Kabul | 2026-11-30 |
| [0003](0003-paradigma.md) | Paradigma: tek graph, önce Sahne sonra Node görünümü | Kabul | 2026-11-30 |
| [0004](0004-mevcut-kodun-tasinmasi.md) | Mevcut kodun taşınması | Kabul | 2026-11-30 |
| [0005](0005-render-yigini.md) | Render yığını: three.js 0.181 WebGPU + TSL | Kabul | 2026-11-30 |
| [0006](0006-guvenlik-ve-cikti.md) | Güvenlik ve çıktı kuralları | Kabul | 2026-11-30 |
| [0007](0007-uzaktan-kumanda.md) | Uzaktan kumanda: stüdyonun sunduğu web sayfası | Kabul | 2026-11-30 |
| [0008](0008-toe-yaklasimi.md) | `.toe` yaklaşımı: kısmi içe aktarma + canlı köprü | Önerildi | 2026-11-30 |
| [0009](0009-hedef-platformlar.md) | Hedef platformlar: macOS + Windows | Kabul | 2026-11-30 |
| [0010](0010-faz-kapili-gelistirme.md) | Faz kapılı geliştirme | Kabul | 2026-11-30 |
| [0011](0011-arayuz-tasarimi-claude-design.md) | Arayüz tasarımı Claude Design ile, kullanıcı varyasyonlardan seçer | Kabul | 2026-11-30 |
| [0012](0012-acik-kaynak-oncelikli.md) | Açık kaynak öncelikli geliştirme ve uygulama içi deneme | Kabul | 2026-11-30 |
| [0013](0013-test-altyapisi.md) | Test altyapısı: Vitest + Playwright, baseline'lar repoda JSON imzası | Kabul | 2026-11-30 |
| [0014](0014-masaustu-paketleme.md) | Masaüstü paketleme: çift tıkla açılan uygulama | Kabul | 2026-12-01 |
| [0015](0015-arayuz-yigini.md) | Arayüz yığını: çatısız vanilla ESM + dockview-core + tasarıma göre kontroller | Kabul | 2026-12-01 |
| [0016](0016-klasor-yapisi-ve-platform-siniri.md) | Klasör yapısı, katman sınırları ve platform adaptörü | Kabul | 2026-12-01 |
| [0017](0017-graph-modeli-ve-proje-dosyasi.md) | Graph modeli, undo/redo ve proje dosyası | Kabul; §5 son cümle yerini aldı: 0036 | 2026-12-01 |
| [0018](0018-operator-sozlesmesi.md) | Operatör sözleşmesi ve graph → render köprüsü | Kabul | 2026-12-01 |
| [0019](0019-girdi-saglayicilari-ve-sinyal-degerlendirme.md) | Girdi sağlayıcıları ve sinyal değerlendirme | Kabul; §3 açılış kuralını mikrofon için değiştirir: 0044 | 2026-12-01 |
| [0020](0020-varliklar.md) | Varlıklar: içe aktarma, saklama ve proje dosyasında başvuru | Kabul | 2026-12-01 |
| [0021](0021-vision-hatti.md) | Vision hattı: kamera, segmentasyon, maske/kenar alanı, `ctx.body`, el/poz | Kabul | 2026-12-01 |
| [0022](0022-yuz-koruma-kaynagi.md) | Yüz koruma kaynağı ve kamera kaybında güvenlik davranışı | Kabul | 2026-12-01 |
| [0023](0023-kalibrasyon-ve-kurulum-verisi.md) | Kalibrasyon ve kurulum verisinin yeri | Kabul | 2026-12-01 |
| [0024](0024-vision-worker.md) | Vision worker'da çalışır (ADR-0021 §1'in yerini alır) | Kabul | 2026-12-01 |
| [0025](0025-token-butcesi-ve-agent-disiplini.md) | Token bütçesi ve agent disiplini | Kabul | 2026-12-01 |
| [0026](0026-cekirdek-once-kapsam.md) | Çekirdek önce kapsam disiplini | Kabul | 2026-12-01 |
| [0027](0027-efekt-kaynagi-secici.md) | Efekt kaynağı seçici (kamera bedeni ya da sahnedeki görsel) | Kabul | 2026-12-02 |
| [0028](0028-ses-ham-veri-cephesi.md) | Ses ham veri cephesi (`raw()`): dalga formu ve spektrum operatörlere açılır | Kabul | 2026-12-02 |
| [0029](0029-duzenle-gorunumu-ve-operator-edit.md) | Düzenle görünümü ve operatör `edit` beyanı (etkileşimli çalışma alanı) | Kabul | 2026-12-03 |
| [0030](0030-cikti-efekti-fx-turu.md) | Çıktı efekti (`fx`) türü: program çıktısı üstünde sıralı son işlem zinciri | Kabul | 2026-12-03 |
| [0031](0031-test-butcesi.md) | Test bütçesi (test diyeti) | Kabul | 2026-12-07 |
| [0032](0032-calisma-alani-v2.md) | Çalışma alanı v2 (arayüz yeniden düzeni) | Kabul; §2 ve §6 yerini aldı: 0035 | 2026-12-08 |
| [0033](0033-efekt-kaynaklari-ve-lisans.md) | Efekt kaynakları ve lisans | Kabul | 2026-12-09 |
| [0034](0034-proje-turleri-ve-giris-ekrani.md) | Proje türleri ve giriş ekranı | Kabul | 2026-12-08 |
| [0035](0035-calisma-alani-v3-grafit.md) | Çalışma alanı v3: Grafit tasarım dili ve esnek düzen | Kabul; §5 Kütüphane kısmı yerini aldı: 0038 | 2026-12-12 |
| [0036](0036-otomatik-kayit-proje-dosyasina.md) | Otomatik kayıt proje dosyasına + dosya bağı (ADR-0017 §5 son cümlenin yerini alır) | Kabul | 2026-12-13 |
| [0037](0037-renk-baglama-ve-palet.md) | Renk bağlama ve Palet (sinyal → palet boyunca renk, tek palet fx düğümü, çıktıyı palete eşle) | Kabul | 2026-12-13 |
| [0038](0038-kutuphane-yan-paneli.md) | Kütüphane yan paneli (ADR-0035 §5 Kütüphane kısmının yerini alır) | Kabul | 2026-12-13 |
| [0039](0039-her-proje-dosyali-proje-kutuphanesi.md) | Her proje dosyalı (proje klasörü) + giriş ekranında Projeler önde | Kabul | 2026-12-13 |
| [0040](0040-bag-duzenleme-anlik-kaynak-kazanc.md) | Bağ düzenleme: anında kalıcı, kaynak değiştirme, kazanç (ADR-0019 §1 eşleme sırasını genişletir) | Kabul | 2026-12-13 |
| [0041](0041-lirik-girdisi.md) | Lirik girdisi (Spotify çalan şarkı + zamanlı sözler → `lirik` sinyali ve metin kaynağı; LRCLIB, ana süreçte önbellekli) | Kabul (Emre teyit 2026-12-13) | 2026-12-13 |
| [0042](0042-nesneye-ozel-efekt-katmani.md) | Nesneye özel efekt: fx hedefi ve efekt katmanı (ADR-0030 §3'ü genişletir) | Kabul | 2026-12-13 |
| [0043](0043-kopyala-yapistir-cogalt.md) | Kopyala / yapıştır / çoğalt: pano biçimi ve toplu ekleme komutu (`nodes.paste`) | Kabul | 2026-12-13 |
| [0044](0044-mikrofon-hatirlama-ve-otomatik-kazanc.md) | Mikrofon hatırlama ve otomatik giriş kazancı (ADR-0019 §3 açılış kuralını mikrofon için değiştirir) | Kabul | 2026-12-16 |
| [0045](0045-maske-kalitesi-ve-canli-ayarlar.md) | Kamera maskesi kalitesi: guided filter kenar oturtma (worker), uyarlamalı zaman yumuşatması, canlı maske ayarları kurulumda (ADR-0021 §2 genişletir) | Önerildi; yalnız §2A (uyarlamalı EMA) kabul edildi: 0047, §1 ve §3 Önerildi kalır | 2026-12-17 |
| [0046](0046-yuzey-projection-mapping.md) | Yüzey projection mapping: yüzey modeli (`surfaces`, nesnede `surface`), yüzey başına içerik hedefi + homografi bükme, yüz korumadan önce bileşim, dosya sürümü 3 | Kabul | 2026-12-19 |
| [0047](0047-kamera-hatti-gecikme-ve-kasma.md) | Kamera hattı: gecikme ve kasma (kare akışı render'dan ayrılır, seg önceliği, sabit maske boyutu, uyarlamalı EMA worker'da; ADR-0021 §2 sonuç işleme anını ve maske boyutunu değiştirir, ADR-0045 §2A'yı kabul eder) | Kabul (Emre, 2026-12-21) | 2026-12-21 |

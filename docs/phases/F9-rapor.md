# F9 raporu: Sağlamlaştırma, çekirdek kesimi (macOS)

- **Tarih:** 2026-12-02 (onaylandı) · **Dal:** `faz/09-saglamlastirma` · **Plan:** `F9-plan.md` (T35–T46, K60–K80, E111–E121)

## Yapılanlar

- **Karartma:** güvenlik bileşiminde son çarpan `(1 − B)`. Yüz kısmasının altında kalır, zemin saf siyah. Kontrol penceresinde
  ve projektör penceresinde `B` tuşu, projektör kartında "Karart" düğmesi ve KARARTMA rozeti. Durum proje, undo ya da ayara
  yazılmaz. Karartma açıkken otomatik kalibrasyon başlatılamaz; ölçüm sürerken açılırsa ölçüm iptal edilir.
- **Kapanış onayı:** Electron'da kontrol penceresinin `close` olayı ve Cmd+Q. Kirli bayrak önce renderer'dan sorulur; yanıt
  gelmezse kirli sayılır (onay sorulur). Kaydet iptal edilir, hata verir ya da sonrası belirsizse pencere açık kalır.
  Tarayıcıda `beforeunload`.
- **Paket:** `npm run test:paket` betiği paket içeriğini denetler, paketli `--smoke` raporunu okur, FPS ölçer ve tek-örnek
  kilidini sınar. `runSmoke` her koşulda rapor yazıp çıkar.

## Test sonuçları

| Koşu | Sonuç |
|---|---|
| Birim (`test:q`) | 97 dosya, 1614 test geçti |
| E2E Chromium (tam, bir kez) | 110 geçti, 1 düştü (E89 flaky, tekrarda geçti), 2 atlandı |
| E2E Electron (F9 spec'leri + smoke) | 7/7; düzeltme sonrası `blackout-closing` + smoke 6/6 |
| E2E Chromium `blackout.spec.js` (düzeltme sonrası) | 8/8 |
| Paket (`test:paket`) | 10/10 (K74–K79) · webgpu=true, h264=probably, FPS 119,5 (min 50), açılış 2,4 s, ağ isteği 0, ikinci örnek 0,22 s'de çıkar |

- Karartma sırasında FPS: Electron 119,9, Chromium 60. Paket 326 MB (macOS arm64, ad-hoc imza), paketleme 11 s.
- **E89** gommage parçacık bandı flaky: 8456 > 8154 sınırı, tekrarda 9477 geçti (aralık 7852–9477). F9 dışı.
- Önceki oturumdaki tam Electron koşusundan: **E98** (`vision.spec.js:15`, kamera izni reddi, `helpers/vision-flows.js:303`
  beklenen `denied`, gelen `running`) F9 öncesinden de düşüyordu; **E110** (Electron projektör adımı) zamanlama kaynaklı flaky.
  İkisi de "Sonra" listesinde.

## İnceleme (reviewer) ve otomatik düzeltme (1 tur)

Kritik bulgu yok. Düzeltilenler:
- Kirli denetimi 400 ms'de yanıtlanmazsa eski yansıyan bayrağa düşülüyordu: düzenlemeden hemen sonra sorusuz kapanış ve kayıt
  kaybı riski. Artık kirli sayılır; Kaydet sonrası belirsizse açık kalır (`waitClean`, `close.saveSettleMs/saveSettlePollMs` kalktı).
- Karartma yalnız ölçümün başlangıcını engelliyordu; artık süren ölçüm iptal edilir (birim testi eklendi).
- `runSmoke` içinde `probePaths` atarsa süreç asılı kalıyordu; artık her koşulda çıkar.
- Duman betiği `SingletonLock` kırık symlink'ini `existsSync` ile göremiyordu (her koşuda 10 s boşa bekleme); `lstat` ile.

Kabul edilen düşük notlar: "Kaydetme" otomatik kurtarmayı korur (planın 1. sorusundaki öneri); `before-quit` içindeki
`preventDefault` macOS oturum kapatmayı diyalog bitene kadar geciktirebilir (doğrulanmadı); geliştirme menüsündeki "Yeniden yükle"
kirli projeyi sormadan atar (yalnız `isDev`); duman betiği yalnız `.app` arar (Windows Sonra).

## Kullanıcı kontrolü (paketli `.app`, macOS)

`release/mac-arm64/Playground.app`: çift tıkla açılış ve izin istemleri, canlı kamera ve segmentasyon FPS, Draco `.glb` ve
H.264 `.mp4` bırakma, gerçek projektörde `B` ile karartma, Cmd+Q / kırmızı X / Cmd+W ile kirli proje onayı, ikinci çift
tıklamada mevcut pencerenin öne gelmesi, düğme ve diyalog metinleri.

## Açık kalanlar

E89 eşiği kararsız · notarization yok (başka Mac'te Gatekeeper uyarısı) · Windows paketi Sonra · metin alanı odaktayken `B`
çalışmaz (Karart düğmesi kullanılır).

## Sonraki

F9b alt kapıları (ROADMAP): F9b-1 önizleme modu ve sürükle-bırak → F9b-2 ses görselleştirici → F9b-3 görsele efekt (ADR-0027).

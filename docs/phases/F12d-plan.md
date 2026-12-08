# F12d: Giriş ekranı ve proje türleri (ADR-0034)

Önkoşul: ADR-0034 `Kabul` (2026-12-08). Tasarım: **C · Seç, önizle, karıştır** (`docs/design/kaynak/ekranlar/GirisOdak.dc.html`,
Emre seçti 2026-12-08). Türün başlangıç girdileri kutularla değiştirilebilir: şablon `templates.js`'te tür + açık
girdi listesiyle kurulur (`buildStarter(tur, acik)`); liste türün varsayılanından farklıysa ekranda "karma" etiketi.

## Görevler

| # | Görev | Agent | Çıktı |
|---|---|---|---|
| T1 | ~~Tasarım~~ tamam: C seçildi | ana oturum | `docs/design/README.md` satırı |
| T2 | Şema: `meta.tur` isteğe bağlı (`schema.js`, `model.js` yükle/kaydet), eski dosya → `bos` | studio-dev | şema + birim |
| T3 | `core/project/templates.js` + `config.js` `project.templates`: dört türün başlangıç graph'ı | studio-dev | saf modül |
| T4 | `newProject(tur)`: komut ve `⌘N` giriş ekranını açar; tür seçilince şablon yüklenir | studio-dev | `main.js`, `shortcuts.js` |
| T5 | Giriş ekranı UI (seçilen tasarıma göre, `tokens.css`) | designer | `ui/giris/` |
| T6 | Son projeler: Electron `userData/son-projeler.json` (≤ 8), IPC + `platform.project.recent()`; tarayıcıda boş | studio-dev | electron + adaptör |
| T7 | Kütüphane: proje türüne göre varsayılan kategori sırası (filtre yok, hepsi görünür) | studio-dev | `ui/` |
| T8 | Testler (ADR-0031 bütçesi içinde) | test-engineer, e2e-verifier | aşağıda |

## Kabul kriterleri

1. Açılışta giriş ekranı gelir; otomatik kayıt varsa "Devam et" kartı en üstte ve tek tıkla eski davranış.
2. Dört türün her biri doğru başlangıç graph'ıyla açılır: `ses` projesinde kamera düğümü yok, `beden` projesinde
   segmentasyon açık, `bos` projesi boş.
3. Her türde Kütüphane'den her operatör eklenebilir (ses projesine el izleme, beden projesine ses).
4. `meta.tur` kaydedilip açılınca korunur; alanı olmayan eski proje `bos` olarak açılır.
5. Son projeler Electron'da yeniden başlatmadan sonra listelenir; silinmiş dosya listeden düşer.
6. Saf siyah zemin ve yüz koruma her türde açık (her fazdaki zorunlu kontroller).

## Test planı (ek dosya yok, F11 parametrik dosyalarına satır)

- Birim: şablon tablosu × 4 (graph doğrulanır, beklenen düğüm türleri), `meta.tur` gidiş-dönüş, eski dosya.
- e2e Chromium: 1 akış (giriş → Ses projesi → `audio` düğümü var, kamera yok).
- e2e Electron: 1 akış (kaydet → yeniden aç → son projelerde görünür). Electron tam paket faz sonunda bir kez.

## Kapsam dışı

Tür değiştirme komutu (gerek yok, tür kilit değil), şablon galerisi / kullanıcı şablonu kaydetme (Sonra).

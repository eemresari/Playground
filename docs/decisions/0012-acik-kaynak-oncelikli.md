# 0012: Açık kaynak öncelikli geliştirme ve uygulama içi deneme

- **Durum:** Kabul
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0002, ADR-0005, ADR-0006, ROADMAP F4, `/add-library`, `lib-scout`

## Bağlam

Kullanıcı geliştirme boyunca internetteki en bilinen, en yaygın ve projeye uygun açık kaynak kütüphane ve repoların
(ses, visualizer, görüntü işleme, animasyon, görsel efekt) bulunmasını, uygulama içinde test edilmesini ve
kütüphaneye eklenmesini istiyor. Yayın yok, olursa açık kaynak olacak; lisans pratikte kısıt değil.

## Seçenekler

### A. Gerektikçe kendimiz yazmak
- Artı: Tam kontrol.
- Eksi: Yavaş, olgun çözümlerin gerisinde kalır.

### B. Açık kaynak öncelikli + uygulama içi deneme
- Artı: Olgun, yaygın çözümler. Deneme sayesinde uyumsuzluk erkenden görülür.
- Eksi: Bağımlılık yönetimi (sürüm sabitleme, three çakışması, çevrimdışı paketleme) gerekir.

## Karar

B. Kurallar:
1. **Önce ara:** Bir yeteneği sıfırdan yazmadan önce yaygın ve bakımlı bir kütüphane var mı bakılır. `architect` her
   faz planına "kütüphane adayları" bölümü yazar.
2. **Yaygınlık ölçüsü:** GitHub yıldızı, npm haftalık indirme, son sürüm tarihi, bakım durumu. `lib-scout` kaynakla
   doğrular.
3. **Uygulama içinde dene:** Aday `lab/` altında küçük bir deneme sayfası ve e2e duman testiyle denenir: çevrimdışı
   yükleniyor mu, three 0.181 ile çakışıyor mu, WebGPU hattına giriyor mu (ya da HTML Kaynak yoluyla), kare maliyeti.
4. **Kütüphaneye ekle:** Geçen kütüphane `docs/libraries/CATALOG.md`'ye girer. Hazır efekt/shader/preset içerenler
   uygulamanın efekt kütüphanesine operatör olarak eklenir (`/new-operator`).
5. **Kayıt:** Lisans ve kaynak her durumda CATALOG ve THIRD_PARTY'ye yazılır.
6. Değişmez kurallar geçerli: three 0.181 tek sürüm, çevrimdışı varlıklar, yüz koruma ve siyah zemin.

## Sonuçlar

- F4 "Kütüphane keşfi + uygulama içi deneme" fazı olur. Sonraki fazlarda da kural geçerli.
- `lab/` klasörü F4'te kurulur (deneme sayfaları, ürün koduna girmez).
- Mimariyi etkileyen kütüphaneler (render hattına giren, native eklenti, büyük çerçeve) ayrıca ADR ister.

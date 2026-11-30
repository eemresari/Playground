---
name: tasarim
description: Stüdyonun arayüzünü Claude Design ile tasarlar - tasarım dili ve ekranlar için 2-3 varyasyon üretir, kullanıcıya seçtirir, seçilenleri docs/design/README.md ve ADR-0011'e kaydeder. F1 tasarım fazında, yeni bir ekran gerektiğinde ya da kullanıcı "tasarım", "arayüzü tasarla", "varyasyon göster" dediğinde kullan.
---

# /tasarim (ADR-0011)

Kural: **Seçimi kullanıcı yapar.** Claude varyasyon üretir, önerisini söyleyebilir ama seçmez.

## 0. Hazırlık
- Oku: `docs/VISION.md` (arayüz bölümü), ADR-0003 (Sahne/Node görünümü), ADR-0006 (projektör odası: karanlık ortam),
  `docs/design/README.md` (varsa önceki seçimler). Eski prototip tasarımı: `docs/archive/PLAN-v1.md` §11 bağlantısı.
- Ekran listesi: ROADMAP F1.
- Tasarım kısıtları: Karanlık projektör odasında kullanılır → koyu, düşük parlaklık, göz yormayan. Sık kullanılır →
  yoğun ama sakin bilgi, klavye kısayolları görünür. Panel yerleştirilebilir. Etiketler Türkçe.

## 1. Araç
- Claude Design'a Artifact aracıyla girilir: önce `action: "quickstart"`.
  - Tasarım dili için `intent: "other"` (Design System türü),
  - Ekranlar için `intent: "design"`.
  Quickstart'ın verdiği talimat ve tür bağlantısı (type_url) esas alınır. Gerekirse `artifact-design` skill'ini yükle.
- Aracın davranışı hakkında tahmin yürütme: quickstart cevabına göre ilerle.

## 2. Tasarım dili (önce)
- 2–3 belirgin şekilde farklı yön üret (ör. "teknik/yoğun", "sakin/yumuşak", "kontrastlı/sahne").
- Her yön: renk paleti (zemin, panel, vurgu, uyarı, sinyal renkleri), tipografi, boşluk ölçeği, temel bileşenler
  (düğme, slider, segment, "bağla" rozeti, durum ışığı).
- Kullanıcıya bağlantıları ver, `AskUserQuestion` ile seçtir. Seçilen dil sonraki ekranların temelidir.

## 3. Ekranlar
- Her ekran için seçilen dilde 2–3 **düzen** varyasyonu (renk değil, yerleşim ve akış farkı).
- Sahne görünümünde "parametreyi sinyale bağla" akışı mutlaka gösterilsin (en kritik etkileşim).
- Her turda kullanıcıya bağlantılar + her varyasyonun bir cümlelik farkı → `AskUserQuestion`.
- Kullanıcı karışım isterse ("A'nın paneli, B'nin inspector'ı") birleştirilmiş tek varyasyon üret ve onaylat.

## 4. Kayıt
- `docs/design/README.md`: her ekran için seçilen tasarımın adı, bağlantısı, tarih ve kullanıcının notları.
  Seçilmeyen varyasyonları da tek satırla yaz (neden seçilmediği biliniyorsa).
- ADR-0011 "Seçilen tasarımlar" bölümünü doldur.
- Artifact'lar özeldir. Paylaşım ayarına dokunma.

## Rapor
Ekran → seçilen tasarım (bağlantı) tablosu + açık kalan tasarım soruları.

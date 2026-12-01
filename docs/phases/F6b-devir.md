# F6b devir notu (2026-12-01, F6a onaylanıp main'e birleştirildikten sonra)

Yeni oturum: önce bunu, sonra `docs/decisions/0020-varliklar.md` (Kabul) ve `docs/phases/F6-plan.md` F6b bölümü
(T11–T15, E72–E78) oku. Faz döngüsü `/faz` (ADR-0010); kapıda DUR.

## Durum
- F6a bitti (`docs/phases/F6-rapor.md`). F6b kapsamı: görsel, video, 3D model, varlık deposu, `asset` parametre türü,
  proje dosyası v2.
- F6a raporundaki teyit listesi kullanıcı onayıyla kabul edildi (ADR-0020 teknik ayrıntıları: `varlik://` şeması,
  CSP `'wasm-unsafe-eval'`, sınırlar; tweakpane reddi; kapanışta onay yok; `npm test` bölünmesi).

## F6b için notlar (F6a'dan taşındı)
- `hardening-electron.test.js` içindeki `/unsafe-eval/` denetimi `'unsafe-eval'` (tırnaklı) biçimine daraltılmalı;
  yoksa `'wasm-unsafe-eval'` eklenince yanlış düşer.
- İlk spike: özel şemada video Range/CORS, üretim CSP'sinde Draco worker wasm, Windows H.264, doku boyutu sınırı.
- E2E'de Electron geri al/yinele `ui.undo()/redo()` menü IPC'sini bekler (`e2e.ui.menuSettle`); yeni testlerde
  doğrudan `clickMenu` kullanma.

Bu dosya F6b kapısı onaylanınca silinir.

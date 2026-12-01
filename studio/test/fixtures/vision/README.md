# vision fikstürleri

İkili/indirilen dosyalar repoda değil: `test/fixtures/generated/vision/` (gitignore'lu).
Üretim: `node scripts/make-vision-fixtures.mjs [--force]` (ağ + ffmpeg). `global-setup` eksikse üretir; indirilemezse
`e2e.vision.strict` true iken durur, değilse uyarır. Kaynak fotoğraf lisansı belgesiz (F8-plan R5): kullanıcı teyidi ya da
kendi çekimi gerekir (aynı adla `generated/vision/` altına koyup `--force` olmadan betiği çalıştır: .mjpeg yeniden üretilir
yalnız silinirse).
Dosyalar: `body.mjpeg` (male_full_height_hands, K3/K8), `hand.mjpeg` (victory, K7); 1280x720, 90 kare.

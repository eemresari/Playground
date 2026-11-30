# Üçüncü taraf kaynaklar

Cyberpunk efekt paketindeki efektler (neonGlitch, hologram, cyberScan ve son işlem) aşağıdaki açık kaynak çalışmalardan uyarlanıp TSL'e taşındı. Kod alınan kaynakların lisans bildirimleri bu dosyada korunur.

| Nerede | Kaynak | Lisans | Ne alındı |
|---|---|---|---|
| `src/effects/_cyber/glitch.js` | [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) `GlitchEffect.js`, `glsl/glitch.frag` | zlib, © 2015 Raoul van Rüschen | Glitch durum makinesi (delay, duration, strength, ratio), `mainUv` bant katlama ve bozulma, kromatik ofset |
| `src/effects/hologram/` | [ektogamat/threejs-vanilla-holographic-material](https://github.com/ektogamat/threejs-vanilla-holographic-material) `src/HolographicMaterialVanilla.js` | MIT, © 2023 Anderson Mancini | Fragment shader: scanline, flicker, random ve fresnel kompozisyonu; varsayılan değerler |
| `src/effects/cyberScan/` | [d3adrabbit/ScanningEffectWithDepthMap](https://github.com/d3adrabbit/ScanningEffectWithDepthMap) (Codrops, 31.03.2025) | MIT. README'de belirtiliyor, depoda LICENSE dosyası yok. | effect1 nokta deseni, effect3 `sdCross`, `flow` bant formülü, süre ve ease |
| `src/effects/neonGlitch/` | three.js `examples/jsm/tsl/display/ChromaticAberrationNode.js` | MIT, © three.js authors | Kanal başına radyal ölçek ve ofset formülü |
| `src/engine/postfx.js` | three.js `BloomNode`, `AnamorphicNode`, `AfterImageNode`, `FilmNode` | MIT, © three.js authors | node_modules'tan (0.181) doğrudan kullanım |
| `src/effects/cyberScan/` ızgara izi | 21st.dev "Cybernetic Grid shader" (dhileepkumargm) | Lisans yok | **Kod alınmadı**, yalnızca görsel referans olarak kullanıldı. Izgara standart `fract()` tekniğiyle yazıldı. |
| `src/effects/gridGlow/` | [mrange/653cc6c3…](https://gist.github.com/mrange/653cc6c31598d4a776911b956e5b037c) "Grid glow tracer" (Mårten Rånge, 2025-09-03, ham dosya revizyon `bcf824c8…`) | CC0 1.0 (kaynağın 1. satırı: `// CC0: Grid glow tracer`) | `original.glsl` kaynak değiştirilmeden; `shader.js` onun TSL çevirisi (Shadertoy çeviri kanıtı, F3 T5) |
| `electron/lib/remoteServer.js` (dağıtıma girer) | [ws](https://github.com/websockets/ws) 8.23.1 | MIT, © Einar Otto Stangvik ve katkıcılar | npm bağımlılığı, değiştirilmeden (kumanda WebSocket sunucusu) |
| `electron/lib/qr.js` (dağıtıma girer) | [qrcode](https://github.com/soldair/node-qrcode) 1.5.4 ve bağımlılıkları (pngjs, dijkstrajs, yargs) | MIT, © Ryan Day | npm bağımlılığı, değiştirilmeden (QR SVG) |
| Paketli uygulama (`npm run paketle`) | [Electron](https://github.com/electron/electron) 45.5.0 ve içindeki Chromium | MIT (Electron); Chromium bileşen lisansları | Paketin `LICENSE.electron.txt` ve `LICENSES.chromium.html` dosyalarında, electron-builder kendisi ekler |
| Yalnız test (dağıtıma girmez) | [jsqr](https://github.com/cozmo/jsQR) 1.4.0 | Apache-2.0 | QR çözümü, e2e ve birim testleri |

## zlib (pmndrs/postprocessing)

Copyright © 2015 Raoul van Rüschen

This software is provided 'as-is', without any express or implied warranty. In no event will the authors be held
liable for any damages arising from the use of this software. Permission is granted to anyone to use this software
for any purpose, including commercial applications, and to alter it and redistribute it freely, subject to the
following restrictions:

1. The origin of this software must not be misrepresented; you must not claim that you wrote the original software.
   If you use this software in a product, an acknowledgment in the product documentation would be appreciated but is
   not required.
2. Altered source versions must be plainly marked as such, and must not be misrepresented as being the original
   software.
3. This notice may not be removed or altered from any source distribution.

## MIT (ektogamat/threejs-vanilla-holographic-material)

Copyright (c) 2023 Anderson Mancini

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## CC0 1.0 (Mårten Rånge, "Grid glow tracer")

Kaynak: https://gist.github.com/mrange/653cc6c31598d4a776911b956e5b037c (dosyanın 1. satırı `// CC0: Grid glow tracer`).
Yazar eseri CC0 1.0 Universal (Kamu Malı Armağanı) altında yayımlamıştır: telif hakkı ve komşu haklardan olabildiğince
feragat edilmiştir; eser izin istemeden kopyalanabilir, değiştirilebilir, dağıtılabilir ve ticari amaçla kullanılabilir.
Tam metin: https://creativecommons.org/publicdomain/zero/1.0/legalcode

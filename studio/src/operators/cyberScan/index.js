// cyberScan: eski efektin köprüyle taşınmış hâli (ADR-0018 §7, F8 T7c). Davranış ve config birebir eski efekttir
// (effect.js = legacy/app/src/effects/cyberScan/index.js kopyası; config.js, thumb.svg, ortak yardımcılar kopya).
// Ortak _cyber/ kodu U-BOUND-6 nedeniyle bu klasöre kopyalandı (body.js). Yalnız ışık verir (nesne yok);
// opaklık platformdadır (ADR-0021 §3).

import { fromLegacyEffect } from '../_legacy/bridge.js';
import effect from './effect.js';

export default fromLegacyEffect(effect, { category: 'Retro/Glitch' });

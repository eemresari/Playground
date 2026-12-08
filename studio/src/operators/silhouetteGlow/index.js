// silhouetteGlow: Silüet Işığı (eski efektin köprüyle taşınmış hâli, ADR-0018 §7). Davranış ve config birebir eski efekttir
// (effect.js = legacy/app/src/effects/silhouetteGlow/index.js'in kopyası; config.js ve thumb.svg de kopya).
// Yalnız gövde quad'ına ışık verir (nesne yok); yüz kısması ve opaklık platformdadır (ADR-0021 §3).

import { fromLegacyEffect } from '../_legacy/bridge.js';
import effect from './effect.js';

export default fromLegacyEffect(effect, { category: 'Işık' });

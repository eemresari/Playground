// sequencer.js — SÜREKLİ (varsayılan) | IDLE → GRADE → PITTING → DISSOLVE → CLOUD → GONE → (RESET)
// SÜREKLİ: gövde yerinde kalır, kenar sürekli ufalanır, yapraklar sınırdan sabit hızla kopar.
// Space ile tam gommage dizisi oynar; reset sürekli moda döner.
// Zamanın saf fonksiyonu: her karede t'den uniform değerleri hesaplanır (deterministik, geri sarılabilir).

const ramp = (t, a, b) => (b <= a ? (t >= b ? 1 : 0) : Math.min(Math.max((t - a) / (b - a), 0), 1));

export class Sequencer {
  running = false;
  t = 0;
  state = 'IDLE';
  values = { grade: 0, pitting: 0, progress: -1, dissolve: 0, continuous: false };

  /**
   * @param {object} tl   zaman çizelgesi (gommageConfig.tl yapısı, referans)
   * @param {object} cont sürekli mod (gommageConfig.cont yapısı, referans)
   * @param {{onTrigger?:()=>void,onReset?:()=>void}} hooks
   */
  constructor(tl, cont, hooks = {}) {
    this.tl = tl;
    this.cont = cont;
    this.hooks = hooks;
  }

  trigger() {
    if (this.running) return;
    this.running = true;
    this.t = 0;
    this.hooks.onTrigger?.();
  }

  reset() {
    this.running = false;
    this.t = 0;
    this.hooks.onReset?.();
  }

  /** @param {number} dt saniye @param {number} edgeWidth cephe bandı (ilerleme taşması için) */
  update(dt, edgeWidth) {
    const tl = this.tl;
    const c = this.cont;
    if (this.running) this.t += dt * tl.timeScale;
    const t = this.t;
    const v = this.values;
    // Sürekli moddaki taban değerler; dizi bunların altına inmez (tetiklemede sıçrama olmasın).
    const g0 = c.enabled ? c.grade : 0;
    const p0 = c.enabled ? c.pitting : 0;
    const e0 = c.enabled ? c.erosion : -1;

    if (!this.running) {
      this.state = c.enabled ? 'SÜREKLİ' : 'IDLE';
      v.continuous = c.enabled;
      v.grade = g0;
      v.pitting = p0;
      v.dissolve = 0;
      v.progress = e0; // -1: her yer canlı, bant yok
      return v;
    }

    v.grade = Math.max(g0, ramp(t, tl.gradeStart, tl.gradeEnd));
    v.pitting = Math.max(p0, ramp(t, tl.pitStart, tl.pitEnd));
    v.dissolve = Math.pow(ramp(t, tl.dissolveStart, tl.dissolveEnd), tl.dissolveEase);
    // Bant gövdenin dışından başlayıp dışında bitsin.
    const seqProgress = -edgeWidth + v.dissolve * (1 + 2 * edgeWidth);
    v.progress = Math.max(e0, seqProgress);
    // Dizi cephesi sürekli moddaki ufalanmayı geçene kadar sürekli dökülme devam etsin (boşluk olmasın).
    v.continuous = c.enabled && seqProgress <= e0;

    if (t >= tl.goneStart) this.state = 'GONE';
    else if (t >= tl.cloudStart) this.state = 'CLOUD';
    else if (t >= tl.dissolveStart) this.state = 'DISSOLVE';
    else if (t >= tl.pitStart) this.state = 'PITTING';
    else this.state = 'GRADE';

    if (tl.autoResetAfter > 0 && t >= tl.goneStart + tl.autoResetAfter) this.reset();
    return v;
  }
}

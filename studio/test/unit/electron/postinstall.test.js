// U-EL-POST: postinstall.mjs ağ/paket yokluğunda npm install'ı düşürmez (Electron ikilisi, copy-wasm, fetch-models; her zaman çıkış 0).
import { describe, it, expect } from 'vitest';
import { runPostinstall } from '../../../scripts/postinstall.mjs';

const ok = { status: 0 };
function run(overrides) {
  const calls = [];
  const warnings = [];
  const res = runPostinstall({
    root: '/app',
    exists: () => true,
    warn: (m) => warnings.push(m),
    run: (script) => {
      calls.push(script);
      return overrides.run?.(script) ?? ok;
    },
    ...overrides.io,
  });
  return { res, calls, warnings };
}

describe('postinstall (U-EL-POST)', () => {
  it('K20 U-EL-POST-1 her şey tamam: electron install, copy-wasm, fetch-models sırayla (F8 T3), çıkış 0, uyarı yok', () => {
    const { res, calls } = run({});
    expect(calls.map((c) => c.replace(/\\/g, '/'))).toEqual(['/app/node_modules/electron/install.js', '/app/scripts/copy-wasm.mjs', '/app/scripts/fetch-models.mjs']);
    expect(res).toEqual({ code: 0, warnings: [] });
  });

  it('K20 U-EL-POST-2 electron kurulumu başarısız (ağ yok): uyarı + çıkış 0', () => {
    const { res, warnings } = run({ run: (s) => (s.includes('install.js') ? { status: 1 } : ok) });
    expect(res.code).toBe(0);
    expect(warnings.join(' ')).toMatch(/ilk açılışta indirir/);
  });

  it('K20 U-EL-POST-3 install.js fırlatırsa da çıkış 0', () => {
    const { res } = run({
      run: (s) => {
        if (s.includes('install.js')) throw new Error('spawn');
        return ok;
      },
    });
    expect(res.code).toBe(0);
    expect(res.warnings.length).toBe(1);
  });

  it('F8 T3 U-EL-POST-6 copy-wasm / fetch-models başarısız ya da fırlatırsa: ayrı uyarı, çıkış 0, diğer adım yine çalışır', () => {
    const a = run({ run: (s) => (s.includes('copy-wasm') ? { status: 1 } : ok) });
    expect(a.res.code).toBe(0);
    expect(a.calls.length).toBe(3);
    expect(a.warnings.join(' ')).toMatch(/wasm kopyalanamadı/);
    const b = run({
      run: (s) => {
        if (s.includes('fetch-models')) throw new Error('spawn');
        return ok;
      },
    });
    expect(b.res.code).toBe(0);
    expect(b.warnings.join(' ')).toMatch(/modelleri indirilemedi/);
    expect(b.warnings.join(' ')).not.toMatch(/wasm/);
  });

  it('K20 U-EL-POST-4 electron paketi yok (--omit=dev): install denenmez, uyarı + çıkış 0', () => {
    const { res, calls } = run({ io: { exists: () => false } });
    expect(calls.map((c) => c.replace(/\\/g, '/'))).toEqual(['/app/scripts/copy-wasm.mjs', '/app/scripts/fetch-models.mjs']); // electron yok, MediaPipe adımları sürer
    expect(res.code).toBe(0);
    expect(res.warnings.join(' ')).toMatch(/electron paketi yok/);
  });

  it('K20 U-EL-POST-5 install.js düşse de (status 1) kurulum asla düşmez: çıkış 0', () => {
    const { res, calls } = run({ run: () => ({ status: 1 }) });
    expect(res.code).toBe(0);
    expect(calls.length).toBe(3);
  });
});

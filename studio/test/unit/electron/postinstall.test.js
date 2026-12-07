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

});

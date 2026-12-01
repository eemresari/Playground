// U-EL-MAIN: main.js Electron'a bağlı (Vitest'te yüklenemez); kritik güvenlik/yaşam döngüsü bağlantılarının
// yerinde olduğu kaynak metninden denetlenir. Davranış e2e'de (test/e2e/electron/) doğrulanır.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const main = readFileSync(resolve(root, 'electron/main.js'), 'utf8');
const remote = readFileSync(resolve(root, 'electron/remote.js'), 'utf8');
const html = readFileSync(resolve(root, 'src/effects/htmlSource/index.js'), 'utf8');

describe('main.js bağlantıları (U-EL-MAIN)', () => {
  it('K19 U-EL-MAIN-1 ortam değişkenleri effectiveEnv üzerinden okunur (process.env doğrudan değil)', () => {
    expect(main).toMatch(/effectiveEnv\(process\.env, app\.isPackaged, shell\.devEnv\)/);
    const body = main.replace(/\/\/.*$/gm, '');
    for (const k of ['STUDIO_URL', 'STUDIO_E2E', 'STUDIO_USER_DATA']) expect(body.includes(`process.env.${k}`), k).toBe(false);
    expect(body).not.toMatch(/process\.env\[shell\.(switchesEnv|fakeDisplaysEnv)\]/);
  });

  it('K19 U-EL-MAIN-2 alt çerçeve gezinmesi denetlenir (will-frame-navigate), izin işleyicileri mediaTypes denetler', () => {
    expect(main).toContain("'will-frame-navigate'");
    expect(main).toContain('mediaTypesOk(details?.mediaTypes)');
    expect(main).toContain('mediaCheckOk(details?.mediaType)');
  });

  it('K20 U-EL-MAIN-3 tek örnek kilidi, open() reddi yakalanır, kapanışta stop() reddi yakalanır', () => {
    expect(main).toContain('app.requestSingleInstanceLock()');
    expect(main).toContain("app.on('second-instance'");
    expect(main).toMatch(/remote\.open\(\)\.catch\(/);
    expect(remote).toMatch(/stop\(\)\.catch\(/);
  });

  it('K8 U-EL-MAIN-5 çerçeve değişiminde projektör kapatılıp yeniden açılır (needsReopen -> reopenProjector), yeniden deneme config\'te', () => {
    expect(main).toMatch(/needsReopen\(studioShell\.projector\?\.frame, choice\.mode\)/);
    expect(main).toContain('reopenProjector()');
    expect(main).toContain('shell.projector.reopen');
    expect((main.match(/relocateProjector\(/g) ?? []).length).toBeGreaterThanOrEqual(3); // tanım + 2 çağrı
  });

  it('K13 U-EL-MAIN-4 htmlSource: başarısız yüklemede iframe kaldırılır ve wantKey sıfırlanır (zaman aşımı + canvas yok)', () => {
    expect(html).toMatch(/const failLoad = \(err\) => \{\s*f\.remove\(\);\s*if \(token === loadToken\) wantKey = '';/);
    expect(html).toContain("setTimeout(() => failLoad(");
    expect(html).toMatch(/if \(!c\) return failLoad\(/);
  });
});

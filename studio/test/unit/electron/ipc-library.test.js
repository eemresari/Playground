// F16 T2 (ADR-0039): registerIpc proje kütüphanesi kanalları (nextName/create/rename), pencere başına işlem zinciri,
// recent `current`. Gerçek geçici klasör, sahte ipcMain.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { readLink } from '../../../electron/lib/link.js';
import { shell } from '../../../electron/config.js';

const C = shell.ipc.channels;
const ext = shell.files.extension;
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kutuphane-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const doc = (name, tur = 'bos') => JSON.stringify({ format: 'playground', meta: { name, tur } });

function setup() {
  const handlers = {};
  const wc = { id: 7, send: () => {} };
  const win = { webContents: wc, isDestroyed: () => false };
  const projectsDir = join(dir, 'userData', 'projeler');
  const libraryDir = join(dir, 'Belgeler', shell.files.projectsFolder);
  const recentFile = join(dir, 'userData', shell.files.recentName);
  registerIpc({
    ipcMain: { handle: (c, f) => (handlers[c] = f), on: () => {} },
    dialog: {}, shell,
    paths: { projectsDir, documentsDir: join(dir, 'Belgeler'), libraryDir, recentFile },
    getControlWindow: () => win,
    originRules: { protocol: shell.protocol, start: 'studio://app/index.html', loopbackHosts: shell.security.loopbackHosts },
    log: () => {}, fail: () => {},
  });
  const ev = { sender: wc, senderFrame: { parent: null, url: 'studio://app/index.html' } };
  const call = (ch, ...a) => handlers[ch](ev, ...a);
  const files = () => (existsSync(libraryDir) ? readdirSync(libraryDir).sort() : []);
  const linkFile = join(projectsDir, shell.files.linkName);
  return { call, libraryDir, files, linkFile, projectsDir, recentFile, handlers };
}

describe('registerIpc: proje kütüphanesi (ADR-0039)', () => {
  it('create: dosya + son projeler + bağ + yuva; yanıtta yol yok', async () => {
    const s = setup();
    const r = await s.call(C.projectCreate, doc('Beden 1', 'beden'), { suggestedName: 'Beden 1' });
    expect(r).toEqual({ ok: true, value: { name: 'Beden 1' } });
    expect(JSON.stringify(r)).not.toContain(dir);
    const file = join(s.libraryDir, `Beden 1.${ext}`);
    expect(readFileSync(file, 'utf8')).toBe(doc('Beden 1', 'beden'));
    expect(readLink(s.linkFile)).toBe(file);
    expect(readFileSync(join(s.projectsDir, shell.files.autosaveName), 'utf8')).toBe(doc('Beden 1', 'beden'));
    const recent = (await s.call(C.projectRecent)).value;
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({ name: 'Beden 1', tur: 'beden', current: true });
  });

  it('create: aynı ad ikinci kez sıra eki alır (büyük/küçük harf duyarsız), eskisi bozulmaz', async () => {
    const s = setup();
    await s.call(C.projectCreate, doc('a'), { suggestedName: 'Sahne' });
    const r2 = await s.call(C.projectCreate, doc('b'), { suggestedName: 'SAHNE' });
    expect(r2.value.name).toBe('SAHNE 2');
    expect(s.files()).toEqual([`SAHNE 2.${ext}`, `Sahne.${ext}`]);
    expect(readFileSync(join(s.libraryDir, `Sahne.${ext}`), 'utf8')).toBe(doc('a'));
    const recent = (await s.call(C.projectRecent)).value;
    expect(recent.map((e) => e.current)).toEqual([true, false]); // yalnız son yaratılan açık
  });

  it('create: metin geçersiz → err, dosya yok', async () => {
    const s = setup();
    const r = await s.call(C.projectCreate, 42, { suggestedName: 'x' });
    expect(r.ok).toBe(false);
    expect(s.files()).toEqual([]);
  });

  it('nextName: en küçük boş sıra, salt okunur', async () => {
    const s = setup();
    expect((await s.call(C.projectNextName, 'Boş proje')).value).toEqual({ name: 'Boş proje 1' });
    mkdirSync(s.libraryDir, { recursive: true });
    for (const n of ['Boş proje 1', 'Boş proje 3']) writeFileSync(join(s.libraryDir, `${n}.${ext}`), doc(n));
    expect((await s.call(C.projectNextName, 'Boş proje')).value).toEqual({ name: 'Boş proje 2' });
    writeFileSync(join(s.libraryDir, `boş PROJE 2.${ext}`), doc('x')); // harf duyarsız
    expect((await s.call(C.projectNextName, 'Boş proje')).value).toEqual({ name: 'Boş proje 4' });
    expect(s.files()).toHaveLength(3); // hiçbir şey yaratmadı
  });

  it('rename: dosya, bağ ve son projeler güncellenir; yanıtta yol yok; sonraki autoWrite yeni yola yazar', async () => {
    const s = setup();
    await s.call(C.projectCreate, doc('Eski'), { suggestedName: 'Eski' });
    const r = await s.call(C.projectRename, 'Yeni');
    expect(r).toEqual({ ok: true, value: { renamed: true, name: 'Yeni' } });
    expect(JSON.stringify(r)).not.toContain(dir);
    expect(s.files()).toEqual([`Yeni.${ext}`]);
    expect(readLink(s.linkFile)).toBe(join(s.libraryDir, `Yeni.${ext}`));
    const recent = (await s.call(C.projectRecent)).value;
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({ name: 'Yeni', current: true });
    expect((await s.call(C.projectAutoWrite, doc('Yeni'))).value.status).toBe('written');
    expect(readFileSync(join(s.libraryDir, `Yeni.${ext}`), 'utf8')).toBe(doc('Yeni'));
  });

  it('rename: çakışmada sıra eki; aynı ad no-op', async () => {
    const s = setup();
    await s.call(C.projectCreate, doc('B'), { suggestedName: 'Dolu' });
    await s.call(C.projectCreate, doc('A'), { suggestedName: 'Ben' });
    const r = await s.call(C.projectRename, 'dolu');
    expect(r.value).toEqual({ renamed: true, name: 'dolu 2' });
    expect(s.files()).toEqual([`Dolu.${ext}`, `dolu 2.${ext}`]);
    expect((await s.call(C.projectRename, 'dolu 2')).value).toMatchObject({ renamed: false });
  });

  it('rename: yalnız harf farkı doğrudan yeniden adlandırır (sıra eki yok)', async () => {
    const s = setup();
    await s.call(C.projectCreate, doc('x'), { suggestedName: 'sahne' });
    const r = await s.call(C.projectRename, 'SAHNE');
    expect(r.value).toEqual({ renamed: true, name: 'SAHNE' });
    expect(s.files()).toEqual([`SAHNE.${ext}`]);
  });

  it('rename: klasör dışındaki mevcut dosya ve mevcut proje yoksa renamed:false, dosyaya dokunulmaz', async () => {
    const s = setup();
    expect((await s.call(C.projectRename, 'X')).value).toEqual({ renamed: false }); // mevcut proje yok
    const outside = join(dir, 'baska');
    mkdirSync(outside);
    const file = join(outside, `Dış.${ext}`);
    writeFileSync(file, doc('Dış'));
    mkdirSync(s.projectsDir, { recursive: true });
    writeFileSync(s.linkFile, JSON.stringify({ version: 1, path: file }));
    expect((await s.call(C.projectLink)).value.name).toBe('Dış'); // lastPath = klasör dışı dosya
    expect((await s.call(C.projectRename, 'Başka')).value).toEqual({ renamed: false });
    expect(readdirSync(outside)).toEqual([`Dış.${ext}`]);
  });

  it('rename uçuştayken gelen autoWrite yeni yola yazar, lost dönmez', async () => {
    const s = setup();
    await s.call(C.projectCreate, doc('a'), { suggestedName: 'Ad' });
    const [rn, w1, w2] = await Promise.all([
      s.call(C.projectRename, 'Yeni Ad'),
      s.call(C.projectAutoWrite, doc('v1')),
      s.call(C.projectAutoWrite, doc('v2')),
    ]);
    expect(rn.value.renamed).toBe(true);
    expect(w1.value).toEqual({ status: 'written' });
    expect(w2.value).toEqual({ status: 'written' });
    expect(s.files()).toEqual([`Yeni Ad.${ext}`]);
    expect(readFileSync(join(s.libraryDir, `Yeni Ad.${ext}`), 'utf8')).toBe(doc('v2'));
  });

  it('create uçuştayken reset: lastPath boş kalır (sonraki autoWrite nofile)', async () => {
    const s = setup();
    const [created, reset] = await Promise.all([
      s.call(C.projectCreate, doc('a'), { suggestedName: 'Ad' }),
      s.call(C.projectReset),
    ]);
    expect(created.ok).toBe(true);
    expect(reset.ok).toBe(true);
    expect((await s.call(C.projectAutoWrite, doc('v1'))).value).toMatchObject({ status: 'nofile' });
    expect(readFileSync(join(s.libraryDir, `Ad.${ext}`), 'utf8')).toBe(doc('a')); // eski dosya ezilmedi
  });

  it('projectLink: bağ yok → null; bağ var ama dosya silinmiş → { lost: true } ve bağ düşer', async () => {
    const s = setup();
    expect((await s.call(C.projectLink)).value).toBeNull();
    await s.call(C.projectCreate, doc('a'), { suggestedName: 'Ad' });
    rmSync(join(s.libraryDir, `Ad.${ext}`));
    expect((await s.call(C.projectLink)).value).toEqual({ lost: true });
    expect(readLink(s.linkFile)).toBeNull();
    expect((await s.call(C.projectLink)).value).toBeNull();
  });

  it('eşzamanlı iki create farklı adlar alır', async () => {
    const s = setup();
    const [a, b] = await Promise.all([
      s.call(C.projectCreate, doc('1'), { suggestedName: 'Aynı' }),
      s.call(C.projectCreate, doc('2'), { suggestedName: 'Aynı' }),
    ]);
    expect([a.value.name, b.value.name]).toEqual(['Aynı', 'Aynı 2']);
    expect(s.files()).toHaveLength(2);
  });

  it('recent: current yalnız gönderenin mevcut projesi; mevcut proje yoksa hiçbiri', async () => {
    const s = setup();
    await s.call(C.projectCreate, doc('a'), { suggestedName: 'A' });
    await s.call(C.projectReset);
    const recent = (await s.call(C.projectRecent)).value;
    expect(recent).toHaveLength(1);
    expect(recent[0].current).toBe(false);
  });
});

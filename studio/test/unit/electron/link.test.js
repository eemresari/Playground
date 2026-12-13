// F15a (ADR-0036): otomatik kayıt bağı. Saf link.js + registerIpc projectLink/projectAutoWrite (gerçek geçici klasör, sahte ipcMain).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readLink, writeLink, deleteLink, LINK_VERSION } from '../../../electron/lib/link.js';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { shell } from '../../../electron/config.js';

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'bag-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('link.js', () => {
  it('yaz → oku → sil', () => {
    const f = join(dir, 'bag.json');
    const p = join(dir, 'a.studyo');
    expect(readLink(f)).toBeNull();
    writeLink(f, p);
    expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual({ version: LINK_VERSION, path: p });
    expect(readLink(f)).toBe(p);
    expect(deleteLink(f)).toBe(true);
    expect(readLink(f)).toBeNull();
    expect(deleteLink(f)).toBe(false); // yoksa sessiz
  });
  it('maxBytes aşılırsa bağ yok sayılır', () => {
    const f = join(dir, 'bag.json');
    writeLink(f, join(dir, 'a.studyo'));
    expect(readLink(f, { maxBytes: 10 })).toBeNull();
    expect(readLink(f, { maxBytes: shell.files.linkMaxBytes })).toBe(join(dir, 'a.studyo'));
  });
  it.each([
    ['bozuk JSON', '{not json'],
    ['sürüm uyumsuz', JSON.stringify({ version: 99, path: '/x/a.studyo' })],
    ['yol yok', JSON.stringify({ version: 1 })],
    ['göreli yol', JSON.stringify({ version: 1, path: 'a.studyo' })],
    ['dizi', '[]'],
    ['null', 'null'],
  ])('%s → yok sayılır', (_n, body) => {
    const f = join(dir, 'bag.json');
    writeFileSync(f, body);
    expect(readLink(f)).toBeNull();
  });
});

describe('registerIpc: projectLink / projectAutoWrite', () => {
  const C = shell.ipc.channels;
  function setup() {
    const handlers = {};
    const wc = { id: 3, send: vi.fn() };
    const win = { webContents: wc, isDestroyed: () => false };
    const projectsDir = join(dir, 'projeler');
    registerIpc({
      ipcMain: { handle: (c, f) => (handlers[c] = f), on: () => {} },
      dialog: {}, shell,
      paths: { projectsDir, documentsDir: dir },
      getControlWindow: () => win,
      originRules: { protocol: shell.protocol, start: 'studio://app/index.html', loopbackHosts: shell.security.loopbackHosts },
      log: () => {}, fail: () => {},
    });
    const ev = { sender: wc, senderFrame: { parent: null, url: 'studio://app/index.html' } };
    const linkFile = join(projectsDir, shell.files.linkName);
    return { handlers, ev, projectsDir, linkFile, save: (t) => handlers[C.projectSave](ev, t, { as: false, suggestedName: '' }) };
  }
  const doc = (name) => JSON.stringify({ format: 'playground', meta: { name } });

  it('bağ yokken link null, autoWrite nofile ve dosya yaratmaz', async () => {
    const { handlers, ev } = setup();
    expect((await handlers[C.projectLink](ev)).value).toBeNull();
    const r = await handlers[C.projectAutoWrite](ev, doc('x'));
    expect(r.value).toMatchObject({ status: 'nofile', skipped: true });
  });

  it('bağ → link metni döndürür (yol yok), autoWrite dosyayı günceller', async () => {
    const { handlers, ev, linkFile, projectsDir } = setup();
    const file = join(dir, 'p.studyo');
    writeFileSync(file, doc('eski'));
    await import('node:fs').then((fs) => fs.mkdirSync(projectsDir, { recursive: true }));
    writeLink(linkFile, file);
    const r = await handlers[C.projectLink](ev);
    expect(r.ok).toBe(true);
    expect(r.value).toEqual({ name: 'p', text: doc('eski'), newer: false }); // yuva yok → newer false
    expect(JSON.stringify(r)).not.toContain(dir); // yol renderer'a gitmez
    const w = await handlers[C.projectAutoWrite](ev, doc('yeni'));
    expect(w.value).toEqual({ status: 'written' });
    expect(readFileSync(file, 'utf8')).toBe(doc('yeni'));
  });

  it('newer: dosya yuvadan yeniyse true, eskiyse false', async () => {
    const { handlers, ev, linkFile, projectsDir } = setup();
    const fs = await import('node:fs');
    fs.mkdirSync(projectsDir, { recursive: true });
    const file = join(dir, 'p.studyo');
    const slot = join(projectsDir, shell.files.autosaveName);
    writeFileSync(file, doc('a'));
    writeFileSync(slot, doc('a'));
    writeLink(linkFile, file);
    fs.utimesSync(slot, 1000, 1000);
    fs.utimesSync(file, 2000, 2000);
    expect((await handlers[C.projectLink](ev)).value.newer).toBe(true);
    fs.utimesSync(file, 500, 500);
    expect((await handlers[C.projectLink](ev)).value.newer).toBe(false);
  });

  it('eşzamanlı autoWrite çağrıları sırayla yazılır, son yazılan kalır', async () => {
    const { handlers, ev, linkFile, projectsDir } = setup();
    const fs = await import('node:fs');
    fs.mkdirSync(projectsDir, { recursive: true });
    const file = join(dir, 'p.studyo');
    writeFileSync(file, doc('a'));
    writeLink(linkFile, file);
    await handlers[C.projectLink](ev);
    const rs = await Promise.all([1, 2, 3, 4].map((i) => handlers[C.projectAutoWrite](ev, doc(`v${i}`))));
    expect(rs.every((r) => r.value?.status === 'written')).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe(doc('v4'));
  });

  it('autoWrite yazım hatası: renderer\'a yolsuz genel ileti', async () => {
    const { handlers, ev, linkFile, projectsDir } = setup();
    const fs = await import('node:fs');
    fs.mkdirSync(projectsDir, { recursive: true });
    const sub = join(dir, 'alt');
    fs.mkdirSync(sub);
    const file = join(sub, 'p.studyo');
    writeFileSync(file, doc('a'));
    writeLink(linkFile, file);
    await handlers[C.projectLink](ev);
    fs.chmodSync(sub, 0o500); // klasör yazılamaz → tmp dosyası yaratılamaz
    try {
      const r = await handlers[C.projectAutoWrite](ev, doc('b'));
      if (process.platform !== 'win32' && process.getuid?.() !== 0) {
        expect(r.ok).toBe(false);
        expect(r.error).not.toContain(dir);
      }
    } finally {
      fs.chmodSync(sub, 0o700);
    }
  });

  it('bağdaki dosya silinmişse link null ve bağ düşer', async () => {
    const { handlers, ev, linkFile, projectsDir } = setup();
    await import('node:fs').then((fs) => fs.mkdirSync(projectsDir, { recursive: true }));
    writeLink(linkFile, join(dir, 'yok.studyo'));
    expect((await handlers[C.projectLink](ev)).value).toEqual({ lost: true }); // bağ vardı, dosya yok
    expect(existsSync(linkFile)).toBe(false);
  });

  it('autoWrite: dosya dışarıdan silindi → lost, yeniden yaratılmaz, bağ düşer', async () => {
    const { handlers, ev, linkFile, projectsDir } = setup();
    const file = join(dir, 'p.studyo');
    writeFileSync(file, doc('a'));
    await import('node:fs').then((fs) => fs.mkdirSync(projectsDir, { recursive: true }));
    writeLink(linkFile, file);
    await handlers[C.projectLink](ev);
    rmSync(file);
    const r = await handlers[C.projectAutoWrite](ev, doc('b'));
    expect(r.value).toMatchObject({ status: 'lost', lost: true });
    expect(existsSync(file)).toBe(false);
    expect(existsSync(linkFile)).toBe(false);
    expect((await handlers[C.projectAutoWrite](ev, doc('c'))).value.status).toBe('nofile');
  });

  it('reset bağı siler; yabancı gönderen ve büyük metin reddedilir', async () => {
    const { handlers, ev, linkFile, projectsDir } = setup();
    await import('node:fs').then((fs) => fs.mkdirSync(projectsDir, { recursive: true }));
    writeLink(linkFile, join(dir, 'p.studyo'));
    await handlers[C.projectReset](ev);
    expect(existsSync(linkFile)).toBe(false);
    const evil = { ...ev, senderFrame: { parent: null, url: 'https://evil.example/' } };
    expect((await handlers[C.projectAutoWrite](evil, 'x')).ok).toBe(false);
    expect((await handlers[C.projectLink](evil)).ok).toBe(false);
    expect((await handlers[C.projectAutoWrite](ev, 5)).ok).toBe(false);
  });
});

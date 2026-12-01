// U-EL-PROTO (K10, K19): özel protokol URL çözümü ve origin kuralları. Saf modül.
import { describe, it, expect } from 'vitest';
import { resolve, sep } from 'node:path';
import {
  resolveAppFile,
  mimeFor,
  startUrl,
  protocolOrigin,
  originOf,
  isAppOrigin,
  isProjectorOpen,
  effectiveEnv,
  validStartUrl,
  mediaTypesOk,
  mediaCheckOk,
} from '../../../electron/lib/appUrl.js';
import { shell } from '../../../electron/config.js';

const protocol = shell.protocol;
const dist = resolve('/tmp/fake-app/dist');

describe('appUrl (U-EL-PROTO)', () => {
  it('K19 U-EL-PROTO-1 studio://app/index.html -> dist/index.html; kök yol index\'e düşer; sorgu yok sayılır', () => {
    expect(resolveAppFile(dist, 'studio://app/index.html', protocol)).toBe(resolve(dist, 'index.html'));
    expect(resolveAppFile(dist, 'studio://app/', protocol)).toBe(resolve(dist, 'index.html'));
    expect(resolveAppFile(dist, 'studio://app', protocol)).toBe(resolve(dist, 'index.html'));
    expect(resolveAppFile(dist, 'studio://app/assets/a.js?v=1#x', protocol)).toBe(resolve(dist, 'assets', 'a.js'));
  });

  it('K19 U-EL-PROTO-2 `..` ve kodlanmış %2e%2e / %5c kaçışları reddedilir', () => {
    const bad = [
      'studio://app/../package.json',
      'studio://app/assets/../../package.json',
      'studio://app/%2e%2e/package.json',
      'studio://app/%2E%2E/%2E%2E/etc/passwd',
      'studio://app/assets/%2e%2e%2f%2e%2e%2fpackage.json',
      'studio://app/..%5cpackage.json',
      'studio://app/assets/..%5c..%5cpackage.json',
      'studio://app/a%00.js',
      'studio://app/%E0%A4%A', // bozuk kodlama
    ];
    for (const u of bad) {
      const r = resolveAppFile(dist, u, protocol);
      expect(r === null || r.startsWith(dist + sep), u).toBe(true);
    }
    // Kodlanmış nokta bölümleri (%2e%2e) URL ayrıştırıcısında normalize edilir ve kök üstüne çıkamaz: sonuç dist içinde.
    // (Test düzeltmesi: ilk sürüm null bekliyordu; kaçış yok olduğu için dist içinde kalmak güvenlik özelliğini doğru ölçer.)
    for (const u of ['studio://app/%2e%2e/package.json', 'studio://app/%2E%2E/%2E%2E/etc/passwd']) {
      const r = resolveAppFile(dist, u, protocol);
      expect(r, u).not.toBe(resolve(dist, '..', 'package.json'));
      expect(r.startsWith(dist + sep), u).toBe(true);
    }
    // Ayrıştırıcının normalize etmediği kaçışlar açıkça reddedilir
    expect(resolveAppFile(dist, 'studio://app/assets/%2e%2e%2f%2e%2e%2fpackage.json', protocol)).toBeNull();
    expect(resolveAppFile(dist, 'studio://app/..%5cpackage.json', protocol)).toBeNull();
    expect(resolveAppFile(dist, 'studio://app/a%00.js', protocol)).toBeNull();
    expect(resolveAppFile(dist, 'studio://app/%E0%A4%A', protocol)).toBeNull();
  });

  it('K19 U-EL-PROTO-2b yanlış şema/host ve geçersiz URL reddedilir', () => {
    expect(resolveAppFile(dist, 'studio://evil/index.html', protocol)).toBeNull();
    expect(resolveAppFile(dist, 'http://app/index.html', protocol)).toBeNull();
    expect(resolveAppFile(dist, 'not a url', protocol)).toBeNull();
  });

  it('U-EL-PROTO-3 MIME: .wasm .js .html .glb; büyük harf; bilinmeyen (.task/.tflite dahil) -> octet-stream', () => {
    const t = protocol.mime;
    expect(mimeFor('/d/a.wasm', t)).toBe('application/wasm');
    expect(mimeFor('/d/a.js', t)).toMatch(/^text\/javascript/);
    expect(mimeFor('/d/a.html', t)).toMatch(/^text\/html/);
    expect(mimeFor('/d/m.task', t)).toBe('application/octet-stream');
    expect(mimeFor('/d/m.tflite', t)).toBe('application/octet-stream');
    expect(mimeFor('/d/m.glb', t)).toBe('model/gltf-binary');
    expect(mimeFor('/d/A.WASM', t)).toBe('application/wasm');
    expect(mimeFor('/d/x.unknown', t)).toBe('application/octet-stream');
    expect(mimeFor('/d/noext', t)).toBe('application/octet-stream');
    // uzantılar tabloda gerçekten tanımlı (yok sayılıp octet-stream'e düşmesin)
    for (const ext of ['.wasm', '.js', '.html', '.glb']) expect(t[ext], ext).toBeTruthy();
  });

  it('U-EL-PROTO-4 STUDIO_URL varsa o kullanılır, yoksa studio://app/index.html', () => {
    expect(startUrl({ STUDIO_URL: 'http://localhost:5180/' }, protocol)).toBe('http://localhost:5180/');
    expect(startUrl({ STUDIO_URL: '  about:blank ' }, protocol)).toBe('about:blank');
    expect(startUrl({}, protocol)).toBe('studio://app/index.html');
    expect(startUrl({ STUDIO_URL: '   ' }, protocol)).toBe('studio://app/index.html');
    expect(startUrl(undefined, protocol)).toBe('studio://app/index.html');
  });

  it('K10 U-EL-PROTO-5 origin kuralları: protokol origin, başlangıç origin, loopback evet; dış ağ hayır', () => {
    const ctx = { protocol, start: 'http://localhost:5180/', loopbackHosts: shell.security.loopbackHosts };
    expect(protocolOrigin(protocol)).toBe('studio://app');
    expect(originOf('studio://app/index.html')).toBe('studio://app');
    expect(originOf('about:blank')).toBeNull();
    expect(originOf('garbage')).toBeNull();
    expect(isAppOrigin('studio://app/index.html', ctx)).toBe(true);
    expect(isAppOrigin('http://localhost:5180/output.html', ctx)).toBe(true);
    expect(isAppOrigin('http://127.0.0.1:9999/', ctx)).toBe(true);
    expect(isAppOrigin('https://example.com/', ctx)).toBe(false);
    expect(isAppOrigin('http://192.168.1.20:8790/', ctx)).toBe(false);
    expect(isAppOrigin('studio://evil/', ctx)).toBe(false);
    expect(isAppOrigin('about:blank', ctx)).toBe(false);
  });

  it('K19 U-EL-PROTO-6 window.open yalnız projektör adı + sayfa + aynı origin', () => {
    const p = shell.projector;
    const opener = 'studio://app/index.html';
    const ok = { url: `studio://app/${p.page}`, frameName: p.windowName };
    expect(isProjectorOpen(ok, opener, p)).toBe(true);
    expect(isProjectorOpen({ ...ok, frameName: 'baska' }, opener, p)).toBe(false);
    expect(isProjectorOpen({ url: 'https://example.com/', frameName: p.windowName }, opener, p)).toBe(false);
    expect(isProjectorOpen({ url: `studio://app/other.html`, frameName: p.windowName }, opener, p)).toBe(false);
    expect(isProjectorOpen({ url: `https://example.com/${p.page}`, frameName: p.windowName }, opener, p)).toBe(false);
  });
});

describe('appUrl: paketli mod ve STUDIO_URL doğrulaması (F3 düzeltme turu 1)', () => {
  const loop = shell.security.loopbackHosts;
  const env = {
    STUDIO_URL: 'http://127.0.0.1:5180/',
    STUDIO_E2E: '1',
    STUDIO_E2E_SWITCHES: '--x',
    STUDIO_USER_DATA: '/x',
    STUDIO_FAKE_DISPLAYS: '[]',
    STUDIO_REMOTE_PORT: '0',
    PATH: '/bin',
  };

  it('K19 U-EL-PROTO-10 paketlide tüm geliştirme/test değişkenleri silinir, başkaları kalır; paketsizde aynen', () => {
    const out = effectiveEnv(env, true, shell.devEnv);
    for (const k of shell.devEnv) expect(out[k], k).toBeUndefined();
    expect(out.PATH).toBe('/bin');
    expect(env.STUDIO_URL).toBeDefined(); // girdi değişmez
    expect(effectiveEnv(env, false, shell.devEnv)).toBe(env);
    expect(shell.devEnv).toEqual(expect.arrayContaining(['STUDIO_URL', 'STUDIO_E2E', 'STUDIO_E2E_SWITCHES', 'STUDIO_USER_DATA', 'STUDIO_FAKE_DISPLAYS']));
  });

  it('K19 U-EL-PROTO-11 paketlide başlangıç her zaman studio://app (STUDIO_URL yok sayılır)', () => {
    const packaged = effectiveEnv(env, true, shell.devEnv);
    expect(startUrl(packaged, protocol, loop)).toBe('studio://app/index.html');
    expect(startUrl(effectiveEnv(env, false, shell.devEnv), protocol, loop)).toBe('http://127.0.0.1:5180/');
  });

  it('K19 U-EL-PROTO-12 STUDIO_URL yalnız loopback http(s) ya da about:blank; dış host/şema reddedilir (dev\'de de)', () => {
    for (const ok of ['http://localhost:5180/', 'http://127.0.0.1:1/', 'http://[::1]:5180/', 'https://localhost/', 'about:blank']) {
      expect(validStartUrl(ok, loop), ok).toBe(ok);
    }
    for (const bad of ['http://evil.example/', 'https://example.com', 'http://192.168.1.5:5180/', 'http://localhost.evil.com/', 'file:///etc/passwd', 'javascript:alert(1)', 'studio://app/', 'data:text/html,x', 'not a url', '', '  ', undefined]) {
      expect(validStartUrl(bad, loop), String(bad)).toBeNull();
      expect(startUrl({ STUDIO_URL: bad }, protocol, loop), String(bad)).toBe('studio://app/index.html');
    }
  });

  it('K19 U-EL-PROTO-13 izin (ADR-0019 §4, ADR-0021; F8 T3): mediaTypes yalnız audio/video içerenler kabul (mikrofon, kamera, ikisi); boş/tanımsız ve başka tür reddedilir; denetimde audio ve video', () => {
    expect(mediaTypesOk(undefined)).toBe(false);
    expect(mediaTypesOk([])).toBe(false);
    expect(mediaTypesOk(['audio'])).toBe(true);
    expect(mediaTypesOk(['video'])).toBe(true);
    expect(mediaTypesOk(['video', 'audio'])).toBe(true);
    expect(mediaTypesOk(['audio', 'video'])).toBe(true);
    expect(mediaTypesOk(['screen'])).toBe(false);
    expect(mediaTypesOk(['video', 'screen'])).toBe(false);
    expect(mediaCheckOk('audio')).toBe(true);
    expect(mediaCheckOk('video')).toBe(true);
    for (const t of ['unknown', 'screen', null, undefined]) expect(mediaCheckOk(t), String(t)).toBe(false);
  });
});

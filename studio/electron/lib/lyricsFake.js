// lyricsFake.js — lirik servisinin sahte exec/fetch'i (ADR-0041 §12). Yalnız STUDIO_E2E=1 + paketsiz derlemede, STUDIO_FAKE_SPOTIFY
// fikstürüyle kurulur; gerçek osascript/pgrep/ağ çağrılmaz. Servis aynı ayrıştırma/önbellek yolunu çalıştırır.
// Fikstür: { state?: 'playing'|'paused'|'stopped'|'notRunning'|'denied', track: { name, artist, album, durationMs },
//   positionMs?: number (başlangıç; 'playing' iken gerçek saatle ilerler), synced?: string (LRC), plain?: string,
//   status?: 'ready'|'none'|'instrumental'|'offline' }
const SEP = '\u001f';

/**
 * @param {object} fake fikstür
 * @param {{ now(): number }} clock
 */
export function createFakeDeps(fake, clock) {
  const startedAt = clock.now();
  const state = fake.state ?? 'playing';
  const t = fake.track ?? { name: '', artist: '', album: '', durationMs: 0 };

  const exec = async (file) => {
    if (file === 'pgrep') {
      if (state === 'notRunning') throw Object.assign(new Error('pgrep: eşleşme yok'), { code: 1, stdout: '' });
      return { stdout: '4242\n', stderr: '' };
    }
    if (file === 'osascript') {
      if (state === 'denied') {
        throw Object.assign(new Error('Not authorized to send Apple events to Spotify. (-1743)'), { code: 1, stderr: 'execution error: Not authorized to send Apple events to Spotify. (-1743)' });
      }
      if (state === 'stopped') return { stdout: 'stopped\n', stderr: '' };
      const pos = (fake.positionMs ?? 0) + (state === 'playing' ? clock.now() - startedAt : 0);
      return { stdout: [state, t.name, t.artist, t.album, String(t.durationMs), String(Math.round(pos))].join(SEP) + '\n', stderr: '' };
    }
    throw Object.assign(new Error(`sahte exec: ${file}`), { code: 'ENOENT' });
  };

  const fetch = async () => {
    const status = fake.status ?? 'ready';
    if (status === 'offline') throw new Error('sahte ağ hatası');
    const res = (code, body) => ({ status: code, ok: code === 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
    if (status === 'none') return res(404, { message: 'bulunamadı' });
    if (status === 'instrumental') return res(200, { instrumental: true, syncedLyrics: null, plainLyrics: null });
    return res(200, { instrumental: false, syncedLyrics: fake.synced ?? null, plainLyrics: fake.plain ?? null });
  };

  return { exec, fetch };
}

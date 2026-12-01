// lan.js — yerel ağ adayları (saf). os.networkInterfaces() çıktısından telefonun erişebileceği IPv4 adresleri.
// Kurallar: IPv4, iç olmayan, özel aralık (10/8, 172.16/12, 192.168/16). Sıra: sanal arayüzler sona, sonra
// 192.168 → 10 → 172.16, sonra arayüz adı. İlk eleman QR'a girer. STUDIO_REMOTE_HOST tek adayla geçersiz kılar.

/** @param {string} addr @returns {number[]|null} dört sekizli ya da null */
function octets(addr) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(addr));
  if (!m) return null;
  const o = m.slice(1).map(Number);
  return o.every((n) => n <= 255) ? o : null;
}

/** Özel aralığın sırası: 192.168 → 0, 10/8 → 1, 172.16/12 → 2, özel değil → -1. */
export function privateRank(addr) {
  const o = octets(addr);
  if (!o) return -1;
  if (o[0] === 192 && o[1] === 168) return 0;
  if (o[0] === 10) return 1;
  if (o[0] === 172 && o[1] >= 16 && o[1] <= 31) return 2;
  return -1;
}

export const isPrivateIPv4 = (addr) => privateRank(addr) >= 0;

/**
 * @param {Record<string, Array<{address:string, family:string|number, internal:boolean}>|undefined>} interfaces os.networkInterfaces()
 * @param {Record<string,string|undefined>} [env] process.env
 * @param {{ hostEnv?: string, virtualPattern?: string }} [opts]
 * @returns {Array<{ address: string, iface: string, virtual: boolean }>}
 */
export function lanCandidates(interfaces, env = {}, opts = {}) {
  const override = (env[opts.hostEnv ?? 'STUDIO_REMOTE_HOST'] ?? '').trim();
  if (override) return [{ address: override, iface: 'env', virtual: false }];

  const virtualRe = opts.virtualPattern ? new RegExp(opts.virtualPattern, 'i') : null;
  const out = [];
  for (const [iface, list] of Object.entries(interfaces ?? {})) {
    for (const a of list ?? []) {
      const v4 = a.family === 'IPv4' || a.family === 4;
      if (!v4 || a.internal) continue;
      const rank = privateRank(a.address);
      if (rank < 0) continue;
      out.push({ address: a.address, iface, virtual: virtualRe ? virtualRe.test(iface) : false, rank });
    }
  }
  out.sort(
    (a, b) =>
      Number(a.virtual) - Number(b.virtual) || a.rank - b.rank || a.iface.localeCompare(b.iface) || a.address.localeCompare(b.address),
  );
  return out.map(({ address, iface, virtual }) => ({ address, iface, virtual }));
}

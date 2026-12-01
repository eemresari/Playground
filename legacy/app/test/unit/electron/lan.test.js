// U-EL-LAN (K11): telefonun erişebileceği adres adayları. Saf modül.
import { describe, it, expect } from 'vitest';
import { lanCandidates, privateRank, isPrivateIPv4 } from '../../../electron/lib/lan.js';

const v4 = (address, internal = false) => ({ address, family: 'IPv4', internal });

describe('lan (U-EL-LAN, K11)', () => {
  it('K11 U-EL-LAN-1 iç (127.x), IPv6 ve herkese açık adresler elenir', () => {
    const r = lanCandidates({
      lo0: [v4('127.0.0.1', true), { address: '::1', family: 'IPv6', internal: true }],
      en0: [{ address: 'fe80::1', family: 'IPv6', internal: false }, v4('192.168.1.20'), v4('8.8.8.8'), v4('169.254.3.3')],
    });
    expect(r.map((x) => x.address)).toEqual(['192.168.1.20']);
  });

  it('K11 U-EL-LAN-1b iç işaretli ama özel aralıkta adres de elenir; numeric family 4 kabul edilir', () => {
    const r = lanCandidates({ a: [v4('10.0.0.5', true)], b: [{ address: '10.0.0.6', family: 4, internal: false }] });
    expect(r.map((x) => x.address)).toEqual(['10.0.0.6']);
  });

  it('K11 U-EL-LAN-2 özel aralıklar tanınır: 10/8, 172.16/12, 192.168/16; sınır dışı değil', () => {
    expect(privateRank('192.168.0.1')).toBe(0);
    expect(privateRank('10.1.2.3')).toBe(1);
    expect(privateRank('172.16.0.1')).toBe(2);
    expect(privateRank('172.31.255.255')).toBe(2);
    expect(privateRank('172.15.0.1')).toBe(-1);
    expect(privateRank('172.32.0.1')).toBe(-1);
    expect(privateRank('192.169.0.1')).toBe(-1);
    expect(privateRank('999.1.1.1')).toBe(-1);
    expect(privateRank('abc')).toBe(-1);
    expect(isPrivateIPv4('10.0.0.1')).toBe(true);
    expect(isPrivateIPv4('1.1.1.1')).toBe(false);
  });

  it('K11 U-EL-LAN-2b özel adresler önce, sıra 192.168 -> 10 -> 172.16; sanal arayüz sona', () => {
    const r = lanCandidates(
      {
        docker0: [v4('172.17.0.1')],
        eth1: [v4('172.20.0.2')],
        en1: [v4('10.0.0.9')],
        en0: [v4('192.168.1.20')],
      },
      {},
      { virtualPattern: '(docker|veth)' },
    );
    expect(r.map((x) => x.address)).toEqual(['192.168.1.20', '10.0.0.9', '172.20.0.2', '172.17.0.1']);
    expect(r.at(-1).virtual).toBe(true);
    expect(r[0].virtual).toBe(false);
  });

  it('K11 U-EL-LAN-3 hiç adres yok: boş liste (tanımsız/boş girdi çökmez)', () => {
    expect(lanCandidates({})).toEqual([]);
    expect(lanCandidates({ lo0: [v4('127.0.0.1', true)] })).toEqual([]);
    expect(lanCandidates(undefined)).toEqual([]);
    expect(lanCandidates({ en0: undefined })).toEqual([]);
  });

  it('K11 U-EL-LAN-4 STUDIO_REMOTE_HOST geçersiz kılar (tek aday), boşluk kırpılır, boşsa yok sayılır', () => {
    const ifs = { en0: [v4('192.168.1.20')] };
    expect(lanCandidates(ifs, { STUDIO_REMOTE_HOST: '127.0.0.1' })).toEqual([
      { address: '127.0.0.1', iface: 'env', virtual: false },
    ]);
    expect(lanCandidates(ifs, { STUDIO_REMOTE_HOST: '  10.9.9.9 ' })[0].address).toBe('10.9.9.9');
    expect(lanCandidates({}, { STUDIO_REMOTE_HOST: 'stage.local' })[0].address).toBe('stage.local');
    expect(lanCandidates(ifs, { STUDIO_REMOTE_HOST: '   ' }).map((x) => x.address)).toEqual(['192.168.1.20']);
    expect(lanCandidates(ifs, { MY_HOST: '1.2.3.4' }, { hostEnv: 'MY_HOST' })[0].address).toBe('1.2.3.4');
  });
});

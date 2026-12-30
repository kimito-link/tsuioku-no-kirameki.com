import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KEY_SUPPORTER_CODE,
  KEY_SUPPORTER_DEVICE,
  KEY_SUPPORTER_FIRST_SEEN_AT,
  KEY_SUPPORTER_LICENSE,
  KEY_SUPPORTER_OFFLINE_SINCE,
  checkCreditBadge,
  checkMarketingAccess,
  saveSupporterCode,
  startSupporterTrial
} from './supporterAccess.js';
import { TRIAL_MS, bytesToBase64url, deviceTagFor, encodeLicenseBody } from './supporterLicense.js';

const DAY = 86400000;
const T0 = Date.UTC(2026, 10, 6);
const CODE = 'c'.repeat(43);

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    get: async (keys) => Object.fromEntries(keys.filter((k) => m.has(k)).map((k) => [k, m.get(k)])),
    set: async (items) => { for (const [k, v] of Object.entries(items)) m.set(k, v); },
    remove: async (keys) => { for (const k of keys) m.delete(k); }
  };
}

async function signer() {
  const k = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const x = /** @type {string} */ ((await crypto.subtle.exportKey('jwk', k.publicKey)).x);
  const make = async (exp, dev) => {
    const body = encodeLicenseBody({ kid: 'k1', sub: 'a', plan: 'yearly', feat: ['marketing'], iat: T0, exp, ...(dev ? { dev } : {}) });
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, k.privateKey, new TextEncoder().encode(body)));
    return `${body}.${bytesToBase64url(sig)}`;
  };
  return { keys: { k1: x }, make };
}

const okFetch = (license, active = true) =>
  vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, active, license }) }));

describe('supporterAccess', () => {
  it('関所が開いている版は何も聞かずに開ける・判定だけではお試しの日を記録しない', async () => {
    const st = memStorage();
    const f = vi.fn();
    const r = await checkMarketingAccess({ storage: st, nowMs: T0, fetchImpl: f, enforced: false });
    expect(r.allowed).toBe(true);
    expect(r.reason).toBe('gate_open');
    expect(st.m.has(KEY_SUPPORTER_FIRST_SEEN_AT)).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it('関所を閉めると: お試し中は開く・過ぎたら閉じる(初めての日は上書きしない)', async () => {
    const st = memStorage({ [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 });
    expect((await checkMarketingAccess({ storage: st, nowMs: T0 + DAY, enforced: true })).reason).toBe('trial');
    expect((await checkMarketingAccess({ storage: st, nowMs: T0 + TRIAL_MS + 1, enforced: true })).allowed).toBe(false);
    expect(st.m.get(KEY_SUPPORTER_FIRST_SEEN_AT)).toBe(T0);
  });

  it('お試しは、初めてレポートができた日から数える(開いただけの日は使わず、2回目でも動かない)', async () => {
    const st = memStorage();
    const at = (nowMs) => checkMarketingAccess({ storage: st, nowMs, enforced: true });
    await at(T0);
    expect(await at(T0 + 30 * DAY)).toMatchObject({ reason: 'trial', trialDaysLeft: 14, firstSeenAtMs: null });
    expect(await startSupporterTrial(st, T0 + 30 * DAY)).toBe(T0 + 30 * DAY);
    expect(await startSupporterTrial(st, T0 + 35 * DAY)).toBe(T0 + 30 * DAY);
    expect((await at(T0 + 43 * DAY)).trialDaysLeft).toBe(1);
    expect((await at(T0 + 44 * DAY + 1)).allowed).toBe(false);
  });

  it('コードがあり証明書が無ければ取りに行き、保存して開ける', async () => {
    const s = await signer();
    const lic = await s.make(T0 + 35 * DAY);
    const st = memStorage({ [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 - 100 * DAY, [KEY_SUPPORTER_CODE]: CODE });
    const f = okFetch(lic);
    const r = await checkMarketingAccess({ storage: st, nowMs: T0, enforced: true, fetchImpl: f, publicKeys: s.keys });
    expect(r.reason).toBe('licensed');
    expect(st.m.get(KEY_SUPPORTER_LICENSE)).toBe(lic);
    expect(f.mock.calls[0][1].headers['x-supporter-code']).toBe(CODE);
  });

  it('サーバーに届かなくても、期限+7日の手元の証明書で開ける', async () => {
    const s = await signer();
    const lic = await s.make(T0 - 2 * DAY);
    const st = memStorage({ [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 - 100 * DAY, [KEY_SUPPORTER_CODE]: CODE, [KEY_SUPPORTER_LICENSE]: lic });
    const f = vi.fn(async () => { throw new Error('offline'); });
    const r = await checkMarketingAccess({ storage: st, nowMs: T0, enforced: true, fetchImpl: f, publicKeys: s.keys });
    expect(r.reason).toBe('grace');
    expect(st.m.get(KEY_SUPPORTER_LICENSE)).toBe(lic);
  });

  it('コードはあるのにサーバーに届かず証明書も無い: 届かなくなってから7日は開ける・それを過ぎたら閉じる(2026-12-05)', async () => {
    const st = memStorage({ [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 - 100 * DAY, [KEY_SUPPORTER_CODE]: CODE });
    const off = vi.fn(async () => { throw new Error('offline'); });
    const r1 = await checkMarketingAccess({ storage: st, nowMs: T0, enforced: true, fetchImpl: off });
    expect(r1.allowed).toBe(true);
    expect(r1.reason).toBe('unverifiable');
    expect(st.m.get(KEY_SUPPORTER_OFFLINE_SINCE)).toBe(T0);
    const r2 = await checkMarketingAccess({ storage: st, nowMs: T0 + 6 * DAY, enforced: true, fetchImpl: off });
    expect(r2.allowed).toBe(true);
    expect(st.m.get(KEY_SUPPORTER_OFFLINE_SINCE)).toBe(T0);
    const r3 = await checkMarketingAccess({ storage: st, nowMs: T0 + 8 * DAY, enforced: true, fetchImpl: off });
    expect(r3.allowed).toBe(false);
  });

  it('サーバーに届いて答えが返ったら届かなかった印は消える・知らないコードは開けない', async () => {
    const st = memStorage({
      [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 - 100 * DAY,
      [KEY_SUPPORTER_CODE]: CODE,
      [KEY_SUPPORTER_OFFLINE_SINCE]: T0 - DAY
    });
    const nf = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
    const r = await checkMarketingAccess({ storage: st, nowMs: T0, enforced: true, fetchImpl: nf });
    expect(r.allowed).toBe(false);
    expect(st.m.has(KEY_SUPPORTER_OFFLINE_SINCE)).toBe(false);
  });

  it('コードが無ければ届かなくても開けない(お試しが終わった人)', async () => {
    const st = memStorage({ [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 - 100 * DAY });
    const off = vi.fn(async () => { throw new Error('offline'); });
    const r = await checkMarketingAccess({ storage: st, nowMs: T0, enforced: true, fetchImpl: off });
    expect(r.allowed).toBe(false);
    expect(off).not.toHaveBeenCalled();
  });

  it('解約済み(サーバーが active=false)なら手元の証明書を消す', async () => {
    const s = await signer();
    const lic = await s.make(T0 + 2 * DAY);
    const st = memStorage({ [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 - 100 * DAY, [KEY_SUPPORTER_CODE]: CODE, [KEY_SUPPORTER_LICENSE]: lic });
    const r = await checkMarketingAccess({ storage: st, nowMs: T0, enforced: true, fetchImpl: okFetch(null, false), publicKeys: s.keys });
    expect(r.allowed).toBe(false);
    expect(st.m.has(KEY_SUPPORTER_LICENSE)).toBe(false);
  });

  it('コードの保存: 形違い・知らないコード・届かない・有効', async () => {
    const st = memStorage();
    expect(await saveSupporterCode({ storage: st, code: 'x' })).toBe('bad_format');
    const nf = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
    expect(await saveSupporterCode({ storage: st, code: CODE, fetchImpl: nf })).toBe('unknown');
    expect(st.m.has(KEY_SUPPORTER_CODE)).toBe(false);
    const off = vi.fn(async () => { throw new Error('x'); });
    expect(await saveSupporterCode({ storage: st, code: CODE, fetchImpl: off })).toBe('offline');
    expect(st.m.get(KEY_SUPPORTER_CODE)).toBe(CODE);
    expect(await saveSupporterCode({ storage: st, code: ` ${CODE} `, fetchImpl: okFetch('lic') })).toBe('ok');
    expect(st.m.get(KEY_SUPPORTER_LICENSE)).toBe('lic');
  });
});

describe('supporterAccess: コードを入れ直したときの前の証明書', () => {
  const OTHER = 'd'.repeat(43);
  const answer = {
    別のPCで使用中: async () => ({ ok: false, status: 409, json: async () => ({}) }),
    止まっている: okFetch(null, false),
    証明書が無い: okFetch(null, true),
    見つからない: async () => ({ ok: false, status: 404, json: async () => ({}) }),
    届かない: async () => { throw new Error('net'); }
  };
  const saved = () => memStorage({ [KEY_SUPPORTER_CODE]: CODE, [KEY_SUPPORTER_LICENSE]: 'old' });

  it.each([
    ['別のコード', OTHER, '別のPCで使用中', 'device_limit'],
    ['別のコード', OTHER, '止まっている', 'inactive'],
    ['別のコード', OTHER, '届かない', 'offline'],
    ['同じコード', CODE, '別のPCで使用中', 'device_limit'],
    ['同じコード', CODE, '止まっている', 'inactive']
  ])('%s(%s)が「%s」なら、前の証明書を消す', async (_, code, reply, result) => {
    const st = saved();
    expect(await saveSupporterCode({ storage: st, code, fetchImpl: answer[reply] })).toBe(result);
    expect(st.m.get(KEY_SUPPORTER_CODE)).toBe(code);
    expect(st.m.get(KEY_SUPPORTER_LICENSE)).toBe('');
  });

  it.each([
    ['打ち間違いで見つからない', OTHER, '見つからない'],
    ['同じコードで見つからない', CODE, '見つからない'],
    ['同じコードで届かないだけ', CODE, '届かない'],
    ['同じコードで有効なのに証明書が無い返事', CODE, '証明書が無い']
  ])('%s なら、前のコードと証明書を残す', async (_, code, reply) => {
    const st = saved();
    await saveSupporterCode({ storage: st, code, fetchImpl: answer[reply] });
    expect(st.m.get(KEY_SUPPORTER_CODE)).toBe(CODE);
    expect(st.m.get(KEY_SUPPORTER_LICENSE)).toBe('old');
  });

  it('保存領域が読めないときは、サーバーに聞かず何も書き換えない(この PC の印を作り直すと、有効なコードも別の PC 扱いになる)', async () => {
    const st = saved();
    const before = new Map(st.m);
    st.get = async () => { throw new Error('read'); };
    const fetchImpl = vi.fn(answer.別のPCで使用中);
    await expect(saveSupporterCode({ storage: st, code: CODE, fetchImpl })).rejects.toThrow('read');
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(st.m).toEqual(before);
  });

  it('コードと証明書は1回の保存で替える(間で失敗して、新しいコードと前の証明書が並ばない)', async () => {
    const st = saved();
    const set = vi.spyOn(st, 'set');
    await saveSupporterCode({ storage: st, code: OTHER, fetchImpl: answer.止まっている });
    expect(set.mock.calls.filter(([x]) => KEY_SUPPORTER_CODE in x || KEY_SUPPORTER_LICENSE in x)).toEqual([
      [{ [KEY_SUPPORTER_CODE]: OTHER, [KEY_SUPPORTER_LICENSE]: '' }]
    ]);
  });

  describe('2つの画面で同時に動いたとき', () => {
    /** 同じ名前なら、押した順に1つずつ通す(ブラウザの Web Locks と同じ順) */
    const queue = () => {
      const tails = new Map();
      return { request: (name, run) => { const r = (tails.get(name) || Promise.resolve()).then(run); tails.set(name, r.catch(() => {})); return r; } };
    };
    const slow = () => {
      let answerWith;
      const fetchImpl = vi.fn(() => new Promise((ok) => { answerWith = (license, active) => ok({ ok: true, status: 200, json: async () => ({ active, license }) }); }));
      return { fetchImpl, reply: (license, active) => answerWith(license, active) };
    };
    beforeEach(() => vi.stubGlobal('navigator', { locks: queue() }));
    afterEach(() => vi.unstubAllGlobals());

    it.each([['有効', true], ['止まっている', false]])('前のコードの返事(%s)が遅れても、替えたコードの証明書が残る', async (_, active) => {
      const { keys, make } = await signer();
      const [before, after] = [await make(T0 + 40 * DAY), await make(T0 + 60 * DAY)];
      const st = memStorage({ [KEY_SUPPORTER_CODE]: CODE });
      const first = slow();
      const checking = checkMarketingAccess({ storage: st, nowMs: T0, fetchImpl: first.fetchImpl, enforced: true, devUnlock: false, publicKeys: keys });
      await vi.waitFor(() => expect(first.fetchImpl).toHaveBeenCalled());
      const saving = saveSupporterCode({ storage: st, code: OTHER, fetchImpl: okFetch(after) });
      await new Promise((r) => setTimeout(r, 20));
      first.reply(active ? before : null, active);
      await Promise.all([checking, saving]);
      expect(st.m.get(KEY_SUPPORTER_CODE)).toBe(OTHER);
      expect(st.m.get(KEY_SUPPORTER_LICENSE)).toBe(after);
    });

    it('続けて2つのコードを入れたら、あとのコードと証明書が組で残る', async () => {
      const st = memStorage();
      const first = slow();
      const a = saveSupporterCode({ storage: st, code: CODE, fetchImpl: first.fetchImpl });
      await vi.waitFor(() => expect(first.fetchImpl).toHaveBeenCalled());
      const b = saveSupporterCode({ storage: st, code: OTHER, fetchImpl: okFetch('new') });
      await new Promise((r) => setTimeout(r, 20));
      first.reply('old', true);
      await Promise.all([a, b]);
      expect(st.m.get(KEY_SUPPORTER_CODE)).toBe(OTHER);
      expect(st.m.get(KEY_SUPPORTER_LICENSE)).toBe('new');
    });
  });

  it('お試しが終わった人が別のPCで使用中のコードに替えたら、前の証明書ではレポートが開かない', async () => {
    const { keys, make } = await signer();
    const st = memStorage({ [KEY_SUPPORTER_CODE]: CODE, [KEY_SUPPORTER_LICENSE]: await make(T0 + 60 * DAY), [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 - 30 * DAY });
    const check = () => checkMarketingAccess({ storage: st, nowMs: T0, fetchImpl: answer.別のPCで使用中, enforced: true, devUnlock: false, publicKeys: keys });
    expect((await check()).allowed).toBe(true);
    await saveSupporterCode({ storage: st, code: OTHER, fetchImpl: answer.別のPCで使用中 });
    expect(await check()).toMatchObject({ allowed: false, deviceLimit: true });
  });
});

describe('supporterAccess: コメビュの隅の印', () => {
  it('関所が開いている版は出さない・通信しない', async () => {
    expect(await checkCreditBadge({ storage: memStorage(), enforced: false })).toBe(false);
  });

  it('v0.1.1897 から既定で関所が閉まる: 初めての人は14日のお試しで開く・コードが無ければ通信しない', async () => {
    const st = memStorage();
    const f = vi.fn();
    const r = await checkMarketingAccess({ storage: st, nowMs: T0, fetchImpl: f });
    expect(r.allowed).toBe(true);
    expect(r.reason).toBe('trial');
    expect(r.trialDaysLeft).toBe(14);
    expect(f).not.toHaveBeenCalled();
  });
  it('関所を閉めると無料の人に出し、有効な証明書があれば出さない', async () => {
    const s = await signer();
    const lic = await s.make(T0 + 30 * DAY);
    expect(await checkCreditBadge({ storage: memStorage(), enforced: true, nowMs: T0 })).toBe(true);
    expect(await checkCreditBadge({ storage: memStorage({ [KEY_SUPPORTER_LICENSE]: lic }), enforced: true, nowMs: T0, publicKeys: s.keys })).toBe(false);
  });
  it('読めないときは出さない側', async () => {
    const broken = { get: async () => { throw new Error('x'); }, set: async () => {} };
    expect(await checkCreditBadge({ storage: broken, enforced: true })).toBe(false);
  });
});

describe('supporterAccess: 1コード1台(v0.1.1896)', () => {
  const MY = 'm'.repeat(24);
  const OTHER = 'o'.repeat(24);

  it('この PC の印を1回だけ作って保存し、証明書の取り直しで送る', async () => {
    const st = memStorage({ [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 - 100 * DAY, [KEY_SUPPORTER_CODE]: CODE });
    const f = okFetch(null, false);
    await checkMarketingAccess({ storage: st, nowMs: T0, enforced: true, fetchImpl: f });
    const id = st.m.get(KEY_SUPPORTER_DEVICE);
    expect(typeof id).toBe('string');
    expect(id.length).toBeGreaterThanOrEqual(16);
    expect(f.mock.calls[0][1].headers['x-supporter-device']).toBe(id);
    await checkMarketingAccess({ storage: st, nowMs: T0, enforced: true, fetchImpl: f });
    expect(st.m.get(KEY_SUPPORTER_DEVICE)).toBe(id);
  });

  it('ほかの PC 用の証明書は使わない(コピーしても開かない)・この PC 用なら開く', async () => {
    const s = await signer();
    const mine = await s.make(T0 + 30 * DAY, await deviceTagFor(MY));
    const theirs = await s.make(T0 + 30 * DAY, await deviceTagFor(OTHER));
    const base = { [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 - 100 * DAY, [KEY_SUPPORTER_DEVICE]: MY };
    const ok = await checkMarketingAccess({ storage: memStorage({ ...base, [KEY_SUPPORTER_LICENSE]: mine }), nowMs: T0, enforced: true, publicKeys: s.keys });
    expect(ok.reason).toBe('licensed');
    const ng = await checkMarketingAccess({ storage: memStorage({ ...base, [KEY_SUPPORTER_LICENSE]: theirs }), nowMs: T0, enforced: true, publicKeys: s.keys });
    expect(ng.allowed).toBe(false);
    expect(await checkCreditBadge({ storage: memStorage({ ...base, [KEY_SUPPORTER_LICENSE]: theirs }), enforced: true, nowMs: T0, publicKeys: s.keys })).toBe(true);
  });

  it('別の PC で使われているコードは device_limit(コードは保存する)', async () => {
    const st = memStorage();
    const busy = vi.fn(async () => ({ ok: false, status: 409, json: async () => ({ error: 'device_limit' }) }));
    expect(await saveSupporterCode({ storage: st, code: CODE, fetchImpl: busy })).toBe('device_limit');
    expect(st.m.get(KEY_SUPPORTER_CODE)).toBe(CODE);
    expect(st.m.get(KEY_SUPPORTER_LICENSE)).toBe('');
    const st2 = memStorage({ [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 - 100 * DAY, [KEY_SUPPORTER_CODE]: CODE });
    const r = await checkMarketingAccess({ storage: st2, nowMs: T0, enforced: true, fetchImpl: busy });
    expect(r.deviceLimit).toBe(true);
    expect(r.allowed).toBe(false);
  });
});

describe('supporterAccess: 開発ビルドのマーケ HTML', () => {
  it('開発用の読み込みでは、お試しが終わってコードが無くても開ける', async () => {
    const st = memStorage({ [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 });
    const f = vi.fn();
    const r = await checkMarketingAccess({
      storage: st,
      nowMs: T0 + TRIAL_MS + 1,
      enforced: true,
      devUnlock: true,
      fetchImpl: f
    });
    expect(r.allowed).toBe(true);
    expect(r.reason).toBe('dev_build');
    expect(f).not.toHaveBeenCalled();
  });

  it('ストア提出ビルド相当(devUnlock=false)では、お試し後も関所が閉じる', async () => {
    const st = memStorage({ [KEY_SUPPORTER_FIRST_SEEN_AT]: T0 });
    const r = await checkMarketingAccess({
      storage: st,
      nowMs: T0 + TRIAL_MS + 1,
      enforced: true,
      devUnlock: false
    });
    expect(r.allowed).toBe(false);
    expect(r.reason).toBe('locked');
  });
});

import { describe, expect, it } from 'vitest';
import { billingKeys, createBillingService, sha256Hex } from './billingApi.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 返事を少し遅らせる Upstash の代わり(同時に来た呼び出しが同じ値を読むすき間を作る) */
function slowUpstash() {
  const map = new Map();
  const upstash = async ([op, key, val, ...rest]) => {
    await sleep(5);
    if (op === 'GET') return map.has(key) ? map.get(key) : null;
    if (op === 'SET') {
      if (rest.includes('NX') && map.has(key)) return null;
      map.set(key, val);
      return 'OK';
    }
    if (op === 'EVAL') {
      // ['EVAL', script, '1', key, expected, next] 読んだときの中身のままなら書く
      const [, , , casKey, expected, next] = [op, key, val, ...rest];
      const cur = map.has(casKey) ? map.get(casKey) : null;
      if (cur === expected || (expected === '' && cur === null)) { map.set(casKey, next); return 1; }
      return 0;
    }
    if (op === 'DEL') return map.delete(key) ? 1 : 0;
    return null;
  };
  return { map, upstash };
}

const DEV1 = 'device-aaaa-1111';
const DEV2 = 'device-bbbb-2222';

function seedAccount(map, code, extra = {}) {
  const acct = {
    acctId: 'a1', customerId: 'cus_1', status: 'active', plan: 'monthly',
    currentPeriodEndMs: Date.now() + 30 * 864e5, codeHash: sha256Hex(code), ...extra
  };
  map.set(billingKeys.account('a1'), JSON.stringify(acct));
  map.set(billingKeys.code(sha256Hex(code)), 'a1');
  return acct;
}

describe('同時に来ても1契約1コード・1コード1台', () => {
  it('まだ登録していないコードへ2台が同時に来たら、証明書が出るのは1台だけ', async () => {
    const { map, upstash } = slowUpstash();
    const code = 'C'.repeat(40);
    seedAccount(map, code);
    const svc = createBillingService({ upstash, stripe: {}, env: {}, sign: async (p) => 'lic-' + p.dev });
    const rs = await Promise.all([
      svc.license({ code, device: DEV1 }),
      svc.license({ code, device: DEV2 })
    ]);
    expect(rs.filter((r) => r.body.license)).toHaveLength(1);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('同じ支払い直後の画面を同時に開いても、コードは1つで、どちらも同じコードを受け取る', async () => {
    const { map, upstash } = slowUpstash();
    const sub = {
      id: 'sub_1', customer: 'cus_1', status: 'active',
      current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30,
      items: { data: [{ price: { id: 'price_m' } }] }
    };
    const stripe = {
      getCheckout: async () => { await sleep(5); return { status: 'complete', payment_status: 'paid', subscription: sub, customer_details: {} }; },
      getSubscription: async () => sub
    };
    const svc = createBillingService({ upstash, stripe, env: { STRIPE_PRICE_MONTHLY: 'price_m' } });
    const rs = await Promise.all([
      svc.claim({ sessionId: 'cs_test_12345678' }),
      svc.claim({ sessionId: 'cs_test_12345678' })
    ]);
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    expect(rs[0].body.code).toBe(rs[1].body.code);
    const acct = JSON.parse(map.get(billingKeys.account(sha256Hex('stripe:cus_1').slice(0, 32))));
    // 「もう出した」印は契約ごとの codeIssued に残す(台帳は書き換えない)
    expect(acct.codeHash || map.get(billingKeys.codeIssued(acct.acctId))).toBe(sha256Hex(rs[0].body.code));
    const codeKeys = [...map.keys()].filter((k) => k.startsWith('billing:code:'));
    expect(codeKeys).toEqual([billingKeys.code(sha256Hex(rs[0].body.code))]);
  });

  it('「この PC に移す」のあとは、別の PC が新しい1台になれる', async () => {
    const { map, upstash } = slowUpstash();
    const code = 'E'.repeat(40);
    seedAccount(map, code);
    const svc = createBillingService({ upstash, stripe: {}, env: {}, sign: async (p) => 'lic-' + p.dev });
    expect((await svc.license({ code, device: DEV1 })).status).toBe(200);
    expect((await svc.license({ code, device: DEV2 })).status).toBe(409);
    expect((await svc.devicesReset({ code })).status).toBe(200);
    expect((await svc.license({ code, device: DEV2 })).status).toBe(200);
    expect((await svc.license({ code, device: DEV1 })).status).toBe(409);
  });

  it('前から台帳に PC が登録されているコードは、確保の置き場が無くてもほかの PC を止める', async () => {
    const { map, upstash } = slowUpstash();
    const code = 'F'.repeat(40);
    const { deviceTagFor } = await import('../lib/supporterLicense.js');
    seedAccount(map, code, { deviceTag: await deviceTagFor(DEV1) });
    const svc = createBillingService({ upstash, stripe: {}, env: {}, sign: async (p) => 'lic-' + p.dev });
    expect((await svc.license({ code, device: DEV2 })).status).toBe(409);
    expect((await svc.license({ code, device: DEV1 })).status).toBe(200);
  });
});

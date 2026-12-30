import { describe, expect, it } from 'vitest';
import { billingKeys, createBillingService, sha256Hex } from './billingApi.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Upstash の代わり。指定した書き込みを決めた回数だけ失敗させられる */
function mem() {
  const map = new Map();
  const fail = { codeSet: 0, acctSave: 0 };
  const upstash = async ([op, key, val, ...rest]) => {
    await sleep(2);
    if (op === 'GET') return map.has(key) ? map.get(key) : null;
    if (op === 'SET') {
      if (fail.codeSet > 0 && key.startsWith('billing:code:')) { fail.codeSet--; throw new Error('kv'); }
      if (fail.acctSave > 0 && key.startsWith('billing:acct:')) { fail.acctSave--; throw new Error('kv');
      }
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
  return { map, upstash, fail };
}

const sub = {
  id: 'sub_1', customer: 'cus_1', status: 'active',
  current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30,
  items: { data: [{ price: { id: 'price_m' } }] }
};
const stripe = {
  getCheckout: async () => ({ status: 'complete', payment_status: 'paid', subscription: sub, customer_details: {} }),
  getSubscription: async () => sub
};
const acctId = sha256Hex('stripe:cus_1').slice(0, 32);
const DEV1 = 'device-aaaa-1111';
const DEV2 = 'device-bbbb-2222';

function seed(map, code, extra = {}) {
  map.set(billingKeys.account('a1'), JSON.stringify({
    acctId: 'a1', customerId: 'cus_1', status: 'active', plan: 'monthly', codeHash: sha256Hex(code), ...extra
  }));
  map.set(billingKeys.code(sha256Hex(code)), 'a1');
}

describe('確保のあとで失敗しても、払った人が締め出されない', () => {
  it('コードの登録に失敗したあとの読み直しで、同じコードが使えるようになる', async () => {
    const { upstash, fail } = mem();
    const svc = createBillingService({ upstash, stripe, env: { STRIPE_PRICE_MONTHLY: 'price_m' }, sign: async () => 'lic' });
    fail.codeSet = 1;
    await expect(svc.claim({ sessionId: 'cs_test_12345678' })).rejects.toThrow('kv');
    const again = await svc.claim({ sessionId: 'cs_test_12345678' });
    expect(again.status).toBe(200);
    expect((await svc.license({ code: again.body.code, device: DEV1 })).status).toBe(200);
  });

  it('同じ契約の別の申し込み画面から同時に来ても、コードは1つだけ', async () => {
    const { map, upstash } = mem();
    const svc = createBillingService({ upstash, stripe, env: { STRIPE_PRICE_MONTHLY: 'price_m' }, sign: async () => 'lic' });
    const rs = await Promise.all([
      svc.claim({ sessionId: 'cs_test_aaaaaaaa' }),
      svc.claim({ sessionId: 'cs_test_bbbbbbbb' })
    ]);
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    expect(rs[0].body.code).toBe(rs[1].body.code);
    expect([...map.keys()].filter((k) => k.startsWith('billing:code:'))).toHaveLength(1);
  });

  it('登録した PC は「この PC に移す」で外れ、別の PC が使える', async () => {
    const { map, upstash } = mem();
    const code = 'C'.repeat(40);
    seed(map, code);
    const svc = createBillingService({ upstash, stripe: {}, env: {}, sign: async () => 'lic' });
    expect((await svc.license({ code, device: DEV1 })).status).toBe(200);
    expect((await svc.license({ code, device: DEV2 })).status).toBe(409);
    expect((await svc.devicesReset({ code })).status).toBe(200);
    expect((await svc.license({ code, device: DEV2 })).status).toBe(200);
  });

  it('PC を登録するとき、同じころに届いた解約を古い写しで戻さない', async () => {
    const { map, upstash } = mem();
    const code = 'D'.repeat(40);
    seed(map, code);
    let reads = 0;
    const racing = async (cmd) => {
      const r = await upstash(cmd);
      if (cmd[0] === 'GET' && cmd[1] === billingKeys.account('a1')) {
        reads++;
        // 台帳を読んだ直後に、解約の知らせが台帳を canceled にする
        if (reads === 2) {
          const a = JSON.parse(map.get(billingKeys.account('a1')));
          a.status = 'canceled';
          map.set(billingKeys.account('a1'), JSON.stringify(a));
        }
      }
      return r;
    };
    const svc = createBillingService({ upstash: racing, stripe: {}, env: {}, sign: async () => 'lic' });
    await svc.license({ code, device: DEV1 });
    expect(JSON.parse(map.get(billingKeys.account('a1'))).status).toBe('canceled');
    expect((await svc.license({ code, device: DEV1 })).body.active).toBe(false);
  });


  it('台帳に PC が無いのに登録の印だけ残っていても、「この PC に移す」で外れる', async () => {
    const { map, upstash } = mem();
    const code = 'E'.repeat(40);
    seed(map, code);
    const { deviceTagFor } = await import('../lib/supporterLicense.js');
    map.set(billingKeys.deviceBind('a1'), await deviceTagFor(DEV1));
    const svc = createBillingService({ upstash, stripe: {}, env: {}, sign: async () => 'lic' });
    expect((await svc.license({ code, device: DEV2 })).status).toBe(409);
    expect((await svc.devicesReset({ code })).status).toBe(200);
    expect((await svc.license({ code, device: DEV2 })).status).toBe(200);
  });
});

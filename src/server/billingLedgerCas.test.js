import { describe, expect, it } from 'vitest';
import { billingKeys, createBillingService, sha256Hex } from './billingApi.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function mem() {
  const map = new Map();
  const upstash = async ([op, key, val, ...rest]) => {
    await sleep(1);
    if (op === 'GET') return map.has(key) ? map.get(key) : null;
    if (op === 'SET') {
      if (rest.includes('NX') && map.has(key)) return null;
      map.set(key, val);
      return 'OK';
    }
    if (op === 'EVAL') {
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

const active = {
  id: 'sub_1', customer: 'cus_1', status: 'active',
  current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30,
  items: { data: [{ price: { id: 'price_m' } }] }
};
const DEV1 = 'device-aaaa-1111';
const DEV2 = 'device-bbbb-2222';

function seed(map, code, extra = {}) {
  map.set(billingKeys.account('a1'), JSON.stringify({
    acctId: 'a1', customerId: 'cus_1', status: 'active', plan: 'monthly', codeHash: sha256Hex(code), ...extra
  }));
  map.set(billingKeys.code(sha256Hex(code)), 'a1');
}
const status = (map, id = 'a1') => JSON.parse(map.get(billingKeys.account(id))).status;
function cancel(map, id = 'a1') {
  if (!map.has(billingKeys.account(id))) return false;
  const a = JSON.parse(map.get(billingKeys.account(id)));
  a.status = 'canceled';
  map.set(billingKeys.account(id), JSON.stringify(a));
}

describe('台帳の書き込みが、同じころに届いた解約を戻さない', () => {
  it('「この PC に移す」が台帳を読み直した直後に解約が届いても、canceled のまま', async () => {
    const { map, upstash } = mem();
    const code = 'F'.repeat(40);
    seed(map, code, { deviceTag: 'old-tag' });
    let armed = false;
    let hits = 0;
    const racing = async (cmd) => {
      if (armed && (cmd[0] === 'EVAL' || cmd[0] === 'SET') && (cmd[1] === billingKeys.account('a1') || cmd[3] === billingKeys.account('a1'))) {
        armed = false;
        hits++;
        cancel(map); // 読み直したあと・書く直前に、解約の知らせが台帳を canceled にする
      }
      return upstash(cmd);
    };
    const svc = createBillingService({ upstash: racing, stripe: {}, env: {}, sign: async () => 'lic' });
    armed = true;
    expect((await svc.devicesReset({ code })).status).toBe(200);
    expect(hits).toBe(1);
    expect(status(map)).toBe('canceled');
  });

  it('claim が台帳を読んだあと・比べて書く前に解約が届いたら、Stripe に聞き直して canceled のまま', async () => {
    const { map, upstash } = mem();
    const acctId = sha256Hex('stripe:cus_1').slice(0, 32);
    // 台帳がすでにある状態から始める
    map.set(billingKeys.customer('stripe', 'cus_1'), acctId);
    map.set(billingKeys.account(acctId), JSON.stringify({ acctId, customerId: 'cus_1', status: 'active', plan: 'monthly' }));
    let armed = true;
    let casFailed = 0;
    const racing = async (cmd) => {
      // 比べて書く直前に、解約の知らせが台帳を canceled にする(判定が失敗する)
      if (armed && cmd[0] === 'EVAL' && cmd[3] === billingKeys.account(acctId)) {
        armed = false;
        cancel(map, acctId);
      }
      const r = await upstash(cmd);
      if (cmd[0] === 'EVAL' && Number(r) === 0) casFailed++;
      return r;
    };
    let refetch = 0;
    const stripe = {
      getCheckout: async () => ({ status: 'complete', payment_status: 'paid', subscription: active, customer_details: {} }),
      // 解約のあとに聞き直すと、Stripe は canceled を返す
      getSubscription: async () => {
        refetch++;
        return { ...active, status: status(map, acctId) === 'canceled' ? 'canceled' : 'active' };
      }
    };
    const svc = createBillingService({ upstash: racing, stripe, env: { STRIPE_PRICE_MONTHLY: 'price_m' }, sign: async () => 'lic' });
    const c = await svc.claim({ sessionId: 'cs_test_12345678' });
    expect(c.status).toBe(200);
    expect(casFailed).toBe(1);
    expect(refetch).toBe(1);
    expect(status(map, acctId)).toBe('canceled');
    expect((await svc.license({ code: c.body.code, device: DEV1 })).body.active).toBe(false);
  });

  it('比べて書く判定が失敗し、Stripe への聞き直しが空なら、古い契約で書かずに止まり、canceled のまま', async () => {
    const { map, upstash } = mem();
    const acctId = sha256Hex('stripe:cus_1').slice(0, 32);
    map.set(billingKeys.customer('stripe', 'cus_1'), acctId);
    map.set(billingKeys.account(acctId), JSON.stringify({ acctId, customerId: 'cus_1', status: 'active', plan: 'monthly' }));
    let armed = true;
    const racing = async (cmd) => {
      if (armed && cmd[0] === 'EVAL' && cmd[3] === billingKeys.account(acctId)) {
        armed = false;
        cancel(map, acctId);
      }
      return upstash(cmd);
    };
    const stripe = {
      getCheckout: async () => ({ status: 'complete', payment_status: 'paid', subscription: active, customer_details: {} }),
      getSubscription: async () => null
    };
    const svc = createBillingService({ upstash: racing, stripe, env: { STRIPE_PRICE_MONTHLY: 'price_m' }, sign: async () => 'lic' });
    await expect(svc.claim({ sessionId: 'cs_test_12345678' })).rejects.toThrow('subscription_refetch_failed');
    expect(status(map, acctId)).toBe('canceled');
  });

  it('版番号の無い古い台帳でも、claim と「この PC に移す」が今までどおり動く', async () => {
    const { map, upstash } = mem();
    const stripe = {
      getCheckout: async () => ({ status: 'complete', payment_status: 'paid', subscription: active, customer_details: {} }),
      getSubscription: async () => active
    };
    const svc = createBillingService({ upstash, stripe, env: { STRIPE_PRICE_MONTHLY: 'price_m' }, sign: async () => 'lic' });
    const c = await svc.claim({ sessionId: 'cs_test_12345678' });
    expect(c.status).toBe(200);
    expect((await svc.license({ code: c.body.code, device: DEV1 })).status).toBe(200);
    expect((await svc.devicesReset({ code: c.body.code })).status).toBe(200);
    expect((await svc.license({ code: c.body.code, device: DEV2 })).status).toBe(200);
    const acct = JSON.parse(map.get(billingKeys.account(sha256Hex('stripe:cus_1').slice(0, 32))));
    expect(acct.rev).toBeUndefined();
    expect(acct.status).toBe('active');
  });
});

describe('確保に負けた PC', () => {
  it('負けた側が登録を読む前に「この PC に移す」で登録が消えても、証明書が出るのは1台だけ', async () => {
    const { map, upstash } = mem();
    const code = 'G'.repeat(40);
    seed(map, code);
    const bindKey = billingKeys.deviceBind('a1');
    let lost = false;
    const racing = async (cmd) => {
      if (cmd[0] === 'GET' && cmd[1] === bindKey && lost) {
        lost = false;
        map.delete(bindKey); // 読む直前に reset が登録を消した
      }
      const r = await upstash(cmd);
      if (cmd[0] === 'SET' && cmd[1] === bindKey && r === null) lost = true;
      return r;
    };
    const svc = createBillingService({ upstash: racing, stripe: {}, env: {}, sign: async () => 'lic' });
    const rs = await Promise.all([
      svc.license({ code, device: DEV1 }),
      svc.license({ code, device: DEV2 })
    ]);
    const ok = rs.filter((r) => r.status === 200 && r.body.license).length;
    // 登録が消えたままなら、勝った側も署名の直前の見直しで出さない(2台に出さないことを優先。次に取りに来た PC が登録できる)
    expect(ok).toBeLessThanOrEqual(1);
  });

  it('登録済みの PC が証明書を出す途中で「この PC に移す」と別の PC の登録が挟まったら、前の PC には出さない', async () => {
    const { map, upstash } = mem();
    const code = 'H'.repeat(40);
    seed(map, code);
    const bindKey = billingKeys.deviceBind('a1');
    const svc0 = createBillingService({ upstash, stripe: {}, env: {}, sign: async () => 'lic' });
    expect((await svc0.license({ code, device: DEV1 })).body.license).toBeTruthy();
    const other = 'other-device-tag';
    let bindReads = 0;
    const racing = async (cmd) => {
      const r = await upstash(cmd);
      if (cmd[0] === 'GET' && cmd[1] === bindKey) {
        bindReads++;
        // 最初に登録を読んだあと、署名の前に reset と別 PC の登録が済んだ
        if (bindReads === 1) map.set(bindKey, other);
      }
      return r;
    };
    const svc = createBillingService({ upstash: racing, stripe: {}, env: {}, sign: async () => 'lic' });
    const r = await svc.license({ code, device: DEV1 });
    expect(r.status).toBe(409);
    expect(r.body.license).toBeFalsy();
  });
});

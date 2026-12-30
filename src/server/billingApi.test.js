import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import billingHandler, { readRawBody } from '../../api/billing.js';
import { DEVICE_RESET_INTERVAL_MS, deviceTagFor, verifyLicenseToken } from '../lib/supporterLicense.js';
import {
  billingKeys,
  createBillingService,
  isFirstMonthFreeCoupon,
  referralGiftCoupon,
  signLicense,
  stripeForm,
  verifyStripeSignature
} from './billingApi.js';

const NOW = Date.UTC(2026, 10, 6, 12);
const WH_SECRET = 'whsec_test';
const DEV1 = 'd'.repeat(24);
const DEV2 = 'e'.repeat(24);

function memUpstash() {
  const store = new Map();
  const fn = vi.fn(async ([op, key, ...rest]) => {
    if (op === 'GET') return store.has(key) ? store.get(key) : null;
    if (op === 'SET') {
      if (rest.includes('NX') && store.has(key)) return null;
      store.set(key, rest[0]);
      return 'OK';
    }
    if (op === 'EVAL') {
      // ['EVAL', script, '1', key, expected, next] 読んだときの中身のままなら書く
      const [, , , casKey, expected, next] = [op, key, ...rest];
      const cur = store.has(casKey) ? store.get(casKey) : null;
      if (cur === expected || (expected === '' && cur === null)) { store.set(casKey, next); return 1; }
      return 0;
    }
    if (op === 'DEL') return store.delete(key) ? 1 : 0;
    if (op === 'INCR') { const n = Number(store.get(key) || 0) + 1; store.set(key, String(n)); return n; }
    if (op === 'EXPIRE') return 1;
    throw new Error(`op ${op}`);
  });
  return { fn, store };
}

function sub(status, over = {}) {
  return {
    id: 'sub_1',
    customer: 'cus_1',
    status,
    current_period_end: Math.floor(NOW / 1000) + 365 * 86400,
    items: { data: [{ price: { id: 'price_y' } }] },
    ...over
  };
}

function fakeStripe(state) {
  return {
    configured: true,
    createCheckout: vi.fn(async (p) => ({ id: 'cs_test_abcdefgh', url: 'https://checkout.stripe.test/x', p })),
    getCheckout: vi.fn(async () => ({
      status: 'complete',
      payment_status: 'paid',
      subscription: state.sub,
      customer_details: { email: state.email || 'fan@example.com' }
    })),
    getSubscription: vi.fn(async () => state.sub),
    getEvent: vi.fn(async (id) => (state.events || {})[id] || null),
    getPaymentMethod: vi.fn(async (id) => {
      const pm = (state.pms || {})[id];
      if (!pm) throw new Error('stripe_404');
      return pm;
    }),
    getCoupon: vi.fn(async (id) => {
      const c = (state.coupons || {})[id];
      if (!c) throw new Error('stripe_404');
      return c;
    }),
    createPortal: vi.fn(async (p) => ({ url: `https://portal.stripe.test/${p.customer}` }))
  };
}

async function keyEnv() {
  const k = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', k.privateKey);
  return {
    env: {
      LICENSE_SIGNING_JWK: JSON.stringify({ d: jwk.d, x: jwk.x }),
      LICENSE_SIGNING_KID: 'k1',
      STRIPE_PRICE_MONTHLY: 'price_m',
      STRIPE_PRICE_YEARLY: 'price_y',
      STRIPE_WEBHOOK_SECRET: WH_SECRET
    },
    x: /** @type {string} */ (jwk.x)
  };
}

function signed(body, t = Math.floor(NOW / 1000)) {
  const v1 = createHmac('sha256', WH_SECRET).update(`${t}.${body}`).digest('hex');
  return `t=${t},v1=${v1}`;
}

async function setup() {
  const { env, x } = await keyEnv();
  const up = memUpstash();
  const state = { sub: sub('active') };
  const stripe = fakeStripe(state);
  let n = 0;
  const svc = createBillingService({
    upstash: up.fn,
    stripe,
    env,
    nowMs: () => NOW,
    newCode: () => `code${String(++n).padStart(40, '0')}`,
    sign: (p) => signLicense({ ...p, env })
  });
  return { svc, up, state, stripe, x };
}

describe('billingApi: 同じ Stripe アカウントの別サービスの購入', () => {
  it('追憶の価格を含まない契約はコードを出さず、台帳にも入れない', async () => {
    const { svc, state, up } = await setup();
    state.sub = sub('active', { items: { data: [{ price: { id: 'price_other_service' } }] } });
    const r = await svc.claim({ sessionId: 'cs_test_abcdefgh' });
    expect(r.status).toBe(404);
    expect(r.body.error).toBe('not_supporter');
    expect([...up.store.keys()].some((k) => k.startsWith('billing:acct:'))).toBe(false);
  });

  it('webhook で別サービスの契約が来ても、同じ顧客の追憶の契約は上書きされない', async () => {
    const { svc, state, up } = await setup();
    const a = await svc.claim({ sessionId: 'cs_test_abcdefgh' });
    expect(a.status).toBe(200);
    state.sub = sub('canceled', { id: 'sub_other', items: { data: [{ price: { id: 'price_other_service' } }] } });
    const body = JSON.stringify({ id: 'evt_other', type: 'customer.subscription.deleted', data: { object: { id: 'sub_other' } } });
    const w = await svc.webhook({ rawBody: body, signature: signed(body) });
    expect(w.status).toBe(200);
    const acct = JSON.parse([...up.store.entries()].find(([k]) => k.startsWith('billing:acct:'))[1]);
    expect(acct.status).toBe('active');
    expect(acct.subscriptionId).toBe('sub_1');
  });
});

describe('billingApi: 署名が合わない通知', () => {
  it('Stripe に実在するイベントなら、聞き直した中身で台帳を更新する', async () => {
    const { svc, state, up } = await setup();
    await svc.claim({ sessionId: 'cs_test_abcdefgh' });
    state.sub = sub('canceled');
    const real = { id: 'evt_realevent1', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1' } } };
    state.events = { evt_realevent1: real };
    const body = JSON.stringify(real);
    const w = await svc.webhook({ rawBody: body, signature: 't=1,v1=bad' });
    expect(w.status).toBe(200);
    const acct = JSON.parse([...up.store.entries()].find(([k]) => k.startsWith('billing:acct:'))[1]);
    expect(acct.status).toBe('canceled');
  });

  it('Stripe に無いイベント(偽の通知)は 400 で、台帳は変わらない', async () => {
    const { svc, state, up } = await setup();
    await svc.claim({ sessionId: 'cs_test_abcdefgh' });
    state.sub = sub('canceled');
    const body = JSON.stringify({ id: 'evt_forgedevent', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1' } } });
    const w = await svc.webhook({ rawBody: body, signature: 't=1,v1=bad' });
    expect(w.status).toBe(400);
    const acct = JSON.parse([...up.store.entries()].find(([k]) => k.startsWith('billing:acct:'))[1]);
    expect(acct.status).toBe('active');
  });
});

describe('billingApi: 支払い完了の URL を後から開き直す', () => {
  it('見せ直しの期間が過ぎた後は、コードを作り直さず 409。元のコードは使えるまま', async () => {
    const { svc, up } = await setup();
    const a = await svc.claim({ sessionId: 'cs_test_abcdefgh' });
    expect(a.status).toBe(200);
    // 24時間たって、見せ直し用の控えが消えた
    up.store.delete('billing:sescode:cs_test_abcdefgh');
    // 契約ごとの控えも同じ24時間で消える
    for (const k of [...up.store.keys()]) if (k.startsWith('billing:acctcode:')) up.store.delete(k);
    const b = await svc.claim({ sessionId: 'cs_test_abcdefgh' });
    expect(b.status).toBe(409);
    expect(b.body.error).toBe('code_already_issued');
    expect(b.body.code).toBeUndefined();
    const lic = await svc.license({ code: a.body.code, device: DEV1 });
    expect(lic.status).toBe(200);
    expect(lic.body.active).toBe(true);
  });
});

describe('billingApi: 申し込み→支払い直後→取り直し', () => {
  it('申し込みは年額を既定にし、戻り先は supporter 画面', async () => {
    const { svc, stripe } = await setup();
    const r = await svc.checkout({ plan: 'yearly' });
    expect(r.body.url).toContain('checkout.stripe.test');
    const p = stripe.createCheckout.mock.calls[0][0];
    expect(p.line_items[0].price).toBe('price_y');
    expect(p.success_url).toBe('https://app.tsuioku-no-kirameki.com/supporter?session_id={CHECKOUT_SESSION_ID}');
  });

  it('支払い直後にコードが出る(証明書は出さない)・読み直しても同じコード・拡張はコードで有効な証明書を取れる', async () => {
    const { svc, x, up } = await setup();
    const a = await svc.claim({ sessionId: 'cs_test_abcdefgh' });
    expect(a.status).toBe(200);
    expect(a.body.license).toBeUndefined();
    const b = await svc.claim({ sessionId: 'cs_test_abcdefgh' });
    expect(b.body.code).toBe(a.body.code);
    const lic = (await svc.license({ code: a.body.code, device: DEV1 })).body.license;
    const v = await verifyLicenseToken(lic, { nowMs: NOW, publicKeys: { k1: x } });
    expect(v.status).toBe('valid');
    expect(v.payload?.feat).toEqual(['marketing']);
    expect(v.payload?.dev).toBe(await deviceTagFor(DEV1));
    // サーバーにはコードそのものは残らない(ハッシュだけ・支払い直後の24時間の見せ直し用を除く)
    const acct = JSON.parse([...up.store.entries()].find(([k]) => k.startsWith('billing:acct:'))[1]);
    expect(JSON.stringify(acct)).not.toContain(a.body.code);
    expect(acct.email).toBe('fan@example.com');
    expect(acct.plan).toBe('yearly');
  });

  it('未払いのセッションはコードを出さない・形の違う ID は 400', async () => {
    const { svc, stripe } = await setup();
    stripe.getCheckout.mockResolvedValueOnce({ status: 'open', payment_status: 'unpaid' });
    expect((await svc.claim({ sessionId: 'cs_test_abcdefgh' })).status).toBe(402);
    expect((await svc.claim({ sessionId: '../x' })).status).toBe(400);
  });

  it('コードで証明書を取り直せる・解約後は出ない・知らないコードは 404', async () => {
    const { svc, state } = await setup();
    const { code } = (await svc.claim({ sessionId: 'cs_test_abcdefgh' })).body;
    expect((await svc.license({ code, device: DEV1 })).body.active).toBe(true);
    state.sub = sub('canceled');
    const raw = JSON.stringify({ id: 'evt_1', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1' } } });
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).status).toBe(200);
    const after = (await svc.license({ code, device: DEV1 })).body;
    expect(after.active).toBe(false);
    expect(after.license).toBeNull();
    expect((await svc.license({ code: 'z'.repeat(43), device: DEV1 })).status).toBe(404);
  });

  it('再請求中(past_due)は止めない', async () => {
    const { svc, state } = await setup();
    state.sub = sub('past_due');
    const { code } = (await svc.claim({ sessionId: 'cs_test_abcdefgh' })).body;
    expect((await svc.license({ code, device: DEV1 })).body.active).toBe(true);
  });

  it('顧客ポータルの URL を返す', async () => {
    const { svc } = await setup();
    const { code } = (await svc.claim({ sessionId: 'cs_test_abcdefgh' })).body;
    expect((await svc.portal({ code })).body.url).toBe('https://portal.stripe.test/cus_1');
  });
});

describe('billingApi: 1コード1台(v0.1.1896)', () => {
  it('最初の PC だけ通す・ほかの PC は 409・同じ PC は何度でも', async () => {
    const { svc } = await setup();
    const { code } = (await svc.claim({ sessionId: 'cs_test_abcdefgh' })).body;
    expect((await svc.license({ code, device: DEV1 })).status).toBe(200);
    const other = await svc.license({ code, device: DEV2 });
    expect(other.status).toBe(409);
    expect(other.body.error).toBe('device_limit');
    expect((await svc.license({ code, device: DEV1 })).body.active).toBe(true);
  });

  it('PC の印が無い・形が違うと 400', async () => {
    const { svc } = await setup();
    const { code } = (await svc.claim({ sessionId: 'cs_test_abcdefgh' })).body;
    expect((await svc.license({ code, device: '' })).status).toBe(400);
    expect((await svc.license({ code, device: 'short' })).status).toBe(400);
  });

  it('解約中は PC を覚えない(再開したら別の PC でも使える)', async () => {
    const { svc, state } = await setup();
    const { code } = (await svc.claim({ sessionId: 'cs_test_abcdefgh' })).body;
    state.sub = sub('canceled');
    const raw = JSON.stringify({ id: 'evt_c', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1' } } });
    await svc.webhook({ rawBody: raw, signature: signed(raw) });
    expect((await svc.license({ code, device: DEV1 })).body.active).toBe(false);
    state.sub = sub('active');
    const raw2 = JSON.stringify({ id: 'evt_r', type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } });
    await svc.webhook({ rawBody: raw2, signature: signed(raw2) });
    expect((await svc.license({ code, device: DEV2 })).body.active).toBe(true);
  });

  it('この PC に移す: 移すと新しい PC が通り、30日以内の2回目は 429', async () => {
    let t = NOW;
    const { env } = await keyEnv();
    const up = memUpstash();
    const state = { sub: sub('active') };
    const svc = createBillingService({
      upstash: up.fn,
      stripe: fakeStripe(state),
      env,
      nowMs: () => t,
      newCode: () => 'c'.repeat(43),
      sign: (p) => signLicense({ ...p, env })
    });
    const { code } = (await svc.claim({ sessionId: 'cs_test_abcdefgh' })).body;
    expect((await svc.devicesReset({ code })).status).toBe(200); // まだ PC が無い=何もしない(回数に数えない)
    expect((await svc.license({ code, device: DEV1 })).status).toBe(200);
    expect((await svc.devicesReset({ code })).status).toBe(200);
    expect((await svc.license({ code, device: DEV2 })).status).toBe(200);
    expect((await svc.license({ code, device: DEV1 })).status).toBe(409);
    t += 10 * 86400000;
    const again = await svc.devicesReset({ code });
    expect(again.status).toBe(429);
    expect(again.body.nextAtMs).toBe(NOW + DEVICE_RESET_INTERVAL_MS);
    t = NOW + DEVICE_RESET_INTERVAL_MS;
    expect((await svc.devicesReset({ code })).status).toBe(200);
    expect((await svc.devicesReset({ code: 'z'.repeat(43) })).status).toBe(404);
  });
});

describe('billingApi: Stripe の通知', () => {
  it('署名が違う・古い時刻は 400', async () => {
    const { svc } = await setup();
    const raw = JSON.stringify({ id: 'evt_x', type: 'invoice.paid', data: { object: {} } });
    expect((await svc.webhook({ rawBody: raw, signature: 't=1,v1=00' })).status).toBe(400);
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw, Math.floor(NOW / 1000) - 3600) })).status).toBe(400);
  });

  it('同じ通知が2回来ても1回分しか処理しない(冪等)', async () => {
    const { svc, stripe } = await setup();
    const raw = JSON.stringify({ id: 'evt_2', type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } });
    await svc.webhook({ rawBody: raw, signature: signed(raw) });
    const r = await svc.webhook({ rawBody: raw, signature: signed(raw) });
    expect(r.body.duplicate).toBe(true);
    expect(stripe.getSubscription).toHaveBeenCalledTimes(1);
  });

  it('★途中でサーバーが落ちても知らせを失わない: 処理中の再送は受け取らず、印の期限が切れたら処理する', async () => {
    const { svc, stripe, up } = await setup();
    const raw = JSON.stringify({ id: 'evt_dead', type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } });
    let reached = () => {};
    const inside = new Promise((r) => { reached = r; });
    stripe.getSubscription.mockImplementationOnce(() => { reached(); return new Promise(() => {}); }); // 返ってこない=ここで落ちた
    void svc.webhook({ rawBody: raw, signature: signed(raw) });
    await inside;
    const mark = up.fn.mock.calls.map(([c]) => c).find((c) => c[0] === 'SET' && c[1] === billingKeys.event('evt_dead'));
    expect(Number(mark[mark.indexOf('EX') + 1])).toBeLessThanOrEqual(600);
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).status).toBe(409);
    up.store.delete(billingKeys.event('evt_dead')); // 期限切れ
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).body).toEqual({ ok: true });
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).body.duplicate).toBe(true);
  });

  it('契約の更新中に PC の登録が入っても、登録を古い写しで消さない', async () => {
    const { svc, stripe, up, state } = await setup();
    const { body } = await svc.claim({ sessionId: 'cs_test_abcdefgh' });
    state.sub = sub('active', { metadata: { gift: 'first_month_free' }, default_payment_method: 'pm_race1', discounts: [] });
    stripe.getPaymentMethod.mockImplementationOnce(async () => {
      await svc.license({ code: body.code, device: DEV1 });
      return { card: { fingerprint: 'fp_race' } };
    });
    const raw = JSON.stringify({ id: 'evt_race', type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } });
    await svc.webhook({ rawBody: raw, signature: signed(raw) });
    const acct = [...up.store.values()].map((v) => { try { return JSON.parse(v); } catch { return null; } }).find((v) => v?.acctId);
    // 登録した PC は devbind に残る(この直しより前の登録は台帳の deviceTag)
    const bound = Boolean(acct.deviceTag) || [...up.store.keys()].some((k) => k.startsWith('billing:devbind:'));
    expect(bound).toBe(true);
    expect((await svc.license({ code: body.code, device: DEV2 })).status).toBe(409);
    expect((await svc.license({ code: body.code, device: DEV1 })).status).toBe(200);
  });

  it('処理に失敗したら印を消して Stripe に再送させる', async () => {
    const { svc, stripe, up } = await setup();
    stripe.getSubscription.mockRejectedValueOnce(new Error('stripe_500'));
    const raw = JSON.stringify({ id: 'evt_3', type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } });
    await expect(svc.webhook({ rawBody: raw, signature: signed(raw) })).rejects.toThrow();
    expect(up.store.has(billingKeys.event('evt_3'))).toBe(false);
  });
});

describe('billingApi: 部品', () => {
  it('stripeForm は入れ子を Stripe の形にする', () => {
    expect(stripeForm({ a: 1, line_items: [{ price: 'p', quantity: 1 }], expand: ['subscription'] }).toString()).toBe(
      'a=1&line_items%5B0%5D%5Bprice%5D=p&line_items%5B0%5D%5Bquantity%5D=1&expand%5B0%5D=subscription'
    );
  });
  it('verifyStripeSignature は複数の v1 のどれかが合えば通す', () => {
    const raw = '{}';
    const good = signed(raw).split(',')[1];
    expect(verifyStripeSignature({ rawBody: raw, header: `t=${Math.floor(NOW / 1000)},v1=ab,${good}`, secret: WH_SECRET, nowSec: Math.floor(NOW / 1000) })).toBe(true);
  });
});

describe('api/billing: 受け口', () => {
  const mkRes = () => {
    const r = { code: 0, body: undefined, headers: {} };
    r.setHeader = (k, v) => { r.headers[k] = v; };
    r.status = (c) => { r.code = c; return { json: (b) => { r.body = b; } }; };
    return r;
  };
  it('Stripe の鍵が無いあいだは 503(今の利用者に影響なし)', async () => {
    const res = mkRes();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await billingHandler({ method: 'POST', query: { action: 'license' }, headers: {}, body: {} }, res, { stripe: { configured: false } });
    log.mockRestore();
    expect(res.code).toBe(503);
  });
  it('生の本文は req.body より先に流れから読む(整形済みの本文をそのまま署名に使う)', async () => {
    const { Readable } = await import('node:stream');
    const pretty = '{\n  "id": "evt_1",\n  "type": "x"\n}';
    const req = Readable.from([Buffer.from(pretty)]);
    let touched = false;
    Object.defineProperty(req, 'body', { get() { touched = true; return JSON.parse(pretty); } });
    const raw = await readRawBody(req);
    expect(raw).toBe(pretty);
    expect(touched).toBe(false);
  });
  it('GET は 405', async () => {
    const res = mkRes();
    await billingHandler({ method: 'GET', query: {}, headers: {} }, res);
    expect(res.code).toBe(405);
  });
});

describe('billingApi: 紹介料', () => {
  function paidInvoice(over = {}) {
    return {
      id: 'in_abc123',
      currency: 'jpy',
      amount_paid: 980,
      created: 1_763_600_000,
      subscription: 'sub_1',
      parent: { subscription_details: { metadata: { source: 'tsuioku', ref: 'RH-1' } } },
      ...over
    };
  }

  async function wired() {
    const base = await setup();
    const calls = [];
    const fetchImpl = vi.fn(async (url, init) => {
      calls.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    });
    const svc = createBillingService({
      upstash: base.up.fn,
      stripe: base.stripe,
      env: {
        ...base.svc && {},
        LICENSE_SIGNING_JWK: (await keyEnv()).env.LICENSE_SIGNING_JWK,
        LICENSE_SIGNING_KID: 'k1',
        STRIPE_PRICE_MONTHLY: 'price_m',
        STRIPE_PRICE_YEARLY: 'price_y',
        STRIPE_WEBHOOK_SECRET: WH_SECRET,
        PARTNERSHIP_COMMISSION_URL: 'https://partner.example.test',
        PARTNERSHIP_COMMISSION_SECRET: 'secret-tsuioku'
      },
      nowMs: () => NOW,
      fetchImpl
    });
    return { ...base, svc, fetchImpl, calls };
  }

  it('Checkout は Subscription metadata に source と ref を載せ、client_reference_id は付けない', async () => {
    const { svc, stripe } = await setup();
    const r = await svc.checkout({ plan: 'yearly', ref: ' RH-1 ' });
    expect(r.status).toBe(200);
    const params = stripe.createCheckout.mock.calls[0][0];
    expect(params.subscription_data.metadata).toEqual({ source: 'tsuioku', ref: 'RH-1' });
    expect(params.client_reference_id).toBeUndefined();
    expect(stripeForm(params).get('subscription_data[metadata][source]')).toBe('tsuioku');
    expect(stripeForm(params).get('subscription_data[metadata][ref]')).toBe('RH-1');
    expect(stripeForm(params).has('client_reference_id')).toBe(false);
    const bare = await svc.checkout({ plan: 'yearly', ref: '壊れたコード' });
    expect(bare.status).toBe(200);
    expect(stripe.createCheckout.mock.calls[1][0].subscription_data.metadata).toEqual({ source: 'tsuioku' });
  });

  it('ギフトパス: 紹介コード付きの月額だけ初月無料クーポンを付け、プロモコード欄を外す', async () => {
    const { svc, stripe } = await setup();
    expect(referralGiftCoupon({ plan: 'monthly', hasRef: true, env: { STRIPE_REFERRAL_FIRST_MONTH_COUPON: 'tsuioku_gift_1m' } })).toBe('tsuioku_gift_1m');
    expect(referralGiftCoupon({ plan: 'yearly', hasRef: true, env: { STRIPE_REFERRAL_FIRST_MONTH_COUPON: 'tsuioku_gift_1m' } })).toBeNull();
    expect(referralGiftCoupon({ plan: 'monthly', hasRef: false, env: { STRIPE_REFERRAL_FIRST_MONTH_COUPON: 'tsuioku_gift_1m' } })).toBeNull();
    expect(referralGiftCoupon({ plan: 'monthly', hasRef: true, env: {} })).toBeNull();
    expect(referralGiftCoupon({ plan: 'monthly', hasRef: true, env: { STRIPE_REFERRAL_FIRST_MONTH_COUPON: 'bad id!' } })).toBeNull();
    // 未設定の環境では今までどおり（setup の env にクーポンは無い）
    await svc.checkout({ plan: 'monthly', ref: 'RH-1' });
    const p0 = stripe.createCheckout.mock.calls[0][0];
    expect(p0.discounts).toBeUndefined();
    expect(p0.allow_promotion_codes).toBe('true');
  });

  it('ギフトパス: クーポンが設定された環境では、申し込みに2か月目無料の印を付ける（初月は割引しない）', async () => {
    const base = await setup();
    const stripe = fakeStripe({ ...base.state, coupons: { tsuioku_gift_1m: { id: 'tsuioku_gift_1m', valid: true, duration: 'once', percent_off: 100 } } });
    const svc = createBillingService({
      upstash: base.up.fn,
      stripe,
      env: { STRIPE_PRICE_MONTHLY: 'price_m', STRIPE_PRICE_YEARLY: 'price_y', STRIPE_REFERRAL_FIRST_MONTH_COUPON: 'tsuioku_gift_1m' },
      nowMs: () => NOW,
      verifyReferrer: async () => true
    });
    expect((await svc.offer({ ref: 'RH-1' })).body.gift).toBe('second_month_free');
    expect((await svc.offer({})).body.gift).toBeNull();
    const r = await svc.checkout({ plan: 'monthly', ref: 'RH-1' });
    expect(r.body.gift).toBe('second_month_free');
    const p = stripe.createCheckout.mock.calls[0][0];
    // 2か月目無料: 申し込みでは割引を付けない（初月は払う）。印だけ付けて、最初の支払いのあと webhook がクーポンを付ける
    expect(p.discounts).toBeUndefined();
    expect(p.allow_promotion_codes).toBeUndefined();
    expect(p.subscription_data.metadata).toEqual({ source: 'tsuioku', ref: 'RH-1', gift: 'second_month_free' });
    const plain = await svc.checkout({ plan: 'monthly' });
    expect(plain.body.gift).toBeNull();
    expect(stripe.createCheckout.mock.calls[1][0].discounts).toBeUndefined();
    const yearly = await svc.checkout({ plan: 'yearly', ref: 'RH-1' });
    expect(yearly.body.gift).toBeNull();
  });

  it('ギフトパス: 環境変数があっても Stripe で使えるクーポンと確かめられないときは「無料」と言わず、割引も付けない', async () => {
    const env = { STRIPE_PRICE_MONTHLY: 'price_m', STRIPE_PRICE_YEARLY: 'price_y', STRIPE_REFERRAL_FIRST_MONTH_COUPON: 'tsuioku_gift_1m' };
    const cases = [
      undefined, // Stripe にクーポンが無い（未作成）
      { valid: false, duration: 'once', percent_off: 100 }, // 期限切れ・使い切り
      { valid: true, duration: 'once', percent_off: 50 }, // 半額＝無料ではない
      { valid: true, duration: 'forever', percent_off: 100 }, // ずっと無料＝初月だけではない
      { valid: true, duration: 'once', amount_off: 980, currency: 'jpy' } // 金額引き（percent_off なし）
    ];
    for (const coupon of cases) {
      const base = await setup();
      const stripe = fakeStripe({ ...base.state, coupons: coupon ? { tsuioku_gift_1m: coupon } : {} });
      const svc = createBillingService({ upstash: base.up.fn, stripe, env, nowMs: () => NOW, verifyReferrer: async () => true });
      expect((await svc.offer({ ref: 'RH-1' })).body.gift).toBeNull();
      const r = await svc.checkout({ plan: 'monthly', ref: 'RH-1' });
      expect(r.status).toBe(200);
      expect(r.body.gift).toBeNull();
      const p = stripe.createCheckout.mock.calls[0][0];
      expect(p.discounts).toBeUndefined();
      expect(p.allow_promotion_codes).toBe('true');
      expect(p.subscription_data.metadata).toEqual({ source: 'tsuioku', ref: 'RH-1' });
    }
  });

  it('ギフトパス: クーポンの確認は5分覚え、Stripe へ毎回聞かない', async () => {
    const base = await setup();
    let t = NOW;
    const stripe = fakeStripe({ ...base.state, coupons: { g1: { valid: true, duration: 'once', percent_off: 100 } } });
    const svc = createBillingService({
      upstash: base.up.fn,
      stripe,
      env: { STRIPE_PRICE_MONTHLY: 'price_m', STRIPE_PRICE_YEARLY: 'price_y', STRIPE_REFERRAL_FIRST_MONTH_COUPON: 'g1' },
      nowMs: () => t,
      verifyReferrer: async () => true
    });
    await svc.offer({ ref: 'RH-1' });
    await svc.offer({ ref: 'RH-2' });
    await svc.checkout({ plan: 'monthly', ref: 'RH-1' });
    expect(stripe.getCoupon).toHaveBeenCalledTimes(1);
    t += 5 * 60 * 1000 + 1;
    await svc.offer({ ref: 'RH-1' });
    expect(stripe.getCoupon).toHaveBeenCalledTimes(2);
  });

  it('ギフトパス: 台帳に実在する紹介者のコードだけ初月無料（適当なコードは割引なし・申し込みは通す）', async () => {
    const base = await setup();
    const stripe = fakeStripe({ ...base.state, coupons: { tsuioku_gift_1m: { id: 'tsuioku_gift_1m', valid: true, duration: 'once', percent_off: 100 } } });
    const verifyReferrer = vi.fn(async (ref) => ref.toUpperCase() === 'RH-REAL');
    const svc = createBillingService({
      upstash: base.up.fn,
      stripe,
      env: { STRIPE_PRICE_MONTHLY: 'price_m', STRIPE_PRICE_YEARLY: 'price_y', STRIPE_REFERRAL_FIRST_MONTH_COUPON: 'tsuioku_gift_1m' },
      nowMs: () => NOW,
      verifyReferrer
    });
    expect((await svc.offer({ ref: 'RH-REAL' })).body.gift).toBe('second_month_free');
    expect((await svc.offer({ ref: 'abc' })).body.gift).toBeNull();
    const fake = await svc.checkout({ plan: 'monthly', ref: 'abc' });
    expect(fake.status).toBe(200);
    expect(fake.body.gift).toBeNull();
    const p = stripe.createCheckout.mock.calls[0][0];
    expect(p.discounts).toBeUndefined();
    expect(p.allow_promotion_codes).toBe('true');
    // コードは metadata に残す（紹介料は台帳が判断する）
    expect(p.subscription_data.metadata).toEqual({ source: 'tsuioku', ref: 'abc' });
    const real = await svc.checkout({ plan: 'monthly', ref: 'RH-REAL' });
    expect(real.body.gift).toBe('second_month_free');
    // 年額・コードなしは台帳に聞かない
    verifyReferrer.mockClear();
    await svc.checkout({ plan: 'yearly', ref: 'RH-REAL' });
    await svc.offer({});
    expect(verifyReferrer).not.toHaveBeenCalled();
  });

  it('ギフトパス: 紹介者の確認は実在10分・いない1分覚える。確認で例外なら付けない', async () => {
    const base = await setup();
    let t = NOW;
    const stripe = fakeStripe({ ...base.state, coupons: { g1: { valid: true, duration: 'once', percent_off: 100 } } });
    let realNow = false;
    const verifyReferrer = vi.fn(async () => realNow);
    const svc = createBillingService({
      upstash: base.up.fn,
      stripe,
      env: { STRIPE_PRICE_MONTHLY: 'price_m', STRIPE_PRICE_YEARLY: 'price_y', STRIPE_REFERRAL_FIRST_MONTH_COUPON: 'g1' },
      nowMs: () => t,
      verifyReferrer
    });
    expect((await svc.offer({ ref: 'RH-NEW' })).body.gift).toBeNull();
    realNow = true;
    expect((await svc.offer({ ref: 'rh-new' })).body.gift).toBeNull(); // 1分は覚えている
    expect(verifyReferrer).toHaveBeenCalledTimes(1);
    t += 60 * 1000 + 1;
    expect((await svc.offer({ ref: 'RH-NEW' })).body.gift).toBe('second_month_free');
    t += 9 * 60 * 1000;
    realNow = false;
    expect((await svc.offer({ ref: 'RH-NEW' })).body.gift).toBe('second_month_free'); // 10分以内
    expect(verifyReferrer).toHaveBeenCalledTimes(2);
    const boom = createBillingService({
      upstash: base.up.fn,
      stripe,
      env: { STRIPE_PRICE_MONTHLY: 'price_m', STRIPE_PRICE_YEARLY: 'price_y', STRIPE_REFERRAL_FIRST_MONTH_COUPON: 'g1' },
      nowMs: () => t,
      verifyReferrer: async () => { throw new Error('down'); }
    });
    expect((await boom.offer({ ref: 'RH-NEW' })).body.gift).toBeNull();
  });

  it('ギフトパス: クーポンの形の判定', () => {
    expect(isFirstMonthFreeCoupon({ valid: true, duration: 'once', percent_off: 100 })).toBe(true);
    expect(isFirstMonthFreeCoupon(null)).toBe(false);
    expect(isFirstMonthFreeCoupon({ duration: 'once', percent_off: 100 })).toBe(false);
  });

  it('支払った請求を1回送り、0円と紹介なしは送らない', async () => {
    const { svc, fetchImpl, calls } = await wired();
    const raw = JSON.stringify({ id: 'evt_paid', type: 'invoice.paid', data: { object: paidInvoice() } });
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].eventId).toBe('in_abc123');
    const again = JSON.stringify({ id: 'evt_paid', type: 'invoice.paid', data: { object: paidInvoice() } });
    expect((await svc.webhook({ rawBody: again, signature: signed(again) })).body.duplicate).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const zero = JSON.stringify({ id: 'evt_zero', type: 'invoice.payment_succeeded', data: { object: paidInvoice({ id: 'in_zero', amount_paid: 0 }) } });
    expect((await svc.webhook({ rawBody: zero, signature: signed(zero) })).status).toBe(200);
    const none = JSON.stringify({
      id: 'evt_none',
      type: 'invoice.paid',
      data: { object: paidInvoice({ id: 'in_none', parent: { subscription_details: { metadata: { source: 'tsuioku' } } } }) }
    });
    expect((await svc.webhook({ rawBody: none, signature: signed(none) })).status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('紹介料の送信に失敗したら印を消して再送できる', async () => {
    const { svc, up, fetchImpl } = await wired();
    fetchImpl.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ ok: false }) });
    const raw = JSON.stringify({ id: 'evt_retry', type: 'invoice.paid', data: { object: paidInvoice() } });
    await expect(svc.webhook({ rawBody: raw, signature: signed(raw) })).rejects.toThrow('commission_http_500');
    expect(up.store.has(billingKeys.event('evt_retry'))).toBe(false);
    fetchImpl.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true }) });
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).status).toBe(200);
  });

  it('返金は同じ webhook から台帳へ届く', async () => {
    const { svc, stripe, calls } = await wired();
    stripe.getInvoice = vi.fn(async () => paidInvoice());
    const raw = JSON.stringify({
      id: 'evt_refund',
      type: 'charge.refunded',
      data: { object: { invoice: 'in_abc123', amount_refunded: 980 } }
    });
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).status).toBe(200);
    expect(calls.map((c) => c.refundedAmountYen)).toEqual([undefined, 980]);
  });

  it('受け口は checkout の ref をそのまま渡す', async () => {
    const { env } = await keyEnv();
    const stripe = fakeStripe({ sub: sub('active') });
    const res = { code: 0, body: undefined, headers: {}, setHeader() {}, status(c) { this.code = c; return { json: (b) => { this.body = b; } }; } };
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await billingHandler(
      { method: 'POST', query: { action: 'checkout' }, headers: {}, body: JSON.stringify({ plan: 'monthly', ref: 'RH-9' }) },
      res,
      { stripe, service: { env, upstash: memUpstash().fn } }
    );
    log.mockRestore();
    expect(res.code).toBe(200);
    expect(stripe.createCheckout.mock.calls[0][0].subscription_data.metadata).toEqual({ source: 'tsuioku', ref: 'RH-9' });
  });

  it('★2026-12-05: 申し込み画面づくりは送信元ごとに1時間の上限まで(Stripe を叩き続けさせない)・別の送信元は通る', async () => {
    const { BILLING_HOURLY_LIMITS } = await import('../../api/billing.js');
    const { env } = await keyEnv();
    const stripe = fakeStripe({ sub: sub('active') });
    const mem = memUpstash();
    const mk = () => ({ code: 0, body: undefined, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return { json: (b) => { this.body = b; } }; } });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const go = async (ip) => {
      const res = mk();
      await billingHandler(
        { method: 'POST', query: { action: 'checkout' }, headers: { 'x-forwarded-for': ip }, body: JSON.stringify({ plan: 'yearly' }) },
        res,
        { stripe, service: { env, upstash: mem.fn } }
      );
      return res;
    };
    for (let i = 0; i < BILLING_HOURLY_LIMITS.checkout; i++) expect((await go('5.5.5.5')).code).toBe(200);
    const ng = await go('5.5.5.5');
    expect(ng.code).toBe(429);
    expect(Number(ng.headers['Retry-After'])).toBeGreaterThan(0);
    expect(stripe.createCheckout).toHaveBeenCalledTimes(BILLING_HOURLY_LIMITS.checkout);
    expect((await go('6.6.6.6')).code).toBe(200);
    log.mockRestore();
    // webhook は Stripe からなので数えない
    expect(BILLING_HOURLY_LIMITS.webhook).toBeUndefined();
  });

  it('★2026-12-05: 500 の本文に Stripe の応答番号などの例外の文言を出さない', async () => {
    const { env } = await keyEnv();
    const stripe = fakeStripe({ sub: sub('active') });
    stripe.createCheckout = vi.fn(async () => { throw new Error('stripe_401'); });
    const res = { code: 0, body: undefined, headers: {}, setHeader() {}, status(c) { this.code = c; return { json: (b) => { this.body = b; } }; } };
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await billingHandler({ method: 'POST', query: { action: 'checkout' }, headers: {}, body: '{}' }, res, { stripe, service: { env, upstash: memUpstash().fn } });
    log.mockRestore();
    expect(res.code).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('stripe_401');
  });
});

describe('billingApi: ギフトパス(初月無料)は1人1回(2026-12-05)', () => {
  const giftSub = (id, customer, pm, over = {}) => sub('active', {
    id,
    customer,
    default_payment_method: pm,
    items: { data: [{ price: { id: 'price_m' } }] },
    metadata: { source: 'tsuioku', ref: 'RH-1', gift: 'first_month_free' },
    ...over
  });
  const pms = { pm_cardA1: { card: { fingerprint: 'Fp1aBcDeFgHiJkLm' } }, pm_cardA2: { card: { fingerprint: 'Fp1aBcDeFgHiJkLm' } }, pm_cardB: { card: { fingerprint: 'Fp2zYxWvUtSrQpOn' } } };
  async function giftSetup() {
    const base = await setup();
    base.state.pms = pms;
    return base;
  }
  const paidInvoice = (subId, yen) => JSON.stringify({
    id: `evt_paid_${subId}_${yen}`,
    type: 'invoice.paid',
    data: { object: { id: `in_${subId}_${yen}`, subscription: subId, amount_paid: yen } }
  });

  it('★1回目はそのままサポーター(手間ゼロ)・台帳にはカードとメールのハッシュだけ残る', async () => {
    const { svc, state, up } = await giftSetup();
    state.sub = giftSub('sub_g1', 'cus_g1', 'pm_cardA1');
    const a = await svc.claim({ sessionId: 'cs_test_gift0001' });
    expect(a.status).toBe(200);
    expect(a.body.giftHold).toBeUndefined();
    expect((await svc.license({ code: a.body.code, device: DEV1 })).body.active).toBe(true);
    const keys = [...up.store.keys()].filter((k) => k.startsWith('billing:giftuse:'));
    expect(keys.map((k) => k.split(':')[2]).sort()).toEqual(['card', 'email']);
    expect(keys.some((k) => k.includes('Fp1aBcDeFgHiJkLm') || k.includes('fan@example.com'))).toBe(false);
  });

  it('★同じカードで解約→申し込み直し: コードは出すが、サポーターは最初の有料の支払いから(追加の請求はしない)', async () => {
    const { svc, state, stripe } = await giftSetup();
    state.sub = giftSub('sub_g1', 'cus_g1', 'pm_cardA1');
    await svc.claim({ sessionId: 'cs_test_gift0001' });
    state.sub = giftSub('sub_g2', 'cus_g2', 'pm_cardA2');
    state.email = 'other@example.com';
    const b = await svc.claim({ sessionId: 'cs_test_gift0002' });
    expect(b.status).toBe(200);
    expect(b.body.giftHold).toBe(true);
    expect(b.body.startsAtMs).toBe(state.sub.current_period_end * 1000);
    const held = await svc.license({ code: b.body.code, device: DEV1 });
    expect(held.body).toMatchObject({ active: false, license: null, giftHold: true });
    // 0円の請求(初月)では解けない
    let raw = paidInvoice('sub_g2', 0);
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).status).toBe(200);
    expect((await svc.license({ code: b.body.code, device: DEV1 })).body.active).toBe(false);
    // 最初の有料の支払いで使えるようになる
    raw = paidInvoice('sub_g2', 980);
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).status).toBe(200);
    const ok = await svc.license({ code: b.body.code, device: DEV1 });
    expect(ok.body.active).toBe(true);
    expect(ok.body.giftHold).toBeUndefined();
    // その後に契約の通知が来ても保留に戻らない
    raw = JSON.stringify({ id: 'evt_sub_g2_upd', type: 'customer.subscription.updated', data: { object: { id: 'sub_g2' } } });
    await svc.webhook({ rawBody: raw, signature: signed(raw) });
    expect((await svc.license({ code: b.body.code, device: DEV1 })).body.active).toBe(true);
    // ★勝手に請求を作らない
    expect(Object.keys(stripe).filter((k) => /invoice|charge|payment_intent/i.test(k) && k !== 'getInvoice')).toEqual([]);
  });

  it('★支払いの知らせと契約の知らせが重なっても、払った人の保留が戻らない', async () => {
    const { svc, state, stripe } = await giftSetup();
    state.sub = giftSub('sub_g1', 'cus_g1', 'pm_cardA1');
    await svc.claim({ sessionId: 'cs_test_gift0001' });
    state.sub = giftSub('sub_g2', 'cus_g2', 'pm_missing');
    state.email = 'fan@example.com';
    const b = await svc.claim({ sessionId: 'cs_test_gift0002' });
    expect(b.body.giftHold).toBe(true);
    // 契約の知らせがカードを Stripe に聞いている間に、有料の支払いの知らせが先に終わる
    const slow = stripe.getPaymentMethod;
    let first = true;
    stripe.getPaymentMethod = async (...args) => {
      if (first) {
        first = false;
        const paid = paidInvoice('sub_g2', 980);
        await svc.webhook({ rawBody: paid, signature: signed(paid) });
      }
      return slow(...args);
    };
    const raw = JSON.stringify({ id: 'evt_sub_g2_race', type: 'customer.subscription.updated', data: { object: { id: 'sub_g2' } } });
    await svc.webhook({ rawBody: raw, signature: signed(raw) });
    expect(first).toBe(false);
    expect((await svc.license({ code: b.body.code, device: DEV1 })).body.active).toBe(true);
  });

  it('★カードを替えても同じメール(大文字・空白の違いも同じ)なら2回目', async () => {
    const { svc, state } = await giftSetup();
    state.sub = giftSub('sub_g1', 'cus_g1', 'pm_cardA1');
    await svc.claim({ sessionId: 'cs_test_gift0001' });
    state.sub = giftSub('sub_g3', 'cus_g3', 'pm_cardB');
    state.email = '  FAN@Example.com ';
    expect((await svc.claim({ sessionId: 'cs_test_gift0003' })).body.giftHold).toBe(true);
  });

  it('カードもメールも違う人は1回目として扱う・同じ人でもギフトなしの申し込みは止めない', async () => {
    const { svc, state } = await giftSetup();
    state.sub = giftSub('sub_g1', 'cus_g1', 'pm_cardA1');
    await svc.claim({ sessionId: 'cs_test_gift0001' });
    state.sub = giftSub('sub_g4', 'cus_g4', 'pm_cardB');
    state.email = 'new@example.com';
    expect((await svc.claim({ sessionId: 'cs_test_gift0004' })).body.giftHold).toBeUndefined();
    state.sub = sub('active', { id: 'sub_g5', customer: 'cus_g5', default_payment_method: 'pm_cardA2', items: { data: [{ price: { id: 'price_m' } }] }, metadata: { source: 'tsuioku' } });
    state.email = 'fan@example.com';
    const plain = await svc.claim({ sessionId: 'cs_test_gift0005' });
    expect(plain.body.giftHold).toBeUndefined();
    expect((await svc.license({ code: plain.body.code, device: DEV1 })).body.active).toBe(true);
  });

  it('同じ契約の通知が何度来ても自分自身を「2回目」と数えない(webhook が先・claim が後でも)', async () => {
    const { svc, state } = await giftSetup();
    state.sub = giftSub('sub_g1', 'cus_g1', 'pm_cardA1');
    const raw = JSON.stringify({ id: 'evt_g1_created', type: 'customer.subscription.created', data: { object: { id: 'sub_g1' } } });
    await svc.webhook({ rawBody: raw, signature: signed(raw) });
    const a = await svc.claim({ sessionId: 'cs_test_gift0001' });
    expect(a.body.giftHold).toBeUndefined();
    expect((await svc.license({ code: a.body.code, device: DEV1 })).body.active).toBe(true);
  });

  it('カードが読めないときは止めない側に倒す(正当な人を止めない)', async () => {
    const { svc, state } = await giftSetup();
    state.sub = giftSub('sub_g1', 'cus_g1', 'pm_cardA1');
    await svc.claim({ sessionId: 'cs_test_gift0001' });
    state.sub = giftSub('sub_g6', 'cus_g6', 'pm_missing');
    state.email = 'someone@example.com';
    expect((await svc.claim({ sessionId: 'cs_test_gift0006' })).body.giftHold).toBeUndefined();
  });
});

describe('billingApi: 紹介ギフト「2か月目無料」(2026-12-09・初月は払う)', () => {
  async function svcWithCoupon() {
    const { env } = await keyEnv();
    const up = memUpstash();
    const state = { sub: null, pms: { pm_A: { card: { fingerprint: 'Fp1aBcDeFgHiJkLm' } }, pm_A2: { card: { fingerprint: 'Fp1aBcDeFgHiJkLm' } } }, coupons: { gift1: { id: 'gift1', valid: true, duration: 'once', percent_off: 100 } } };
    const stripe = { ...fakeStripe(state), updateSubscription: vi.fn(async (id, p) => ({ id, ...p })) };
    const svc = createBillingService({
      upstash: up.fn, stripe, nowMs: () => NOW,
      env: { ...env, STRIPE_PRICE_MONTHLY: 'price_m', STRIPE_REFERRAL_FIRST_MONTH_COUPON: 'gift1' },
      verifyReferrer: async () => true
    });
    return { svc, state, stripe, up };
  }
  const s2 = (id, pm, md = {}) => sub('active', { id, customer: `cus_${id}`, default_payment_method: pm, items: { data: [{ price: { id: 'price_m' } }] }, metadata: { source: 'tsuioku', ref: 'RH-1', gift: 'second_month_free', ...md } });
  const paid = (subId, yen, n = 1) => JSON.stringify({ id: `evt_${subId}_${yen}_${n}`, type: 'invoice.paid', data: { object: { id: `in_${subId}_${yen}_${n}`, subscription: subId, amount_paid: yen, customer_email: 'fan@example.com' } } });

  it('最初の有料の支払い(980円)のあとにクーポンを付ける。0円の請求・付けたあとは付けない', async () => {
    const { svc, state, stripe } = await svcWithCoupon();
    state.sub = s2('sub_a', 'pm_A');
    let raw = paid('sub_a', 0);
    await svc.webhook({ rawBody: raw, signature: signed(raw) });
    expect(stripe.updateSubscription).not.toHaveBeenCalled();
    raw = paid('sub_a', 980);
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).status).toBe(200);
    expect(stripe.updateSubscription).toHaveBeenCalledWith('sub_a', { coupon: 'gift1', metadata: { gift_applied: 'second_month' } });
    state.sub = s2('sub_a', 'pm_A', { gift_applied: 'second_month' });
    raw = paid('sub_a', 980, 3);
    await svc.webhook({ rawBody: raw, signature: signed(raw) });
    expect(stripe.updateSubscription).toHaveBeenCalledTimes(1);
  });

  it('同じカードで2人目 → クーポンは付けない(1人1回)。ギフトの印が無い契約にも付けない', async () => {
    const { svc, state, stripe } = await svcWithCoupon();
    state.sub = s2('sub_a', 'pm_A');
    let raw = paid('sub_a', 980);
    await svc.webhook({ rawBody: raw, signature: signed(raw) });
    state.sub = s2('sub_b', 'pm_A2');
    raw = paid('sub_b', 980);
    await svc.webhook({ rawBody: raw, signature: signed(raw) });
    expect(stripe.updateSubscription).toHaveBeenLastCalledWith('sub_b', { metadata: { gift_applied: 'repeat' } });
    stripe.updateSubscription.mockClear();
    state.sub = sub('active', { id: 'sub_c', customer: 'cus_c', items: { data: [{ price: { id: 'price_m' } }] }, metadata: { source: 'tsuioku' } });
    raw = paid('sub_c', 980);
    await svc.webhook({ rawBody: raw, signature: signed(raw) });
    expect(stripe.updateSubscription).not.toHaveBeenCalled();
  });

  it('クーポンを付けるのに1回失敗しても、その場で付け直す(約束の2か月目無料を落とさない)', async () => {
    const { svc, state, stripe } = await svcWithCoupon();
    stripe.updateSubscription.mockRejectedValueOnce(new Error('stripe_500'));
    state.sub = s2('sub_a', 'pm_A');
    const raw = paid('sub_a', 980);
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).status).toBe(200);
    expect(stripe.updateSubscription).toHaveBeenCalledTimes(2);
    expect(stripe.updateSubscription).toHaveBeenLastCalledWith('sub_a', { coupon: 'gift1', metadata: { gift_applied: 'second_month' } });
  });

  it('クーポンを付けるのに失敗しても、支払いの記録(webhook)は成功で返す', async () => {
    const { svc, state, stripe } = await svcWithCoupon();
    stripe.updateSubscription.mockRejectedValue(new Error('stripe_403'));
    state.sub = s2('sub_a', 'pm_A');
    const raw = paid('sub_a', 980);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await svc.webhook({ rawBody: raw, signature: signed(raw) })).status).toBe(200);
    warn.mockRestore();
  });
});

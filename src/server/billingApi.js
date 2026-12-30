// @ts-nocheck
/* global process, Buffer -- サーバー(Vercel 関数)専用の部品。api/ と同じく env を読む */
/**
 * サポーター(有料=マーケ HTML)の「権利の台帳」(v0.1.1893・課金 第2段)。
 *   設計書: https://claude.ai/artifact/QeyGHyBALbVdn4bERUFhN4
 *
 * ★100年後も安心のための約束(この箱の形を決めている):
 *   - 「誰がいつまでサポーターか」は自分の台帳(Upstash)が正本。Stripe は台帳を更新する入口の1つ
 *     (provider: 'stripe')。決済会社を足す・替えるときは入口を足すだけで、拡張と証明書は変えない。
 *   - 台帳には TTL を付けない(解約しても記録は残す=再開・返金・問い合わせに答えられる)。
 *   - 本人の目印は「サポーターのコード」(支払い直後に1回だけ見せる)。サーバーにはハッシュだけ残す。
 *     メールアドレスは取り戻し(第3段以降)のために台帳に残す。カード番号は Stripe だけが持つ。
 *   - Stripe からの通知(webhook)は何度来ても結果が同じ(冪等)。状態は通知の中身ではなく、
 *     そのつど Stripe に聞き直した最新の契約から決める(順番が入れ替わっても壊れない)。
 *   - 決済会社への通信は SDK を使わず REST(依存を増やさない=何年たってもビルドが壊れにくい)。
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { invoiceSubscriptionId, subscriptionMetadata } from '../lib/referralAttribution.js';
import { isRealReferrerCode, reportPaidInvoice, reportRefundedCharge } from './partnershipCommission.js';
import {
  DEVICE_RESET_INTERVAL_MS,
  FEATURE_MARKETING,
  LICENSE_TTL_MS,
  bytesToBase64url,
  deviceTagFor,
  encodeLicenseBody,
  isValidDeviceId,
  isValidSupporterCode
} from '../lib/supporterLicense.js';

/** 台帳のキー名(Upstash)。 */
export const billingKeys = Object.freeze({
  account: (acctId) => `billing:acct:${acctId}`,
  code: (codeHash) => `billing:code:${codeHash}`,
  customer: (provider, customerId) => `billing:cust:${provider}:${customerId}`,
  sessionCode: (sessionId) => `billing:sescode:${sessionId}`,
  /** 最初に証明書を取りに来た PC の印(1コード1台)。同時に来ても SET NX で1台だけ確保する。登録した PC の正本でもある。 */
  deviceBind: (acctId) => `billing:devbind:${acctId}`,
  /** この契約に出したコード(契約ごとに1つ)。契約単位で SET NX して確保し、見せ直しの期間(24時間)だけ置く。 */
  accountCode: (acctId) => `billing:acctcode:${acctId}`,
  /** この契約にコードを出した印(コードのハッシュ)。TTL なし。台帳の codeHash を書かずに「もう出した」を残す。 */
  codeIssued: (acctId) => `billing:codeissued:${acctId}`,
  event: (eventId) => `billing:evt:${eventId}`,
  /** ギフトパス(初月無料)を一度使った印。kind = 'card'(カードの指紋)| 'email'。値は最初に使った契約 ID。TTL なし。 */
  giftUse: (kind, hash) => `billing:giftuse:${kind}:${hash}`
});

/** 契約の metadata に付く「ギフトパスで申し込んだ」印(checkout が付ける)。 */
export const GIFT_FIRST_MONTH_FREE = 'first_month_free';
/**
 * 2026-12-09〜 のギフトパス: 初月は払ってもらい、2か月目を無料にする（りんく「初月だけで止めると赤字とかそういうのはやめて」）。
 * 申し込みでは割引を付けず、metadata.gift にこの印を付ける。最初の有料の支払い(invoice.paid)のあと、
 * webhook がサブスクにクーポン(1回だけ・100%)を付ける＝次の請求(2か月目)が0円になる。
 * 1人1回: カードの指紋とメールのハッシュ(checkGiftUse)。2回目と分かったらクーポンは付けない。
 * 旧 first_month_free の契約(〜2026-12-09 に申し込んだ人)は、これまでどおりの扱い(giftHold)のまま。
 */
export const GIFT_SECOND_MONTH_FREE = 'second_month_free';

/** 使える契約の状態(Stripe の subscription.status)。past_due は再請求中なので止めない。 */
const ENTITLED_STATUSES = new Set(['active', 'trialing', 'past_due']);

/** 同じ通知を受け取ったと覚えておく期間(Stripe の再送は最長3日)。 */
const EVENT_SEEN_TTL_SECONDS = 7 * 24 * 60 * 60;
/** 処理中の印と、その期限(サーバーの1回の実行の上限より長く、Stripe の次の再送より短い)。 */
const EVENT_DOING = 'doing';
const EVENT_DOING_TTL_SECONDS = 5 * 60;
/** 支払い直後の画面を読み直したときに同じコードを見せる期間。 */
const SESSION_CODE_TTL_SECONDS = 24 * 60 * 60;
/** webhook の時刻のずれの許容(Stripe の既定と同じ5分)。 */
const WEBHOOK_TOLERANCE_SEC = 300;

export function sha256Hex(s) {
  return createHash('sha256').update(String(s)).digest('hex');
}

export function newSupporterCode() {
  return randomBytes(32).toString('base64url');
}

/**
 * @typedef {{
 *   acctId: string, provider: string, customerId: string, subscriptionId: string,
 *   status: string, plan: string, priceId: string, currentPeriodEndMs: number,
 *   email: string, createdAtMs: number, updatedAtMs: number, codeHash: string
 * }} BillingAccount
 */

/** 台帳の1件を読む(形が壊れていたら null)。 */
export function parseAccount(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const a = JSON.parse(raw);
    if (!a || typeof a.acctId !== 'string' || !a.acctId) return null;
    return a;
  } catch {
    return null;
  }
}

/** 契約の状態から「今サポーターか」。 */
//   期末を過ぎても Stripe が active のまま(更新の通知待ち)なら止めない=期限の判定は Stripe の status に任せ、
//   拡張側は証明書の期限+GRACE_MS で守る。
export function isAccountEntitled(acct) {
  return Boolean(acct) && ENTITLED_STATUSES.has(String(acct.status)) && !acct.giftHold;
}

/**
 * ギフトパス(初月無料)は1人1回(2026-12-05 りんく「100年後安心できる設計で CVR・LTV・CPA 最大化」)。
 *
 *   ★なぜ申し込みの前に止めないか: Stripe の申し込み画面は毎回新しい顧客を作り、カードもメールも
 *     支払いの後にしか分からない。前に止める方法は「本人確認を増やす」しかなく、正当な紹介で入る人の
 *     手間(=CVR)を落とす。
 *   ★どう止めるか: 支払いの後、カードの指紋とメール(どちらもハッシュだけ)で「前に使ったか」を台帳で見る。
 *     2回目なら giftHold=true にして、サポーターは【最初の有料の支払いから】有効にする。
 *     追加の請求はしない(勝手に引き落とさない)・解約すれば1円もかからない=使い回しでは何も得られない。
 *   ★1回目の人には何も変わらない(手間ゼロ)。記録は消さない(TTL なし=何年たっても同じ判定)。
 */
export function isGiftSubscription(sub) {
  return String(sub?.metadata?.gift || '') === GIFT_FIRST_MONTH_FREE;
}

/** メールを比べられる形に(大文字小文字・前後の空白だけそろえる)。空なら ''。 */
export function normalizeEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+$/.test(e) ? e : '';
}

/** Stripe の価格 ID → 自分の呼び名。知らない価格は 'supporter'。 */
export function planFromPriceId(priceId, env = process.env) {
  if (priceId && priceId === env.STRIPE_PRICE_YEARLY) return 'yearly';
  if (priceId && priceId === env.STRIPE_PRICE_MONTHLY) return 'monthly';
  return 'supporter';
}

/**
 * Stripe-Signature を確かめる(t=…,v1=…)。
 * @param {{ rawBody: string, header: string, secret: string, nowSec: number }} p
 */
export function verifyStripeSignature({ rawBody, header, secret, nowSec }) {
  if (!header || !secret) return false;
  const parts = String(header).split(',').map((s) => s.trim());
  const t = Number(parts.find((s) => s.startsWith('t='))?.slice(2));
  const sigs = parts.filter((s) => s.startsWith('v1=')).map((s) => s.slice(3));
  if (!Number.isFinite(t) || sigs.length === 0) return false;
  if (Math.abs(nowSec - t) > WEBHOOK_TOLERANCE_SEC) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  const eb = Buffer.from(expected, 'hex');
  return sigs.some((s) => {
    try {
      const sb = Buffer.from(s, 'hex');
      return sb.length === eb.length && timingSafeEqual(sb, eb);
    } catch {
      return false;
    }
  });
}

/** Stripe REST(form エンコード)。 */
export function stripeForm(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v == null) continue;
    if (typeof v === 'object') stripeForm(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

/**
 * @param {{ fetchImpl?: typeof fetch, env?: Record<string, string|undefined> }} deps
 */
export function createStripeClient({ fetchImpl = fetch, env = process.env } = {}) {
  const key = env.STRIPE_SECRET_KEY;
  async function call(method, path, params) {
    if (!key) throw new Error('stripe_not_configured');
    const init = {
      method,
      headers: { Authorization: `Bearer ${key}`, 'Stripe-Version': '2024-06-20' }
    };
    let url = `https://api.stripe.com/v1/${path}`;
    if (params && method === 'GET') url += `?${stripeForm(params).toString()}`;
    else if (params) {
      init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      init.body = stripeForm(params).toString();
    }
    const res = await fetchImpl(url, init);
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) throw new Error(`stripe_${res.status}`);
    return json;
  }
  return {
    configured: Boolean(key),
    createCheckout: (params) => call('POST', 'checkout/sessions', params),
    getCheckout: (id) => call('GET', `checkout/sessions/${encodeURIComponent(id)}`, { expand: ['subscription'] }),
    getSubscription: (id) => call('GET', `subscriptions/${encodeURIComponent(id)}`),
    getInvoice: (id) => call('GET', `invoices/${encodeURIComponent(id)}`),
    listInvoicePayments: (paymentIntent) => call('GET', 'invoice_payments', {
      payment: { type: 'payment_intent', payment_intent: paymentIntent },
      limit: 2
    }),
    getEvent: (id) => call('GET', `events/${encodeURIComponent(id)}`),
    getPaymentMethod: (id) => call('GET', `payment_methods/${encodeURIComponent(id)}`),
    getCoupon: (id) => call('GET', `coupons/${encodeURIComponent(id)}`),
    updateSubscription: (id, params) => call('POST', `subscriptions/${encodeURIComponent(id)}`, params),
    createPortal: (params) => call('POST', 'billing_portal/sessions', params)
  };
}

/**
 * 証明書に署名する(Ed25519・秘密鍵は env の JWK)。
 *   dev = その PC の印(v0.1.1896・1コード1台)。拡張は自分の印と違う証明書を使わない。
 * @param {{ sub: string, plan: string, nowMs: number, dev?: string, env?: Record<string, string|undefined>, subtle?: SubtleCrypto }} p
 */
export async function signLicense({ sub, plan, nowMs, dev, env = process.env, subtle = globalThis.crypto.subtle }) {
  const jwkText = env.LICENSE_SIGNING_JWK;
  const kid = env.LICENSE_SIGNING_KID;
  if (!jwkText || !kid) throw new Error('license_key_not_configured');
  const jwk = JSON.parse(jwkText);
  const key = await subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', d: jwk.d, x: jwk.x }, { name: 'Ed25519' }, false, ['sign']);
  const body = encodeLicenseBody({
    kid,
    sub,
    plan,
    feat: [FEATURE_MARKETING],
    iat: nowMs,
    exp: nowMs + LICENSE_TTL_MS,
    ...(dev ? { dev } : {})
  });
  const sig = new Uint8Array(await subtle.sign({ name: 'Ed25519' }, key, new TextEncoder().encode(body)));
  return `${body}.${bytesToBase64url(sig)}`;
}

/**
 * ギフトパス（2026-11-30 りんく承認「おすすめで」）: 紹介コード付きの**月額**の申し込みだけ、初月無料の
 * Stripe クーポンを付ける。紹介者を通したときだけ手に入る＝他者利益型の紹介（docs/policies/MONETIZATION.md §8）。
 * クーポン ID は STRIPE_REFERRAL_FIRST_MONTH_COUPON（Stripe で duration=once・percent_off=100 で作る）。
 * 未設定のときは何も付けない（今までどおり）。年額には付けない。
 * @param {{ plan: string, hasRef: boolean, env: Record<string, string|undefined> }} p
 * @returns {string | null}
 */
export function referralGiftCoupon({ plan, hasRef, env }) {
  if (plan !== 'monthly' || !hasRef) return null;
  const id = String(env.STRIPE_REFERRAL_FIRST_MONTH_COUPON || '').trim();
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

/**
 * Stripe のクーポンが「1回だけ・100%引き・いま使える」ものか（形から確かめる・AGENTS.md §3.6）。
 * どれか1つでも違えば初月無料とは言えないので false。
 * @param {any} coupon
 */
export function isFirstMonthFreeCoupon(coupon) {
  return Boolean(
    coupon && typeof coupon === 'object' &&
    coupon.valid === true &&
    coupon.duration === 'once' &&
    Number(coupon.percent_off) === 100
  );
}

/** クーポン確認の結果を少しだけ覚える（申し込みページを開くたびに Stripe へ聞かない）。stripe クライアントごと。 */
const GIFT_COUPON_CACHE = new WeakMap();
const GIFT_COUPON_CACHE_MS = 5 * 60 * 1000;

/**
 * ギフトパスのクーポンを**Stripe に実在して使える**と確かめたときだけ ID を返す。
 * 環境変数があるだけでは「初月無料」と言わない（クーポン未作成・期限切れ・割引率違いで
 * 割引なしの決済画面になるのを防ぐ・2026-11-30）。確かめられないときは null（今までどおりの申し込み）。
 * @param {{ plan: string, hasRef: boolean, env: Record<string, string|undefined>, stripe: any, nowMs: number }} p
 * @returns {Promise<string | null>}
 */
export async function verifiedReferralGiftCoupon({ plan, hasRef, env, stripe, nowMs }) {
  const id = referralGiftCoupon({ plan, hasRef, env });
  if (!id || !stripe || typeof stripe.getCoupon !== 'function') return null;
  let cache = GIFT_COUPON_CACHE.get(stripe);
  if (!cache) {
    cache = new Map();
    GIFT_COUPON_CACHE.set(stripe, cache);
  }
  const hit = cache.get(id);
  if (hit && nowMs - hit.atMs < GIFT_COUPON_CACHE_MS) return hit.ok ? id : null;
  let ok = false;
  try {
    ok = isFirstMonthFreeCoupon(await stripe.getCoupon(id));
  } catch {
    ok = false;
  }
  cache.set(id, { ok, atMs: nowMs });
  return ok ? id : null;
}

/** 紹介者の確認結果を少しだけ覚える。実在=10分・いない/確かめられない=1分（台帳に足された人をすぐ通す）。 */
const REFERRER_CACHE = new WeakMap();
const REFERRER_OK_MS = 10 * 60 * 1000;
const REFERRER_NG_MS = 60 * 1000;
const REFERRER_CACHE_MAX = 500;

/**
 * ギフトパスを付けてよい紹介コードか: 台帳（partnership）に実在する紹介者のコードのときだけ true。
 * 形だけ見ていると、誰でも適当なコードで初月無料になれてしまう（2026-12-05 根治）。
 * @param {{ ref: string, verify: (ref: string) => Promise<boolean>, cacheKey: object, nowMs: number }} p
 * @returns {Promise<boolean>}
 */
export async function isGiftEligibleReferrer({ ref, verify, cacheKey, nowMs }) {
  if (!ref) return false;
  let cache = REFERRER_CACHE.get(cacheKey);
  if (!cache) {
    cache = new Map();
    REFERRER_CACHE.set(cacheKey, cache);
  }
  const key = ref.toUpperCase();
  const hit = cache.get(key);
  if (hit && nowMs - hit.atMs < (hit.ok ? REFERRER_OK_MS : REFERRER_NG_MS)) return hit.ok;
  let ok = false;
  try {
    ok = (await verify(ref)) === true;
  } catch {
    ok = false;
  }
  if (cache.size >= REFERRER_CACHE_MAX) cache.clear();
  cache.set(key, { ok, atMs: nowMs });
  return ok;
}

/**
 * 台帳の操作一式。deps を差し替えて試験する。
 * @param {{
 *   upstash: (cmd: any[]) => Promise<any>,
 *   stripe: ReturnType<typeof createStripeClient>,
 *   nowMs?: () => number,
 *   newCode?: () => string,
 *   sign?: (p: { sub: string, plan: string, nowMs: number, dev?: string }) => Promise<string>,
 *   env?: Record<string, string|undefined>,
 *   fetchImpl?: typeof fetch,
 *   ownerEmail?: (ref: string) => Promise<string | null>,
 *   verifyReferrer?: (ref: string) => Promise<boolean>
 * }} deps
 */
export function createBillingService(deps) {
  const env = deps.env || process.env;
  const now = deps.nowMs || (() => Date.now());
  const newCode = deps.newCode || newSupporterCode;
  const sign = deps.sign || ((p) => signLicense({ ...p, env }));
  const { upstash, stripe } = deps;
  const verifyReferrer = deps.verifyReferrer
    || ((ref) => isRealReferrerCode(ref, { env, fetchImpl: deps.fetchImpl || fetch }));
  /**
   * この申し込みにギフトパス（初月無料）を付けるか。月額・紹介コードあり・クーポン設定ありのときだけ
   * 台帳に紹介者の実在を聞き、さらに Stripe のクーポンを確かめる。年額やコードなしは台帳に聞かない。
   */
  async function giftFor(plan, ref) {
    if (!referralGiftCoupon({ plan, hasRef: Boolean(ref), env })) return null;
    const real = await isGiftEligibleReferrer({ ref, verify: verifyReferrer, cacheKey: verifyReferrer, nowMs: now() });
    if (!real) return null;
    return verifiedReferralGiftCoupon({ plan, hasRef: true, env, stripe, nowMs: now() });
  }
  const appBase = String(env.SUPPORTER_APP_BASE || 'https://app.tsuioku-no-kirameki.com').replace(/\/$/, '');

  async function loadAccount(acctId) {
    return parseAccount(await upstash(['GET', billingKeys.account(acctId)]));
  }

  // 読んだときの中身のままなら書く(比べて書く)。読んでから書くまでの間に支払いの知らせなどが書いていたら書かずに 0 を返す。
  //   版番号は足さないので、版番号の無い古い台帳でもそのまま動く。
  const CAS_SCRIPT = "if redis.call('GET', KEYS[1]) == ARGV[1] then redis.call('SET', KEYS[1], ARGV[2]) return 1 end if ARGV[1] == '' and redis.call('EXISTS', KEYS[1]) == 0 then redis.call('SET', KEYS[1], ARGV[2]) return 1 end return 0";
  async function loadAccountRaw(acctId) {
    const raw = await upstash(['GET', billingKeys.account(acctId)]);
    return typeof raw === 'string' && raw ? raw : null;
  }
  /**
   * 台帳を読み、change で作った新しい台帳を、読んだときから変わっていなければ書く。変わっていたら読み直して作り直す。
   * @param {string} acctId
   * @param {(latest: any) => any} change 最新の台帳(無ければ null)から、書く台帳を返す。書かないときは null
   */
  async function updateAccount(acctId, change) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const raw = await loadAccountRaw(acctId);
      const latest = parseAccount(raw);
      const next = change(latest);
      if (!next) return latest;
      const ok = await upstash(['EVAL', CAS_SCRIPT, '1', billingKeys.account(acctId), raw ?? '', JSON.stringify(next)]);
      if (Number(ok) === 1) return next;
      if (typeof change.conflict === 'function') await change.conflict();
    }
    throw new Error('account_busy');
  }
  async function accountByCode(code) {
    if (!isValidSupporterCode(code)) return null;
    const acctId = await upstash(['GET', billingKeys.code(sha256Hex(String(code).trim()))]);
    return acctId ? loadAccount(acctId) : null;
  }

  /** この契約の支払いに使ったカードの指紋(読めなければ '')。 */
  async function cardFingerprint(sub) {
    const pm = sub?.default_payment_method;
    try {
      const obj = typeof pm === 'string' && /^pm_[A-Za-z0-9_]{4,200}$/.test(pm) && stripe.getPaymentMethod
        ? await stripe.getPaymentMethod(pm)
        : pm;
      const fp = obj && typeof obj === 'object' ? obj.card?.fingerprint : '';
      return typeof fp === 'string' && /^[A-Za-z0-9_-]{4,200}$/.test(fp) ? fp : '';
    } catch {
      return '';
    }
  }

  /**
   * ギフトパスの「前に使ったか」を台帳で見て、この契約の印を残す。
   *   まだ見ていない種類(カード・メール)だけ見る。2回目と分かったら true。
   * @returns {Promise<{ repeat: boolean, kinds: string[] }>}
   */
  async function checkGiftUse(sub, acct, email) {
    const done = new Set(Array.isArray(acct.giftKinds) ? acct.giftKinds : []);
    const ids = [];
    if (!done.has('card')) {
      const fp = await cardFingerprint(sub);
      if (fp) ids.push(['card', sha256Hex(`card:${fp}`)]);
    }
    if (!done.has('email')) {
      const e = normalizeEmail(email);
      if (e) ids.push(['email', sha256Hex(`email:${e}`)]);
    }
    let repeat = false;
    for (const [kind, hash] of ids) {
      const key = billingKeys.giftUse(kind, hash);
      const set = await upstash(['SET', key, String(sub.id), 'NX']);
      if (set === null) {
        const first = await upstash(['GET', key]);
        if (first && first !== String(sub.id)) repeat = true;
      }
      done.add(kind);
    }
    return { repeat, kinds: [...done] };
  }

  /** Stripe の契約の中身を台帳へ写す(顧客 ID で1件にまとめる)。 */
  async function upsertFromSubscription(sub, extra = {}) {
    // ★同じ Stripe アカウントには別サービスの商品もある。追憶の価格を含まない契約は台帳に入れない
    //   (入れると、別サービスの購入者がサポーターになったり、同じ顧客の別契約で状態が上書きされる)。
    const ourItem = (sub?.items?.data || []).find((it) => planFromPriceId(it?.price?.id, env) !== 'supporter');
    if (!ourItem) return null;
    const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
    if (!customerId) return null;
    const custKey = billingKeys.customer('stripe', customerId);
    let acctId = await upstash(['GET', custKey]);
    let acct = acctId ? await loadAccount(acctId) : null;
    const t = now();
    if (!acct) {
      acctId = sha256Hex(`stripe:${customerId}`).slice(0, 32);
      acct = { acctId, provider: 'stripe', customerId, createdAtMs: t, codeHash: '', email: '' };
      await upstash(['SET', custKey, acctId]);
    }
    const email = extra.email || acct.email || '';
    const gift = isGiftSubscription(sub) && sub.id ? await checkGiftUse(sub, acct, email) : null;
    // 上で Stripe に聞いている間に、支払いの知らせや PC の登録が台帳を書き換えていることがある。古い写しで戻さないよう読み直して重ねる
    // 読んでから書くまでの間に書き換わっていたら、読み直して重ね直す(比べて書く)。
    //   そのときは Stripe にもう一度契約を聞き、解約など新しい状態を古い写しで戻さない。
    let current = sub;
    const build = (stored) => {
      const latest = { ...acct, ...(stored || {}) };
      const item = (current?.items?.data || []).find((it) => planFromPriceId(it?.price?.id, env) !== 'supporter') || ourItem;
      const pid = item.price.id;
      const end = current.current_period_end ?? item.current_period_end;
      // ギフトパスは1人1回。有料の支払いが一度でもあれば止めない(払った人を止めない)。
      const giftPaid = Boolean(latest.giftPaid) || extra.paid === true;
      const giftHold = !giftPaid && (Boolean(latest.giftHold) || gift?.repeat === true);
      const giftKinds = gift ? [...new Set([...(latest.giftKinds || []), ...gift.kinds])] : latest.giftKinds;
      return {
        ...latest,
        ...(giftKinds ? { giftKinds } : {}),
        giftHold,
        giftPaid,
        subscriptionId: current.id || acct.subscriptionId || '',
        status: String(current.status || latest.status || ''),
        priceId: pid,
        plan: planFromPriceId(pid, env),
        currentPeriodEndMs: Number.isFinite(end) ? end * 1000 : latest.currentPeriodEndMs || 0,
        email: extra.email || latest.email || '',
        updatedAtMs: t
      };
    };
    build.conflict = async () => {
      // 聞き直せなかったときは、古い写しで重ね直さない(解約を active に戻しうる)。やり直せるエラーで止める
      const fresh = sub.id && typeof stripe.getSubscription === 'function' ? await stripe.getSubscription(sub.id) : null;
      if (!fresh) throw new Error('subscription_refetch_failed');
      current = fresh;
    };
    return updateAccount(acct.acctId, build);
  }

  /** 2回目のギフトパスのとき、画面に「いつから使えるか」を出すための材料。 */
  function giftHoldBody(acct) {
    return acct.giftHold ? { giftHold: true, startsAtMs: Number(acct.currentPeriodEndMs) || 0 } : {};
  }

  /**
   * 紹介ギフト(2か月目無料)をこの契約に付ける。印 gift=second_month_free があり、まだ付けていない契約だけ。
   * 1人1回(カード・メール)。2回目なら付けずに印だけ残す。クーポンは申し込みと同じ確かめ方(使えるものだけ)。
   * @returns {Promise<'applied'|'repeat'|'skip'>}
   */
  async function applySecondMonthGift(sub, invoice) {
    if (String(sub?.metadata?.gift || '') !== GIFT_SECOND_MONTH_FREE || !sub.id) return 'skip';
    if (sub.metadata.gift_applied) return 'skip';
    if ((Array.isArray(sub.discounts) && sub.discounts.length) || sub.discount) return 'skip';
    const coupon = await verifiedReferralGiftCoupon({ plan: 'monthly', hasRef: true, env, stripe, nowMs: now() });
    if (!coupon || !stripe.updateSubscription) return 'skip';
    const email = String(invoice?.customer_email || '');
    const g = await checkGiftUse(sub, { giftKinds: [] }, email);
    if (g.repeat) {
      await stripe.updateSubscription(sub.id, { metadata: { gift_applied: 'repeat' } });
      return 'repeat';
    }
    // Stripe-Version 2024-06-20 に合わせて coupon で付ける（1回だけ＝次の請求に効く）
    await stripe.updateSubscription(sub.id, { coupon, metadata: { gift_applied: 'second_month' } });
    return 'applied';
  }

  async function licenseFor(acct, dev) {
    if (!isAccountEntitled(acct)) return null;
    return sign({ sub: acct.acctId, plan: acct.plan, nowMs: now(), dev });
  }

  return {
    /**
     * 申し込み画面(Stripe Checkout)の URL を作る。
     * 紹介コードは Subscription の metadata（source=tsuioku と ref）にだけ載せる。
     * client_reference_id は使わない。コードが無い・形が違うときは source だけ（料金は同じ）。
     */
    async checkout({ plan, ref }) {
      const price = plan === 'monthly' ? env.STRIPE_PRICE_MONTHLY : env.STRIPE_PRICE_YEARLY;
      if (!price) return { status: 503, body: { ok: false, error: 'price_not_configured' } };
      const metadata = subscriptionMetadata(ref);
      // ★表示（offer）と同じ確かめ方。実在する紹介者のコードで、Stripe で使えると確かめたクーポンだけ付ける。
      const gift = await giftFor(plan, metadata.ref);
      const s = await stripe.createCheckout({
        mode: 'subscription',
        line_items: [{ price, quantity: 1 }],
        success_url: `${appBase}/supporter?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${appBase}/supporter?canceled=1`,
        // ★2か月目無料: 申し込みでは割引を付けない（初月は払う）。最初の支払いのあと webhook がクーポンを付ける。
        //   2か月目のクーポンと重ならないよう、紹介ギフトのときはプロモーションコード欄も出さない。
        ...(gift ? {} : { allow_promotion_codes: 'true' }),
        locale: 'ja',
        subscription_data: { metadata: gift ? { ...metadata, gift: GIFT_SECOND_MONTH_FREE } : metadata }
      });
      return { status: 200, body: { ok: true, url: s.url, gift: gift ? GIFT_SECOND_MONTH_FREE : null } };
    },

    /**
     * 申し込みページの表示用: この紹介コードで月額の初月無料が**本当に付くか**だけ返す。
     * checkout と同じ確かめ方なので、「無料」と出したのに割引なしの決済画面になることがない。
     */
    async offer({ ref }) {
      const metadata = subscriptionMetadata(ref);
      const gift = await giftFor('monthly', metadata.ref);
      return { status: 200, body: { ok: true, gift: gift ? GIFT_SECOND_MONTH_FREE : null } };
    },

    /** 支払い直後: 契約を台帳に入れ、コードを返す(24時間は読み直しても同じコード・その後は出さない)。 */
    async claim({ sessionId }) {
      if (typeof sessionId !== 'string' || !/^cs_[A-Za-z0-9_]{8,200}$/.test(sessionId)) {
        return { status: 400, body: { ok: false, error: 'bad_session' } };
      }
      const s = await stripe.getCheckout(sessionId);
      const paid = s.status === 'complete' && (s.payment_status === 'paid' || s.payment_status === 'no_payment_required');
      if (!paid || !s.subscription) return { status: 402, body: { ok: false, error: 'not_paid' } };
      const sub = typeof s.subscription === 'string' ? await stripe.getSubscription(s.subscription) : s.subscription;
      const acct = await upsertFromSubscription(sub, { email: s.customer_details?.email || '' });
      if (!acct) return { status: 404, body: { ok: false, error: 'not_supporter' } };
      // ★コードを出すのは1つの契約につき1回だけ。見せ直しの期間(24時間)が過ぎた後に同じ URL を
      //   開き直しても作り直さない(作り直すと拡張に入れてあるコードが無効になり、URL を知る人が
      //   新しいコードを受け取れてしまう)。
      // 同じ画面を2つのタブで同時に開いても、同じ契約の別の申し込み画面から同時に来ても、コードは1つだけ。
      //   契約単位の置き場を SET NX で確保できた側だけが新しいコードを決め、できなかった側は確保されたコードを読む。
      // 確保のあとでコードの登録に失敗しても、次に開いたときに登録をやり直してから返す(使えないコードを返し続けない)。
      const acctCodeKey = billingKeys.accountCode(acct.acctId);
      let code = await upstash(['GET', billingKeys.sessionCode(sessionId)]);
      if (!code) {
        code = await upstash(['GET', acctCodeKey]);
        if (!code) {
          const issued = acct.codeHash || (await upstash(['GET', billingKeys.codeIssued(acct.acctId)]));
          if (issued) return { status: 409, body: { ok: false, error: 'code_already_issued' } };
          const candidate = newCode();
          const reserved = await upstash(['SET', acctCodeKey, candidate, 'NX', 'EX', String(SESSION_CODE_TTL_SECONDS)]);
          code = reserved === null ? await upstash(['GET', acctCodeKey]) : candidate;
          if (!code) return { status: 503, body: { ok: false, error: 'code_busy' } };
        }
        await upstash(['SET', billingKeys.sessionCode(sessionId), code, 'EX', String(SESSION_CODE_TTL_SECONDS)]);
      }
      const codeHash = sha256Hex(code);
      if ((await upstash(['GET', billingKeys.code(codeHash)])) !== acct.acctId) {
        await upstash(['SET', billingKeys.code(codeHash), acct.acctId]);
      }
      if (!acct.codeHash && (await upstash(['GET', billingKeys.codeIssued(acct.acctId)])) !== codeHash) {
        await upstash(['SET', billingKeys.codeIssued(acct.acctId), codeHash]);
      }
      // ★証明書はここでは出さない(PC の印が無い証明書はどの PC でも使えてしまう)。拡張がコードで取りに来る。
      return { status: 200, body: { ok: true, code, plan: acct.plan, ...giftHoldBody(acct) } };
    },

    /**
     * 拡張が証明書を取り直す。1つのコードは1台だけ(最初に取りに来た PC を覚える)。
     *   ほかの PC からは 409 device_limit(サポーターページの「この PC に移す」で入れ替える)。
     */
    async license({ code, device }) {
      const acct = await accountByCode(code);
      if (!acct) return { status: 404, body: { ok: false, error: 'unknown_code' } };
      if (!isValidDeviceId(device)) return { status: 400, body: { ok: false, error: 'bad_device' } };
      const tag = await deviceTagFor(device);
      if (!tag) return { status: 500, body: { ok: false, error: 'device_tag' } };
      if (!isAccountEntitled(acct)) {
        return { status: 200, body: { ok: true, active: false, license: null, plan: acct.plan, status: acct.status, ...giftHoldBody(acct) } };
      }
      // 登録した PC は devbind を正本にする(台帳を書き換えない=同じころに届いた解約を古い写しで戻さない)。
      //   この直しより前に登録した PC は台帳の deviceTag にだけあるので、それも見る。
      const bindKey = billingKeys.deviceBind(acct.acctId);
      const bound = acct.deviceTag || (await upstash(['GET', bindKey])) || '';
      if (bound && bound !== tag) {
        return { status: 409, body: { ok: false, error: 'device_limit' } };
      }
      if (!bound) {
        // まだどの PC にも登録していないコードへ2台が同時に来ても、登録できるのは SET NX で確保できた1台だけ。
        const reserved = await upstash(['SET', bindKey, tag, 'NX']);
        if (reserved === null) {
          // 確保できなかった側は、登録されている PC が自分だと読めたときだけ先へ進む。
          //   読む前に「この PC に移す」で登録が消えて空になっていたときも 409(勝った側がもう証明書を受け取っているため)。
          //   登録が空なら、次に取りに来たときに登録できる
          const held = await upstash(['GET', bindKey]);
          if (held !== tag) return { status: 409, body: { ok: false, error: 'device_limit' } };
        }
        // 確保している間に台帳が書き換わっていることがあるので読み直す
        const latest = (await loadAccount(acct.acctId)) || acct;
        if (latest.deviceTag && latest.deviceTag !== tag) return { status: 409, body: { ok: false, error: 'device_limit' } };
      }
      // 署名の直前に、最新の契約の状態でもう一度見る
      const current = (await loadAccount(acct.acctId)) || acct;
      if (!isAccountEntitled(current)) {
        return { status: 200, body: { ok: true, active: false, license: null, plan: current.plan, status: current.status, ...giftHoldBody(current) } };
      }
      // 署名の直前に、登録されている PC がまだ自分かも見る(途中で「この PC に移す」と別の PC の登録が挟まったら出さない)
      const boundNow = (await upstash(['GET', bindKey])) || ((await loadAccount(acct.acctId)) || {}).deviceTag || '';
      if (boundNow !== tag) return { status: 409, body: { ok: false, error: 'device_limit' } };
      const license = await licenseFor(acct, tag);
      return { status: 200, body: { ok: true, active: Boolean(license), license, plan: acct.plan, status: acct.status } };
    },

    /**
     * 「この PC に移す」: 覚えている PC を忘れる(次に取りに来た PC が新しい1台になる)。30日に1回まで。
     *   ★前の PC の手元の証明書は期限(+猶予)まで残る。使い回しを繰り返せないよう間隔で抑える。
     */
    async devicesReset({ code }) {
      const acct = await accountByCode(code);
      if (!acct) return { status: 404, body: { ok: false, error: 'unknown_code' } };
      const bindKey = billingKeys.deviceBind(acct.acctId);
      const bound = acct.deviceTag || (await upstash(['GET', bindKey]));
      if (!bound) return { status: 200, body: { ok: true } };
      const t = now();
      const last = Number(acct.deviceResetAtMs) || 0;
      if (last && t - last < DEVICE_RESET_INTERVAL_MS) {
        return { status: 429, body: { ok: false, error: 'reset_too_soon', nextAtMs: last + DEVICE_RESET_INTERVAL_MS } };
      }
      await upstash(['DEL', bindKey]);
      // 書き換える直前の台帳に重ねる(同じころに届いた解約を古い写しで戻さない)
      // 変える項目(PC の登録と入れ替えの時刻)だけを、書く直前の最新の台帳に重ねる。
      //   読んでから書くまでの間に解約などが書かれていたら、読み直して重ね直す(比べて書く)
      await updateAccount(acct.acctId, (latest) => (latest ? { ...latest, deviceTag: '', deviceBoundAtMs: 0, deviceResetAtMs: t } : null));
      return { status: 200, body: { ok: true } };
    },

    /** 解約・カード変更(Stripe の顧客ポータル)。 */
    async portal({ code }) {
      const acct = await accountByCode(code);
      if (!acct) return { status: 404, body: { ok: false, error: 'unknown_code' } };
      const p = await stripe.createPortal({ customer: acct.customerId, return_url: `${appBase}/supporter` });
      return { status: 200, body: { ok: true, url: p.url } };
    },

    /** Stripe の通知。署名を確かめ、契約を聞き直して台帳を更新する(何度来ても同じ結果)。 */
    async webhook({ rawBody, signature }) {
      const ok = verifyStripeSignature({
        rawBody,
        header: signature,
        secret: env.STRIPE_WEBHOOK_SECRET || '',
        nowSec: Math.floor(now() / 1000)
      });
      let ev;
      try {
        ev = JSON.parse(rawBody);
      } catch {
        return { status: 400, body: { ok: false, error: 'bad_json' } };
      }
      if (!ev?.id) return { status: 400, body: { ok: false, error: 'bad_event' } };
      if (!ok) {
        // ★署名が合わないとき(実行環境が本文を解析し直して生の本文が失われた等)は、
        //   届いた中身を信じずに Stripe へイベント ID で聞き直し、その中身だけを使う。
        //   偽の通知は Stripe に存在しないので 400 のまま。
        if (typeof ev.id !== 'string' || !/^evt_[A-Za-z0-9_]{8,200}$/.test(ev.id) || !stripe.getEvent) {
          return { status: 400, body: { ok: false, error: 'bad_signature' } };
        }
        let fetched = null;
        try {
          fetched = await stripe.getEvent(ev.id);
        } catch {
          fetched = null;
        }
        if (!fetched?.id || fetched.id !== ev.id) return { status: 400, body: { ok: false, error: 'bad_signature' } };
        ev = fetched;
      }
      const evKey = billingKeys.event(ev.id);
      // 印は「処理中」(短い期限)で付け、最後まで済んだら「済み」にする。先に「済み」を付けると、
      //   途中でサーバーが落ちたときに Stripe の再送を捨て、その支払いの知らせが二度と処理されない。
      const taken = await upstash(['SET', evKey, EVENT_DOING, 'NX', 'EX', String(EVENT_DOING_TTL_SECONDS)]);
      if (taken === null) {
        const mark = await upstash(['GET', evKey]);
        if (mark && mark !== EVENT_DOING) return { status: 200, body: { ok: true, duplicate: true } };
        return { status: 409, body: { ok: false, error: 'event_in_progress' } }; // 2xx 以外なら Stripe があとで送り直す
      }
      const obj = ev.data?.object || {};
      const commissionDeps = {
        stripe,
        env,
        fetchImpl: deps.fetchImpl || fetch,
        ...(deps.ownerEmail ? { ownerEmail: deps.ownerEmail } : {})
      };
      try {
        if (String(ev.type).startsWith('customer.subscription.') && obj.id) {
          await upsertFromSubscription(await stripe.getSubscription(obj.id));
        } else if (ev.type === 'checkout.session.completed' && obj.subscription) {
          const subId = typeof obj.subscription === 'string' ? obj.subscription : obj.subscription.id;
          await upsertFromSubscription(await stripe.getSubscription(subId), { email: obj.customer_details?.email || '' });
        } else if (ev.type === 'charge.refunded') {
          await reportRefundedCharge(obj, commissionDeps);
        } else if (String(ev.type).startsWith('invoice.')) {
          const subId = invoiceSubscriptionId(obj);
          // 有料の支払い(0円でない)が来たら、2回目のギフトパスの保留を解く。
          const paid = (ev.type === 'invoice.paid' || ev.type === 'invoice.payment_succeeded') && Number(obj.amount_paid) > 0;
          const sub = subId ? await stripe.getSubscription(subId) : null;
          if (sub) await upsertFromSubscription(sub, paid ? { paid: true } : {});
          // 紹介ギフト(2か月目無料): 最初の有料の支払いのあとにクーポンを付ける。失敗しても支払いの記録は止めない。
          //   済みにした知らせは再送されないので、その場でもう1回だけ付け直す(付け損ねると、約束の2か月目が980円になる)。
          if (sub && paid) await applySecondMonthGift(sub, obj).catch(() => applySecondMonthGift(sub, obj)).catch((e) => console.warn('[gift] second month', String(e?.message || e)));
          // 支払いの事実は invoice.paid。payment_succeeded も同じ請求で届くことがあり、台帳側が eventId で二重を捨てる。
          if (ev.type === 'invoice.paid' || ev.type === 'invoice.payment_succeeded') {
            await reportPaidInvoice(obj, commissionDeps);
          }
        }
        await upstash(['SET', evKey, '1', 'EX', String(EVENT_SEEN_TTL_SECONDS)]);
      } catch (e) {
        // 失敗したら「受け取った」印を消して Stripe に再送させる。
        await upstash(['DEL', evKey]);
        throw e;
      }
      return { status: 200, body: { ok: true } };
    }
  };
}

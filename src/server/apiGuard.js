// @ts-nocheck
/* global process -- サーバー(Vercel 関数)専用の部品。api/ と同じく env を読む */
/**
 * サーバーの受け口に共通の「守り」(2026-12-05 API 安全点検)。
 *   正本を1か所にまとめ、受け口ごとに書き方がばらけないようにする。
 *
 *   - isSharedKey(headers): 共有キー(x-share-key == env STATUS_INGEST_KEY)の照合。
 *       以前は各受け口が `sent !== want` で比べていた(文字列比較は一致した長さで早く返る=
 *       応答時間の差から鍵を1文字ずつ当てられる余地がある)。両方をハッシュにしてから
 *       timingSafeEqual で比べる(長さの違いも漏らさない)。
 *   - clientRateLimit(...): 送信元(IP のハッシュ)ごとの回数制限。鍵の要らない受け口を
 *       叩き続けて、決済会社・ニコ生・Redis への呼び出しを増やす使い方を止める。
 *       ★Redis が読めないときは「通す」(守りの失敗で本物の利用者を止めない)。
 *   - SERVER_ERROR_BODY: 500 の本文。例外の文言(内部の接続先・設定の有無)を外に出さない。
 */

import { createHash, timingSafeEqual } from 'node:crypto';

function sha256(s) {
  return createHash('sha256').update(String(s)).digest();
}

/**
 * 共有キーの照合(定数時間)。サーバーに鍵が無いときは常に false。
 * @param {Record<string, any> | undefined} headers
 * @param {Record<string, string | undefined>} [env]
 */
export function isSharedKey(headers, env = process.env) {
  const want = String(env.STATUS_INGEST_KEY || '');
  if (!want) return false;
  const raw = headers ? headers['x-share-key'] : '';
  const sent = typeof raw === 'string' ? raw : '';
  if (!sent) return false;
  return timingSafeEqual(sha256(sent), sha256(want));
}

/** 送信元(IP)を、そのまま残さないようハッシュにする。 */
export function clientHash(req, salt = 'rl') {
  const fwd = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = fwd || String(req?.headers?.['x-real-ip'] || '') || 'unknown';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 24);
}

/**
 * 送信元ごとの回数制限(固定窓)。
 * @param {{
 *   req: any,
 *   bucket: string,
 *   limit: number,
 *   windowSec: number,
 *   upstash: (cmd: any[]) => Promise<any>,
 *   nowMs?: number
 * }} a
 * @returns {Promise<{ allow: boolean, retryAfterSec: number }>}
 */
export async function clientRateLimit(a) {
  const nowMs = Number.isFinite(a.nowMs) ? a.nowMs : Date.now();
  const windowSec = Math.max(1, Math.floor(a.windowSec));
  const slot = Math.floor(nowMs / 1000 / windowSec);
  const key = `rl:${a.bucket}:${clientHash(a.req)}:${slot}`;
  const retryAfterSec = Math.max(1, (slot + 1) * windowSec - Math.floor(nowMs / 1000));
  let n = 0;
  try {
    n = Number(await a.upstash(['INCR', key])) || 0;
    if (n === 1) await a.upstash(['EXPIRE', key, String(windowSec * 2)]);
  } catch {
    return { allow: true, retryAfterSec: 0 };
  }
  return n > a.limit ? { allow: false, retryAfterSec } : { allow: true, retryAfterSec: 0 };
}

/** 500 の本文(固定語)。 */
export const SERVER_ERROR_BODY = Object.freeze({ ok: false, error: 'server_error' });

/** 500 を返す。例外の中身はサーバーの記録にだけ(短く)残す。 */
export function sendServerError(res, where, err) {
  try {
    console.log(JSON.stringify({ m: 'api-error', where, err: String(err?.message || err).slice(0, 80) }));
  } catch {
    /* 記録の失敗は無視 */
  }
  res.status(500).json({ ...SERVER_ERROR_BODY });
}

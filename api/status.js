// @ts-nocheck
/**
 * status 受け口 Vercel Serverless Function。
 *
 *   POST /api/status   拡張が録った概要 jsonBlob を保存する(書き込みキー認証)。
 *   GET  /api/status?v=<token>   保存済みの概要を取り出す(閲覧ページが叩く)。
 *
 * 設計:
 *   - ストアは Upstash Redis(Vercel マーケットプレイス)。REST のみで叩くため npm 依存ゼロ。
 *     env: KV_REST_API_URL / KV_REST_API_TOKEN(Upstash 連携で自動注入)。
 *   - 書き込み認証: ヘッダ x-share-key == env STATUS_INGEST_KEY。
 *   - 閲覧トークン: クエリ/ボディの v(推測困難な長い文字列)。キーは status:latest:<v>。
 *   - TTL 24 時間(放置データの自然消滅・v0.1.1730 で 7 日から短縮)。
 *   - ★v0.1.1730: 利用者ごとの鍵(x-device-id + x-write-key・api/device.js で発行)でも書ける。
 *     書き込み先の閲覧トークンは【サーバーが鍵の記録から決める】=他人のトークンを指定して上書きできない。
 *     利用者ごとの1日の上限・全体の上限を超えたら 429(Retry-After 120)。
 *
 *   ★v0.1.1740: スマホの読み上げ(?action=voice)。声は最新20件を2分だけ預かる(src/server/phoneVoiceApi.js)。
 *     送信の返事の voiceWanted:true は「スマホで 🗣 が ON」=PC はその間だけ声を作って送る。
 *
 *   ★v0.1.1756: リアルタイム化(?action=events / ?action=realtime・Ably)。env ABLY_API_KEY が無ければ何もしない。
 *     送信の返事の realtime:true は「サーバーにキーがある」=PC はスマホが開いている間だけ新着を3秒ごとに送る。
 *
 *   ※ 概要だけスコープ。コメント全文は将来。
 */

import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { GZIP_BODY_HEADER } from '../src/lib/gzipBody.js';
import { isEtagMatch } from '../src/lib/statusEtag.js';
import {
  DEVICE_TTL_SECONDS,
  QUOTA_RETRY_AFTER_SEC,
  STATUS_TTL_SECONDS,
  VIEWER_ACTIVE_TTL_SEC,
  deviceKeys,
  quotaVerdict,
  MONTH_QUOTA_TTL_SECONDS,
  stripDeviceBody,
  parseDeviceRecord
} from '../src/lib/deviceAuth.js';
import { authenticateDevice, incrWithExpiry, upstash } from '../src/server/deviceStore.js';
import { MAX_VOICE_BODY_BYTES, isVoiceWanted, loadVoiceClips, markVoiceWanted, saveVoiceClip } from '../src/server/phoneVoiceApi.js';
import { isRealtimeEnabled, issueRealtimeToken, publishLiveEvents } from '../src/server/liveEventsApi.js';
import { LIVE_EVENTS_MAX_BODY_BYTES } from '../src/lib/liveEvents.js';
import { FAN_SNAPSHOT_CDN_SECONDS, isFanToken } from '../src/lib/fanLink.js';
import { allowFanRealtime, enableFanLink, resolveFanLink, revokeFanLink } from '../src/server/fanLinkApi.js';
import { isSharedKey, sendServerError } from '../src/server/apiGuard.js';

/**
 * 2026-12-05 API 安全点検: その閲覧トークンに今、中身(概要)があるか。
 *   無いトークン(でたらめ・期限切れ)では「見ている」「声がほしい」の目印を書かず、
 *   Ably の受信券も出さない(鍵なしで Redis・Ably を好きなだけ使わせない)。
 *   読めないときは false(=書かない・出さない側に倒す)。
 */
async function hasSnapshot(token) {
  try {
    return Number(await upstash(['EXISTS', deviceKeys.latest(token)])) > 0;
  } catch {
    return false;
  }
}

/** ★v0.1.1730: 保存期間 7日→24時間(2026-10-21 りんく了承)。共有キー経路も利用者経路も同じ。 */
const TTL_SECONDS = STATUS_TTL_SECONDS;
/** 受け付ける送信の上限(バイト)。ふだんは約130KB。Upstash の1件あたりの上限(1MB)より手前で止める。 */
export const MAX_INGEST_BYTES = 900_000;
const VIEW_TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/;

export function readBody(req) {
  // ★v0.1.1735: gzip の本文(Content-Type: application/octet-stream → Vercel は Buffer で渡す)。
  //   Content-Encoding は使わない(途中で解かれると二重に解くことになる)=専用ヘッダで伝える。
  //   解いた後の大きさも MAX_INGEST_BYTES で止める(小さな圧縮で巨大に膨らむ本文を受けない)。壊れていたら null=400。
  if (String(req.headers?.[GZIP_BODY_HEADER] || '') === 'gzip') {
    const raw = req.body;
    if (!(raw instanceof Uint8Array)) return null;
    try {
      return JSON.parse(gunzipSync(raw, { maxOutputLength: MAX_INGEST_BYTES }).toString('utf8'));
    } catch {
      return null;
    }
  }
  // Vercel Node Functions は req.body を自動 parse することがあるが、
  // 念のため両対応(既に object ならそのまま)。
  if (req.body instanceof Uint8Array) return null;
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * 受け口の記録(2026-10-15): 「拡張の送信が届いているか・どう返したか」を、サーバー側の1行で分かるようにする。
 *   ★鍵・閲覧トークン・本文は書かない。結果と大きさと送信元の種類だけ。
 *   (記録が無い間は、拡張が送っていないのか断られたのかを、拡張の画面を見ずに区別できなかった)
 */
export function logIngest(req, outcome) {
  try {
    const origin = String(req.headers?.origin || '');
    console.log(JSON.stringify({
      m: 'status-ingest',
      outcome,
      bytes: Number(req.headers?.['content-length']) || 0,
      from: origin.startsWith('chrome-extension://') ? 'extension' : origin ? 'web' : 'none'
    }));
  } catch {
    /* 記録の失敗で受け口を止めない */
  }
}

/** 保存文字列から ETag(引用符つき)を作る。同じ文字列なら必ず同じ値。 */
export function etagOf(stored) {
  return `"${createHash('sha1').update(String(stored)).digest('base64url')}"`;
}

/**
 * v0.1.1736: いまスマホがこのトークンを開いているか(GET が30秒以内に来たか)。拡張は true の間だけ約5秒間隔で送る。
 *   読めなければ false(=ふだんの間隔に倒す・送りすぎない)。
 */
async function isViewerActive(token) {
  try {
    return Boolean(await upstash(['GET', deviceKeys.viewing(token)]));
  } catch {
    return false;
  }
}

/** 本体と ETag(別キー)を保存する。 */
async function saveSnapshot(token, stored) {
  await upstash(['SET', deviceKeys.latest(token), stored, 'EX', String(TTL_SECONDS)]);
  // ★v0.1.1729: 中身のハッシュを別キーに置く=GET が本体を読まずに「変わっていない(304)」を返せる。
  //   失敗しても本体の保存は済んでいる=GET は ETag 無しの 200 に倒れるだけ(取りこぼさない)。
  const key = deviceKeys.etag(token);
  const saved = await upstash(['SET', key, etagOf(stored), 'EX', String(TTL_SECONDS)]).catch(() => null);
  // 前の配信の ETag が残ると、その画面を持つスマホに 304 を返し続けてしまう。
  if (saved !== 'OK') await upstash(['DEL', key]).catch(() => logIngest({}, 'etag_cleanup_failed'));
}

/**
 * ★v0.1.1730: 利用者ごとの鍵での書き込み。
 *   照合 → 大きさ → 上限(利用者ごと・全体) → 診断の全文を落として保存 → 鍵の記録の期限を延ばす。
 */
async function handleDevicePost(req, res) {
  const auth = await authenticateDevice(req.headers);
  if (!auth) {
    logIngest(req, 'device_unauthorized');
    res.status(401).json({ ok: false, error: 'unauthorized' });
    return;
  }
  if (Number(req.headers?.['content-length']) > MAX_INGEST_BYTES) {
    logIngest(req, 'too_large');
    res.status(413).json({ ok: false, error: 'too large' });
    return;
  }
  const body = readBody(req);
  if (!body || typeof body !== 'object') {
    logIngest(req, 'bad_body');
    res.status(400).json({ ok: false, error: 'bad body' });
    return;
  }
  const nowMs = Date.now();
  const deviceCount = await incrWithExpiry(deviceKeys.deviceQuota(auth.deviceId, nowMs), 2 * 24 * 60 * 60);
  const deviceLimit = Number(process.env.DEVICE_DAILY_LIMIT) || undefined;
  // 自分の上限で断る送信は、全体の残りを減らさない(1台が送り続けても、ほかの人は止まらない)。
  const deviceOk = quotaVerdict({ deviceCount, deviceLimit, globalCount: 0 }).allow;
  const globalCount = deviceOk ? await incrWithExpiry(deviceKeys.globalQuota(nowMs), 2 * 24 * 60 * 60) : 0;
  // v0.1.1755: 全体の月の上限(費用の天井)。
  const monthCount = deviceOk ? await incrWithExpiry(deviceKeys.globalMonthQuota(nowMs), MONTH_QUOTA_TTL_SECONDS) : 0;
  const verdict = quotaVerdict({
    deviceCount,
    deviceLimit,
    globalCount,
    globalLimit: Number(process.env.STATUS_GLOBAL_DAILY_LIMIT) || undefined,
    monthCount,
    monthLimit: Number(process.env.STATUS_GLOBAL_MONTHLY_LIMIT) || undefined
  });
  if (verdict.globalWarn) logIngest(req, 'global_quota_warn');
  if (!verdict.allow) {
    logIngest(req, verdict.reason);
    res.setHeader('Retry-After', String(QUOTA_RETRY_AFTER_SEC));
    res.status(429).json({ ok: false, error: verdict.reason, retryAfterSec: QUOTA_RETRY_AFTER_SEC });
    return;
  }
  // 書き込み先はサーバーが決める(body.v / x-view-token は見ない)。
  await saveSnapshot(auth.record.v, JSON.stringify(stripDeviceBody(body)));
  // 照合のあと、保存する前に閲覧URLの作り直しや停止が終わっていると、古いURLの中身を書き戻してしまう。
  // 保存したあとで鍵の記録を読み直し、書き込み先が変わっていたら、書き戻した古いURLの中身を消す。
  try {
    const current = parseDeviceRecord(await upstash(['GET', deviceKeys.device(auth.deviceId)]));
    if (!current || current.v !== auth.record.v) {
      await upstash(['DEL', deviceKeys.latest(auth.record.v), deviceKeys.etag(auth.record.v)]);
    }
  } catch {
    /* 読み直せなければ今までどおり */
  }
  try {
    await upstash(['EXPIRE', deviceKeys.device(auth.deviceId), String(DEVICE_TTL_SECONDS)]);
  } catch {
    /* 期限の延長は最適化 */
  }
  logIngest(req, 'device_ok');
  const v = auth.record.v;
  res.status(200).json({ ok: true, viewerActive: await isViewerActive(v), gzipOk: true, voiceWanted: await isVoiceWanted(v), realtime: isRealtimeEnabled() });
}

/**
 * 声・イベントの送り手の照合(概要の送信と同じ鍵)。利用者の鍵なら書き込み先はサーバーが決める。
 * @returns {Promise<{ token: string, quotaId: string } | null>} 鍵が合わなければ null
 */
async function resolveSideWriter(req, body) {
  let token = '';
  let quotaId = '';
  if (req.headers?.['x-device-id']) {
    const auth = await authenticateDevice(req.headers);
    if (auth) {
      token = auth.record.v;
      quotaId = auth.deviceId;
    }
  } else {
    if (isSharedKey(req.headers)) quotaId = 'shared';
  }
  if (!quotaId) return null;
  if (quotaId === 'shared') token = String(body?.v || '');
  return { token, quotaId };
}

/**
 * v0.1.1740: 声1件の受け口。鍵の照合は概要の送信と同じ(利用者の鍵なら書き込み先はサーバーが決める)。
 *   上限は概要の送信とは別枠(鍵ごとに1日3,000件)。
 */
async function handleVoicePost(req, res) {
  if (Number(req.headers?.['content-length']) > MAX_VOICE_BODY_BYTES) {
    res.status(413).json({ ok: false, error: 'too large' });
    return;
  }
  const body = readBody(req);
  const w = await resolveSideWriter(req, body);
  if (!w) {
    res.status(401).json({ ok: false, error: 'unauthorized' });
    return;
  }
  if (!VIEW_TOKEN_RE.test(w.token)) {
    res.status(400).json({ ok: false, error: 'bad view token' });
    return;
  }
  const r = await saveVoiceClip({ token: w.token, quotaId: w.quotaId, body, nowMs: Date.now() });
  res.status(r.code).json(r.json);
}

/** v0.1.1756: 新着のまとめ(3秒ごと)の受け口 → Ably。キーが無ければ realtime:false だけ返す(Redis も使わない)。 */
async function handleEventsPost(req, res) {
  if (Number(req.headers?.['content-length']) > LIVE_EVENTS_MAX_BODY_BYTES) {
    res.status(413).json({ ok: false, error: 'too large' });
    return;
  }
  const body = readBody(req);
  const w = await resolveSideWriter(req, body);
  if (!w) {
    res.status(401).json({ ok: false, error: 'unauthorized' });
    return;
  }
  if (!VIEW_TOKEN_RE.test(w.token)) {
    res.status(400).json({ ok: false, error: 'bad view token' });
    return;
  }
  const r = await publishLiveEvents({ token: w.token, quotaId: w.quotaId, body, nowMs: Date.now() });
  res.status(r.code).json(r.json);
}

/**
 * v0.1.1823: 配信者中継。配信者の PC が「👥 ファンにも公開」を ON/OFF する。鍵の照合は概要の送信と同じ。
 *   { on: true } → ファン用リンク(読むだけ)を返す / { on: false } → 取り消す。
 */
async function handleFanPost(req, res) {
  const body = readBody(req) || {};
  const w = await resolveSideWriter(req, body);
  if (!w) {
    res.status(401).json({ ok: false, error: 'unauthorized' });
    return;
  }
  if (!VIEW_TOKEN_RE.test(w.token) || isFanToken(w.token)) {
    res.status(400).json({ ok: false, error: 'bad view token' });
    return;
  }
  if (body.on === false) {
    await revokeFanLink(w.token);
    res.status(200).json({ ok: true, fan: false });
    return;
  }
  res.status(200).json({ ok: true, fan: true, fanToken: await enableFanLink(w.token) });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST' && req.query?.action === 'voice') {
      await handleVoicePost(req, res);
      return;
    }
    if (req.method === 'POST' && req.query?.action === 'events') {
      await handleEventsPost(req, res);
      return;
    }
    if (req.method === 'POST' && req.query?.action === 'fan') {
      await handleFanPost(req, res);
      return;
    }
    if (req.method === 'POST' && req.headers?.['x-device-id']) {
      await handleDevicePost(req, res);
      return;
    }

    if (req.method === 'POST') {
      if (!isSharedKey(req.headers)) {
        logIngest(req, 'unauthorized');
        res.status(401).json({ ok: false, error: 'unauthorized' });
        return;
      }
      // ★v0.1.1729: 大きすぎる送信は保存しない(Upstash の1件あたりの上限・無料枠を守る)。理由は記録に残す。
      if (Number(req.headers?.['content-length']) > MAX_INGEST_BYTES) {
        logIngest(req, 'too_large');
        res.status(413).json({ ok: false, error: 'too large' });
        return;
      }
      const body = readBody(req);
      if (!body || typeof body !== 'object') {
        logIngest(req, 'bad_body');
        res.status(400).json({ ok: false, error: 'bad body' });
        return;
      }
      const token = String(body.v || req.headers['x-view-token'] || '');
      if (!VIEW_TOKEN_RE.test(token)) {
        logIngest(req, 'bad_token');
        res.status(400).json({ ok: false, error: 'bad view token' });
        return;
      }
      // v はストレージに含めない(ペイロードのみ保存)。
      const payload = { ...body };
      delete payload.v;
      await saveSnapshot(token, JSON.stringify(payload));
      logIngest(req, 'ok');
      res.status(200).json({ ok: true, viewerActive: await isViewerActive(token), gzipOk: true, voiceWanted: await isVoiceWanted(token), realtime: isRealtimeEnabled() });
      return;
    }

    if (req.method === 'GET') {
      let token = String(req.query?.v || '');
      if (!VIEW_TOKEN_RE.test(token)) {
        res.status(400).json({ ok: false, error: 'bad view token' });
        return;
      }
      // ★v0.1.1823: ファン用リンク(fan_…)は配信者の閲覧トークンに読み替えて【読むだけ】で返す。
      //   ファンが見ても、配信者の PC の動き(声づくり・送る間隔)を変える目印は置かない。
      const fan = isFanToken(token);
      if (fan) {
        token = await resolveFanLink(token);
        if (!token) {
          res.status(404).json({ ok: false, error: 'not found' });
          return;
        }
      }
      // ★v0.1.1740: スマホの読み上げ。声だけを返す(概要の目印・ETag とは別)。
      //   取りに来ること自体が「声がほしい」目印(30秒)=PC は送信の返事でそれを知り、その間だけ声を作る。
      // ★v0.1.1756: リアルタイム化の購読の許可(キーが無ければ realtime:false=ポーリングのまま)。
      if (req.query?.action === 'realtime') {
        // ★ファンのリアルタイムは人数と月の総数で止める(超えたら realtime:false=15秒ごとの取得に落ちる)。
        if (fan) {
          const verdict = await allowFanRealtime(token, Date.now());
          if (!verdict.allow) {
            res.status(200).json({ ok: true, realtime: false, reason: verdict.reason });
            return;
          }
        }
        if (!fan && isRealtimeEnabled() && !(await hasSnapshot(token))) {
          res.status(404).json({ ok: false, error: 'not found' });
          return;
        }
        const r = await issueRealtimeToken(token, Date.now());
        res.status(r.code).json(r.json);
        return;
      }
      if (req.query?.action === 'voice') {
        if (!fan && (await hasSnapshot(token))) await markVoiceWanted(token);
        res.status(200).json({ ok: true, clips: await loadVoiceClips(token, req.query?.after, req.query?.lv) });
        return;
      }
      // ★v0.1.1736: 「いまスマホで開いている」目印を置く(30秒で消える・中身は '1' だけ)。
      //   拡張はこれを見て、開いている間だけ約5秒間隔で送る(誰も見ていないときは今までどおり)。最適化なので失敗は無視。
      //   ★await する(返事を返した後の通信は、関数が止められて届かないことがある)。
      //   ★2026-12-05: 目印は中身があると分かってから置く(でたらめなトークンで Redis に書かせない)。
      const markViewing = () => (fan ? null : upstash(['SET', deviceKeys.viewing(token), '1', 'EX', String(VIEWER_ACTIVE_TTL_SEC)]).catch(() => {}));
      // ★ファンは同じ配信を大勢で見る=CDN で数秒まとめる(サーバーの読み取りは人数に比例しない)。
      if (fan) res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${FAN_SNAPSHOT_CDN_SECONDS}`);
      // ★v0.1.1729: スマホが持っている版と同じなら本文なしの 304(本体は読まない=Redis も通信も軽い)。
      const ifNoneMatch = req.headers?.['if-none-match'];
      if (ifNoneMatch) {
        let savedEtag = null;
        try {
          savedEtag = await upstash(['GET', deviceKeys.etag(token)]);
        } catch {
          savedEtag = null; // 照合できなければ本文を返す側に倒す
        }
        if (isEtagMatch(ifNoneMatch, savedEtag)) {
          await markViewing();
          res.setHeader('ETag', savedEtag);
          res.status(304).end();
          return;
        }
      }
      const raw = await upstash(['GET', deviceKeys.latest(token)]);
      if (!raw) {
        res.status(404).json({ ok: false, error: 'not found' });
        return;
      }
      await markViewing();
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
      // ETag は「保存された文字列」から作る=POST 時に別キーへ置いた値と同じになる。
      res.setHeader('ETag', etagOf(raw));
      res.status(200).json({ ok: true, data });
      return;
    }

    res.status(405).json({ ok: false, error: 'method not allowed' });
  } catch (err) {
    sendServerError(res, 'status', err);
  }
}

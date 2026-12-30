// @ts-nocheck
/**
 * スマホからのコメントの受け渡し口(v0.1.1734・スマホからコメントを届ける)。
 *
 *   スマホ(投稿用の鍵 x-post-key・URL の #pk=):
 *     POST /api/post                  1件預ける { id, text, lv }。回数制限あり。
 *     GET  /api/post?ids=a,b&active=1  預けたものの状態と、PC が最後に取りに来た時刻。
 *                                      active=1 = 入力中/送信待ち(PC が取りに行く間隔を縮める合図)。
 *   PC の拡張(利用者ごとの鍵 x-device-id + x-write-key、または共有キー x-share-key + x-view-token):
 *     POST /api/post?action=enable    投稿用の鍵を発行する(前の鍵は無効になる)。返す: { postKey }
 *     POST /api/post?action=disable   投稿用の鍵を消す(スマホからは送れなくなる)。
 *     POST /api/post?action=pull      預かっているものを取り出す。返す: { items, active }
 *     POST /api/post?action=ack       1件の結果 { id, state: 'sent' | 'failed', reason }
 *
 *   ★ニコニコのログイン情報はどこにも無い。投稿するのは PC のブラウザ(ログイン済み)のコメント欄。
 *   ★投稿用の鍵そのものは保存しない(sha256 だけ)。閲覧URL(?v=)を知っているだけでは送れない。
 *   ★本文は待ち行列に最長60秒しか置かない(PC が受け取ったら消える)。状態は本文なしで10分。
 *   ★同じ番号(id)の送り直しは10分の間は二度預けない(post:dup:)。投稿できなかったもの(保存先の失敗・
 *     429・時間切れ・PC の failed)は1日の上限に数えない。
 *   判定・キー名は src/lib/phonePost.js(純関数)。
 */

import {
  PHONE_POST_ACTIVE_TTL_SEC,
  PHONE_POST_KEY_TTL_SEC,
  PHONE_POST_PULL_BATCH,
  PHONE_POST_STALE_MS,
  PHONE_POST_STATE_TTL_SEC,
  PHONE_POST_WINDOW_SEC,
  encodeFailedState,
  isPhonePostStale,
  isValidPostId,
  isValidPostKey,
  isValidViewToken,
  normalizePostLv,
  normalizePostText,
  parsePhonePostItem,
  phonePostKeys,
  phonePostRateVerdict
} from '../src/lib/phonePost.js';
import {
  authenticateDevice,
  incrWithExpiry,
  randomToken,
  revokePhonePost,
  sha256Hex,
  upstash
} from '../src/server/deviceStore.js';
import { isSharedKey, sendServerError } from '../src/server/apiGuard.js';

/** 本文・鍵は書かない。結果だけ。 */
export function logPost(outcome) {
  try {
    console.log(JSON.stringify({ m: 'phone-post', outcome }));
  } catch {
    /* 記録の失敗で受け口を止めない */
  }
}

function readBody(req) {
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
 * PC の拡張の照合。合えばその利用者の送り先(閲覧トークン)を返す。合わなければ null。
 *   利用者ごとの鍵: 送り先はサーバーの記録から決める(他人の送り先を名乗れない)。
 *   共有キー(開発者の診断用): 送り先は x-view-token。
 */
export async function authenticateOwner(headers) {
  if (headers?.['x-device-id']) {
    const auth = await authenticateDevice(headers);
    return auth ? auth.record.v : null;
  }
  const token = headers?.['x-view-token'];
  if (!isSharedKey(headers) || !isValidViewToken(token)) return null;
  return token;
}

/** スマホの投稿用の鍵の照合。合えば送り先(閲覧トークン)。 */
export async function authenticatePoster(headers) {
  const pk = headers?.['x-post-key'];
  if (!isValidPostKey(pk)) return null;
  const token = await upstash(['GET', phonePostKeys.key(sha256Hex(pk))]);
  return isValidViewToken(token) ? token : null;
}

/**
 * 数えた1回分を戻す(投稿できなかったものは回数制限に数えない)。0 より下には下げない。
 * 戻せなくても受け口は止めない(上限が1回分きびしくなるだけ)。
 */
async function refundCount(key) {
  try {
    if ((Number(await upstash(['GET', key])) || 0) > 0) await upstash(['DECR', key]);
  } catch {
    /* no-op */
  }
}

/** 「もう預かった」印を外す(預からなかった=同じ番号で送り直せるように)。 */
/** 同じ番号の1本目が、まだ預かり終えていない印 */
const PHONE_POST_DUP_PENDING = 'pending';
/** 処理中の印。後ろに置いた時刻より古いと、1本目が途中で止まった印として扱う。 */
const PHONE_POST_DUP_PENDING_PREFIX = 'pending:';
/** 送り直しが1本目を待つ間隔。保存先を連打しない。 */
const PHONE_POST_DUP_WAIT_STEP_MS = 80;
/** 送り直しが1本目を待つ上限。 */
const PHONE_POST_DUP_WAIT_MS = 4_000;
/** この時間を過ぎた処理中の印は、1本目が途中で止まったものとして預かれる。関数の実行時間より長くする。 */
const PHONE_POST_DUP_STALE_MS = 60_000;
/** 処理中の印の寿命。放置されても、このあとには消える。 */
const PHONE_POST_DUP_PENDING_TTL_SEC = 120;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function pendingStartedAt(prev) {
  if (typeof prev !== 'string' || !prev.startsWith(PHONE_POST_DUP_PENDING_PREFIX)) return null;
  const n = Number(prev.slice(PHONE_POST_DUP_PENDING_PREFIX.length));
  return Number.isFinite(n) ? n : null;
}

function isQueuedMark(prev) {
  return typeof prev === 'string' && prev.startsWith('queued:');
}

function queuedMarkAt(prev, fallback) {
  const n = Number(String(prev).slice('queued:'.length));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

async function releaseDup(dupKey) {
  try {
    await upstash(['DEL', dupKey]);
  } catch {
    /* 外せなくても印は状態と同じ10分で消える */
  }
}

/** PC が投稿できなかった1件を、1日の上限から戻す。預かっていて、まだ結果が出ていないものだけ(1件1回)。 */
async function refundFailedAck(token, id, nowMs) {
  try {
    const prev = await upstash(['HGET', phonePostKeys.states(token), id]);
    if (prev !== 'taken' && prev !== 'queued') return;
    const at = Number(await upstash(['GET', phonePostKeys.dup(token, id)])) || nowMs;
    await refundCount(phonePostKeys.daily(token, at));
  } catch {
    /* 戻せなくても結果は記録する */
  }
}

async function setState(token, id, value) {
  await upstash(['HSET', phonePostKeys.states(token), id, value]);
  await upstash(['EXPIRE', phonePostKeys.states(token), String(PHONE_POST_STATE_TTL_SEC)]);
}

async function handleOwner(req, res, action) {
  const token = await authenticateOwner(req.headers);
  if (!token) {
    logPost(`${action}_unauthorized`);
    res.status(401).json({ ok: false, error: 'unauthorized' });
    return;
  }
  const nowMs = Date.now();

  if (action === 'enable') {
    const postKey = randomToken(32);
    const hash = sha256Hex(postKey);
    const prev = await upstash(['GET', phonePostKeys.owner(token)]);
    if (typeof prev === 'string' && prev) await upstash(['DEL', phonePostKeys.key(prev)]);
    await upstash(['SET', phonePostKeys.key(hash), token, 'EX', String(PHONE_POST_KEY_TTL_SEC)]);
    await upstash(['SET', phonePostKeys.owner(token), hash, 'EX', String(PHONE_POST_KEY_TTL_SEC)]);
    logPost('enabled');
    res.status(200).json({ ok: true, postKey });
    return;
  }

  if (action === 'disable') {
    await revokePhonePost(token);
    logPost('disabled');
    res.status(200).json({ ok: true });
    return;
  }

  if (action === 'pull') {
    // PC が取りに来た時刻=スマホの「PCとつながっています」の根拠。
    await upstash(['SET', phonePostKeys.pcSeen(token), String(nowMs), 'EX', '300']);
    const raw = await upstash(['LPOP', phonePostKeys.queue(token), String(PHONE_POST_PULL_BATCH)]);
    const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
    // LPOP 後は取り直せない。状態や入力中の印が読めなくても、取り出した本文は PC へ渡す。
    const record = (id, state) => setState(token, id, state).catch(() => logPost('pull_state_failed'));
    const items = [];
    for (const r of list) {
      const item = parsePhonePostItem(r);
      if (!item) continue;
      if (isPhonePostStale(item, nowMs)) {
        // 遅れて流すと場違いになる=投稿しない。スマホには「届かなかった」と返す。
        await record(item.id, encodeFailedState('failed', 'stale'));
        await refundCount(phonePostKeys.daily(token, item.at));
        continue;
      }
      await record(item.id, 'taken');
      items.push(item);
    }
    const active = Boolean(await upstash(['EXISTS', phonePostKeys.active(token)]).catch(() => false));
    if (items.length) logPost('pulled');
    res.status(200).json({ ok: true, items, active });
    return;
  }

  if (action === 'ack') {
    const body = readBody(req) || {};
    if (!isValidPostId(body.id) || (body.state !== 'sent' && body.state !== 'failed')) {
      res.status(400).json({ ok: false, error: 'bad body' });
      return;
    }
    if (body.state === 'failed') await refundFailedAck(token, body.id, nowMs);
    await setState(token, body.id, body.state === 'sent' ? 'sent' : encodeFailedState('failed', String(body.reason || '')));
    logPost(`ack_${body.state}`);
    res.status(200).json({ ok: true });
    return;
  }

  res.status(400).json({ ok: false, error: 'bad action' });
}

async function handlePosterPost(req, res) {
  const token = await authenticatePoster(req.headers);
  if (!token) {
    logPost('post_unauthorized');
    res.status(401).json({ ok: false, error: 'no_key' });
    return;
  }
  const body = readBody(req) || {};
  const text = normalizePostText(body.text);
  const lv = normalizePostLv(body.lv);
  if (!isValidPostId(body.id) || !text || !lv) {
    logPost('post_bad_body');
    res.status(400).json({ ok: false, error: 'bad_body' });
    return;
  }
  const nowMs = Date.now();
  // 同じ番号の送り直し(通信が切れて答えが届かなかった等)は、二度預けない・二度数えない。前と同じ答えを返す。
  //   SET NX なので、同時に2本届いても預かるのは1本だけ。
  const dupKey = phonePostKeys.dup(token, body.id);
  // 預かり終わるまでは「処理中」の印にする。処理中に同じ番号の送り直しが来たら、結果が出るまで待って同じ答えを返す。
  //   前は処理中でも 200 を返していたので、1本目があとで 429 や失敗になると、送り直しは成功の扱いのまま投稿されなかった。
  const pendingValue = () => `${PHONE_POST_DUP_PENDING_PREFIX}${Date.now()}`;
  let claimed = await upstash(['SET', dupKey, pendingValue(), 'NX', 'EX', String(PHONE_POST_DUP_PENDING_TTL_SEC)]);
  const waitUntil = Date.now() + PHONE_POST_DUP_WAIT_MS;
  while (claimed !== 'OK') {
    const prev = await upstash(['GET', dupKey]);
    if (prev === null || prev === undefined) {
      // 1本目が断った・失敗して印を外した。この送り直しが預かる。
      claimed = await upstash(['SET', dupKey, pendingValue(), 'NX', 'EX', String(PHONE_POST_DUP_PENDING_TTL_SEC)]);
      continue;
    }
    if (isQueuedMark(prev)) {
      logPost('post_duplicate');
      res.status(200).json({ ok: true, at: queuedMarkAt(prev, nowMs) });
      return;
    }
    const started = pendingStartedAt(prev);
    const stillPending = prev === PHONE_POST_DUP_PENDING || started !== null;
    if (!stillPending) {
      logPost('post_duplicate');
      res.status(200).json({ ok: true, at: Number(prev) || nowMs });
      return;
    }
    if (started !== null && Date.now() - started >= PHONE_POST_DUP_STALE_MS) {
      const state = await upstash(['HGET', phonePostKeys.states(token), body.id]);
      if (typeof state === 'string' && state) {
        // すでに預かっている。二重に入れない。
        logPost('post_duplicate');
        res.status(200).json({ ok: true, at: nowMs });
        return;
      }
      // 状態が無い放置。印が同じときだけ外して、この送り直しが預かる。
      const again = await upstash(['GET', dupKey]);
      if (again === prev) await upstash(['DEL', dupKey]);
      claimed = await upstash(['SET', dupKey, pendingValue(), 'NX', 'EX', String(PHONE_POST_DUP_PENDING_TTL_SEC)]);
      continue;
    }
    if (Date.now() >= waitUntil) {
      logPost('post_duplicate_pending');
      res.setHeader('Retry-After', '1');
      res.status(503).json({ ok: false, error: 'pending' });
      return;
    }
    await sleep(PHONE_POST_DUP_WAIT_STEP_MS);
  }
  const rateKey = phonePostKeys.rate(token, nowMs);
  const dayKey = phonePostKeys.daily(token, nowMs);
  let countedWindow = false;
  let countedDay = false;
  let verdict;
  try {
    const windowCount = await incrWithExpiry(rateKey, PHONE_POST_WINDOW_SEC * 2);
    countedWindow = true;
    const dailyCount = await incrWithExpiry(dayKey, 2 * 24 * 60 * 60);
    countedDay = true;
    verdict = phonePostRateVerdict({ windowCount, dailyCount });
    if (verdict.allow) {
      await upstash(['RPUSH', phonePostKeys.queue(token), JSON.stringify({ id: body.id, text, lv, at: nowMs })]);
    }
  } catch (err) {
    // 預けられなかった=数えない・同じ番号で送り直せるようにする。
    if (countedWindow) await refundCount(rateKey);
    if (countedDay) await refundCount(dayKey);
    await releaseDup(dupKey);
    throw err;
  }
  if (!verdict.allow) {
    // 断った分は1日の上限に数えない(20秒の枠は、連打が続く間は断り続けるためそのまま)。
    await refundCount(dayKey);
    await releaseDup(dupKey);
    logPost(verdict.reason);
    res.setHeader('Retry-After', String(PHONE_POST_WINDOW_SEC));
    res.status(429).json({ ok: false, error: verdict.reason });
    return;
  }
  // ここから先は待ち行列に入った後。失敗しても「預かった」と答える(500 を返すと送り直しで二重になる)。
  try {
    // 待ち行列ごと短い寿命にする(PC が来なければ本文は自然に消える)。
    await upstash(['EXPIRE', phonePostKeys.queue(token), String(Math.ceil(PHONE_POST_STALE_MS / 1000) * 2)]);
    await upstash(['SET', phonePostKeys.active(token), '1', 'EX', String(PHONE_POST_ACTIVE_TTL_SEC)]);
    await setState(token, body.id, 'queued');
  } catch {
    logPost('queued_partial');
  }
  // 時刻の書き込みが失敗しても、預かった印を残して送り直しが二重に入れないようにする。
  await upstash(['SET', dupKey, `queued:${nowMs}`, 'EX', String(PHONE_POST_STATE_TTL_SEC)]).catch(() => {});
  await upstash(['SET', dupKey, String(nowMs), 'EX', String(PHONE_POST_STATE_TTL_SEC)]).catch(() => {});
  logPost('queued');
  res.status(200).json({ ok: true, at: nowMs });
}

async function handlePosterGet(req, res) {
  const token = await authenticatePoster(req.headers);
  if (!token) {
    res.status(401).json({ ok: false, error: 'no_key' });
    return;
  }
  if (String(req.query?.active || '') === '1') {
    await upstash(['SET', phonePostKeys.active(token), '1', 'EX', String(PHONE_POST_ACTIVE_TTL_SEC)]);
  }
  const ids = String(req.query?.ids || '')
    .split(',')
    .filter((id) => isValidPostId(id))
    .slice(0, 10);
  const states = {};
  if (ids.length) {
    const got = await upstash(['HMGET', phonePostKeys.states(token), ...ids]);
    ids.forEach((id, i) => {
      if (Array.isArray(got) && typeof got[i] === 'string') states[id] = got[i];
    });
  }
  const pcSeenAt = Number(await upstash(['GET', phonePostKeys.pcSeen(token)])) || 0;
  res.status(200).json({ ok: true, now: Date.now(), pcSeenAt, states });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const action = String(req.query?.action || '');
    if (req.method === 'POST' && action) {
      await handleOwner(req, res, action);
      return;
    }
    if (req.method === 'POST') {
      await handlePosterPost(req, res);
      return;
    }
    if (req.method === 'GET') {
      await handlePosterGet(req, res);
      return;
    }
    res.status(405).json({ ok: false, error: 'method not allowed' });
  } catch (err) {
    sendServerError(res, 'post', err);
  }
}

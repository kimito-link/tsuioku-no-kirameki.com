/**
 * ytPostedAt.js — YouTube のチャット1件の「本当に書かれた時刻」を、チャット欄の時刻表示(#timestamp)から求める。
 *
 * 記録の recordedAt は「拡張が受け取った時刻」なので、パネルを開いたときにチャット欄に残っていた分は
 * 全部同じ時刻になる(スパチャの投げ一覧の時刻がそろってしまう)。#timestamp は分までの時計の表示
 * (例 "12:25 AM" / "午前0:25" / "0:25")なので、受け取った時刻の直前で、その時計に合う時刻を選ぶ。
 */

/**
 * @param {string} ts チャット欄の時刻表示
 * @returns {{ h: number, m: number } | null} 0〜23 時・0〜59 分
 */
export function parseYtChatClock(ts) {
  const s = String(ts || '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (!(h >= 0 && h <= 23 && min >= 0 && min <= 59)) return null;
  const pm = /PM|午後/i.test(s);
  const am = /AM|午前/i.test(s);
  if (pm || am) {
    if (h > 12) return null;
    if (h === 12) h = 0;
    if (pm) h += 12;
  }
  return { h, m: min };
}

/** 拾った時刻(seenAt)を信じる幅。記録に届くまでこれより長くかかった行は、届いた時刻のままにする(壊れた値で時刻を飛ばさない) */
const SEEN_AT_MAX_LAG_MS = 24 * 60 * 60 * 1000;

/**
 * 記録した行の「コメントを拾った時刻」(画面の時刻 capturedAt の元)。保存の行は書き換えない。
 *   recordedAt は記録係に届いた時刻なので、書けなかった束を送り直すと(chatItemsResend.js・ytUnwrittenChatRows.js)、
 *   そのあいだに書けた新しいコメントより後ろの時刻になる。画面の側で拾った時刻(seenAt)があれば、そちらを使う。
 * @param {any} row 記録の行(ytIdbStore)
 * @returns {number} ms(recordedAt が無ければ 0)
 */
export function ytRowCapturedAt(row) {
  const rec = Number(row?.recordedAt || 0);
  const seen = Number(row?.seenAt || 0);
  return Number.isFinite(rec) && Number.isFinite(seen) && seen > 0 && seen < rec && rec - seen <= SEEN_AT_MAX_LAG_MS ? seen : rec;
}

/**
 * 受け取った時刻(recordedAt)より前で、時計の表示に合ういちばん近い時刻を返す。
 * 表示の時刻は分単位なので、受け取りとの差が 90 秒以内なら受け取った時刻(より細かい)をそのまま使う。
 * 時計の表示は記録した PC の時間帯の時刻なので、記録と一緒に残した時間帯で読む(別の時間帯の PC で開いてもずれない)。
 * @param {string} ts
 * @param {number} recordedAt ms
 * @param {unknown} [seenTz] 記録した PC の getTimezoneOffset()(分)。無い古い記録は、いま見ている PC の時間帯で読む
 * @returns {number} ms(求められなければ recordedAt)
 */
export function ytPostedAtFromClock(ts, recordedAt, seenTz) {
  const rec = Number(recordedAt);
  if (!Number.isFinite(rec) || rec <= 0) return rec;
  const c = parseYtChatClock(ts);
  if (!c) return rec;
  const d = new Date(rec);
  let t;
  if (typeof seenTz === 'number' && Number.isFinite(seenTz) && seenTz !== d.getTimezoneOffset()) {
    // 記録した PC と時間帯が違う: 記録した側の時計の上で時分を合わせてから戻す
    const tzMs = seenTz * 60_000;
    t = new Date(rec - tzMs).setUTCHours(c.h, c.m, 0, 0) + tzMs;
  } else {
    t = d.setHours(c.h, c.m, 0, 0); // 同じ時間帯は端末の時計に任せる(夏時間の切り替え日も合う)
  }
  // 表示の分は受け取りより後にはならない(1分の余裕)。後なら前の日。
  if (t > rec + 60_000) t -= 24 * 3600_000;
  if (rec - t <= 90_000) return rec;
  // 半日以上前になるのは時計の読み違い(12時間表記の取り違え等)とみなして使わない
  if (rec - t > 12 * 3600_000) return rec;
  return t;
}

/**
 * アーカイブのチャットのリプレイの時刻表示(動画の中の経過時間 "1:29" / "1:02:03" / "-0:05")を秒にする。
 * @param {string} ts
 * @returns {number | null}
 */
export function parseYtReplayOffsetSec(ts) {
  const s = String(ts || '').trim();
  const m = s.match(/^(-)?(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const sec = Number(m[2] || 0) * 3600 + Number(m[3]) * 60 + Number(m[4]);
  return m[1] ? -sec : sec;
}

/** 時刻の無い行の前後を何行まで見るか */
const NEAR_TS_ROWS = 30;

/**
 * リプレイの行の時刻表示。まとめて贈ったメンバーシップギフトのお知らせには時刻が付かないので、
 * チャット欄で並んでいる前の行(無ければ次の行)の時刻を使う。並びは動画の時刻の順。
 * @param {Element} el チャット欄の1行
 * @param {string} ts その行の時刻表示
 * @returns {string}
 */
export function ytReplayRowTs(el, ts) {
  if (parseYtReplayOffsetSec(ts) != null) return ts;
  for (const step of /** @type {const} */ (['previousElementSibling', 'nextElementSibling'])) {
    let row = el?.[step];
    for (let i = 0; row && i < NEAR_TS_ROWS; i += 1, row = row[step]) {
      const near = String(row.querySelector('#timestamp')?.textContent || '').trim();
      if (parseYtReplayOffsetSec(near) != null) return near;
    }
  }
  return ts;
}

/**
 * リプレイの1件の「書かれた時刻」= 配信の開始時刻 + 経過時間。開始時刻が分からなければ受け取った時刻。
 * @param {string} ts
 * @param {number} streamStartedAt ms
 * @param {number} recordedAt ms
 */
export function ytReplayPostedAt(ts, streamStartedAt, recordedAt) {
  const start = Number(streamStartedAt);
  const off = parseYtReplayOffsetSec(ts);
  if (!(start > 0) || off == null) return Number(recordedAt);
  return start + Math.max(0, off) * 1000;
}

/**
 * 配信の開始時刻(配信のまとめの startedAt)。前の動画の開始時刻がそのまま移ってしまった記録(古い版で記録したもの)は信じない:
 * 自分より先に記録を始めた別の動画と同じ開始時刻なら、それは前の動画のもの。
 * @param {any} sum 配信のまとめの1件
 * @param {string} videoId
 * @param {Record<string, any>} [all] 全部の配信のまとめ
 * @returns {number} ms(信じられなければ 0)
 */
export function ytTrustedStreamStartedAt(sum, videoId, all) {
  const t = Number(sum?.startedAt || 0);
  if (!(t > 0)) return 0;
  const mine = Number(sum?.createdAt || 0);
  for (const [vid, other] of Object.entries(all || {})) {
    if (vid === videoId) continue;
    if (Number(other?.startedAt) === t && Number(other?.createdAt || 0) <= mine) return 0;
  }
  return t;
}

/**
 * リプレイの行の「書かれた時刻」に使う配信の開始時刻。画面の組み立てと書き出しで同じ決め方にする。
 * リプレイの行が無いときは配信のまとめを読まない。分からない・読めないときは 0(受け取った時刻のまま)。
 * @param {unknown} rows 記録の行
 * @param {string} videoId
 * @param {() => Promise<Record<string, any> | null | undefined> | Record<string, any> | null | undefined} readSummaries 全部の配信のまとめ
 * @returns {Promise<number>}
 */
export async function ytReplayStreamStartedAt(rows, videoId, readSummaries) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.some((r) => r && typeof r === 'object' && r.replay)) return 0;
  try {
    const all = (await readSummaries()) || {};
    return ytTrustedStreamStartedAt(all[videoId], videoId, all);
  } catch {
    return 0;
  }
}

/**
 * 書き出し(横の欄の「💾 HTML」)の行。アーカイブのチャットのリプレイの行(ytReplay)と、サービスが
 * 投稿の時刻を付けて送ってくる行(Twitch・Kick など・ytPostedAtSource='service')は、記録した時刻(capturedAt)を
 * 書かれた時刻(ytPostedAt)にした写しにして、書かれた時刻の順に並べる。横の欄の行そのものは「いま来た」の判定に
 * 受け取った時刻を使うので変えない(ytNicoShim.js の ytRecordToNicoEntry)。直す行が無ければ渡した配列をそのまま返す。
 * @template T
 * @param {T} rows
 * @returns {T}
 */
export function ytExportRowsAtPostedTime(rows) {
  if (!Array.isArray(rows)) return rows;
  /** @param {any} r */
  const shifted = (r) => !!r && (r.ytReplay === true || r.ytPostedAtSource === 'service') && Number(r.ytPostedAt) > 0 && Number(r.ytPostedAt) !== Number(r.capturedAt);
  if (!rows.some(shifted)) return rows;
  const out = rows.map((r) => (shifted(r) ? { ...r, capturedAt: Number(r.ytPostedAt) } : r));
  out.sort((a, b) => (Number(a?.capturedAt) || 0) - (Number(b?.capturedAt) || 0));
  return /** @type {T} */ (/** @type {unknown} */ (out));
}

/**
 * 会場の発言パネルに出す「この人のギフトの1回ごとの明細」を、別人のものを貼らないよう安全に作る(純関数)。v0.1.1659。
 *
 * ■ 経緯(2026-10-18 ユーザー「ちゃんとわかるようにしたい。事故を防ぐ仕組みを調査して」)
 *   公式 koken の /histories は【1回ごとの記録に数値の supporterId】を持つ(記名のみ・匿名は無い)。
 *   拡張は既に取得して `nls_gift_subapp_history_<lv>` に保存している(各行 userId・kokenHistoryId)。
 *   事故は「名前で結びつける」ことで起きる(同名・「名無し」・改名で別人の明細が混ざる)。そこで:
 *     1. 結びつけは row.userId === 押した人の uid の完全一致だけ(名前では絶対に引かない)
 *     2. uid の無い行(匿名・DOM 由来)は誰にも付けない。含まない旨を注記する
 *     3. 保存の liveId が今の配信と一致するときだけ使う(空でも不使用=fail-closed)
 *     4. 明細の合計がタイルの🎁ptを超えたら出さない(嘘の明細を出さない)・下回れば「全部ではありません」
 *     5. kokenHistoryId で重複を畳む・新しい順・古い保存は何分前かを注記
 *     6. 外部入力は検疫(アイテム名は escape・サムネは http(s) のみ・壊れた行は1件だけ捨てる)
 *   ★広告に1回ごとの記録は無い(公式は人ごとの合計のみ)ので、ここでは扱わない。
 */

import { ageMsOf } from './timeAuthority.js';
import { formatVenueHoverRelativeTime } from './venueHoverCard.js';
import { isCountedGiftRow } from './kokenGiftHistoryApi.js';
import { jstParts } from './kouhaku/time.js';

/** ニコ生は数字、YouTube は「UC…」「handle:…」、ほかは「tw:5001」の形。匿名(a: 始まり)は誰のものか分からないので引かない。 */
const PERSON_UID_RE = /^(?:[1-9]\d{0,17}|UC[\w-]+|[a-z]{2,}:\S.*)$/;
const STALE_MS = 5 * 60_000;
/** パネルに出す明細の最大件数(新しい順)。 */
export const GIFT_THROWS_PANEL_MAX = 30;

/** @param {unknown} v @returns {string} */
const norm = (v) => String(v == null ? '' : v).trim().toLowerCase();

/** @param {unknown} v @returns {string} */
function httpUrlOrEmpty(v) {
  const s = String(v == null ? '' : v).trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

/** @param {number} n */
const ja = (n) => Math.floor(n).toLocaleString('en-US');

/**
 * @typedef {{ itemName: string, points: number, contribution: number, time: string, at: number, thumbnailUrl: string }} GiftThrowRow
 * @typedef {{ ok: boolean, reason?: string, rows: GiftThrowRow[], sumPoints: number, count: number, notes: string[], anonCount?: number, anonPoints?: number, official?: 'match'|'short'|'truncated'|null }} GiftThrowsResult
 */

/**
 * @param {{ payload: unknown, uid: unknown, liveId: unknown, tileGiftPt: number|null|undefined, nowMs: number }} p
 * @returns {GiftThrowsResult}
 */
export function giftThrowsForUser(p) {
  /** @param {string} reason @returns {GiftThrowsResult} */
  const no = (reason) => ({ ok: false, reason, rows: [], sumPoints: 0, count: 0, notes: [] });
  const uid = String(p?.uid == null ? '' : p.uid).trim();
  if (!PERSON_UID_RE.test(uid)) return no('no-uid');
  const payload = /** @type {Record<string, any>|null} */ (p?.payload && typeof p.payload === 'object' ? p.payload : null);
  if (!payload || !Array.isArray(payload.history)) return no('no-history');
  const want = norm(p.liveId);
  if (!want || norm(payload.liveId) !== want) return no('live-mismatch');

  /** @type {Map<string, { r: GiftThrowRow, sortKey: number }>} */
  const byId = new Map();
  let anonCount = 0;
  let anonPoints = 0;
  /** @type {Set<string>} 公式の合計との照合用(記名+匿名の全行・重複排除) */
  const allSeen = new Set();
  let allPoints = 0;
  for (const raw of payload.history) {
    if (!raw || typeof raw !== 'object') continue;
    const h = /** @type {Record<string, any>} */ (raw);
    const rowUid = String(h.userId == null ? '' : h.userId).trim();
    {
      const pts = Math.floor(Number(h.points));
      const k = String(h.kokenHistoryId || '').trim() || `${h.itemName}|${h.time}|${pts}|${h.sortKey}`;
      if (Number.isFinite(pts) && pts > 0 && !allSeen.has(k)) {
        allSeen.add(k);
        allPoints += pts;
        if (!rowUid) {
          anonCount += 1;
          anonPoints += pts;
        }
      }
    }
    if (!rowUid) continue;
    if (rowUid !== uid) continue; // ★完全一致だけ
    const points = Math.floor(Number(h.points));
    if (!isCountedGiftRow(h, payload)) continue;
    const key = String(h.kokenHistoryId || '').trim() || `${h.itemName}|${h.time}|${points}|${h.sortKey}`;
    if (byId.has(key)) continue;
    byId.set(key, {
      sortKey: Number(h.sortKey) || 0,
      r: {
        itemName: String(h.itemName == null ? '' : h.itemName).trim() || '(名称未取得)',
        points,
        // 公式ランキング(タイルの🎁)と同じ単位(contribution=ptの10倍)。古い保存には無い=0。
        contribution: Math.max(0, Math.floor(Number(h.contribution)) || 0),
        time: String(h.time == null ? '' : h.time).trim(),
        // 公式の公開時刻(epoch 秒→ms)。無ければ 0=時計の時刻は出さず、配信内の経過だけを出す。
        at: Number(h.publishedAt) > 0 ? Math.floor(Number(h.publishedAt)) * 1000 : 0,
        thumbnailUrl: httpUrlOrEmpty(h.thumbnailUrl)
      }
    });
  }
  const all = [...byId.values()].sort((a, b) => b.sortKey - a.sortKey).map((x) => x.r);
  if (all.length === 0) return no('empty');
  const sumPoints = all.reduce((s, r) => s + r.points, 0);
  // v0.1.1669: タイルの🎁は公式ランキングの値=人ごとの contribution の合計(ptの10倍)。ptではなく contribution で照合する。
  //   contribution を持たない古い保存の行が1つでもあれば、単位が分からないので照合しない(超過・不足を言わない)。
  const hasContribution = all.every((r) => r.contribution > 0);
  const sumContribution = all.reduce((s, r) => s + r.contribution, 0);
  // ほかのサービスのタイルの数は公式の順位表の値(XP など)のことがあり、明細の額と単位が違うので比べない。
  const tile = payload.keepZeroPointSenders === true ? NaN : Number(p.tileGiftPt);
  const canReconcile = hasContribution && Number.isFinite(tile) && tile > 0;
  if (canReconcile && sumContribution > tile) return { ...no('over-total'), sumPoints, count: all.length };

  /** @type {string[]} */
  const notes = [];
  if (canReconcile && sumContribution < tile) {
    notes.push(`全部ではありません(明細の合計 ${ja(sumContribution)} / ランキングの値 ${ja(tile)}・どちらもタイルと同じ単位)`);
  } else if (canReconcile && sumContribution === tile) {
    notes.push(`この人の明細は、タイルの🎁 ${ja(tile)}(ランキングの値)と一致しています`);
  }
  if (anonCount > 0) notes.push(`匿名のギフト ${anonCount}件・合計 ${ja(anonPoints)}pt は、誰のものか分からないため含みません`);
  // v0.1.1669: 公式の合計ptと、記名+匿名の全明細の合計を照合する(残り件数 0=全件取得のときだけ「一致」と言える)。
  /** @type {'match'|'short'|'truncated'|null} */
  let official = null;
  const offTotal = Number(payload.officialTotalPoint);
  if (Number.isFinite(offTotal) && offTotal >= 0) {
    const remaining = Math.max(0, Math.floor(Number(payload.officialRemaining) || 0));
    if (remaining > 0) {
      official = 'truncated';
      notes.push(`公式の履歴が100件を超えています(残り ${remaining}件)。古い分は含みません`);
    } else if (allPoints === Math.floor(offTotal)) {
      official = 'match';
      notes.push(`公式の合計 ${ja(offTotal)}pt と一致(全件を取得できています)`);
    } else {
      official = 'short';
    }
  }
  // 保存時点の齢は timeAuthority に委ねる(取れなければ null=古いとも新しいとも言わない)。
  const ageMs = ageMsOf(payload.capturedAt, p.nowMs);
  // 長い配信で何時間も前の保存を「180分前」と言わないよう、時間・日の単位にもする(読めない齢は単に「古い記録」)。
  if (ageMs != null && ageMs > STALE_MS) {
    const rel = formatVenueHoverRelativeTime(p.nowMs - ageMs, p.nowMs);
    notes.push(rel ? `${rel}の記録です` : '古い記録です');
  }
  return { ok: true, rows: all.slice(0, GIFT_THROWS_PANEL_MAX), sumPoints, count: all.length, notes, anonCount, anonPoints, official };
}

/** @param {number} n */
const pad2 = (n) => String(n).padStart(2, '0');

/**
 * 「いつ投げたか」の表示文字列。時計の時刻(例 10:03)・何分前・配信内の経過(例 配信1:16:43)を、分かるものだけ並べる。
 * 時刻が不明なら配信内の経過だけを「配信○」と明示して出す(単なる数字だけにしない)。
 * @param {{ time: string, at: number }} row @param {number} nowMs @returns {string}
 */
export function giftThrowWhenLabel(row, nowMs) {
  const parts = [];
  if (row.at > 0) {
    const d = jstParts(new Date(row.at)); // 日本時間(PC の時間帯によらない)
    const clock = `${pad2(d.hour)}:${pad2(d.minute)}`;
    const rel = formatVenueHoverRelativeTime(row.at, nowMs);
    parts.push(rel ? `${clock}(${rel})` : clock);
  }
  const el = String(row.time || '').trim();
  if (el && el !== '—') parts.push(`配信${el}`);
  return parts.join(' ・ ');
}

/**
 * パネルの「ギフトの記録」区画の HTML。出せない理由が over-total のときだけ文言を出し、それ以外(取れていない等)は空。
 * @param {GiftThrowsResult} r
 * @param {(s: unknown) => string} escapeHtml
 * @returns {string}
 */
export function giftThrowsSectionHtml(r, escapeHtml, nowMs = Date.now(), hasGift = false, unit = 'pt') {
  /** 額の出ないギフトは額を書かない @param {number} n */
  const amount = (n) => (n > 0 ? `${ja(n)}${unit}` : '');
  if (!r) return '';
  if (!r.ok) {
    /** @param {string} t */
    const note = (t) => `<div class="nlsb-speech-gifts"><div class="nlsb-speech-gifts__note">${escapeHtml(t)}</div></div>`;
    if (r.reason === 'over-total') return note('ギフトの明細は、累計と照合できません');
    // ★v0.1.1665(2026-10-18 実機「出る時と出ない時がある」): ギフトptがあるのに記録の区画が丸ごと消えると、壊れて見える。理由を言う。
    //   実測: 公式の履歴 API は直近10件ほどしか返さず、匿名の投げは誰のものか分からない。拡張を開く前・取得の合間の投げは出せない。
    if (hasGift && r.reason === 'empty') return note('公式のギフト履歴には、この人のIDがついた投げの記録がありません。匿名(名無し)で投げた分は、誰のものか分からないため出せません');
    if (hasGift && (r.reason === 'no-history' || r.reason === 'live-mismatch')) return note('ギフトの履歴をまだ取得できていません(しばらくして開き直すと出ることがあります)');
    return '';
  }
  const rows = r.rows
    .map((x) => {
      const thumb = x.thumbnailUrl ? `<img class="nlsb-speech-gifts__img" src="${escapeHtml(x.thumbnailUrl)}" alt="" loading="lazy">` : '';
      return (
        `<div class="nlsb-speech-gifts__row">${thumb}` +
        `<span class="nlsb-speech-gifts__item">${escapeHtml(x.itemName)}</span>` +
        `<span class="nlsb-speech-gifts__pt">${escapeHtml(amount(x.points))}</span>` +
        `<span class="nlsb-speech-gifts__time">${escapeHtml(giftThrowWhenLabel(x, nowMs))}</span></div>`
      );
    })
    .join('');
  const head = `🎁 ギフトの記録(${r.count}回${r.sumPoints > 0 ? `・合計 ${amount(r.sumPoints)}` : ''})`;
  const notes = r.notes.map((n) => `<div class="nlsb-speech-gifts__note">${escapeHtml(n)}</div>`).join('');
  return `<div class="nlsb-speech-gifts"><div class="nlsb-speech-gifts__head">${escapeHtml(head)}</div>${rows}${notes}</div>`;
}

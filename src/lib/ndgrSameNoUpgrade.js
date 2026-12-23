/**
 * 同じ公式番号のコメントが「画面(DOM)の行 → 通信(NDGR)の行」の順で届いたときの扱い(純関数)。
 *
 * 背景: 保存の鍵は `liveId|番号`(commentRecord.js buildDedupeKey)で、先に来た方が勝つ。画面の行が先だと
 *   本文(絵文字の欠け・読み違い)のまま残り、vpos・時刻(#1451 の書かれた時刻)を持つ通信の行は捨てられていた。
 *   チャンク保存は追記専用で過去の行を直せないので、通信の行を1回だけ「印付きの行」(ndgrUpgrade: true)として
 *   足し、読む側で画面の行へ畳む。印付きの行は件数に数えない(countRecordRows・チャンクの index.total)。
 *
 * - 書く側: commentRecord.js mergeNewCommentsIncremental / commentTailBuffer.js selectNewTailRows が
 *   2つ目の鍵 `liveId|番号|ndgr` で1回だけ通す。通信が先なら画面の行は従来どおり捨てる。
 * - テール: 画面の行がテールにいれば、その場で通信の版に直す(テールに同じ番号を2行置かない)。
 * - 読む側: readChunkedComments(commentChunkStore.js)が foldNdgrUpgradeRows で畳む。
 */

import { isOfficialCommentNo, isServerCommentRow, mergeNdgrIntoDomRow } from './commentRecord.js';

/** @param {unknown} row */
function isUpgradeRow(row) {
  return Boolean(row && typeof row === 'object' && /** @type {any} */ (row).ndgrUpgrade === true);
}

/** @param {unknown} row */
function officialNoOf(row) {
  const no = String(/** @type {any} */ (row)?.commentNo ?? '').trim();
  return isOfficialCommentNo(no) ? no : '';
}

/**
 * 件数に数える行の数(印付きの通信の行を除く)。
 * @param {unknown} rows
 * @returns {number}
 */
export function countRecordRows(rows) {
  if (!Array.isArray(rows)) return 0;
  let n = 0;
  for (const r of rows) if (!isUpgradeRow(r)) n += 1;
  return n;
}

/**
 * 印付きの通信の行を、同じ番号の画面の行へ畳む。画面の行の位置と id のまま、本文・vpos・時刻は通信の方。
 * 画面の行が見つからない印付きの行は、印を外して1行として残す(消さない)。印付きの行が無ければ同じ配列を返す。
 * @template T
 * @param {T[]} rows
 * @returns {{ rows: T[], folded: number }} folded = 畳んで消えた行の数
 */
export function foldNdgrUpgradeRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.some(isUpgradeRow)) return { rows: list, folded: 0 };
  /** @type {Map<string, number>} */
  const firstByNo = new Map();
  list.forEach((r, i) => {
    const no = isUpgradeRow(r) ? '' : officialNoOf(r);
    if (no && !firstByNo.has(no)) firstByNo.set(no, i);
  });
  /** @type {Map<number, any>} */
  const replaced = new Map();
  /** @type {Set<number>} */
  const drop = new Set();
  list.forEach((r, i) => {
    if (!isUpgradeRow(r)) return;
    const at = firstByNo.get(officialNoOf(r));
    if (at == null) return;
    drop.add(i);
    const base = replaced.has(at) ? replaced.get(at) : list[at];
    if (!isServerCommentRow(base)) replaced.set(at, mergeNdgrIntoDomRow(/** @type {any} */ (base), /** @type {any} */ (r)));
  });
  /** @type {T[]} */
  const out = [];
  list.forEach((r, i) => {
    if (drop.has(i)) return;
    if (replaced.has(i)) out.push(replaced.get(i));
    else if (isUpgradeRow(r)) {
      const rest = { .../** @type {any} */ (r) };
      delete rest.ndgrUpgrade;
      out.push(/** @type {T} */ (rest));
    } else out.push(r);
  });
  return { rows: out, folded: drop.size };
}

/**
 * 記録の一部(新しく増えたチャンクだけ)から人ごとの件数を数えるための行。印付きの行は、画面の行が同じ部分に
 * あれば畳み、無ければ捨てる(画面の行は別のチャンクにあり、そちらで1件と数えている)。
 * 画面の行に人の ID か本文が無かった番号は誰の件数にも入っていないので、控えておき、あとの印付きの行を1件として残す。
 * @template T
 * @param {T[]} rows
 * @param {Set<string>} [nosWithoutUser] 前の部分までに見た、人の ID か本文の無い画面の行の番号(ここで書き換える)
 * @returns {T[]}
 */
export function countableRowsOfPart(rows, nosWithoutUser = new Set()) {
  const list = Array.isArray(rows) ? rows : [];
  const bases = new Set(list.filter((r) => !isUpgradeRow(r)).map(officialNoOf).filter(Boolean));
  const out = foldNdgrUpgradeRows(list.filter((r) => {
    const no = officialNoOf(r);
    return !isUpgradeRow(r) || bases.has(no) || nosWithoutUser.delete(no);
  })).rows;
  for (const r of out) {
    const no = officialNoOf(r);
    const { userId, text } = /** @type {any} */ (r);
    if (no && !(String(userId ?? '').trim() && String(text ?? '').trim())) nosWithoutUser.add(no);
  }
  return out;
}

/**
 * 行の中で一番後ろの公式番号(番号の無いサービスは 0)。
 * @param {ReadonlyArray<unknown>} rows
 * @returns {number}
 */
export function lastOfficialNoOf(rows) {
  let max = 0;
  for (const r of rows) max = Math.max(max, Number(officialNoOf(r)) || 0);
  return max;
}

/**
 * 新しい行を配列の後ろへ足す。印付きの通信の行は、配列に同じ番号の画面の行があればその場で通信の版に直し
 * (印は付けない)、無ければ印付きのまま足す。同じ番号の通信の行が既にあれば足さない。
 * @param {unknown} current
 * @param {unknown} fresh
 * @returns {Array<object>} 新しい配列
 */
export function mergeNdgrUpgradesIntoRows(current, fresh) {
  const out = Array.isArray(current) ? current.slice() : [];
  const add = Array.isArray(fresh) ? fresh : [];
  /** @type {Map<string, number>|null} */
  let lastByNo = null;
  const index = () => {
    if (lastByNo) return lastByNo;
    lastByNo = new Map();
    out.forEach((r, i) => {
      const no = officialNoOf(r);
      if (no) lastByNo?.set(no, i);
    });
    return lastByNo;
  };
  for (const row of add) {
    const no = officialNoOf(row);
    if (isUpgradeRow(row) && no) {
      const at = index().get(no);
      if (at != null) {
        if (!isServerCommentRow(out[at])) out[at] = mergeNdgrIntoDomRow(/** @type {any} */ (out[at]), /** @type {any} */ (row));
        continue;
      }
    }
    if (lastByNo && no) lastByNo.set(no, out.length);
    out.push(/** @type {object} */ (row));
  }
  return out;
}

/**
 * 畳み込みに成功したあと、テールの先頭から畳み込んだ分を外す。畳み込みの await 中にその範囲の画面の行が
 * 通信の版へ直されていたら(本体には画面の版が入った)、その行は印付きで残す=次の畳み込みで本体へ足す。
 * @param {unknown} tail 今のテール
 * @param {unknown} foldRows 畳み込みに渡したテール先頭の写し
 * @returns {Array<object>}
 */
export function settleFoldedTail(tail, foldRows) {
  const t = Array.isArray(tail) ? tail : [];
  const f = Array.isArray(foldRows) ? foldRows : [];
  const n = Math.min(t.length, f.length);
  /** @type {Array<object>} */
  const kept = [];
  for (let i = 0; i < n; i += 1) {
    const now = t[i];
    const was = f[i];
    if (now === was || !now || typeof now !== 'object') continue;
    const no = officialNoOf(now);
    if (no && no === officialNoOf(was) && isServerCommentRow(now) && !isServerCommentRow(was)) {
      kept.push({ .../** @type {object} */ (now), ndgrUpgrade: true });
    }
  }
  const rest = t.slice(n);
  return kept.length ? kept.concat(rest) : rest;
}

/**
 * 直近の行の輪(サマリ・タイムライン用)へ新しい行を足す。印付きの通信の行は同じ番号の画面の行を置き換え、
 * 輪に無ければ足さない(その番号は前に表示済み)。
 * @param {unknown} ring
 * @param {unknown} fresh
 * @param {number} max
 * @returns {Array<object>}
 */
export function mergeFreshIntoRecentRing(ring, fresh, max) {
  // 置き換え先が無かった印付きの行は印付きのまま足されるので、最後に外す。
  const out = mergeNdgrUpgradesIntoRows(ring, fresh).filter((r) => !isUpgradeRow(r));
  const cap = Math.max(0, Math.floor(Number(max) || 0));
  return cap && out.length > cap ? out.slice(out.length - cap) : out;
}

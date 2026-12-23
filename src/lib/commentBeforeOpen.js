/**
 * 「画面を開く前・読み上げを始める前に書かれたコメント」を見分ける決まり。
 *   会場の吹き出しと声・コメビュの声・スマホへ送る声が、同じこの決まりを使う。
 *   以前は入口ごとに別々に書いてあり、1か所を直しても残りの入口が過去のコメントを読んでいた。
 *
 * @module commentBeforeOpen
 */
import { toEpochMs } from './timeAuthority.js';

/** 声にするとき、いちばん新しい番号からこれより小さい番号は過去のコメントとみなす。 */
export const VOICE_BACKLOG_NO_MARGIN = 30;
/** 開いてからこの間は、書かれた時刻の分からない行を「開く前のコメント」とみなす(過去分は何束かに分かれて届く)。 */
const OPEN_SETTLE_MS = 8_000;
/** 書かれた時刻だけで「開く前」と決めてよい間。PC の時計がずれていても、読まない時間はここまで。 */
const OPEN_CLOCK_MS = 60_000;
/** 開いた時刻より、この分だけ前に書かれたものまでは新しいコメントとして扱う。 */
const OPEN_SLACK_MS = 5_000;

/**
 * @typedef {{ hiNo: number, primedAt: number, openNo: number }} OpenState
 *   hiNo=これまでに見た一番大きい番号 / primedAt=読み始めた時刻(0=不明) / openNo=読み始めた直後に届いた中で一番大きい番号
 */

/** @param {any} row 記録の行(commentNo)でも、鏡の行(no)でもよい */
function commentNoOf(row) {
  const n = Number(row?.commentNo ?? row?.no);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * 届いた束で、見分けの基準を進める。
 * @param {Partial<OpenState>|null|undefined} prev 前回の基準(初回は無し)
 * @param {ReadonlyArray<any>} rows
 * @param {number} [now] 今の時刻(0=書かれた時刻では見分けない)
 * @returns {OpenState}
 */
export function advanceOpenState(prev, rows, now = 0) {
  let hiNo = Math.max(0, Math.floor(Number(prev?.hiNo) || 0));
  for (const r of rows) hiNo = Math.max(hiNo, commentNoOf(r));
  const primedAt = prev ? Number(prev.primedAt) || 0 : now;
  const openNo = now - primedAt < OPEN_SETTLE_MS ? hiNo : Number(prev?.openNo) || 0;
  return { hiNo, primedAt, openNo };
}

/**
 * 配信の最初からさかのぼって読み足した分・開いた時に公式の画面へ出ていた分の印。
 *   ニコ生以外は番号を初めて見た順に振るので、過去分も新しい番号で届く。番号では見分けられない。
 * @param {any} row
 */
export function isBackfilledComment(row) {
  return row?.skipVoice === true;
}

/**
 * 番号か印で「過去のコメント」と分かるか。
 * @param {any} row
 * @param {number} hiNo 基準の番号。声では前回までの最大を渡す(一度に30件より多く届いた新着を落とさない)
 * @param {number} noGap いちばん新しい番号からこれより小さい番号は過去(0=番号では見分けない)
 */
export function isOldComment(row, hiNo, noGap) {
  if (isBackfilledComment(row)) return true;
  const no = commentNoOf(row);
  return noGap > 0 && no > 0 && no < hiNo - noGap;
}

/**
 * 読み始める前に書かれたコメントか。
 *   ニコ生は開いたあとも過去のコメントが何束かに分かれて届き、番号の差だけでは新着と見分けられない。
 * @param {any} row
 * @param {OpenState} open
 * @param {number} now
 */
export function isWrittenBeforeOpen(row, open, now) {
  if (!(now > 0 && open.primedAt > 0)) return false;
  const no = commentNoOf(row);
  const knownNo = no > 0 && no <= open.openNo;
  const sinceOpen = now - open.primedAt;
  const writtenAt = toEpochMs(row.capturedAt ?? row.at);
  if (writtenAt > 0) return writtenAt < open.primedAt - OPEN_SLACK_MS && (knownNo || sinceOpen < OPEN_CLOCK_MS);
  return knownNo || sinceOpen < OPEN_SETTLE_MS;
}

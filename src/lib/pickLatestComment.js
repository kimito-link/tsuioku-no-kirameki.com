/**
 * ストレージ上のコメント配列の並びは一定でないため、
 * コメント番号（10進数字列）があればそれを優先し、なければ capturedAt で最新を選ぶ。
 *
 * ★0.1.2128: 1件ごとに比べ直すたびに「番号・時刻の組」を作っていたのをやめ、1件につき1回だけ読む形に。
 *   8万件の記録でティッカーの選び直し1回が CPU 4倍遅くで 0.8秒かかっていた(放送後の記録は窓に候補が無く毎回ここへ来る)。
 *   選ばれる1件は従来と同じ(同点は後ろの行が勝つ・番号の無い行より番号のある行が勝つ)。
 * @param {{ commentNo?: string, capturedAt?: number }[]} list
 * @returns {{ commentNo?: string, capturedAt?: number }|null}
 */
export function pickLatestCommentEntry(list) {
  if (!Array.isArray(list) || !list.length) return null;
  // ★2026-12-11: 横の欄は描き直しのたびに「前の記録+新しい行」の配列を渡す。前に見た配列の行が同じ順で
  //   先頭に並んでいれば、その続きから見る(先頭から順に比べる形なので、続きから見ても選ばれる1件は同じ)。
  //   放送後の4万件の記録で、描き直しのたびに全件を見直していた(measure-panel-load で約7秒/2分)。
  for (const m of latestMemos) {
    if (m.list === list) {
      if (m.len !== list.length) continue;
      touchLatestMemo(m);
      return m.state.best;
    }
    if (!resumable(m, list)) continue;
    const state = { ...m.state };
    foldLatest(list, m.len, state);
    rememberLatest(m, { list, len: list.length, state });
    return state.best;
  }
  const first = list[0];
  const state = { best: first, bestNo: latestNoOf(first), bestAt: latestAtOf(first) };
  foldLatest(list, 1, state);
  rememberLatest(null, { list, len: list.length, state });
  return state.best;
}

const LATEST_DIGITS = /^\d+$/;
/** @param {any} e */
function latestNoOf(e) {
  const raw = e?.commentNo;
  if (raw === undefined || raw === null || raw === '') return NaN;
  const noStr = String(raw).trim();
  return LATEST_DIGITS.test(noStr) ? Number(noStr) : NaN;
}
/** @param {any} e */
function latestAtOf(e) {
  return Number(e?.capturedAt || 0);
}

/**
 * @typedef {{ best: any, bestNo: number, bestAt: number }} LatestState
 * @typedef {{ list: readonly unknown[], len: number, state: LatestState }} LatestMemo
 */
/** @type {LatestMemo[]} 新しく使った順 */
const latestMemos = [];
const LATEST_MEMO_SLOTS = 4;

/**
 * 同点は後ろの行が勝つ・番号の無い行より番号のある行が勝つ。
 * @param {readonly unknown[]} list
 * @param {number} start
 * @param {LatestState} st
 */
function foldLatest(list, start, st) {
  for (let i = start; i < list.length; i += 1) {
    const e = list[i];
    const no = latestNoOf(e);
    const eHas = Number.isFinite(no);
    const bHas = Number.isFinite(st.bestNo);
    let takeE;
    if (eHas && bHas && no !== st.bestNo) takeE = no > st.bestNo;
    else if (eHas && !bHas) takeE = true;
    else if (!eHas && bHas) takeE = false;
    else {
      const at = latestAtOf(e);
      takeE = at >= st.bestAt;
      if (takeE) { st.best = e; st.bestNo = no; st.bestAt = at; }
      continue;
    }
    if (takeE) { st.best = e; st.bestNo = no; st.bestAt = latestAtOf(e); }
  }
}

/**
 * 前に見た配列の行が同じ順で先頭にあるか(後ろに増えただけか)。
 * @param {LatestMemo} m
 * @param {readonly unknown[]} list
 */
function resumable(m, list) {
  const prev = m.list;
  const n = m.len;
  if (n <= 0 || list.length < n || prev.length < n || list[0] !== prev[0]) return false;
  for (let i = 1; i < n; i += 1) if (list[i] !== prev[i]) return false;
  return true;
}

/** @param {LatestMemo} m */
function touchLatestMemo(m) {
  const at = latestMemos.indexOf(m);
  if (at > 0) {
    latestMemos.splice(at, 1);
    latestMemos.unshift(m);
  }
}

/**
 * @param {LatestMemo | null} replace
 * @param {LatestMemo} next
 */
function rememberLatest(replace, next) {
  const at = replace ? latestMemos.indexOf(replace) : -1;
  if (at >= 0) latestMemos.splice(at, 1);
  latestMemos.unshift(next);
  if (latestMemos.length > LATEST_MEMO_SLOTS) latestMemos.length = LATEST_MEMO_SLOTS;
}

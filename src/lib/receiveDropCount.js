/**
 * 届いたのに、大きすぎて読まずに捨てた通信の数え方の正本(ニコ生)。
 * 視聴ページの中(page-intercept)が数えて <html> の属性に書き、診断と良い版の計器が読む。
 *
 * 経路: bin=まとめて届いた通信、str=文字、blob=Blob、json=流れて届いた JSON、ld=長さ区切りの1枠。
 * 属性が無いのは「0件」ではなく「まだ測れていない」。だから拡張が入った時点で 0 件を書く。
 */
export const RECEIVE_DROP_ATTR = 'data-nls-recv-drop';

/** @typedef {'bin'|'str'|'blob'|'json'|'ld'} ReceiveDropKind */
/** @typedef {Record<ReceiveDropKind, { count: number, size: number }>} ReceiveDropState */

const KINDS = /** @type {ReceiveDropKind[]} */ (['bin', 'str', 'blob', 'json', 'ld']);

/** @returns {ReceiveDropState} */
export function emptyReceiveDrop() {
  return /** @type {ReceiveDropState} */ (Object.fromEntries(KINDS.map((k) => [k, { count: 0, size: 0 }])));
}

/**
 * @param {ReceiveDropState} state
 * @param {ReceiveDropKind} kind
 * @param {number} size 捨てた大きさ(バイトか文字数)
 * @param {boolean} [sameDrop] 前に数えた1件の続き(大きさだけ足す)
 */
export function noteReceiveDrop(state, kind, size, sameDrop = false) {
  if (!sameDrop) state[kind].count += 1;
  state[kind].size += size;
}

/** @param {ReceiveDropState} state */
export function formatReceiveDrop(state) {
  const total = KINDS.reduce((n, k) => n + state[k].count, 0);
  return [`n=${total}`, ...KINDS.map((k) => `${k}=${state[k].count}/${state[k].size}`)].join(' ');
}

/** 捨てた件数。属性が無い・壊れているときは null(測れていない)。 @param {unknown} attr @returns {number|null} */
export function readReceiveDropCount(attr) {
  const m = /^n=(\d+)(?: |$)/.exec(String(attr ?? ''));
  return m ? Number(m[1]) : null;
}

/**
 * 流れて届いた塊が、1つの JSON か。長さ区切りの通信は別に読めているので、大きいだけでは捨てたことにしない。
 * @param {string} text
 */
export function looksLikeWholeJson(text) {
  const head = text.slice(0, 64).trimStart()[0];
  const tail = text.slice(-64).trimEnd().at(-1);
  return (head === '{' && tail === '}') || (head === '[' && tail === ']');
}

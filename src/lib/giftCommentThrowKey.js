/**
 * ギフトのコメント本文「○○さんがギフト「…（Npt）」を贈りました」を、1回の投げごとに1件として数えるための鍵。
 *
 * 以前は本文だけを鍵にしていたため、同じ人が同じギフトを2回投げる(本文が同じ)と2回目のコメントが捨てられ、
 * NDGR のギフト event を取り逃した配信では2回目が数えられなかった。
 * コメント番号(no)は同じ本文でも投げごとに違うので、番号が分かるときは番号で別の投げとみなす。
 * 番号が無い見え方(番号セルの無いコメント欄・画面上の演出)は「その本文の投げが少なくとも1回ある」とだけ数える。
 * 同じコメントを2回見た(再描画・NDGR とコメント欄の両方)ときは増えない。
 *
 * #1341: 実配信のギフト通知のコメント行は、番号セル(.comment-number)がすべて空だった。
 * そこで番号が無い行は「1回の走査で、同じコメント欄に同じ本文の行がいくつ並んでいたか」(seenTogether)で数える。
 * 同じ本文の行が2つ同時に並んでいれば、少なくとも2回投げられている。数えた回数はその最大値までしか増えないので、
 * 同じ行を何度走査しても、仮想スクロールで行が作り直されても(要素が別物になっても)増えない。
 *
 * 副作用なし(渡された Map だけを更新する)。
 */

const MAX_TEXTS = 500;

/**
 * @param {Map<string, { nos: Set<string>, count: number }>|null|undefined} seen 本文ごとの見た番号と数えた回数
 * @param {string} text 本文(前後の空白を除いたもの)
 * @param {unknown} [commentNo] コメント番号。無い・数字でないときは番号無しとして扱う
 * @returns {string} 新しい投げなら記録用の鍵(1回目は本文そのもの・2回目以降は本文#回数)、数え済みなら ''
 */
export function claimGiftCommentThrowKey(seen, text, commentNo) {
  return claimGiftCommentThrowKeys(seen, text, commentNo)[0] || '';
}

/** 1回の走査で同じ本文の行が並んでいても、これより多くは数えない(壊れた画面で回数が暴れないように)。 */
const MAX_SEEN_TOGETHER = 50;

/**
 * claimGiftCommentThrowKey の複数版。番号の無い同じ本文の行が一度にいくつ並んでいたか(seenTogether)も見る。
 * @param {Map<string, { nos: Set<string>, count: number }>|null|undefined} seen
 * @param {string} text 本文
 * @param {unknown} [commentNo] コメント番号(無い・数字でないときは番号無し)
 * @param {number} [seenTogether] 同じ走査・同じコメント欄に並んでいた、番号無しで同じ本文の行の数(既定 1)
 * @returns {string[]} 新しく数えた投げの鍵(1回目は本文そのもの・2回目以降は本文#回数)。数え済みなら []
 */
export function claimGiftCommentThrowKeys(seen, text, commentNo, seenTogether = 1) {
  const t = String(text || '').trim();
  if (!t) return [];
  if (!(seen instanceof Map)) return [t]; // 覚え場所が無いときは本文だけ(以前と同じ)
  const no = String(commentNo ?? '').trim();
  const state = seen.get(t) || { nos: new Set(), count: 0 };
  if (/^\d{1,18}$/.test(no)) state.nos.add(no);
  const together = Number.isInteger(seenTogether) && seenTogether > 1 ? Math.min(seenTogether, MAX_SEEN_TOGETHER) : 1;
  const prev = state.count;
  const next = Math.max(prev, state.nos.size, together);
  state.count = next;
  seen.delete(t);
  seen.set(t, state);
  if (seen.size > MAX_TEXTS) {
    const oldest = seen.keys().next().value;
    if (oldest !== undefined) seen.delete(oldest);
  }
  /** @type {string[]} */
  const keys = [];
  for (let n = prev + 1; n <= next; n++) keys.push(n === 1 ? t : `${t}#${n}`);
  return keys;
}

/**
 * 1回の走査で見つけたギフト通知の行から、本文ごとに「番号無しで同じ本文の行が、同じコメント欄にいくつ並んでいたか」を数える。
 * コメント欄(group)が別なら足さずに大きい方を取る(同じ通知が別の欄にも出ている見え方を2回と数えない)。
 * 番号のある行は番号で数えるのでここでは数えない。
 * @param {Iterable<{ text: string, commentNo?: unknown, group?: unknown }>} rows
 * @returns {Map<string, number>}
 */
export function countGiftNoticeRowsTogether(rows) {
  /** @type {Map<unknown, Map<string, number>>} */
  const byGroup = new Map();
  for (const r of rows || []) {
    const t = String(r?.text || '').trim();
    if (!t || /^\d{1,18}$/.test(String(r?.commentNo ?? '').trim())) continue;
    const g = byGroup.get(r.group) || new Map();
    g.set(t, (g.get(t) || 0) + 1);
    byGroup.set(r.group, g);
  }
  /** @type {Map<string, number>} */
  const out = new Map();
  for (const g of byGroup.values()) {
    for (const [t, n] of g) out.set(t, Math.max(out.get(t) || 0, n));
  }
  return out;
}

/**
 * コメント欄のギフト通知の1行から、数えるのに使うもの(本文・番号セルの中身・属するコメント欄)を読む。
 * 実配信の番号セルは空文字なので、commentNo は '' になる(#1341)。
 * @param {{ querySelector?: (sel: string) => { textContent?: string|null }|null, closest?: (sel: string) => unknown, parentElement?: unknown }|null|undefined} row
 * @returns {{ text: string, commentNo: string, group: unknown }}
 */
export function giftNoticeRowFacts(row) {
  const text = String(row?.querySelector?.('.comment-text')?.textContent || '').trim();
  const commentNo = String(row?.querySelector?.('.comment-number')?.textContent ?? '').trim();
  const group = row?.closest?.('[role="grid"]') || row?.parentElement || null;
  return { text, commentNo, group };
}

/**
 * ギフトのコメント本文「○○さんがギフト「…（Npt）」を贈りました」を、1回の投げごとに1件として数えるための鍵。
 *
 * 以前は本文だけを鍵にしていたため、同じ人が同じギフトを2回投げる(本文が同じ)と2回目のコメントが捨てられ、
 * NDGR のギフト event を取り逃した配信では2回目が数えられなかった。
 * コメント番号(no)は同じ本文でも投げごとに違うので、番号が分かるときは番号で別の投げとみなす。
 * 番号が無い見え方(番号セルの無いコメント欄・画面上の演出)は「その本文の投げが少なくとも1回ある」とだけ数える。
 * 同じコメントを2回見た(再描画・NDGR とコメント欄の両方)ときは増えない。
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
  const t = String(text || '').trim();
  if (!t) return '';
  if (!(seen instanceof Map)) return t; // 覚え場所が無いときは本文だけ(以前と同じ)
  const no = String(commentNo ?? '').trim();
  const state = seen.get(t) || { nos: new Set(), count: 0 };
  if (/^\d{1,18}$/.test(no)) state.nos.add(no);
  const next = Math.max(state.count, state.nos.size, 1);
  const isNew = next > state.count;
  state.count = next;
  seen.delete(t);
  seen.set(t, state);
  if (seen.size > MAX_TEXTS) {
    const oldest = seen.keys().next().value;
    if (oldest !== undefined) seen.delete(oldest);
  }
  if (!isNew) return '';
  return next === 1 ? t : `${t}#${next}`;
}

// deletedComments.js — 配信で消されたコメント(本人の取り消し・配信者の削除や非表示)を、もう出している画面から外す。
// @layer L1 — 保存の読みと知らせだけ(画面は触らない)
//
// 横の欄は一度読んだ記録を使い回し、応援レーンの名簿(laneRosterKeeper.js)と会場の鏡は「一度出た人は消さない」。
//   読み込みの途中で減って見えるのを防ぐためで、消されたコメントまで残すと、記録には無いのにページを読み直すまで出続ける
//   (2026-12-24 YouTube の配信: コメントを全部消された14人のうち10人の席が会場に残った)。
// 人を外す決まりは1つ: コメントを消されていて、いまの記録の候補に居ない人。ほかのコメントが残っている人・あとでまた書いた人は候補に居るので残る。
// 知らせるのは YouTube などの入口(ytNicoShim.js)。ニコ生はこのキーを書かないので何も変わらない。

const DELETED_COMMENTS_PREFIX = 'nls_deleted_comments_';

/** @param {unknown} liveId */
export function deletedCommentsKey(liveId) {
  return `${DELETED_COMMENTS_PREFIX}${String(liveId || '').trim().toLowerCase()}`;
}

/** 応援レーンの鏡のうち、コメントで人が入る段(ギフト・広告の段はコメントが消えても残る) */
const COMMENT_TIERS = /** @type {const} */ (['link', 'konta', 'tanu']);

/**
 * 鏡から、居なくなった人のセルを除く。除く人がいなければ同じ物を返す。
 * @template {Record<string, any> | null} T
 * @param {T} snap
 * @param {(userId: string) => boolean} isGone
 * @returns {T}
 */
export function laneMirrorWithoutGone(snap, isGone) {
  if (!snap) return snap;
  /** @type {Record<string, any>} */
  const patch = {};
  for (const tier of COMMENT_TIERS) {
    const cells = snap[tier];
    if (!Array.isArray(cells)) continue;
    const kept = cells.filter((c) => !isGone(String(c?.userId || '')));
    if (kept.length < cells.length) patch[tier] = kept;
  }
  return Object.keys(patch).length ? { ...snap, ...patch } : snap;
}

/**
 * 見ている配信の「消されたコメント」を持つ。
 * @param {{ onChange: () => void }} opts
 */
export function createDeletedComments({ onChange }) {
  let key = '';
  /** @type {Set<string>} */
  let commentIds = new Set();
  /** @type {Set<string>} */
  let userIds = new Set();
  /** @param {any} value */
  const take = (value) => {
    if (!Array.isArray(value?.commentIds) || !value.commentIds.length) return;
    commentIds = new Set(value.commentIds);
    userIds = new Set(value.userIds);
    onChange();
  };
  // 拡張の外(アプリの画面)でも同じ部品が動く。そこでは保存の知らせが無い
  globalThis.chrome?.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local' && key && changes[key]) take(changes[key].newValue);
  });
  return {
    /** 配信が変わったら読み直す。同じ配信なら何もしない。 @param {unknown} liveId */
    follow(liveId) {
      const next = deletedCommentsKey(liveId);
      if (!liveId || next === key) return;
      key = next;
      commentIds = new Set();
      userIds = new Set();
      void globalThis.chrome?.storage?.local?.get(next).then((bag) => { if (key === next) take(bag?.[next]); }).catch(() => {});
    },
    /** コメントを消された人か(ほかのコメントが残っているかは見ない) @param {string} userId */
    hasPerson: (userId) => userIds.has(userId),
    /** また書いた人。記録の候補に入るのを待たずに戻す @param {string} userId */
    personWrote(userId) { userIds.delete(userId); },
    /**
     * 消されたコメントの行を除く。除く行が無ければ同じ配列を返す。
     * @template T
     * @param {T} rows
     * @returns {T}
     */
    strip(rows) {
      if (!commentIds.size || !Array.isArray(rows)) return rows;
      const isDeleted = (/** @type {any} */ row) => commentIds.has(String(row?.id || ''));
      return rows.some(isDeleted) ? /** @type {T} */ (rows.filter((row) => !isDeleted(row))) : rows;
    }
  };
}

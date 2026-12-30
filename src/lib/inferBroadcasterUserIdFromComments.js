/**
 * snapshot の broadcasterUserId が空のとき、保存済みコメント内の表示名から
 * 配信者本人 userId を補助推定する。
 *
 * 配信者自コメは応援者ではないため popup 表示から除外したいが、niconico 側の
 * DOM/embedded-data が変わると broadcasterUserId が落ちることがある。
 * その場合だけ、broadcasterName と完全一致する numeric userId を候補にする。
 */

import { createAppendOnlyRowsFold } from './appendOnlyRowsFold.js';

/**
 * @param {unknown} value
 * @returns {string}
 */
function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function userIdFromPageUrl(value) {
  const s = clean(value);
  const m = s.match(/\/user\/(\d{5,14})(?:[/?#]|$)/);
  return m ? m[1] : '';
}

/**
 * その名前と同じ名前の人(ID → 件数)。横の欄は1回の描き直しで何度も聞くので、増えた行だけ見る。
 * @param {string} name
 */
function createSameNameFold(name) {
  return createAppendOnlyRowsFold({
    init: () => /** @type {Map<string, number>} */ (new Map()),
    step: (matches, row) => {
      if (clean(row?.nickname) !== name) return;
      const uid = clean(row?.userId);
      if (/^\d{5,14}$/.test(uid)) matches.set(uid, (matches.get(uid) || 0) + 1);
    },
    sameRow: (a, b) => a.userId === b.userId && a.nickname === b.nickname,
    minRows: 5000
  });
}

let sameNameFoldName = '';
let sameNameFold = createSameNameFold('');

/**
 * @typedef {{
 *   uid: string,
 *   source: 'explicit'|'pageUrl'|'inferred'|'none',
 *   candidateCount: number
 * }} BroadcasterUserIdInference
 */

/**
 * broadcasterUidTracker(sticky化)の入力になる詳細版。uid だけでなく「どの根拠で確定したか」
 * (source)と、inferred 経路の候補数(candidateCount、揺れの診断に使う)を返す。
 * @param {readonly unknown[]|null|undefined} entries
 * @param {{ broadcasterUserId?: unknown, broadcasterPageUrl?: unknown, broadcasterName?: unknown }} snapshot
 * @returns {BroadcasterUserIdInference}
 */
export function inferBroadcasterUserIdDetailed(entries, snapshot) {
  const explicit = clean(snapshot?.broadcasterUserId);
  if (/^\d{5,14}$/.test(explicit)) {
    return { uid: explicit, source: 'explicit', candidateCount: 1 };
  }

  const fromPage = userIdFromPageUrl(snapshot?.broadcasterPageUrl);
  if (fromPage) {
    return { uid: fromPage, source: 'pageUrl', candidateCount: 1 };
  }

  const broadcasterName = clean(snapshot?.broadcasterName);
  if (!broadcasterName || !Array.isArray(entries) || !entries.length) {
    return { uid: '', source: 'none', candidateCount: 0 };
  }

  if (broadcasterName !== sameNameFoldName) {
    sameNameFoldName = broadcasterName;
    sameNameFold = createSameNameFold(broadcasterName);
  }
  const matches = sameNameFold.fold(entries);
  if (matches.size !== 1) return { uid: '', source: 'none', candidateCount: matches.size };
  return { uid: [...matches.keys()][0] || '', source: 'inferred', candidateCount: 1 };
}

/**
 * @param {readonly unknown[]|null|undefined} entries
 * @param {{ broadcasterUserId?: unknown, broadcasterPageUrl?: unknown, broadcasterName?: unknown }} snapshot
 * @returns {string}
 */
export function inferBroadcasterUserIdFromComments(entries, snapshot) {
  return inferBroadcasterUserIdDetailed(entries, snapshot).uid;
}

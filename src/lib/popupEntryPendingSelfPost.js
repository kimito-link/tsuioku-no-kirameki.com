/**
 * popup の表示経路で「pending self-post entry（ndgr 観測前の自コメ仮置き）」を
 * 判定するための共通 helper。
 *
 * レイヤ: lib/ (pure)
 *
 * 経緯:
 *   `buildDisplayCommentEntries`（popup-entry.js）が `selfPostedRecentsCache` から
 *   合成 entry を作るとき、id を `pending-self:${lid}:${itemIndex}:${at}` 形式で
 *   発行する。viewer が 184 で投稿した場合、ndgr 観測後の本物 entry.userId は
 *   `a:HASH` 形式（匿名ハッシュ）に切り替わるが、pending 段階では viewerUid
 *   （数値）を仮置きしている。
 *
 * 表示経路では、pending self-post を識別して viewer の数値 ID を露出させない
 * ガードを入れる必要がある（プライバシー保護: スクリーンショット / 画面共有時に
 * 本人の数値 ID が映り込む事故を防ぐ）。
 *
 *   ・Story Detail カード（0.1.9 で対応済み）
 *   ・rank strip / ticker / Growth icon / user rooms（0.1.11 で本 helper に統一）
 */

import { isUnconfirmedSelfPostedRecentExpired } from './selfPostedMatcher.js';
import { isHttpOrHttpsUrl } from './supportGrowthTileSrc.js';
import { toEpochMs } from './timeAuthority.js';

/**
 * @param {unknown} entry
 * @returns {boolean} `entry?.id` が `'pending-self:'` プレフィックスならば true
 */
export function isPendingSelfPostEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  const id = /** @type {{id?: unknown}} */ (entry).id;
  if (typeof id !== 'string') return false;
  return id.startsWith('pending-self:');
}

/**
 * 自分の投稿の控えのうち、popup に仮の行「自分のコメント（送信中）」として出すものを選ぶ。
 * `buildDisplayCommentEntries`（popup-entry.js）から切り出した純関数。
 *
 * - 照合で届いた行に合った控え(`consumedIndexes`)は出さない(普通の行に「自分」の印が付く)。
 * - 時間切れ(応答不明)の控えは、照合の窓(SELF_POST_UNCONFIRMED_LATE_MS)が過ぎたら出さない。
 *   もう届いた行が合うことは無いのに「送信中」が 24 時間出続けていた(#1419 の残り)。
 *   明確な失敗で控えを取り消したときと同じ見え方(入力欄の文はそのまま残るので送り直せる)。
 * - この配信の・時刻と本文のある控えだけ。古い順。
 *
 * @template {{ liveId?: unknown, at?: unknown, textNorm?: unknown, unconfirmed?: unknown }} T
 * @param {readonly T[]} recents
 * @param {string} liveId 小文字の配信 ID
 * @param {ReadonlySet<number>} consumedIndexes 照合で届いた行に合った控えの位置
 * @param {number} now epoch ms
 * @returns {{ it: T, itemIndex: number }[]}
 */
export function selectPendingSelfPostedItems(recents, liveId, consumedIndexes, now) {
  return (Array.isArray(recents) ? recents : [])
    .map((it, itemIndex) => ({ it, itemIndex }))
    .filter(({ it, itemIndex }) => {
      if (consumedIndexes.has(itemIndex) || isUnconfirmedSelfPostedRecentExpired(it, now)) return false;
      return (
        String(it?.liveId || '').trim().toLowerCase() === liveId &&
        Number(it?.at) > 0 &&
        Boolean(String(it?.textNorm || '').trim())
      );
    })
    .sort((a, b) => (Number(a.it?.at) || 0) - (Number(b.it?.at) || 0));
}

/**
 * 仮の行「自分のコメント（送信中）」を作る(`buildDisplayCommentEntries` から切り出し・中身は同じ)。
 * 自分の ID・名前・アイコンは視聴スナップショット(watchMetaCache.snapshot)から載せる。
 *
 * @param {readonly { liveId?: unknown, at?: unknown, textNorm?: unknown, textRaw?: unknown, unconfirmed?: unknown }[]} recents
 * @param {string} liveId 小文字の配信 ID
 * @param {ReadonlySet<number>} consumedIndexes 照合で届いた行に合った控えの位置
 * @param {number} now epoch ms
 * @param {{ viewerUserId?: unknown, viewerNickname?: unknown, viewerAvatarUrl?: unknown } | null | undefined} snapshot
 */
export function buildPendingSelfPostedRows(recents, liveId, consumedIndexes, now, snapshot) {
  const viewerUid = String(snapshot?.viewerUserId || '').trim();
  const viewerNick = String(snapshot?.viewerNickname || '').trim();
  const viewerAvatarUrl = String(snapshot?.viewerAvatarUrl || '').trim();
  return selectPendingSelfPostedItems(recents, liveId, consumedIndexes, now).map(({ it, itemIndex }) => ({
    id: `pending-self:${liveId}:${itemIndex}:${Number(it?.at) || 0}`,
    liveId,
    text: String(it?.textRaw || it?.textNorm || '').trim(),
    userId: viewerUid || null,
    nickname: viewerNick,
    avatarUrl: isHttpOrHttpsUrl(viewerAvatarUrl) ? viewerAvatarUrl : '',
    // 「いま自分が送った」と確定しているので avatarObserved で link 段に上げる。無いと snapshot 未取得の
    // 1回目の描画で tanu 段(匿名段)に落ち、2回目でりんく段へ移る見え方になる(Self-comment M1)。
    // 匿名 ID は linkPolicy 内で弾かれる。
    avatarObserved: true,
    selfPosted: true,
    capturedAt: toEpochMs(it?.at) || now // 選ばれる控えは at>0 の数なので Number(at) と同じ
  }));
}

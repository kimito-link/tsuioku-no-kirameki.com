import { normalizeLv } from '../shared/niconico/liveId.js';

/**
 * 応援ユーザーレーン候補から、視聴者/配信者 UID の混入を除外する判定。
 * 自己投稿（selfPosted or recents 照合済み）は除外しない。
 *
 * @param {{
 *   candidateUserId: string,
 *   viewerUserId?: string,
 *   broadcasterUserId?: string,
 *   isOwnPosted?: boolean
 * }} opts
 * @returns {boolean} true のとき候補を除外する
 */
export function shouldSkipStoryUserLaneCandidateByContamination(opts) {
  const uid = String(opts.candidateUserId || '').trim();
  if (!uid) return true;
  if (opts.isOwnPosted) return false;
  const viewerUid = String(opts.viewerUserId || '').trim();
  if (viewerUid && uid === viewerUid) return true;
  const broadcasterUid = String(opts.broadcasterUserId || '').trim();
  if (broadcasterUid && uid === broadcasterUid) return true;
  return false;
}

/**
 * ★2026-12-13(りんく「初めて見る放送で1度もコメントしてないけど自分が入る」):
 *   応援レーンで「視聴者と同じ UID の集約」を本人の投稿として通してよいか。
 *
 *   2026-12-06 に「コメントの userId はニコ生の配信データそのもの」として UID 一致だけで本人扱いにしたが、
 *   画面(DOM)から読んだ行は userId を親要素のリンク・アイコン・React の props から推定しており
 *   (nicoliveDom.js resolveUserIdOnElement は親10段まで上る)、ヘッダーや送信欄にある自分のアイコン・
 *   自分のページへのリンクを拾うと、他人のコメント行に自分の UID が付く。
 *   そこで UID 一致は「この配信の、通信(ndgr)から来た行」のときだけ本人の印として扱う。
 *   通信の行には vpos / accountStatus が付き、画面から読んだ行には付かない(ndgrDecode.js)。
 *   匿名(184)の行に数値の自分の UID が付いているのは後から補った値なので信じない。
 *   拡張の送信記録(selfPosted / 照合済み)の人は今までどおり ownPosted で通る。
 *
 * @param {{
 *   candidateUserId: unknown,
 *   viewerUserId?: unknown,
 *   broadcasterUserId?: unknown,
 *   inOwnPostedSet?: boolean,
 *   rows?: ReadonlyArray<unknown>|null,
 *   liveId?: unknown
 * }} opts
 *   inOwnPostedSet: 拡張の送信記録から作った own-posted 集合に入っているか。
 *   rows: この配信の保存コメント(storageCtx)。
 * @returns {boolean} true のときレーンで本人の投稿として扱う
 */
export function isViewerOwnPostedLaneUid(opts) {
  if (opts?.inOwnPostedSet === true) return true;
  const uid = String(opts?.candidateUserId ?? '').trim();
  const viewerUid = String(opts?.viewerUserId ?? '').trim();
  if (!uid || !viewerUid || uid !== viewerUid) return false;
  const broadcasterUid = String(opts?.broadcasterUserId ?? '').trim();
  if (broadcasterUid && uid === broadcasterUid) return false;
  return hasNdgrCommentRowForUserId(opts?.rows, uid, opts?.liveId);
}

/**
 * この配信に、通信(ndgr)から来たその人の本文つきコメント行があるか。
 * @param {ReadonlyArray<unknown>|null|undefined} rows
 * @param {string} userId
 * @param {unknown} liveId
 * @returns {boolean}
 */
function hasNdgrCommentRowForUserId(rows, userId, liveId) {
  const list = Array.isArray(rows) ? rows : [];
  const lid = normalizeLv(liveId);
  if (!lid || !list.length) return false;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const r = /** @type {{ userId?: unknown, liveId?: unknown, lvId?: unknown, text?: unknown, vpos?: unknown, accountStatus?: unknown, is184?: unknown }} */ (list[i]);
    if (!r || String(r.userId ?? '').trim() !== userId) continue;
    if (r.is184 === true) continue;
    if (!String(r.text ?? '').trim()) continue;
    if (normalizeLv(r.liveId ?? r.lvId) !== lid) continue;
    if (isFiniteNumber(r.vpos) || isFiniteNumber(r.accountStatus)) return true;
  }
  return false;
}

/** @param {unknown} v */
function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

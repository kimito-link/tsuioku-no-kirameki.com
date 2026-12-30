/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画の会場の「応援者トップ」に出す人と順位(席と同じ動画のボードから)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】動画の応援者トップといいねの順の並びはこのファイルのみ(点数の正本は venueSeats.js の resolveVenueRegularScore)
 *
 * 2026-12-22 りんく「今見ると会場モードにランキングない」: 席は動画のボードから、応援者トップは配信の記録の集計から
 *   別々に描いていた。会場を先に開くと集計は空のまま次の全件読み(30秒ごと)まで動かず、席だけ並んで順位が出なかった。
 *   集計側は1人1件の動画では全員同点で、id の文字順に並んでもいた。同点は、もらった反応(いいね・返信)の多い順にする。
 */
import { resolveVenueRegularScore, VENUE_TOP_SUPPORTERS_BAR } from '../venueSeats.js';
import { buildVideoVenueGridModel, isVideoSeatAuthor, videoRowCommentCount, videoRowReactions } from '../videoVenueGrid.js';
import { reactionHeatScore } from './reactionHeat.js';

/** @param {any} row */
const isCreatorRow = (row) => (Array.isArray(row?.comments) ? row.comments : []).some((/** @type {any} */ c) => c?.isCreator === true);

/**
 * 点数は軽い数だけで全員分を出し、席の形にするのは出す人だけ(5秒おきに呼ばれるので、数千人でも本文を読み直さない)。
 * @param {any} board 横の欄と同じ動画のボード(contentKind:'video')
 * @param {number} [max]
 * @returns {Array<{ rank: number, sig: string, participant: any }>}
 */
export function buildVideoTopSupporters(board, max = VENUE_TOP_SUPPORTERS_BAR) {
  const top = (Array.isArray(board?.rows) ? board.rows : [])
    .filter((/** @type {any} */ r) => isVideoSeatAuthor(r) && !isCreatorRow(r)) // 投稿者本人は応援する側ではない
    .map((/** @type {any} */ row) => {
      return {
        row,
        score: resolveVenueRegularScore({ count: videoRowCommentCount(row), hasGift: Number(row.giftCount) > 0 }),
        reactions: reactionHeatScore(videoRowReactions(row))
      };
    })
    .sort((/** @type {any} */ a, /** @type {any} */ b) => b.score - a.score || b.reactions - a.reactions || (String(a.row.id) < String(b.row.id) ? -1 : 1))
    .slice(0, max);
  const model = buildVideoVenueGridModel({ ...board, rows: top.map((/** @type {any} */ x) => x.row) }, { maxSeats: max });
  const seatById = new Map((model ? model.bands : []).flatMap((b) => b.seats).map((x) => [x.userId, x]));
  return top.flatMap((/** @type {any} */ { row }, /** @type {number} */ i) => {
    const seat = seatById.get(String(row.id).trim());
    if (!seat) return [];
    return [{
      rank: i + 1,
      sig: seat.avatarUrl, // 顔があとから届いたら描き直す
      participant: {
        ...seat,
        userId: seat.tileUserId,
        avatar: seat.avatarUrl,
        hasGift: seat.giftCount > 0,
        lastText: seat.text
      }
    }];
  });
}

/**
 * コメントに付いたいいねの多い順。同じ数は同じ順位。いいねの無い人は入れない。
 * @template {{ likeTotal?: number }} P
 * @param {readonly P[]} people
 * @param {number} [max]
 * @returns {Array<{ rank: number, sig: string, participant: P, likes: number }>}
 */
export function rankVideoCommentLikes(people, max = VENUE_TOP_SUPPORTERS_BAR) {
  const sorted = people
    .map((participant) => ({ participant, likes: Number(participant.likeTotal) || 0 }))
    .filter((x) => x.likes > 0)
    .sort((a, b) => b.likes - a.likes);
  return sorted.slice(0, max).map((x) => ({ ...x, rank: sorted.findIndex((y) => y.likes === x.likes) + 1, sig: String(x.likes) }));
}

/**
 * 横の欄の影響力ランキングの元。並べるのは influenceRanking.js。
 * @param {any} board
 * @returns {Array<{ userKey: string, nickname: string, count: number, avatarUrl: string, person: any }>}
 */
export function videoInfluencePeople(board) {
  return (Array.isArray(board?.rows) ? board.rows : [])
    .filter((/** @type {any} */ r) => isVideoSeatAuthor(r) && !isCreatorRow(r))
    .map((/** @type {any} */ row) => ({ userKey: String(row.id).trim(), nickname: String(row.name || ''), count: videoRowCommentCount(row), avatarUrl: String(row.avatarUrl || ''), person: row }));
}

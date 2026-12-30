/**
 * 【層】L1 小さな状態(fetch は渡された関数だけ・DOM / storage / タイマー / Observer は持たない)
 * 【この箱に入るもの】ふわっちの配信履歴(/archives/<番号>)を開いたとき、コメント・配信者・再生数を読んで記録の形にそろえる
 * 【この箱に入らないもの】DOM の読み取り(vodCommentsFromDom.js)・保存(入口の refresh)・外部 AI
 * 【書けるstorageキー】なし
 *
 * 配信履歴のページにはコメントを読む口が入口に無いので、ページ自身と同じ公開の口から読む(ログイン不要)。
 *   値の名前は next_comment_updated_at。ライブで使う last_updated_at だと、普通のコメントが 200 件で切れる
 *   (同じ録画で 271 件と 466 件・実測 2026-12-27)。返事の next_comment_updated_at を渡して続きを頼み、空なら終わる。
 */
import { createPagedCommentFeed } from '../videoWatch/pagedCommentFeed.js';
import { isWwLiveId, parseWwComment, parseWwLive, WW_API_ORIGIN } from './wwParse.js';

/** 1 回に読む件数(ページ自身と同じ) */
export const WW_ARCHIVE_SEED_LIMIT = 500;

/** @param {string} id @param {number} cursor */
export function wwArchiveCommentsUrl(id, cursor) {
  return isWwLiveId(id) ? `${WW_API_ORIGIN}/lives/${id}?next_comment_updated_at=${cursor}&limit=${WW_ARCHIVE_SEED_LIMIT}` : '';
}

/**
 * ページから直接読む(ライブの入口 ww-content-entry.js と同じ・資格情報なし)。入口に通信を書かないため、ここに置く。
 * @param {string} url
 */
export async function fetchWwJson(url) {
  const res = await fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`ww_${res.status}`);
  return res.json();
}

/**
 * 応答 → 記録の行(新しい順・運営のお知らせは除く)。形が違えば []。
 * @param {unknown} json
 * @param {string} liveId
 */
export function parseWwArchiveComments(json, liveId) {
  const root = json && typeof json === 'object' ? /** @type {Record<string, any>} */ (json) : null;
  const list = root && Array.isArray(root.comments) ? root.comments : [];
  /** @type {NonNullable<ReturnType<typeof parseWwComment>>[]} */
  const out = [];
  const seen = new Set();
  for (const c of list.slice(0, WW_ARCHIVE_SEED_LIMIT)) {
    const r = parseWwComment(c, { liveId, nowMs: 0 });
    if (!r || seen.has(r.id)) continue;
    // 時刻が読めなかった行(nowMs 0 → 現在時刻)は、並びが狂うので入れない
    if (!(r.postedAtMs > 0)) continue;
    seen.add(r.id);
    out.push(r);
  }
  return out;
}

/** 応答 → 配信者と再生数(配信そのものの情報は parseWwLive) @param {any} json @param {string} liveId */
function parseWwArchiveInfo(json, liveId) {
  const user = parseWwLive(json, liveId)?.user;
  const count = (/** @type {unknown} */ v) => (Number.isInteger(v) && Number(v) >= 0 ? Number(v) : null);
  const items = count(json?.live?.item_count);
  return {
    ownerId: user?.id || '',
    ownerName: user?.name || '',
    ownerIconUrl: user?.iconUrl || '',
    views: count(json?.archive_play_count),
    ...(items != null ? { items } : {}),
  };
}

/** @param {import('../videoWatch/pagedCommentFeed.js').PagedFeedOptions & { getJson?: (url: string) => Promise<any> }} [deps] */
export function createWwArchiveCommentSeed(deps = {}) {
  /** @type {{ id: string, value: ReturnType<typeof parseWwArchiveInfo> } | null} */
  let info = null;
  const feed = createPagedCommentFeed({
    ...deps,
    pagesPerMore: 1, // 1 ページが 500 件と大きい
    fetchJson: deps.getJson || fetchWwJson,
    pageUrl: wwArchiveCommentsUrl,
    parsePage: (json, id) => {
      if (!Array.isArray(json?.comments)) throw new Error('ww_shape');
      if (info?.id !== id) info = { id, value: parseWwArchiveInfo(json, id) };
      const count = json.live?.comment_count;
      return {
        rows: parseWwArchiveComments(json, id).map((r) => ({ ...r, commentId: r.id })),
        hasMore: json.comments.length > 0,
        cursor: Number(json.next_comment_updated_at) || 0,
        total: Number.isInteger(count) && count >= 0 ? count : null,
      };
    },
  });
  return {
    ...feed,
    /** @param {string} id */
    info: (id) => (info?.id === id ? info.value : null),
  };
}

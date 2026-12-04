/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ニコニコ動画の通常動画（sm / so / nm）の URL・再生数・投稿者・読み込み済みコメントの解釈
 * 【この箱に入らないもの】fetch / storage / chrome.* / 新しい Observer / 新しい通信
 * 【書けるstorageキー】なし
 * 【正本宣言】ニコ動の通常動画ページで使うメタの読み方はこのファイル
 */

import { officialMetricValue, officialMetricsFromNicoWatchCount } from '../videoWatch/videoOfficialMetrics.js';

const VIDEO_ID_RE = /^\/watch\/((?:sm|nm|so)\d+)(?:\/|$)/i;

/**
 * @param {string} href
 * @returns {string} sm123 形式。該当しなければ空文字
 */
export function nicoVideoIdFromUrl(href) {
  let url;
  try {
    url = new URL(String(href || ''));
  } catch {
    return '';
  }
  const host = url.hostname.toLowerCase();
  if (host !== 'nicovideo.jp' && !host.endsWith('.nicovideo.jp')) return '';
  if (host === 'live.nicovideo.jp' || host === 'sp.live.nicovideo.jp') return '';
  const m = (url.pathname || '').match(VIDEO_ID_RE);
  return m ? String(m[1]).toLowerCase() : '';
}

/**
 * @param {string} href
 * @returns {boolean}
 */
export function isNicoVideoWatchUrl(href) {
  return nicoVideoIdFromUrl(href) !== '';
}

/**
 * ページがすでに呼んだコメント取得の URL か（こちらから新しく呼ぶ判定ではない）。
 * @param {string} url
 * @returns {boolean}
 */
export function isNicoVideoNvcommentUrl(url) {
  const s = String(url || '');
  return /nvcomment\.nicovideo\.jp\/v1\/threads/i.test(s);
}

/**
 * ニコニコの数値ユーザー ID か（配信コメントとの照合に使える）。
 * @param {string} id
 * @returns {boolean}
 */
export function isNicoNumericUserId(id) {
  return /^\d{1,16}$/.test(String(id || '').trim());
}

/**
 * JSON-LD の WatchAction だけを再生数とする（WantAction はマイリストなど）。
 * @param {any} ld
 * @returns {number | null}
 */
export function viewCountFromNicoJsonLd(ld) {
  const list = Array.isArray(ld)
    ? ld
    : ld && typeof ld === 'object'
      ? [ld]
      : [];
  for (const item of list) {
    const stats = Array.isArray(item?.interactionStatistic) ? item.interactionStatistic : [];
    for (const st of stats) {
      const typ = String(st?.interactionType || '');
      if (!typ.includes('WatchAction')) continue;
      const n = Number(st?.userInteractionCount);
      if (Number.isFinite(n) && n >= 0) return Math.floor(n);
    }
  }
  return null;
}

/**
 * @param {any} root
 * @returns {any | null}
 */
function findWatchV4Data(root) {
  if (!root || typeof root !== 'object') return null;
  const direct = root?.$watchV4?.data || root?.data?.response?.$watchV4?.data || root?.response?.$watchV4?.data;
  if (direct && typeof direct === 'object') return direct;
  if (root?.video?.count && typeof root.video.count === 'object') return root;
  const data = root?.data;
  if (data && typeof data === 'object') {
    if (data.$watchV4?.data) return data.$watchV4.data;
    if (data.response?.$watchV4?.data) return data.response.$watchV4.data;
    if (data.video?.count) return data;
  }
  return null;
}

/** ページが最初に持っていた video.count を残す属性(server-response の meta は水和後に消える)。 */
export const NICO_VIDEO_COUNT_ATTR = 'data-nlsb-nico-video-count';

/**
 * 既読の視聴データから、公式指標に使う count だけを抜き出す。新しい通信はしない。
 * @param {any} root
 * @returns {{ videoId: string, count: { view?: unknown, comment?: unknown, mylist?: unknown, like?: unknown } } | null}
 */
export function nicoWatchCountSnapshot(root) {
  const data = findWatchV4Data(root);
  const c = data?.video?.count;
  if (!c || typeof c !== 'object') return null;
  const nicoadPoint = data?.nicoad?.totalPoint ?? data?.video?.count?.nicoad;
  const followerCount = data?.owner?.followerCount;
  return {
    videoId: String(data?.video?.id || '').trim().toLowerCase(),
    count: {
      view: c.view,
      comment: c.comment,
      mylist: c.mylist,
      like: c.like,
      ...(nicoadPoint != null ? { nicoadPoint } : {}),
      ...(followerCount != null ? { followerCount } : {}),
    },
  };
}

/** @param {any} root @returns {string} */
export function packNicoWatchCountAttr(root) {
  const s = nicoWatchCountSnapshot(root);
  if (!s) return '';
  try {
    return JSON.stringify(s);
  } catch {
    return '';
  }
}

/** @param {unknown} raw */
export function unpackNicoWatchCountAttr(raw) {
  try {
    const o = JSON.parse(String(raw || ''));
    if (!o || typeof o !== 'object' || !o.count || typeof o.count !== 'object') return null;
    return { videoId: String(o.videoId || '').trim().toLowerCase(), count: o.count };
  } catch {
    return null;
  }
}

/**
 * 属性に残した count を、parseNicoVideoWatchMeta が読める視聴データの形にする。
 * @param {unknown} raw
 */
export function watchRootFromNicoCountAttr(raw) {
  const s = unpackNicoWatchCountAttr(raw);
  if (!s) return null;
  return { video: { id: s.videoId, count: s.count } };
}

/**
 * 視聴データの count.view だけを再生数とする。comment / mylist / like は公式指標へ回す。
 * @param {any} root
 * @returns {number | null}
 */
export function viewCountFromNicoWatchData(root) {
  const data = findWatchV4Data(root);
  const n = Number(data?.video?.count?.view);
  if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  return null;
}

/**
 * @param {any} root
 * @param {any} jsonLd
 * @returns {{
 *   videoId: string,
 *   title: string,
 *   viewCount: number | null,
 *   ownerId: string,
 *   ownerName: string,
 *   facts?: { commentTotal?: unknown, publishDate?: unknown, length?: unknown, likes?: unknown, bookmarks?: unknown, ads?: unknown, followers?: unknown },
 * }}
 */
export function parseNicoVideoWatchMeta(root, jsonLd) {
  const data = findWatchV4Data(root);
  const videoId = String(data?.video?.id || '').trim().toLowerCase();
  const title = String(data?.video?.title || data?.metadata?.jsonLd?.name || '').replace(/\s+/g, ' ').trim();
  const owner = data?.metadata?.jsonLd?.owner || data?.owner || {};
  const ownerId = isNicoNumericUserId(owner?.id) ? String(owner.id).trim() : '';
  const ownerName = String(owner?.name || '').replace(/\s+/g, ' ').trim();
  const fromLd = metaFromNicoJsonLd(jsonLd);
  const viewCount = viewCountFromNicoWatchData(root) ?? fromLd.viewCount;
  return {
    videoId: /^(?:sm|nm|so)\d+$/i.test(videoId) ? videoId : fromLd.videoId,
    title: title || fromLd.title,
    viewCount,
    ownerId: ownerId || fromLd.ownerId,
    ownerName: ownerName || fromLd.ownerName,
    // v0.1.2263: JSON-LD の VideoObject にある数(コメント総数・投稿日・長さ)。
    // v0.1.2284: 既読の video.count からいいね・マイリスト(と、JSON-LD に無いときのコメント数)を公式指標として足す。新しい通信はしない。
    ...(() => {
      const official = officialMetricsFromNicoWatchCount(data?.video?.count);
      /** @type {{ commentTotal?: unknown, publishDate?: unknown, length?: unknown, likes?: unknown, bookmarks?: unknown, ads?: unknown, followers?: unknown }} */
      const f = { ...nicoVideoFactsFromJsonLd(jsonLd) };
      const likes = officialMetricValue(official.likes);
      const bookmarks = officialMetricValue(official.bookmarks);
      const comments = officialMetricValue(official.comments);
      if (likes != null) f.likes = likes;
      if (bookmarks != null) f.bookmarks = bookmarks;
      if (f.commentTotal == null && comments != null) f.commentTotal = comments;
      const adPtRaw = Number(data?.nicoad?.totalPoint ?? data?.video?.count?.nicoadPoint);
      if (Number.isFinite(adPtRaw) && adPtRaw >= 0) f.ads = Math.floor(adPtRaw);
      const folRaw = Number(data?.owner?.followerCount ?? data?.video?.count?.followerCount);
      if (Number.isFinite(folRaw) && folRaw >= 0) f.followers = Math.floor(folRaw);
      return Object.keys(f).length ? { facts: f } : {};
    })(),
  };
}

/**
 * schema.org の VideoObject（視聴ページの JSON-LD）から、動画の題名・再生数・投稿者を取る。
 * 実ページの outerHTML に $watchV4 が無いとき（sm9 の公開キャプチャなど）の控え。
 * @param {any} ld
 * @returns {{ videoId: string, title: string, viewCount: number | null, ownerId: string, ownerName: string }}
 */
/**
 * @param {any} ld
 * @returns {{ commentTotal?: unknown, publishDate?: unknown, length?: unknown }}
 */
export function nicoVideoFactsFromJsonLd(ld) {
  const list = Array.isArray(ld) ? ld : ld && typeof ld === 'object' ? [ld] : [];
  const item = list.find((x) => x && x['@type'] === 'VideoObject') || null;
  if (!item) return {};
  return { commentTotal: item.commentCount, publishDate: item.uploadDate, length: item.duration };
}

/** @param {any} ld */
export function metaFromNicoJsonLd(ld) {
  const list = Array.isArray(ld) ? ld : ld && typeof ld === 'object' ? [ld] : [];
  const item = list.find((x) => x && (x['@type'] === 'VideoObject' || x['@id'] || x.url)) || null;
  if (!item) return { videoId: '', title: '', viewCount: viewCountFromNicoJsonLd(ld), ownerId: '', ownerName: '' };
  const videoId = nicoVideoIdFromUrl(String(item['@id'] || item.url || ''));
  const author = item.author && typeof item.author === 'object' ? item.author : (item.creator || {});
  const ownerUrl = String(author.url || author['@id'] || '');
  const om = ownerUrl.match(/\/user\/(\d+)/);
  const ownerId = om && isNicoNumericUserId(om[1]) ? om[1] : '';
  return {
    videoId,
    title: String(item.name || '').replace(/\s+/g, ' ').trim(),
    viewCount: viewCountFromNicoJsonLd(ld),
    ownerId,
    ownerName: String(author.name || '').replace(/\s+/g, ' ').trim(),
  };
}

/**
 * ページがすでに受け取った nvcomment JSON から、本文を持たない投稿者一覧を作る。
 * owner / easy スレは対象外。同じ人は1人にまとめる。
 * @param {any} json
 * @param {number} [cap]
 * @returns {{ userId: string, name: string, postedAtMs: number, commentCount: number }[]}
 */
export function nicoVideoCommentersFromNvcommentJson(json, cap = 5000) {
  const root = json && typeof json === 'object' ? json : {};
  const threads = Array.isArray(root?.data?.threads)
    ? root.data.threads
    : Array.isArray(root?.threads)
      ? root.threads
      : [];
  const limit = Number.isFinite(Number(cap)) && Number(cap) > 0 ? Math.floor(Number(cap)) : 5000;
  /** @type {Map<string, { userId: string, name: string, postedAtMs: number, commentCount: number }>} */
  const byId = new Map();
  for (const th of threads) {
    const fork = String(th?.fork || th?.forkLabel || '').toLowerCase();
    if (fork === 'owner' || fork === 'easy') continue;
    const comments = Array.isArray(th?.comments) ? th.comments : [];
    for (const c of comments) {
      const userId = String(c?.userId || '').trim();
      if (!userId) continue;
      const postedAtMs = Date.parse(String(c?.postedAt || '')) || Number(c?.postedAtMs) || 0;
      const prev = byId.get(userId);
      if (!prev) {
        byId.set(userId, { userId, name: '', postedAtMs: postedAtMs || 0, commentCount: 1 });
      } else {
        prev.commentCount += 1;
        if (postedAtMs > (prev.postedAtMs || 0)) prev.postedAtMs = postedAtMs;
      }
      if (byId.size >= limit && !prev) break;
    }
  }
  return [...byId.values()];
}

/**
 * 属性に載せる短い形（本文なし）。
 * @param {any} json
 * @returns {string}
 */
export function packNicoVideoCommentersAttr(json) {
  const people = nicoVideoCommentersFromNvcommentJson(json).map((p) => [p.userId, p.postedAtMs, p.commentCount]);
  if (!people.length) return '';
  try {
    return JSON.stringify({ v: 1, p: people });
  } catch {
    return '';
  }
}

/**
 * @param {string} raw
 * @returns {{ userId: string, name: string, postedAtMs: number, commentCount: number }[]}
 */
export function unpackNicoVideoCommentersAttr(raw) {
  const s = String(raw || '').trim();
  if (!s) return [];
  try {
    const j = JSON.parse(s);
    const rows = Array.isArray(j?.p) ? j.p : [];
    return rows
      .map((/** @type {any} */ row) => {
        const userId = String(Array.isArray(row) ? row[0] : row?.userId || '').trim();
        const postedAtMs = Number(Array.isArray(row) ? row[1] : row?.postedAtMs) || 0;
        const commentCount = Number(Array.isArray(row) ? row[2] : row?.commentCount) || 1;
        return { userId, name: '', postedAtMs, commentCount };
      })
      .filter((/** @type {{ userId: string }} */ p) => p.userId);
  } catch {
    return [];
  }
}

/**
 * コメント欄の DOM に出ている /user/123 や data-user-id だけを読む（通信しない）。
 * @param {{ querySelectorAll?: Function } | null | undefined} root
 * @returns {{ userId: string, name: string, postedAtMs: number, commentCount: number }[]}
 */
export function nicoVideoCommentersFromDomRoot(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return [];
  /** @type {Map<string, { userId: string, name: string, postedAtMs: number, commentCount: number }>} */
  const byId = new Map();
  const add = (/** @type {unknown} */ id, /** @type {unknown} */ name) => {
    const userId = String(id || '').trim();
    if (!isNicoNumericUserId(userId)) return;
    const nick = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const prev = byId.get(userId);
    if (!prev) byId.set(userId, { userId, name: nick, postedAtMs: 0, commentCount: 1 });
    else {
      prev.commentCount += 1;
      if (nick && nick.length > prev.name.length) prev.name = nick;
    }
  };
  try {
    const links = root.querySelectorAll('a[href*="/user/"]');
    const list = links && typeof links.length === 'number' ? links : [];
    for (let i = 0; i < list.length; i += 1) {
      const el = list[i];
      const href = String(el?.getAttribute?.('href') || el?.href || '');
      const m = href.match(/\/user\/(\d+)(?:\/|$|\?)/);
      if (!m) continue;
      add(m[1], el?.textContent);
    }
  } catch {
    /* セレクタが無い根でも落とさない */
  }
  try {
    const nodes = root.querySelectorAll('[data-user-id], [data-user_id], [data-userid]');
    const list = nodes && typeof nodes.length === 'number' ? nodes : [];
    for (let i = 0; i < list.length; i += 1) {
      const el = list[i];
      const id = el?.getAttribute?.('data-user-id') || el?.getAttribute?.('data-user_id') || el?.getAttribute?.('data-userid') || el?.dataset?.userId;
      add(id, el?.textContent);
    }
  } catch {
    /* 同上 */
  }
  return [...byId.values()];
}

/**
 * @param {...ReadonlyArray<{ userId?: string, name?: string, postedAtMs?: number, commentCount?: number }>} groups
 * @returns {{ userId: string, name: string, postedAtMs: number, commentCount: number }[]}
 */
export function mergeNicoVideoCommenters(...groups) {
  /** @type {Map<string, { userId: string, name: string, postedAtMs: number, commentCount: number }>} */
  const byId = new Map();
  for (const list of groups) {
    if (!Array.isArray(list)) continue;
    for (const p of list) {
      const userId = String(p?.userId || '').trim();
      if (!userId) continue;
      const prev = byId.get(userId);
      const name = String(p?.name || '').replace(/\s+/g, ' ').trim();
      const postedAtMs = Number(p?.postedAtMs) || 0;
      const commentCount = Number(p?.commentCount) || 1;
      if (!prev) {
        byId.set(userId, { userId, name, postedAtMs, commentCount });
      } else {
        prev.commentCount = Math.max(prev.commentCount, commentCount);
        if (postedAtMs > prev.postedAtMs) prev.postedAtMs = postedAtMs;
        if (name && name.length > prev.name.length) prev.name = name;
      }
    }
  }
  return [...byId.values()];
}

/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】Instagram の投稿(画像・動画・リール)の番号と、ページが受け取った応答からコメント・投稿の情報を取り出すこと
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】Instagram の応答の形を知っているのはこのファイルだけ
 *
 * 形は 2026-12-24 の本物のページから(値は写していない)。コメントの届き方は2つ:
 *   - 投稿のページと、プロフィールから開いた投稿: GET /api/v1/media/<番号>/comments/ と .../comments/<親>/child_comments/
 *   - リールの画面: POST /api/graphql の data.comments_media.comments_connection(投稿の番号は要求の variables.media_id)
 * どちらも1件は { pk, text, created_at(秒), user{ username, profile_pic_url … } }。フォロワー数は入っていない。
 */

const SHORTCODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** 非公開アカウントの投稿は、番号のあとに 28 文字の鍵が付く */
const PRIVATE_KEY_LENGTH = 28;
const WALK_DEPTH = 12;

/**
 * @typedef {{ commentId: string, parentId: string, username: string, name: string, avatarUrl: string, text: string,
 *   postedAtMs: number, likeCount: number | null, replyCount: number | null, verified: boolean }} IgComment
 * @typedef {{ mediaId: string, rows: IgComment[], hasMore: boolean | null, total: number | null, signedOut?: boolean }} IgCommentPage
 * @typedef {{ code: string, mediaId: string, caption: string, postedAtMs: number, views: number | null, likes: number | null, shares: number | null, reposts: number | null, fbComments: number | null,
 *   comments: number | null, username: string, name: string, avatarUrl: string, commentsOff?: true }} IgPost
 */

/** @param {unknown} v @returns {any} */
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
/** @param {unknown} v @returns {number | null} */
const count = (v) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);
/** @param {unknown} v 秒 @returns {number} */
const msOf = (v) => (Number(v) > 1e9 && Number(v) < 1e11 ? Math.floor(Number(v) * 1000) : 0);

/** @param {unknown} v */
export function isIgUsername(v) {
  return /^[A-Za-z0-9._]{1,30}$/.test(String(v ?? '')) && !/^\.+$/.test(String(v));
}

/** その人のページ @param {unknown} username */
export function igProfileUrl(username) {
  const s = String(username ?? '').trim().replace(/^@/, '').toLowerCase();
  return isIgUsername(s) ? `https://www.instagram.com/${s}/` : '';
}

/** 顔の画像の住所(Instagram の配信元だけ) @param {unknown} url */
export function safeIgImageUrl(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'https:' && /\.(?:cdninstagram\.com|fbcdn\.net)$/i.test(u.hostname) ? u.href : '';
  } catch {
    return '';
  }
}

/** @param {unknown} v */
export function isIgShortcode(v) {
  return /^[A-Za-z0-9_-]{5,60}$/.test(String(v ?? ''));
}

/** 投稿の URL の文字(shortcode)→ 応答の中の番号 @param {unknown} code */
export function igMediaIdFromShortcode(code) {
  if (!isIgShortcode(code)) return '';
  let s = String(code);
  if (s.length > PRIVATE_KEY_LENGTH) s = s.slice(0, -PRIVATE_KEY_LENGTH);
  let n = 0n;
  for (const c of s) n = n * 64n + BigInt(SHORTCODE_CHARS.indexOf(c));
  return String(n);
}

/** ページの URL → 投稿の shortcode。投稿・リールのページでなければ '' @param {unknown} raw */
export function igShortcodeFromUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (!/^(?:www\.)?instagram\.com$/i.test(u.hostname)) return '';
    const m = /^(?:\/[A-Za-z0-9._]{1,30})?\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,60})\/?$/.exec(u.pathname);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

/** リールを縦に送る画面か(コメントはボタンを押すまで読まれない) @param {unknown} raw */
export function isIgReelsUrl(raw) {
  return /^https:\/\/(?:www\.)?instagram\.com\/reels\//i.test(String(raw || '')) && !!igShortcodeFromUrl(raw);
}

/** コメントの口の URL か。投稿の番号と、返信なら親コメントの番号 @param {unknown} raw */
export function igCommentsApiOf(raw) {
  try {
    const u = new URL(String(raw || ''), 'https://www.instagram.com');
    const m = /^\/api\/v1\/media\/(\d{5,30})\/comments\/(?:(\d{5,30})\/child_comments\/)?$/.exec(u.pathname);
    return m && /(?:^|\.)instagram\.com$/i.test(u.hostname) ? { mediaId: m[1], parentId: m[2] || '' } : null;
  } catch {
    return null;
  }
}

/** @param {unknown} raw */
export function isIgGraphqlUrl(raw) {
  try {
    const u = new URL(String(raw || ''), 'https://www.instagram.com');
    return /(?:^|\.)instagram\.com$/i.test(u.hostname) && /^\/(?:api\/)?graphql(?:\/query)?\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

/** 人の情報の口(名前に触れたときの案内・プロフィール) @param {unknown} raw */
export function isIgUsersApiUrl(raw) {
  try {
    const u = new URL(String(raw || ''), 'https://www.instagram.com');
    return /(?:^|\.)instagram\.com$/i.test(u.hostname) && u.pathname.startsWith('/api/v1/users/');
  } catch {
    return false;
  }
}

/** graphql の要求の本文から、どの投稿のコメントか。分からなければ '' @param {unknown} body */
export function igMediaIdFromGraphqlBody(body) {
  try {
    const params = typeof body === 'string' ? new URLSearchParams(body) : /** @type {any} */ (body);
    const vars = JSON.parse(String(params?.get?.('variables') || 'null'));
    const id = String(vars?.media_id || '').split('_')[0];
    return /^\d{5,30}$/.test(id) ? id : '';
  } catch {
    return '';
  }
}

/**
 * コメント1件。形が違えば null。
 * @param {any} c @param {string} parentId @returns {IgComment | null}
 */
function commentOf(c, parentId) {
  const user = obj(c?.user);
  const commentId = String(c?.pk || c?.id || '');
  // GIF だけのコメントは本文が空で届く(2026-12-25 本物のページ)。一覧から人が消えないように印を出す
  // 写真のコメントも本文が空で届き、ページは「アプリで写真を利用できます」と出す(2026-12-29 本物のページ)。捨てると、付いた返信も入らない
  const gif = obj(c?.giphy_media_info) ? '[GIF]' : '';
  const body = String(c?.text ?? '').trim();
  const text = [body, gif].filter(Boolean).join(' ') || (c?.text === '' && 'child_comment_count' in c ? '[写真]' : '');
  if (!user || !text || !msOf(c.created_at) || !/^\d{5,30}$/.test(commentId) || !isIgUsername(user.username)) return null;
  return {
    commentId,
    parentId: String(c.parent_comment_id || parentId || ''),
    username: String(user.username),
    name: String(user.full_name || '').trim(),
    avatarUrl: safeIgImageUrl(user.profile_pic_url),
    text: text.slice(0, 2300),
    postedAtMs: msOf(c.created_at),
    likeCount: count(c.comment_like_count),
    replyCount: count(c.child_comment_count),
    verified: user.is_verified === true,
  };
}

/**
 * 応答の中のコメントを全部(親と、いっしょに届いた返信)。
 * @param {unknown} json @param {string} [parentId] 返信の口なら親コメントの番号
 * @returns {IgComment[]}
 */
export function igCommentsIn(json, parentId = '') {
  /** @type {IgComment[]} */
  const out = [];
  const seen = new Set();
  /** @param {any} node @param {string} parent @param {number} depth */
  const walk = (node, parent, depth) => {
    if (!node || typeof node !== 'object' || depth > WALK_DEPTH) return;
    if (Array.isArray(node)) {
      for (const x of node) walk(x, parent, depth + 1);
      return;
    }
    const row = commentOf(node, parent);
    if (row && !seen.has(row.commentId)) {
      seen.add(row.commentId);
      out.push(row);
    }
    // 投稿の説明文(caption)もコメントと同じ形なので入らない
    for (const [k, v] of Object.entries(node)) if (k !== 'caption' && k !== 'user') walk(v, row ? row.commentId : parent, depth + 1);
  };
  walk(json, parentId, 0);
  return out;
}

/**
 * /api/v1/media/…/comments/ の応答。
 * @param {any} json @param {{ mediaId: string, parentId: string }} api
 * @returns {IgCommentPage | null}
 */
export function igCommentPageFromApi(json, api) {
  if (!obj(json) || !Array.isArray(api.parentId ? json.child_comments : json.comments)) return null;
  return {
    mediaId: api.mediaId,
    rows: igCommentsIn(api.parentId ? json.child_comments : json.comments, api.parentId),
    // 続きがあるのに has_more_comments は false で届く(2026-12-24 本物のページ)。両方を見る
    hasMore: api.parentId ? null : json.has_more_comments === true || json.has_more_headload_comments === true,
    total: api.parentId ? null : count(json.comment_count),
  };
}

/** 一覧を持つ物体の、投稿の番号。"POLARIS_<番号>"・"<番号>_<持ち主>"・短い符号のどれか @param {any} media */
function mediaIdOf(media) {
  for (const v of [media?.pk, media?.id]) {
    const m = /^(?:POLARIS_)?(\d{5,30})(?:_\d+)?$/.exec(String(v || ''));
    if (m) return m[1];
  }
  return isIgShortcode(media?.code) ? igMediaIdFromShortcode(media.code) : '';
}

/**
 * graphql の応答。コメントが無ければ null。
 * @param {any} json @param {string} mediaId 要求の本文から分かった投稿の番号(返信の応答では '' のことがある)
 * @returns {IgCommentPage | null}
 */
export function igCommentPageFromGraphql(json, mediaId) {
  const media = json?.data?.comments_media;
  const conn = obj(media?.comments_connection);
  // 応答の側にも番号がある(comments_media.id = "POLARIS_<番号>"。2026-12-24 本物のページ)
  mediaId ||= mediaIdOf(media);
  if (conn) {
    const rows = igCommentsIn(conn);
    // 返信だけの一覧の「続き」は、投稿の続きではない
    const parents = !!mediaId && (!rows.length || rows.some((r) => !r.parentId));
    return { mediaId, rows, hasMore: parents ? conn.page_info?.has_next_page === true : null, total: null };
  }
  // 一覧でない応答には、ほかの投稿の見出しのコメントも入る。返信だけを番号なしで渡し、親を知っている投稿に足す
  const replies = igCommentsIn(json?.data).filter((r) => r.parentId);
  return replies.length ? { mediaId: '', rows: replies, hasMore: null, total: null } : null;
}

/**
 * ページに埋め込まれた JSON の中の、最初のコメントの一覧。投稿を直接開くと、最初の分は通信で届かずここにある。
 * 置き場所はログイン中が comments_media、ログインしていないときが xig_polaris_media(2026-12-24 本物のページ)なので、一覧の名前で探す。
 * @param {unknown} json @returns {IgCommentPage[]}
 */
export function igCommentPagesIn(json) {
  /** @type {IgCommentPage[]} */
  const out = [];
  /** @param {any} node @param {number} depth @param {boolean} [signedOut] */
  const walk = (node, depth, signedOut = false) => {
    if (!node || typeof node !== 'object' || depth > 24) return;
    if (obj(node.comments_connection)) {
      const page = igCommentPageFromGraphql({ data: { comments_media: node } }, '');
      if (page?.mediaId) out.push({ ...page, signedOut });
      return;
    }
    for (const [k, v] of Object.entries(node)) walk(v, depth + 1, k === 'xig_polaris_media');
  };
  walk(json, 0);
  return out;
}

/** @param {any} m @returns {IgPost | null} */
function postOf(m) {
  const user = [m?.user, m?.owner].map(obj).find((u) => isIgUsername(u?.username));
  const mediaId = String(m?.pk || m?.id || '').split('_')[0];
  if (!user || !isIgShortcode(m.code) || igMediaIdFromShortcode(m.code) !== mediaId) return null;
  // いいねの数を隠している投稿は、応答に小さい別の数が入る。再生数は隠れず、プロフィールの一覧にも出ている(2026-12-29 本物のページで7件一致)
  const likesHidden = m.like_and_view_counts_disabled === true;
  return {
    code: String(m.code),
    mediaId,
    caption: String(obj(m.caption)?.text || '').slice(0, 2300),
    postedAtMs: msOf(m.taken_at),
    views: count(m.play_count) ?? count(m.view_count),
    likes: likesHidden ? null : count(m.like_count),
    comments: count(m.comment_count),
    shares: m.share_count_disabled === true ? null : count(m.reshare_count),
    reposts: count(m.media_repost_count),
    fbComments: count(m.fb_comment_count),
    ...(m.comments_disabled === true ? { commentsOff: true } : {}),
    username: String(user.username),
    name: String(user.full_name || '').trim(),
    avatarUrl: safeIgImageUrl(user.profile_pic_url),
  };
}

/**
 * 応答や、ページに埋め込まれた JSON の中の投稿を全部。
 * @param {unknown} json @returns {IgPost[]}
 */
export function igPostsIn(json) {
  /** @type {Map<string, IgPost>} */
  const out = new Map();
  /** @param {any} node @param {number} depth */
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 24) return;
    const post = Array.isArray(node) ? null : postOf(node);
    if (post) {
      out.set(post.code, mergeIgPost(out.get(post.code), post));
      return;
    }
    for (const v of Array.isArray(node) ? node : Object.values(node)) walk(v, depth + 1);
  };
  walk(json, 0);
  return [...out.values()];
}

/** 同じ投稿の情報が2回届いたとき。あとの応答に無い項目は前のものを残す @param {IgPost | undefined} prev @param {IgPost} next @returns {IgPost} */
export function mergeIgPost(prev, next) {
  if (!prev) return next;
  return /** @type {IgPost} */ ({ ...prev, ...Object.fromEntries(Object.entries(next).filter(([, v]) => v !== null && v !== '' && v !== 0)) });
}

/**
 * 応答や、ページに埋め込まれた JSON の中の、人とフォロワー数。コメントの応答には無く、名前に触れたときの案内とプロフィールにある。
 * @param {unknown} json @returns {{ username: string, count: number }[]}
 */
export function igFollowersIn(json) {
  /** @type {Map<string, number>} */
  const out = new Map();
  /** @param {any} node @param {number} depth */
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 24) return;
    if (!Array.isArray(node) && isIgUsername(node.username)) {
      const n = count(node.follower_count) ?? count(obj(node.edge_followed_by)?.count);
      if (n !== null) out.set(node.username.toLowerCase(), n);
    }
    for (const v of Array.isArray(node) ? node : Object.values(node)) walk(v, depth + 1);
  };
  walk(json, 0);
  return [...out].map(([username, n]) => ({ username, count: n }));
}

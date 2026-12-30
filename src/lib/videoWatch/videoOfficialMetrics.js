/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画の公式指標(再生・コメント・いいね/高評価・ハイプ・ブックマーク等)の共通形と読み取り
 * 【この箱に入らないもの】fetch / storage / chrome.* / 新しい Observer / タイマー / 外部通信
 * 【書けるstorageキー】なし
 * 【正本宣言】動画の公式指標の共通スキーマと「無い / 未読 / 0件」の分け方はこのファイル。
 *   UI はキーを見て出す(サービス名での分岐を残さない)。videoFacts.js の延長。
 *
 * 値の約束:
 *   missingConcept … そのサービス・そのページ種別に、その項目自体が無い
 *   value === null かつ state === 'unread' … 項目はあるが、まだ読めていない
 *   value === 0 かつ state === 'ok' … 0件(読めた)
 *   value >= 0 かつ state === 'ok' … 読めた公式の数
 */

import { videoMetricCount } from './videoFacts.js';
import { extractHypePointsFromText, OFFICIAL_METRIC_KEYS as FLAT_OFFICIAL_METRIC_KEYS } from './videoOfficialMetricsExtras.js';

/** @typedef {'ok' | 'unread' | 'missingConcept'} OfficialMetricState */
/**
 * @typedef {{
 *   value: number | null,
 *   state: OfficialMetricState,
 * }} OfficialMetric
 */
/**
 * @typedef {{
 *   views: OfficialMetric,
 *   comments: OfficialMetric,
 *   likes: OfficialMetric,
 *   hype: OfficialMetric,
 *   bookmarks: OfficialMetric,
 *   gifts: OfficialMetric,
 *   ads: OfficialMetric,
 *   extras: Record<string, unknown>,
 * }} OfficialMetrics
 */

// v0.1.2287: 平坦スキーマ(videoOfficialMetricsExtras.js)の8個から作る。shares は {value,state} の項目ではなく extras に入れる。
//   二重定義で片方だけ増えないように、ここで書き直さない。
export const OFFICIAL_METRIC_KEYS = Object.freeze(
  /** @type {ReadonlyArray<'views' | 'comments' | 'likes' | 'hype' | 'bookmarks' | 'gifts' | 'ads'>} */ (
    FLAT_OFFICIAL_METRIC_KEYS.filter((k) => k !== 'shares')
  ),
);

/** extras に入る、ページの公式の数(読めたときだけ出す。項目のあるサービスは下の VIDEO_OFFICIAL_EXTRA_CONCEPTS)。 */
export const OFFICIAL_METRIC_EXTRA_KEYS = Object.freeze(
  /** @type {const} */ (['shares', 'reposts', 'supporters', 'items', 'teaBombs', 'mp', 'followers']),
);

/**
 * v0.1.2288: extras のうち、そのサービスの動画・録画のページに項目としてあるもの(読めなくても「未取得」で出す)。
 *   ここに無い extras は、読めたときだけ出す。お茶爆はアイテムの内訳(tcItemTally.js)。
 * @type {Readonly<Record<string, Readonly<Record<string, boolean>>>>}
 */
export const VIDEO_OFFICIAL_EXTRA_CONCEPTS = Object.freeze({
  twitcasting: Object.freeze({ items: true, teaBombs: true }),
});

/** UI の共通ラベル(サービス名では分けない) */
export const OFFICIAL_METRIC_LABELS = Object.freeze({
  views: '再生',
  comments: 'コメント',
  likes: '高評価',
  hype: 'ハイプポイント',
  bookmarks: 'マイリスト',
  gifts: 'ギフト',
  ads: '広告',
  // extras(OFFICIAL_METRIC_EXTRA_KEYS)。横の欄の1行(videoFactsLineHtml)と同じ呼び方
  shares: 'シェア',
  reposts: '再投稿',
  supporters: 'サポーター',
  items: 'アイテム',
  teaBombs: 'お茶爆',
  mp: 'MP',
  followers: 'フォロワー',
});

/** そのサービスのページに書いてある呼び方 @type {Readonly<Record<string, string>>} */
const LIKES_LABELS = Object.freeze({ instagram: 'いいね', tiktok: 'いいね', mixch: 'いいね', niconico: 'いいね', whowatch: 'ナイス' });
/** @param {unknown} platform */
export const likesLabelFor = (platform) => LIKES_LABELS[String(platform)] || OFFICIAL_METRIC_LABELS.likes;

export const OFFICIAL_METRIC_UNITS = Object.freeze({
  views: '回',
  comments: '件',
  likes: '',
  hype: '',
  bookmarks: '',
  gifts: '',
  ads: '',
  shares: '回',
  reposts: '回',
  supporters: '',
  items: '',
  teaBombs: '',
  mp: '',
  followers: '人',
});

/**
 * 通常動画ページで、そのサービスが公式に持つ項目。false は missingConcept。
 * 動画レベルの公式数字だけ(コメント1件へのいいねや、ライブのハイプトレインは含めない)。
 * @type {Readonly<Record<string, Readonly<Record<string, boolean>>>>}
 */
export const VIDEO_OFFICIAL_CONCEPTS = Object.freeze({
  youtube: Object.freeze({ views: true, comments: true, likes: true, hype: true, bookmarks: false, gifts: false, ads: false }),
  niconico: Object.freeze({ views: true, comments: true, likes: true, hype: false, bookmarks: true, gifts: false, ads: true }),
  twitch: Object.freeze({ views: true, comments: true, likes: false, hype: false, bookmarks: false, gifts: false, ads: false }),
  kick: Object.freeze({ views: true, comments: true, likes: false, hype: false, bookmarks: false, gifts: false, ads: false }),
  twitcasting: Object.freeze({ views: true, comments: true, likes: false, hype: false, bookmarks: false, gifts: true, ads: false }),
  tiktok: Object.freeze({ views: true, comments: true, likes: true, hype: false, bookmarks: true, gifts: false, ads: false }),
  instagram: Object.freeze({ views: true, comments: true, likes: true, hype: false, bookmarks: false, gifts: false, ads: false }),
  abema: Object.freeze({ views: true, comments: true, likes: false, hype: false, bookmarks: false, gifts: false, ads: false }),
  // SHOWROOM タイムシフトにはコメント・ギフトが出ない(公式案内)。再生は項目として受け皿だけ。
  showroom: Object.freeze({ views: true, comments: false, likes: false, hype: false, bookmarks: false, gifts: false, ads: false }),
  mixch: Object.freeze({ views: true, comments: true, likes: true, hype: false, bookmarks: false, gifts: true, ads: false }),
  whowatch: Object.freeze({ views: true, comments: true, likes: false, hype: false, bookmarks: false, gifts: true, ads: false }),
});

/**
 * @param {unknown} value
 * @param {{ hasConcept?: boolean }} [opts]
 * @returns {OfficialMetric}
 */
export function officialMetric(value, opts) {
  if (opts && opts.hasConcept === false) return { value: null, state: 'missingConcept' };
  const n = videoMetricCount(value);
  if (n == null) return { value: null, state: 'unread' };
  return { value: n, state: 'ok' };
}

/**
 * @param {{
 *   platform?: string,
 *   contentKind?: string,
 *   values?: Partial<Record<typeof OFFICIAL_METRIC_KEYS[number], unknown>> & { extras?: Record<string, unknown> },
 * }} input
 * @returns {OfficialMetrics}
 */
export function buildOfficialMetrics(input) {
  const src = input && typeof input === 'object' ? input : {};
  const platform = String(src.platform || '').trim();
  const kind = String(src.contentKind || '').trim();
  const concepts = kind === 'video' ? (VIDEO_OFFICIAL_CONCEPTS[platform] || null) : null;
  const values = src.values && typeof src.values === 'object' ? src.values : {};
  /** @type {any} */
  const out = { extras: values.extras && typeof values.extras === 'object' ? { ...values.extras } : {} };
  for (const key of OFFICIAL_METRIC_KEYS) {
    const hasConcept = concepts ? concepts[key] === true : kind === 'video';
    out[key] = officialMetric(values[key], { hasConcept });
  }
  return out;
}

/**
 * ニコ動の既読 watch データ(video.count)から公式指標を作る。新しい通信はしない。
 *   like は高評価、mylist はブックマーク(マイリスト)。再生は count.view。
 * @param {any} count  { view?, comment?, mylist?, like? }
 * @returns {OfficialMetrics}
 */
export function officialMetricsFromNicoWatchCount(count) {
  const c = count && typeof count === 'object' ? count : {};
  return buildOfficialMetrics({
    platform: 'niconico',
    contentKind: 'video',
    values: {
      views: c.view,
      comments: c.comment,
      likes: c.like,
      bookmarks: c.mylist,
    },
  });
}


/** @param {any} f @returns {Record<string, unknown>} */
function extrasFromFacts(f) {
  const src = f && typeof f === 'object' ? f : {};
  /** @type {Record<string, unknown>} */
  const extras = src.extras && typeof src.extras === 'object' ? { ...src.extras } : {};
  const shares = videoMetricCount(src.shares ?? src.shareCount ?? extras.shares);
  if (shares != null) extras.shares = shares;
  const reposts = videoMetricCount(src.reposts ?? src.repostCount ?? extras.reposts);
  if (reposts != null) extras.reposts = reposts;
  const items = videoMetricCount(src.itemCount ?? src.items ?? extras.items);
  if (items != null) extras.items = items;
  const teaBombs = videoMetricCount(src.teaBombs ?? extras.teaBombs ?? extras.ochabaku);
  if (teaBombs != null) extras.teaBombs = teaBombs;
  const supporters = videoMetricCount(src.supporters ?? extras.supporters);
  if (supporters != null) extras.supporters = supporters;
  const mp = videoMetricCount(src.mp ?? src.moviePoint ?? extras.mp);
  if (mp != null) extras.mp = mp;
  const followers = videoMetricCount(src.followers ?? src.followerCount ?? extras.followers);
  if (followers != null) extras.followers = followers;
  return extras;
}

/** @param {any} v */
function isOfficialMetrics(v) {
  return !!(v && typeof v === 'object' && v.views && typeof v.views === 'object' && typeof v.views.state === 'string');
}

/**
 * 会場の facts / カードの facts から共通形を読む(既にある officialMetrics を優先)。
 * @param {any} facts
 * @param {{ platform?: string, contentKind?: string }} [hint]
 * @returns {OfficialMetrics}
 */
export function officialMetricsFromFacts(facts, hint) {
  const f = facts && typeof facts === 'object' ? facts : {};
  if (isOfficialMetrics(f.officialMetrics)) return /** @type {OfficialMetrics} */ (f.officialMetrics);
  return buildOfficialMetrics({
    platform: hint?.platform || f.platform,
    contentKind: hint?.contentKind || f.contentKind || 'video',
    values: {
      views: f.viewCount ?? f.views,
      comments: f.commentCount ?? f.commentTotal ?? f.slotCommentCount,
      likes: f.likeCount ?? f.likes ?? f.slotLikeCount,
      hype: f.hypeCount ?? f.hype ?? f.slotHypeCount,
      bookmarks: f.bookmarkCount ?? f.mylist ?? f.bookmarks,
      gifts: f.giftCount ?? f.gifts,
      ads: f.adCount ?? f.ads,
      extras: extrasFromFacts(f),
    },
  });
}

/**
 * 「12,345 ハイプポイント」「1,234 hype points」から整数を取る。分からなければ null。
 * 万・K 単位と「ハイプポイント: 300」も読む。順位だけの「ハイプランク第1位」は拾わない。
 * @param {unknown} text
 * @returns {number | null}
 */
export function parseHypePointsText(text) {
  return extractHypePointsFromText(text);
}

/**
 * 概要欄・再生数の横など、既に描かれている DOM だけからハイプポイントを読む。新しい通信はしない。
 * @param {any} doc
 * @returns {number | null}
 */
export function hypePointsFromDom(doc) {
  if (!doc) return null;
  const tryText = (/** @type {unknown} */ t) => parseHypePointsText(t);
  const scoped = typeof doc.querySelectorAll === 'function'
    ? doc.querySelectorAll([
      '#above-the-fold',
      '#top-row',
      '#info',
      '#description',
      '#description-inner',
      'ytd-watch-metadata',
      'ytd-video-primary-info-renderer',
      'ytd-text-inline-expander',
      'yt-formatted-string',
    ].join(','))
    : [];
  for (const el of scoped) {
    const n = tryText(el && (el.getAttribute?.('aria-label') || el.textContent));
    if (n != null) return n;
  }
  const body = doc.body && (doc.body.innerText || doc.body.textContent);
  if (body) {
    const n = tryText(String(body).slice(0, 12000));
    if (n != null) return n;
  }
  return null;
}

const HYPE_KEY_RE = /hypepoints?(?:count)?$/i;
const HYPE_KEY_SKIP_RE = /heatmap|heatmarker|hypetrain|hype_train|hype-train/i;

/**
 * 既読の ytInitialData / player 応答を歩く。新しい通信はしない。
 *   キー名に hypePoint を含む数、または「N ハイプポイント」の文言。
 * @param {any} root
 * @returns {number | null}
 */
export function hypePointsFromYtPayload(root) {
  if (!root || typeof root !== 'object') return null;
  const budget = { n: 0, max: 20000 };
  /** @type {number | null} */
  let fromText = null;
  /** @param {any} node @param {number} depth @returns {number | null} */
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 28 || budget.n > budget.max) return null;
    budget.n += 1;
    if (!Array.isArray(node)) {
      for (const [k, v] of Object.entries(node)) {
        if (HYPE_KEY_SKIP_RE.test(k)) continue;
        if (HYPE_KEY_RE.test(k) || /(?:^|[^a-z])hypePoint/i.test(k)) {
          const n = videoMetricCount(v && typeof v === 'object' ? (v.simpleText ?? v.value ?? v.count ?? v) : v);
          if (n != null) return n;
          if (typeof v === 'string') {
            const t = parseHypePointsText(v) ?? videoMetricCount(v.replace(/[^\d]/g, ''));
            if (t != null) return t;
          }
        }
        if (fromText == null && typeof v === 'string' && /ハイプポイント|hype\s*points?/i.test(v)) {
          fromText = parseHypePointsText(v);
        }
        if (v && typeof v === 'object') {
          const hit = walk(v, depth + 1);
          if (hit != null) return hit;
        }
      }
      return null;
    }
    for (const v of node) {
      if (!v || typeof v !== 'object') {
        if (fromText == null && typeof v === 'string') fromText = parseHypePointsText(v);
        continue;
      }
      const hit = walk(v, depth + 1);
      if (hit != null) return hit;
    }
    return null;
  };
  const hit = walk(root, 0);
  return hit != null ? hit : fromText;
}

/**
 * 画面の DOM と、既にページにある ytInitialData / player の両方から読む(新しい通信はしない)。
 * @param {any} doc
 * @param {any} [ytData]
 * @param {any} [player]
 * @returns {number | null}
 */
export function readYouTubeHypePoints(doc, ytData, player) {
  return hypePointsFromDom(doc) ?? hypePointsFromYtPayload(ytData) ?? hypePointsFromYtPayload(player);
}

const HYPE_RANK_RE = /ハイプ\s*ランク\s*第\s*(\d+)\s*位|hype\s*rank\s*#?\s*(\d+)/i;

/**
 * 「ハイプ ランク 第 1 位」「Hype rank #3」から順位(1 以上の整数)を取る。ポイントの数は拾わない。
 * @param {unknown} text
 * @returns {number | null}
 */
export function parseHypeRankText(text) {
  const m = typeof text === 'string' ? HYPE_RANK_RE.exec(text) : null;
  if (!m) return null;
  const n = Number(m[1] || m[2]);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

/**
 * v0.1.2375: YouTube の公式ハイプ ランク。ytInitialData のタイトル上の帯(superTitleLink)を先に見て、
 *   無ければタイトル上の帯の DOM 2 か所だけを見る。body 全体の文字は読まない(別の動画の帯を拾わないため)。
 * @param {any} doc
 * @param {any} [ytData]
 * @returns {number | null}
 */
export function readYouTubeHypeRank(doc, ytData) {
  const runs = ytData?.contents?.twoColumnWatchNextResults?.results?.results?.contents?.[0]
    ?.videoPrimaryInfoRenderer?.superTitleLink?.runs;
  const fromData = parseHypeRankText(Array.isArray(runs) ? runs[0]?.text : null);
  if (fromData != null) return fromData;
  if (!doc || typeof doc.querySelector !== 'function') return null;
  for (const sel of [
    'ytd-video-primary-info-renderer yt-formatted-string.super-title > a',
    'ytd-watch-metadata ytd-watch-info-text #info-container yt-formatted-string#info a',
  ]) {
    const n = parseHypeRankText(doc.querySelector(sel)?.textContent);
    if (n != null) return n;
  }
  return null;
}

/**
 * ページの世界が書いた data-nl-yt-hype-rank を読む。書いた動画の id が今の動画と違えば null(前の動画の順位を使わない)。
 * @param {any} root document.documentElement
 * @param {string} videoId
 * @returns {number | null}
 */
export function hypeRankFromRootAttr(root, videoId) {
  if (!root || typeof root.getAttribute !== 'function' || !videoId) return null;
  if (String(root.getAttribute('data-nl-yt-hype-rank-video-id') || '') !== videoId) return null;
  const raw = String(root.getAttribute('data-nl-yt-hype-rank') || '');
  const n = /^\d+$/.test(raw) ? Number(raw) : 0;
  return n >= 1 ? n : null;
}

/**
 * v0.1.2375: YouTube の公式ハイプ ランクのチップ(会場の帯・横の欄の上の数字・YouTube 横の欄で同じ形)。順位が無ければ null。
 * @param {unknown} rank
 * @returns {{ key: 'hypeRank', label: string, text: string, unit: string, title: string } | null}
 */
export function youtubeHypeRankChip(rank) {
  const n = typeof rank === 'number' ? rank : (typeof rank === 'string' && /^\d+$/.test(rank) ? Number(rank) : NaN);
  if (!Number.isInteger(n) || n < 1) return null;
  return { key: 'hypeRank', label: 'ハイプ', text: `第${n}位`, unit: '', title: 'ページに出ている公式のハイプ ランクです' };
}

/**
 * カードや会場の facts に載せる、出してよい公式の数(ok のときだけ)。
 * @param {OfficialMetric | null | undefined} m
 * @returns {number | null}
 */
export function officialMetricValue(m) {
  if (!m || m.state !== 'ok' || m.value == null) return null;
  const n = Number(m.value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

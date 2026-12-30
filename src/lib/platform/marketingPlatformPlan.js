/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * マーケHTMLの章を、サービスごとの能力表から「出す／言いかえる／出さない」に分ける。
 * ニコ生（platform 無し・niconico）は null。呼び出し側は null のとき今のHTMLをそのまま出す。
 */

import { NATIVE_CURRENCY_UNITS } from './nativeCurrencyUnits.js';
import { platformCapability, resolvePlatformId } from './platformMetrics.js';
import { isMixchMoviePageKey } from '../videoWatch/vodWatchUrl.js';

/** ニコ生にしか無い章。他のサービスでは計算の前に止める。 */
const HIDE_ON_OTHERS = Object.freeze([
  'mkt-ad-observed',
  'mkt-audience-gap',
  'mkt-ext-links',
  'mkt-commenter-follow',
  'mkt-commenter-follow-analytics',
  'mkt-supporter-power',
  'mkt-interest-arrival',
  'mkt-vpos',
]);

/** コメントが配信の時刻に並んでいるときだけ意味がある章。投稿動画・投稿のコメントは何日も何年もかけて付く。 */
const LIVE_TIME_CHAPTERS = Object.freeze([
  'mkt-viewer-retention', 'mkt-survival', 'mkt-quarter', 'mkt-narrative', 'mkt-timeline', 'mkt-velocity',
  'mkt-concurrent', 'mkt-silence', 'mkt-laughter', 'mkt-sentiment', 'mkt-fatigue', 'mkt-derived',
  'mkt-opening-five', 'mkt-waveform', 'mkt-echo', 'mkt-first-second', 'mkt-talent-peak', 'mkt-reach',
  'mkt-atmosphere-timeline', 'mkt-kpi-time',
]);

/** 投稿には無いもの(ギフト・来場・配信ごとの比較・配信者向けの資料)の章。 */
const NOT_ON_POST = Object.freeze([
  'mkt-support-arrival', 'mkt-speech-reaction', 'mkt-participation-lead', 'mkt-data-summary',
  'mkt-gift-moments', 'mkt-gift-deep', 'mkt-gift-ledger', 'mkt-supporters-gifts',
  'mkt-supporter-chikuran', 'mkt-cross-supporter-ranking', 'mkt-new-vs-repeat', 'mkt-departed', 'mkt-attendance',
  'mkt-keyboard', 'mkt-recent-cmp', 'mkt-growth-meter', 'mkt-weekday-heat', 'mkt-hour',
  'mkt-event-ranking', 'mkt-streamer-moments', 'mkt-support-flow', 'mkt-platform-dedicated', 'mkt-media-kit-section',
]);

/** 自分で撮って上げた動画を出すサービス。ほかの「動画」は配信の録画なので、配信の章がそのまま使える。 */
const UPLOAD_PLATFORMS = new Set(['youtube', 'niconico', 'tiktok']);

/**
 * レポートの元になったページの種類。章を出すか隠すかはこれだけで決める。
 * @param {unknown} platformId
 * @param {unknown} contentKind
 * @param {unknown} [pageKey] 動画の鍵。ミクチャの投稿動画(mxmov:)だけ録画と区別するのに使う
 * @returns {'live' | 'recording' | 'upload' | 'post'}
 */
export function reportPageKindOf(platformId, contentKind, pageKey) {
  if (String(contentKind || '').trim() !== 'video') return 'live';
  const id = String(platformId || '').trim() || 'niconico';
  if (id === 'instagram') return 'post';
  return UPLOAD_PLATFORMS.has(id) || isMixchMoviePageKey(pageKey) ? 'upload' : 'recording';
}

const HIDDEN_BY_PAGE_KIND = Object.freeze({
  live: new Set(),
  recording: new Set(),
  upload: new Set(LIVE_TIME_CHAPTERS),
  post: new Set([...LIVE_TIME_CHAPTERS, ...NOT_ON_POST]),
});

/** ページを出した人の呼び方。配信のページと配信の録画だけ「配信者」。 @param {unknown} platformId @param {string} pageKind */
export function creatorNounFor(platformId, pageKind) {
  if (platformId === 'instagram' && pageKind === 'post') return 'インスタグラマー';
  return pageKind === 'upload' ? '投稿者' : '配信者';
}

/** @param {'live' | 'recording' | 'upload' | 'post'} pageKind @returns {ReadonlySet<string>} */
export function hiddenChaptersFor(pageKind) {
  return HIDDEN_BY_PAGE_KIND[pageKind];
}

/** @type {Readonly<Record<string, string>>} */
const GIFT_WORD = Object.freeze({
  youtube: 'スーパーチャット・メンバー',
  twitch: 'Bits・サブスク',
  kick: 'KICKs・サブスク',
  whowatch: 'アイテム',
  showroom: 'ギフト',
  mixch: 'アイテム',
  tiktok: 'ギフト',
  twitcasting: 'アイテム',
  abema: '',
  instagram: '',
});

/** 台帳の金額列。円にそろえた合計は推定と書く。 */
/** @type {Readonly<Record<string, string>>} */
const POINT_COLUMN = Object.freeze({
  youtube: '円換算（推定）',
  ...Object.fromEntries(Object.values(NATIVE_CURRENCY_UNITS).filter((u) => !u.legacy).map((u) => [u.platform, u.unit])),
  abema: '',
  instagram: '',
});

/** @type {Readonly<Record<string, string>>} */
const PROGRAM_WORD = Object.freeze({
  tiktok: 'LIVE',
  abema: '番組',
  instagram: '投稿',
});

/** ページに累計の数があるサービスだけ。同時接続の数は入れない。 */
/** @type {Readonly<Record<string, string>>} */
const PAGE_COUNT_LABEL = Object.freeze({
  whowatch: '累計視聴（ページの数）',
  twitcasting: '累計（ページの数）',
  abema: '視聴数（ページの数）',
});

/** @type {Readonly<Record<string, string>>} */
const SEARCH_PLACEHOLDER = Object.freeze({
  youtube: '例: @ハンドル',
  twitch: '例: login',
  kick: '例: slug',
  whowatch: '例: user_path',
  showroom: '例: 名前',
  mixch: '例: 名前',
  tiktok: '例: @uniqueId',
  twitcasting: '例: screenName',
  abema: '例: 名前',
  instagram: '例: @ユーザー名',
});

/** @type {Readonly<Record<string, string>>} */
const SERVICE_PAGE = Object.freeze({
  youtube: 'YouTube のチャンネル',
  twitch: 'Twitch のチャンネル',
  kick: 'Kick のチャンネル',
  whowatch: 'ふわっちのページ',
  showroom: 'SHOWROOM',
  mixch: 'ミクチャ',
  tiktok: 'TikTok',
  twitcasting: 'ツイキャス',
  abema: '',
  instagram: 'Instagram',
});

/**
 * v0.1.2263: 動画ページ(配信ではないページ)を、そのサービスの公式の呼び方で呼ぶ。
 *   公式で確かめた呼び方だけ(muse-platform-words.md の公式確認: ABEMA は「見逃し視聴」で録画とは呼ばない・ツイキャスは「録画」・Kick は「VODs」)。
 *   確かめていないサービスは「動画」。TikTok の /video/ は LIVEリプレイではなく動画。
 */
const VIDEO_PAGE_WORD = Object.freeze({
  youtube: '動画',
  niconico: '動画',
  twitcasting: '録画',
  kick: 'VOD',
  abema: '見逃し視聴',
  tiktok: '動画',
  instagram: '投稿',
});

/** @param {string} platform @returns {string} */
export function videoPageWordFor(platform) {
  return /** @type {Record<string, string>} */ (VIDEO_PAGE_WORD)[String(platform || '').trim()] || '動画';
}

/** パーサがすでに「匿名」と書いているサービスだけ、その言葉を使う。 */
const ANON_LABEL = new Set(['kick', 'whowatch', 'mixch', 'twitcasting']);

/**
 * ギフトの額を、そのサービスの単位で書く(「1,200pt」「1,200 Bits」「1,200円」)。ニコ生は pt。
 * @param {unknown} value
 * @param {{ pointUnit?: string } | null | undefined} [view] marketingViewFor の戻り
 */
export function giftAmountText(value, view) {
  const unit = view?.pointUnit || 'pt';
  return `${Math.round(Number(value) || 0).toLocaleString('ja-JP')}${unit === 'pt' || unit === '円' ? unit : ` ${unit}`}`;
}

/** 表の1マス。金額の出ない応援(メンバー加入など)は「—」 @param {number} value @param {{ pointUnit?: string } | null | undefined} [view] */
export function giftAmountCell(value, view) {
  return value > 0 ? giftAmountText(value, view) : '—';
}

/**
 * 配信者が知りたい時刻。kinds はパーサが記録している ytKind だけ。
 * amount は ytAmount、times は capturedAt、text は記録の本文。
 * @type {Readonly<Record<string, {
 *   title: string,
 *   besideSpeech?: boolean,
 *   speech?: boolean,
 *   pageCountAside?: boolean,
 *   raidKind?: string,
 *   tracks: readonly { kinds: readonly string[], mode: 'amount' | 'times' | 'text', label: string, currency?: string }[]
 * }>>}
 */
const MOMENTS = Object.freeze({
  youtube: Object.freeze({
    title: 'スーパーチャットとメンバーの時刻',
    besideSpeech: true,
    tracks: Object.freeze([
      Object.freeze({ kinds: Object.freeze(['superchat']), mode: 'amount', label: 'スーパーチャット' }),
      Object.freeze({ kinds: Object.freeze(['membership', 'membership_gift']), mode: 'times', label: 'メンバー' }),
    ]),
  }),
  twitch: Object.freeze({
    title: 'Bits・サブスク・レイドの時刻',
    raidKind: 'tw_raid',
    tracks: Object.freeze([
      Object.freeze({ kinds: Object.freeze(['superchat']), mode: 'amount', label: 'Bits', currency: 'BITS' }),
      // ギフトサブ(membership_gift)も入れる(Kick・YouTube と同じ)。入れないと何件贈られても1行も出なかった
      Object.freeze({ kinds: Object.freeze(['membership', 'membership_gift']), mode: 'times', label: 'サブスク' }),
      Object.freeze({ kinds: Object.freeze(['tw_hype']), mode: 'text', label: 'ハイプトレイン' }),
    ]),
  }),
  kick: Object.freeze({
    title: 'KICKs とサブスクの時刻',
    tracks: Object.freeze([
      Object.freeze({ kinds: Object.freeze(['superchat']), mode: 'amount', label: 'KICKs', currency: 'KICKS' }),
      Object.freeze({ kinds: Object.freeze(['membership', 'membership_gift']), mode: 'times', label: 'サブスク' }),
    ]),
  }),
  whowatch: Object.freeze({
    title: 'アイテムの多い時刻',
    tracks: Object.freeze([
      Object.freeze({ kinds: Object.freeze(['superchat']), mode: 'amount', label: 'アイテムの点', currency: 'WWPT' }),
    ]),
  }),
  showroom: Object.freeze({
    title: 'ギフトptの多い時刻',
    tracks: Object.freeze([
      Object.freeze({ kinds: Object.freeze(['superchat']), mode: 'amount', label: 'ギフトpt', currency: 'SRPT' }),
    ]),
  }),
  mixch: Object.freeze({
    title: 'ファン登録とコインの時刻',
    tracks: Object.freeze([
      Object.freeze({ kinds: Object.freeze(['mx_fan']), mode: 'times', label: 'ファン登録' }),
      Object.freeze({ kinds: Object.freeze(['superchat']), mode: 'amount', label: 'コイン', currency: 'MXCOIN' }),
    ]),
  }),
  tiktok: Object.freeze({
    title: 'コインの多い時刻',
    tracks: Object.freeze([
      Object.freeze({ kinds: Object.freeze(['superchat']), mode: 'amount', label: 'コイン', currency: 'TTCOIN' }),
    ]),
  }),
  twitcasting: Object.freeze({
    title: 'スコアとアイテムの時刻',
    tracks: Object.freeze([
      Object.freeze({ kinds: Object.freeze(['superchat']), mode: 'amount', label: 'スコア', currency: 'TCSCORE' }),
    ]),
  }),
  abema: Object.freeze({
    title: 'コメントの多い時刻',
    speech: true,
    pageCountAside: true,
    tracks: Object.freeze([]),
  }),
});

/**
 * ともしびの説明。ニコ生の文は呼び出し側が view=null のときそのまま出す。
 * @param {string} giftWord
 * @param {boolean} hideGift
 */
function awardAllDescriptionFor(giftWord, hideGift) {
  const how = hideGift || !giftWord ? 'コメント' : `コメントや${giftWord}`;
  return `この配信に参加してくれたすべての人へ。${how}—どんな形でも、あなたの灯りが届いていました。`;
}

/**
 * v0.1.2287: ともしびの説明を、動画・録画のページでは「この配信に参加してくれた」でなく、そのページの呼び方で書く。
 *   ライブ(video 以外)は marketingViewFor の awardAllDescription と同じ文(変えない)。view の無いニコ生は ''(呼び出し側の既定文)。
 * @param {unknown} platformId
 * @param {unknown} contentKind
 * @returns {string}
 */
export function awardAllDescriptionForKind(platformId, contentKind) {
  const view = marketingViewFor(platformId);
  const kind = String(contentKind || '').trim();
  if (kind !== 'video' && kind !== 'live_replay') return view ? view.awardAllDescription : '';
  const giftWord = view ? String(view.giftWord || '') : '';
  const how = !view || view.hideGift || !giftWord || reportPageKindOf(platformId, contentKind) === 'post' ? 'コメント' : `コメントや${giftWord}`;
  return `この${videoPageWordFor(String(platformId || '').trim() || 'niconico')}にコメントしてくれたすべての人へ。${how}—どんな形でも、あなたの灯りが届いていました。`;
}

/**
 * @param {unknown} platformId
 * @returns {null | {
 *   id: string,
 *   concurrentLabel: string,
 *   concurrentHeading: string,
 *   giftWord: string,
 *   pointColumn: string,
 *   pointUnit: string,
 *   pointEstimate: boolean,
 *   programWord: string,
 *   pageCountLabel: string,
 *   searchPlaceholder: string,
 *   servicePage: string,
 *   anonLabel: string,
 *   showMember: boolean,
 *   hideGift: boolean,
 *   visitorCard: boolean,
 *   thumbIdHeading: string,
 *   faceWord: string,
 *   thumbIconNote: string,
 *   awardAllDescription: string,
 *   retentionExcludeNote: string,
 *   hide: Set<string>,
 *   moments: (typeof MOMENTS)[string] | null,
 * }}
 */
export function marketingViewFor(platformId) {
  if (platformId == null || String(platformId).trim() === '') return null;
  const id = resolvePlatformId(platformId);
  if (!id || id === 'niconico') return null;
  const cap = platformCapability(id);
  const hide = new Set(HIDE_ON_OTHERS);
  if (id === 'abema') {
    hide.add('mkt-gift-moments');
    hide.add('mkt-gift-deep');
    hide.add('mkt-gift-ledger');
    hide.add('mkt-supporters-gifts');
    hide.add('mkt-reach');
  }
  if (id !== 'whowatch' && id !== 'showroom' && id !== 'mixch') {
    hide.add('mkt-event-ranking');
  }
  const concurrentLabel = id === 'abema' ? '視聴数' : (cap.concurrentLabel || '視聴者数');
  const hideGift = id === 'abema';
  const giftWord = hideGift ? '' : (GIFT_WORD[id] || 'ギフト');
  return {
    id,
    concurrentLabel,
    concurrentHeading: id === 'abema' ? '視聴数の推移' : `${concurrentLabel}の推移`,
    giftWord: giftWord || 'ギフト',
    pointColumn: POINT_COLUMN[id] || '',
    // 数のあとに付ける単位。YouTube の列名「円換算（推定）」は単位ではないので「円」
    pointUnit: id === 'youtube' ? '円' : (POINT_COLUMN[id] || ''),
    pointEstimate: id === 'youtube',
    programWord: PROGRAM_WORD[id] || '配信',
    pageCountLabel: PAGE_COUNT_LABEL[id] || '',
    searchPlaceholder: SEARCH_PLACEHOLDER[id] || '例: 名前',
    servicePage: SERVICE_PAGE[id] || '',
    anonLabel: ANON_LABEL.has(id) ? '匿名' : '',
    showMember: id === 'youtube',
    hideGift,
    visitorCard: cap.visitorCard === true,
    thumbIdHeading: 'ID（アイコン）',
    // 0.1.2286: マーケHTMLの顔の画像の呼び方（ニコ生は marketingViewFor が null で「サムネ」）。見出し・表の列・注記で同じ語を使う
    faceWord: 'アイコン',
    thumbIconNote: 'アイコンは ① 個人のアイコン ② 識別子から生成した identicon の優先順で選びます。',
    awardAllDescription: awardAllDescriptionFor(giftWord, hideGift),
    retentionExcludeNote: '配信者本人は除いています。',
    hide,
    moments: MOMENTS[id] || null,
  };
}

/** 記録の行(ytPlatform)から決めてよいサービス。ニコ生・YouTube の行は ytPlatform が空なので入らない。 */
const ROW_PLATFORM_IDS = Object.freeze(new Set(['twitch', 'kick', 'whowatch', 'showroom', 'mixch', 'tiktok', 'twitcasting', 'abema', 'instagram']));

/**
 * 疑似 lv(YouTube 以外のサービスも同じ形)のマーケHTML で、配信のスナップショット(横の欄が保存する nls_watch_snapshot_*)が
 * 無いときに、記録の行の ytPlatform からサービスを決める。決められなければ ''(呼び出し側は今までどおり youtube)。
 *   スナップショットは、配信中に横の欄を開いていないと残らない。無いと Twitch 等のレポートが
 *   「スーパーチャット・メンバー」など YouTube の言葉で出ていた。
 * @param {unknown} rows
 * @returns {string}
 */
export function platformIdFromExportRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  /** @type {Map<string, number>} */
  const counts = new Map();
  const n = Math.min(rows.length, 5000);
  for (let i = 0; i < n; i += 1) {
    const id = String(/** @type {{ ytPlatform?: unknown } | null} */ (rows[i])?.ytPlatform || '').trim().toLowerCase();
    if (!ROW_PLATFORM_IDS.has(id)) continue;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  let best = '';
  let bestN = 0;
  for (const [id, c] of counts) {
    if (c > bestN) {
      best = id;
      bestN = c;
    }
  }
  return best;
}

/**
 * 「きらめきの賞」の説明とリード文。投稿と投稿動画には「前の枠」「今日の配信」が無いので、そこだけ別の文にする。
 * @param {unknown} platformId
 * @param {unknown} contentKind
 * @param {unknown} [pageKey]
 * @returns {{ descriptionByAwardId?: Record<string, string>, lead?: string }}
 */
export function awardTextsForPage(platformId, contentKind, pageKey) {
  const tomoshibi = marketingViewFor(platformId) ? awardAllDescriptionForKind(platformId, contentKind) : '';
  const pageKind = reportPageKindOf(platformId, contentKind, pageKey);
  if (pageKind !== 'post' && pageKind !== 'upload') return tomoshibi ? { descriptionByAwardId: { tomoshibi } } : {};
  const word = videoPageWordFor(String(platformId || '') || 'niconico');
  return {
    lead: `この${word}にコメントしてくれたみなさんへ。`,
    descriptionByAwardId: {
      tomoshibi: awardAllDescriptionForKind(platformId, contentKind),
      kayoi: '以前の記録でもコメントしてくれていた人です。',
      hajimari: 'このPCの記録では、はじめてコメントしてくれた人です。',
      hikari: `この${word}で、いちばん目立っていた人です。`,
    },
  };
}

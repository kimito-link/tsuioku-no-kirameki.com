/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】配信サービスごとに、画面に出してよい数字
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】どのサービスのどの数字を出すかは、このファイルだけ
 *
 * platformMetrics.js — ニコ生・YouTube・Twitch・Kick・ABEMA と、すでに記録している他の配信の数字。
 * 無い数字は作らない。公式の数と、このPCの記録の数をラベルで分ける。
 */

import { NATIVE_TOTAL_CURRENCY_CODES, nativeCurrencyUnitWord } from './nativeCurrencyUnits.js';
import { jstParts } from '../kouhaku/time.js';
import { likesLabelFor, officialMetricsFromFacts, officialMetricValue, OFFICIAL_METRIC_LABELS, OFFICIAL_METRIC_UNITS, youtubeHypeRankChip } from '../videoWatch/videoOfficialMetrics.js';
import { isVideoVenueContentKind } from '../videoWatch/videoVenueKind.js';
import { platformOfStreamKey, STREAM_PLATFORMS } from './streamPlatform.js';
import { isTcTeaBombRow } from '../twitcasting/tcItemTally.js';
import { isYtMemberMilestoneRow, YT_MEMBER_MILESTONE_LABEL } from '../youtube/ytMembershipEvent.js';
import { FOLLOWER_NOUN, followerKpiLabels, formatFollowerSampleText, roundedPeopleText } from './followerCountSample.js';
import {
  estimateYoutubeSupportSpendJpy,
  estimateKickSubSpendJpy,
  estimateTwitchSubSpendJpy,
  estimateTwitcastingConsumptionPt,
  accumulateTwitcastingGiftItem,
  estimateMixchCoinSpendJpy,
  accumulateMixchGiftItem,
  estimateTiktokCoinSpendJpy,
  accumulateTiktokGiftItem,
  normalizeTwitchSubTier,
  formatEstimatedViewerSpendDisplays,
  ESTIMATED_VIEWER_SPEND_LABEL,
  ESTIMATED_VIEWER_SPEND_EMPTY_TITLE,
  ESTIMATED_VIEWER_SPEND_PLATFORMS,
  isSupportEventRow,
  estimateStreamerTakeHomeJpy,
  formatStreamerTakeHomeDisplay
} from '../estimatedViewerSpend.js';

/** 能力表を持つサービス。ABEMA は記録の実装が別の変更にあるので、数字の枠だけを先に置く。 */
export const PLATFORM_METRIC_IDS = Object.freeze(['niconico', 'youtube', 'twitch', 'kick', 'abema', 'showroom', 'mixch', 'whowatch', 'twitcasting', 'tiktok', 'instagram']);

/**
 * 能力表の「人数」の列。章と KPI はここ以外の書き方を使わない。
 * exact = ページの整数。ja-compact = 万・億（YouTube の「13.9万人」）。空 = 人数を出さない。
 */
export const FOLLOWER_NOTATION = Object.freeze({
  niconico: 'exact',
  youtube: 'ja-compact',
  twitch: 'exact',
  kick: 'exact',
  abema: '',
  showroom: 'exact',
  mixch: 'exact',
  whowatch: 'exact',
  twitcasting: 'exact',
  tiktok: 'exact',
  instagram: 'exact',
});

/**
 * @param {string} platformId
 * @returns {'exact' | 'ja-compact' | ''}
 */
export function followerNotationOf(platformId) {
  const id = String(platformId || '').trim().toLowerCase();
  const noted = /** @type {Record<string, string>} */ (FOLLOWER_NOTATION)[id];
  if (noted === 'ja-compact' || noted === 'exact' || noted === '') return noted;
  return 'exact';
}

/**
 * パネルと会場が同じ表を見る。native のサービスは今までの画面のまま。
 * それ以外は chips に無いカードを描かない（「—」の枠も出さない）。
 * ABEMA はここに1行足せば、横の欄と会場が同じ隠し方に乗る。
 * superchatWhenPositive: 記録に金額があるときだけスパチャを出す。
 * officialSubBoard: そのサービスの2つめの公式ランキング(ギフトサブの順位など)を「広告ランキング」の欄に出す
 *   (src/lib/platform/platformSubBoard.js・2026-11-11 りんく「各サービス特有のランキングを」)。欄の中身が無い配信では
 *   ニコ生版の部品が欄を出さないので、ここでは隠さないだけにする。
 */
/**
 * 分析レポート「応援が届いた瞬間」の1種類。kinds は記録の ytKind。
 * 通貨・subEvent が書いてある種類は、記録がその値のときだけ出す。
 * amount は記録の数の出し方。none は数を出さない。
 * @typedef {{
 *   id: string,
 *   label: string,
 *   kinds: readonly string[],
 *   currency?: string,
 *   subEvent?: string,
 *   amount: 'money' | 'point' | 'count' | 'viewers' | 'pieces' | 'none'
 * }} SupportArrivalSpec
 */

/**
 * @param {string} id
 * @param {readonly string[]} kinds
 * @param {string} label
 * @param {SupportArrivalSpec['amount']} amount
 * @param {{ currency?: string, subEvent?: string }} [extra]
 * @returns {SupportArrivalSpec}
 */
function arrivalSpec(id, kinds, label, amount, extra) {
  return Object.freeze({
    id,
    label,
    kinds: Object.freeze(kinds),
    amount,
    ...(extra?.currency ? { currency: extra.currency } : {}),
    ...(extra?.subEvent ? { subEvent: extra.subEvent } : {}),
  });
}

export const PLATFORM_CAPABILITIES = Object.freeze({
  niconico: Object.freeze({
    native: true,
    concurrentLabel: '推定同時接続',
    visitorCard: true,
    // なふだはニコ生の公式コメント欄だけの設定。他のサービスには無い。
    nameplate: true,
    // コメント送信は各サービスの content 入口(sendType)がある。ニコ生は NLS_POST_COMMENT。
    commentPost: true,
    chips: Object.freeze(['viewers', 'comments', 'streamAge', 'adPts', 'giftPts']),
    supportArrival: Object.freeze([
      arrivalSpec('gift', ['niconico_gift'], 'ギフト', 'point'),
    ]),
  }),
  youtube: Object.freeze({
    native: false,
    // 今見ている人の数を1分ごとに記録している(viewerSurge.js の対象)
    liveViewerCount: true,
    pageNoun: '配信ページ',
    concurrentLabel: '同時視聴者数',
    visitorCard: false,
    chips: Object.freeze(['streamAge', 'likes', 'followers', 'superchat']),
    superchatWhenPositive: true,
    paidLabel: 'スーパーチャット',
    timelineLabel: '応援タイムライン（コメント＋スーパーチャット）',
    giftUsersLabel: 'スーパーチャット・ギフトのユーザー（簡易）',
    supportArrival: Object.freeze([
      arrivalSpec('superchat', ['superchat'], 'スーパーチャット', 'money'),
      // スーパーステッカーとジュエルのギフトも、ほかの章(isSupportEventRow)と同じく応援に数える
      arrivalSpec('sticker', ['sticker'], 'スーパーステッカー', 'money'),
      arrivalSpec('yt_gift', ['yt_gift'], 'ギフト', 'none'),
      // メンバー歴(続けている人のお知らせ・subEvent=resub)を先に拾う。subEvent の無い古い行は今まで通り加入
      arrivalSpec('member_milestone', ['membership'], YT_MEMBER_MILESTONE_LABEL, 'none', { subEvent: 'resub' }),
      arrivalSpec('member', ['membership'], 'メンバー加入', 'none'),
      arrivalSpec('member_gift', ['membership_gift'], 'メンバーギフト', 'pieces'),
    ]),
  }),
  twitch: Object.freeze({
    native: false,
    liveViewerCount: true,
    pageNoun: '配信ページ',
    concurrentLabel: '視聴者数',
    visitorCard: false,
    chips: Object.freeze(['streamAge', 'followers', 'bits', 'subs', 'gifts', 'raids']),
    officialSubBoard: true,
    paidLabel: 'Bits',
    timelineLabel: '応援タイムライン（コメント＋Bits・ギフトサブ）',
    giftUsersLabel: 'Bits・ギフトサブのユーザー（簡易）',
    supportArrival: Object.freeze([
      arrivalSpec('bits', ['superchat'], 'Bits', 'money', { currency: 'BITS' }),
      arrivalSpec('sub', ['membership'], 'サブスク', 'none', { subEvent: 'sub' }),
      arrivalSpec('resub', ['membership'], '再サブ', 'none', { subEvent: 'resub' }),
      arrivalSpec('gift', ['membership_gift'], 'ギフトサブ', 'pieces'),
      arrivalSpec('raid', ['tw_raid'], 'レイド', 'viewers'),
    ]),
  }),
  kick: Object.freeze({
    native: false,
    liveViewerCount: true,
    pageNoun: '配信ページ',
    concurrentLabel: '視聴者数',
    visitorCard: false,
    chips: Object.freeze(['streamAge', 'followers', 'kicks', 'subs', 'gifts']),
    officialSubBoard: true,
    paidLabel: 'KICKs',
    timelineLabel: '応援タイムライン（コメント＋KICKs・ギフトサブ）',
    giftUsersLabel: 'KICKs・ギフトサブのユーザー（簡易）',
    supportArrival: Object.freeze([
      arrivalSpec('kicks', ['superchat'], 'KICKs', 'money', { currency: 'KICKS' }),
      arrivalSpec('sub', ['membership'], 'サブスク', 'none'),
      arrivalSpec('gift', ['membership_gift'], 'ギフトサブ', 'pieces'),
    ]),
  }),
  // SHOWROOM: イベントの貢献ランキング(部屋の画面の「貢献ユーザー」)を2つめの欄に、イベント順位・pt・目標Lv をチップに。
  showroom: Object.freeze({
    native: false,
    liveViewerCount: true,
    pageNoun: '配信ページ',
    concurrentLabel: '視聴者数',
    visitorCard: false,
    chips: Object.freeze(['streamAge', 'eventRank', 'eventPoint', 'quest', 'followers']),
    officialSubBoard: true,
    paidLabel: 'ギフト',
    timelineLabel: '応援タイムライン（コメント＋ギフト）',
    giftUsersLabel: 'ギフトユーザー（簡易）',
    supportArrival: Object.freeze([
      arrivalSpec('gift', ['superchat'], 'ギフト', 'point', { currency: 'SRPT' }),
    ]),
  }),
  // ミクチャ: 名前の下のレベル・ファン・スーパーファン・ライバーランク(と、出ているときのイベント順位・pt)
  mixch: Object.freeze({
    native: false,
    liveViewerCount: true,
    pageNoun: '配信ページ',
    concurrentLabel: '視聴者数',
    visitorCard: false,
    // eventInfo.point は 2026-11-11 の実ページで 0 なのに画面には別の数が出ていた(どの値か未確定)→ イベントpt は出さない。
    //   「スーパーファン」は画面の言葉「ガチファン」、streamerRank.score はランク記号(B1 等)の横のポイント。
    chips: Object.freeze(['streamAge', 'commentTotal', 'level', 'fans', 'superfans', 'liverRank', 'eventRank']),
    paidLabel: 'アイテム',
    timelineLabel: '応援タイムライン（コメント＋アイテム）',
    giftUsersLabel: 'アイテムユーザー（簡易）',
    supportArrival: Object.freeze([
      arrivalSpec('gift', ['superchat'], 'アイテム', 'money', { currency: 'MXCOIN' }),
      arrivalSpec('fan', ['mx_fan'], 'ファン登録', 'none'),
    ]),
  }),
  // ふわっち: イベント順位(同時に出ているイベントは title に並べる)・累計視聴
  whowatch: Object.freeze({
    native: false,
    liveViewerCount: true,
    pageNoun: '配信ページ',
    concurrentLabel: '視聴者数',
    visitorCard: false,
    chips: Object.freeze(['streamAge', 'eventRank', 'totalViews', 'commentTotal', 'likes', 'followers']),
    // 2つめの欄 = 今日のフォロワーランキング(配信者が公開しているときだけ・ww-content-entry.js)
    officialSubBoard: true,
    paidLabel: 'アイテム',
    timelineLabel: '応援タイムライン（コメント＋アイテム）',
    giftUsersLabel: 'アイテムユーザー（簡易）',
    supportArrival: Object.freeze([
      // 有料のアイテム = 本文の「(N点)」の点(wwParse.js)。点の出ないアイテムは kind=text(名前だけの応援・件数にだけ入る)
      arrivalSpec('item', ['superchat'], 'アイテム', 'money', { currency: 'WWPT' }),
    ]),
  }),
  // TikTok LIVE: 同時視聴は WebcastRoomUserSeqMessage（tt-content-entry.js の parseTtRoomUserSeq）。
  //   いいね数は WebcastLikeMessage / roomInfo の値があるときだけ出す。
  tiktok: Object.freeze({
    native: false,
    liveViewerCount: true,
    pageNoun: '配信ページ',
    concurrentLabel: '視聴者数',
    visitorCard: false,
    chips: Object.freeze(['streamAge', 'likes', 'followers']),
    paidLabel: 'ギフト',
    timelineLabel: '応援タイムライン（コメント＋ギフト）',
    giftUsersLabel: 'ギフトユーザー（簡易）',
    supportArrival: Object.freeze([
      arrivalSpec('gift', ['superchat'], 'ギフト', 'money', { currency: 'TTCOIN' }),
      arrivalSpec('follow', ['follow'], 'フォロー', 'none'),
    ]),
  }),
  // ツイキャス: 配信ページの「現在/累計」の累計とコメント数(#viewer-counter・#comment-count に出ている数そのまま)。
  //   視聴者数は同じ欄の左(現在)。公式の応援ランキングは配信者ページのサポーターランキング(2つめの欄)。
  twitcasting: Object.freeze({
    native: false,
    liveViewerCount: true,
    pageNoun: '配信ページ',
    concurrentLabel: '視聴者数',
    visitorCard: false,
    chips: Object.freeze(['streamAge', 'totalViews', 'commentTotal', 'moviePoint', 'followers']),
    paidLabel: 'アイテム',
    timelineLabel: '応援タイムライン（コメント＋アイテム）',
    giftUsersLabel: 'アイテムユーザー（簡易）',
    supportArrival: Object.freeze([
      arrivalSpec('gift', ['superchat'], 'アイテム', 'point', { currency: 'TCSCORE' }),
    ]),
  }),
  // headlineCount:views = 大きな数字はページの視聴数（同時接続では埋めない）。countUnit 空 = 「人」と書かない。
  // 出典: src/lib/abema/abParse.js の abAudienceFromPayload（stats.view は視聴数、concurrentViewers は別）。
  // TikTok の「視聴者数」は上の定義（pageNoun とギフトの見出し付き）を使う。同じキーを後ろで重ねない。
  abema: Object.freeze({
    native: false,
    pageNoun: '配信ページ',
    concurrentLabel: '視聴数',
    headlineCount: 'views',
    countUnit: '',
    visitorCard: false,
    chips: Object.freeze(['streamAge', 'comments']),
    hideSections: Object.freeze(['contributionRanking', 'giftHistory']),
    // ABEMA のページにギフトは出さない（視聴数とコメント数だけ。streamPlatform の paid は使わない）。
    paidLabel: '',
    timelineLabel: '応援タイムライン（コメント）',
    giftUsersLabel: '',
  }),
  // Instagram: 投稿・リールのページだけ(ライブは読まない)。ギフトは無い
  instagram: Object.freeze({
    native: false,
    pageNoun: '投稿のページ',
    concurrentLabel: '視聴者数',
    countUnit: '',
    visitorCard: false,
    chips: Object.freeze([]),
    hideSections: Object.freeze(['contributionRanking', 'giftHistory']),
    paidLabel: '',
    timelineLabel: 'コメントのタイムライン',
    giftUsersLabel: '',
  }),
});

/**
 * 横の欄を開いた瞬間のサービス。外枠が焼く stream（`yt:` / `twitch:` / 記録キー `sr.` など）と、
 * 配信ページでないときの `site=` の両方を見る。分からなければ ''（ニコ生の見出しは付けない）。
 * @param {unknown} stream
 * @param {unknown} site
 */
export function bootPlatformId(stream, site) {
  const s = String(stream || '').trim();
  if (/^yt:/i.test(s)) return 'youtube';
  const head = s.split(':')[0].toLowerCase();
  if (head && head !== 'niconico' && Object.prototype.hasOwnProperty.call(PLATFORM_CAPABILITIES, head)) return head;
  const byKey = platformOfStreamKey(s);
  if (byKey) return byKey.id;
  const siteId = String(site || '').trim().toLowerCase();
  if (siteId === 'youtube') return 'youtube';
  if (siteId && siteId !== 'niconico' && Object.prototype.hasOwnProperty.call(PLATFORM_CAPABILITIES, siteId)) return siteId;
  return '';
}

/** 2つめの公式ランキング欄を最初の描画から使うサービス @returns {string[]} */
export function bootSubBoardIds() {
  return Object.keys(PLATFORM_CAPABILITIES).filter((id) => {
    const cap = PLATFORM_CAPABILITIES[/** @type {keyof typeof PLATFORM_CAPABILITIES} */ (id)];
    return 'officialSubBoard' in cap && cap.officialSubBoard === true;
  });
}

/**
 * 会場の詳しい状況に、ニコ生だけの「user 英数字」注記を足すか。
 * 能力表で native でないサービス（Twitch・Kick など）では出さない。
 * 配信キーからサービスが分からないときは、ニコ生の文を残す。
 * @param {unknown} liveId
 */
export function includeNiconicoUserAliasNote(liveId) {
  const raw = String(liveId || '').trim();
  const plat = platformOfStreamKey(raw);
  if (plat) return platformCapability(plat.id).native === true;
  if (/^yt:/i.test(raw)) return false;
  return true;
}

/** @param {string} platformId */
export function platformCapability(platformId) {
  const id = resolvePlatformId(platformId);
  return PLATFORM_CAPABILITIES[/** @type {keyof typeof PLATFORM_CAPABILITIES} */ (id)] || Object.freeze({
    native: false,
    concurrentLabel: '視聴者数',
    nameplate: false,
    commentPost: false,
    visitorCard: false,
    chips: Object.freeze(['streamAge']),
  });
}

const MEDIA_KIT_SERVICE_NAME = Object.freeze({
  niconico: 'ニコニコ',
  youtube: 'YouTube',
});

/**
 * メディアキットに出すサービス名。能力表の id から、配信キーの表にある名前を使う。
 * @param {string} platformId
 * @returns {string}
 */
export function mediaKitServiceName(platformId) {
  const id = resolvePlatformId(platformId);
  if (Object.prototype.hasOwnProperty.call(MEDIA_KIT_SERVICE_NAME, id)) {
    return MEDIA_KIT_SERVICE_NAME[/** @type {'niconico' | 'youtube'} */ (id)];
  }
  if (Object.prototype.hasOwnProperty.call(STREAM_PLATFORMS, id)) {
    return STREAM_PLATFORMS[/** @type {keyof typeof STREAM_PLATFORMS} */ (id)].name;
  }
  return '';
}

/**
 * メディアキットのサービス名・応援の種類・人数の呼び方。
 * 書き出す配信のサービスだけから作る。最後に記録した別のサービスは見ない。
 * 人数を出さないサービス（ABEMA）は、出所の文を空にする。
 * @param {string} platformId
 */
export function mediaKitServiceCopy(platformId) {
  const id = resolvePlatformId(platformId);
  const name = mediaKitServiceName(id);
  const cap = platformCapability(id);
  const paid = cap && 'paidLabel' in cap ? String(cap.paidLabel || '') : '';
  const notation = followerNotationOf(id);
  const noun = /** @type {Record<string, string>} */ (FOLLOWER_NOUN)[id] || '';
  const countLabel = noun ? followerKpiLabels(noun).countLabel : '';
  const native = id === 'niconico';
  const supportKind = paid ? `コメント・${paid}` : 'コメント';
  const where = native ? 'ニコニコの公開プロフィール' : `${name} の公開ページ`;
  return {
    id,
    name,
    paid,
    countLabel,
    channelPrefix: native ? 'ニコニコユーザーID: ' : `${name} チャンネル: `,
    supportLead: native
      ? 'ニコ生上で公開されている応援(コメント・ギフト)の記録から表彰します。'
      : `${name} 上で公開されている応援(${supportKind})の記録から表彰します。`,
    awardSource: native
      ? 'ニコ生上で公開されているコメント・ギフト情報(オープンデータ)'
      : `${name} 上で公開されている${paid ? `コメント・${paid}` : 'コメント'}情報(オープンデータ)`,
    followerSource: notation && countLabel ? `${countLabel}は、${where}から配信時に取得したスナップショットです。` : '',
  };
}

/**
 * メディアキットの言葉を直すサービス。
 * 書き出す配信の lv が分かっているときは、その配信のキーだけを見る。
 * 最後にコメントを読んだ配信や、最近増えた別の配信は引数に無く、見ない。
 * キーがまだ無いときは ''（別サービスの名前で埋めない）。
 * 配信キーの表に無いキーは YouTube（YouTube の動画IDは接頭辞を持たない）。
 * @param {{ exportLv?: unknown, videoIdForLv?: (lv: string) => unknown, platformOfKey?: (key: string) => { id?: string } | null }} [args]
 * @returns {string}
 */
export function mediaKitWordingPlatformId(args) {
  const lv = String(args?.exportLv || '').trim().toLowerCase();
  if (!lv) return '';
  const vid = typeof args?.videoIdForLv === 'function' ? String(args.videoIdForLv(lv) || '') : '';
  if (!vid) return '';
  if (typeof args?.platformOfKey !== 'function') return '';
  const plat = args.platformOfKey(vid);
  if (plat && plat.id) return String(plat.id);
  return 'youtube';
}

/**
 * 横の欄の下の見出し。広告・ギフトサイドバー・a: の匿名はニコ生だけなので、ここには入れない。
 * paidLabel が空のサービス（ABEMA）はギフトの欄を出さない。
 * @param {string} platformId
 * @returns {null | {
 *   id: string, paidLabel: string, timelineLabel: string, giftUsersLabel: string,
 *   showGiftUsers: boolean, effectLabel: string, effectHint: string,
 *   header: string, calm: string, timelineAria: string
 * }}
 */
export function foreignPanelCopy(platformId) {
  const id = resolvePlatformId(platformId);
  if (id === 'niconico') return null;
  const cap = platformCapability(id);
  const paidLabel = 'paidLabel' in cap ? String(cap.paidLabel) : '';
  const timelineLabel = 'timelineLabel' in cap && cap.timelineLabel
    ? String(cap.timelineLabel)
    : (paidLabel ? `応援タイムライン（コメント＋${paidLabel}）` : '応援タイムライン（コメント）');
  const giftUsersLabel = 'giftUsersLabel' in cap ? String(cap.giftUsersLabel || '') : '';
  const effectLabel = paidLabel ? `${paidLabel}の効果音を鳴らす` : 'コメントが増えたときの効果音を鳴らす';
  const effectHint = paidLabel
    ? `${paidLabel}が来たときに短い効果音を鳴らします。会場モードを開いている間はそちらだけで鳴ります。`
    : 'コメントが増えたときに短い効果音を鳴らします。会場モードを開いている間はそちらだけで鳴ります。';
  return {
    id,
    paidLabel,
    timelineLabel,
    giftUsersLabel,
    showGiftUsers: giftUsersLabel !== '',
    effectLabel,
    effectHint,
    header: '応援コメントを、このPCで見える化（記録は自分でON）',
    calm: 'パネル内の動きを抑える（ループアニメ・帯など。節目の演出は出ます）',
    timelineAria: paidLabel ? `コメントと${paidLabel}の時系列` : 'コメントの時系列',
  };
}

/**
 * ニコ生以外で「watch」の代わりに出すページの呼び方。能力表の pageNoun。
 * ニコ生は空（文面を変えない）。
 * @param {string} platformId
 * @returns {string}
 */
export function foreignPageNoun(platformId) {
  const id = resolvePlatformId(platformId);
  if (!id || id === 'niconico') return '';
  const cap = platformCapability(id);
  if (cap.native === true) return '';
  return 'pageNoun' in cap && cap.pageNoun ? String(cap.pageNoun) : '配信ページ';
}

/**
 * ニコ生の URL の「watch」と、開発用のファイル名だけを、能力表のページの呼び方に変える。
 * ニコ生（pageNoun が空）はそのまま返す。英単語の途中（watchConcurrent など）は変えない。
 * 「ニコ生」「ニコニコ」の決まった文は ytWording がサービスの名前に変えるので、ここでは触らない。
 * @param {unknown} text
 * @param {string} [platformId]
 * @returns {string}
 */
export function rewriteForeignWording(text, platformId) {
  const raw = String(text ?? '');
  const page = foreignPageNoun(platformId || 'youtube');
  if (!page || !raw) return raw;
  if (!/watch|nicolivelog|生放送/i.test(raw)) return raw;
  let s = raw;
  s = s.replace(/\s*watch\s*ページ/g, page);
  s = s.replace(/\s*watch\s*タブ/g, '配信タブ');
  s = s.replace(/（watch）/g, `（${page}）`);
  s = s.replace(/\s*watch\s*を/g, `${page}を`);
  s = s.replace(/\s*watch\s*の/g, `${page}の`);
  if (s.trim() === 'watch') s = page;
  const pairs = [
    ['Downloads/nicolivelog-mcp/', 'ダウンロードフォルダ'],
    ['nicolivelog', '開発用の名前'],
    ['別々の生放送', '別々の配信'],
  ];
  for (const [from, to] of pairs) {
    if (s.includes(from)) s = s.split(from).join(to);
  }
  return s;
}

const OFFICIAL = '配信ページが出している公式の数です。';
/** ページの数がまだ来ていないときの文言(ニコ生以外)。「—」「推定中」は出さない。 */
export const LOADING = '読み込み中';
/** v0.1.2317: 配信していないチャンネルの視聴者数の札の説明(「—」の理由) */
export const CHANNEL_OFFLINE_TITLE = 'いまは配信していません（視聴者数は配信中だけ出ます）';
export const VIEWERS_UNAVAILABLE_TITLE = 'ページから同時視聴者数を読み取れませんでした（非表示・取得不可）';
export const SNAPSHOT_FETCH_FAILED_TITLE = '配信ページの情報を読み取れませんでした（取得失敗）';
/** 配信も動画も開いていない一覧のページ。yt-loading-boot.js が同じ文字で見分ける(試験が突き合わせる) */
export const NO_PAGE_TITLE = '配信や動画のページを開くと出ます';
const RECORDED = 'このPCの記録から数えた数です。公式の累計ではありません。';

/** ニコニコの画面にだけ出す欄。他のサービスでは隠す。 */
const NICONICO_ONLY_SECTIONS = Object.freeze([
  'adRanking',
  'programPoints',
  'eventRank',
  'eventScore',
  'eventVotingSupporters',
  'giftRankingFetch',
]);

/** @param {unknown} v @returns {number|null} */
function num(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** @param {number} n */
function formatInt(n) {
  const v = Math.floor(n);
  try {
    return v.toLocaleString('ja-JP');
  } catch {
    return String(v);
  }
}

/**
 * 通貨は換算しない。円は ¥、Bits と KICKs は単位を分ける。
 * @param {number} amount
 * @param {string} currency
 * @returns {{ text: string, unit: string }}
 */
function formatMoney(amount, currency) {
  const code = String(currency || '').toUpperCase();
  const n = Number(amount);
  const rounded = code === 'JPY' || code === 'BITS' || code === 'KICKS' || Number.isInteger(n)
    ? Math.round(n)
    : Math.round(n * 100) / 100;
  const text = rounded.toLocaleString('ja-JP');
  if (code === 'JPY') return { text: `¥${text}`, unit: '' };
  if (code === 'BITS') return { text, unit: 'Bits' };
  if (code === 'KICKS') return { text, unit: 'KICKs' };
  const word = nativeCurrencyUnitWord(code);
  if (word) return { text, unit: word };
  return { text: code ? `${code} ${text}` : text, unit: '' };
}

/** そのサービスの単位のまま合計する通貨(円にしない) */
//   正本は nativeCurrencyUnits.js の nativeTotal(SHOWROOM の pt・ふわっちの点・ミクチャ/TikTok のコイン)
const NATIVE_UNIT_CURRENCIES = new Set(NATIVE_TOTAL_CURRENCY_CODES);

/** 応援の集計の入れ物(空)。tallySupportItems / addSupportTallyRow が足していく。 */
export function createSupportTally() {
  /** @type {Record<string, number>} */
  const amounts = {};
  const subTierCounts = { tier1: 0, tier2: 0, tier3: 0, prime: 0 };
  // unknownPriceRows = 値段の分からない行の数(「ほか N件は金額不明」の N・下の「ギフト N件」と同じ1行=1件)
  const tcConsumption = { ticketJpy: 0, ticketCount: 0, confirmedPt: 0, confirmedCount: 0, unknownPaidCount: 0, unknownPriceRows: 0 };
  const mxConsumption = { coins: 0, giftCount: 0, unknownGiftCount: 0, unknownPriceRows: 0 };
  const ttConsumption = { coins: 0, giftCount: 0, unknownGiftCount: 0, unknownPriceRows: 0 };
  /** そのサービスの単位の合計(SHOWROOM の pt・ふわっちの個数・ミクチャ/TikTok のコイン)。円にはしない(v0.1.2207) */
  /** @type {Record<string, number>} */
  const nativeTotals = {};
  const t = {
    ready: true,
    superchatCount: 0,
    stickerCount: 0,
    membershipCount: 0,
    /** そのうち Twitch の継続(再サブ・subEvent=resub)。受信の時点で区別している分だけ */
    resubCount: 0,
    /** YouTube のメンバー歴(マイルストーン・subEvent=resub)の件数。新しい加入ではないので membershipCount には入れない */
    memberMilestoneCount: 0,
    membershipGiftCount: 0,
    raidCount: 0,
    raidViewers: 0,
    /** 有料として数えられるギフト・アイテムの行数(SRPT / WWITEM / MXCOIN / TTCOIN / ツイキャスの有料アイテム)。無料のお茶は数えない */
    paidGiftCount: 0,
    /** 同じ行の個数(giftCount を足した数) */
    paidGiftUnits: 0,
    /** ミクチャのファン登録(mx_fan)の回数 */
    fanCount: 0,
    /** TikTok のフォロー(follow)の回数 */
    followCount: 0,
    /** YouTube の「ギフト」(ジュエルで送るスタンプ・kind=yt_gift)の件数。値段は出ないので件数だけ(v0.1.2227) */
    ytGiftCount: 0,
    /** 会場の投げの演出が出る応援の行数(isSupportEventRow・演出と同じ決まり)。この数が増えたら、どれかのチップが必ず動く(v0.1.2227) */
    supportEventCount: 0,
    /** そのうちメンバー・サブスク以外(スパチャ・ステッカー・ギフト・アイテム)の行数。ギフトのサービスの「件数」のチップに使う */
    giftEventCount: 0,
    /** ツイキャスのお茶爆の行数(tcItemTally.js の決まり・アイテムの行の内訳。二重に数えない・v0.1.2288) */
    tcTeaBombCount: 0,
    /** Kick のホスト(kk_host)の回数と、届いた人数の合計 */
    hostCount: 0,
    hostViewers: 0,
    /** このPCで記録を始めた時刻(ms)。これより前の分は、過去を出さないサービスでは数えられない。0 = 分からない */
    firstRecordedAt: 0,
    amounts,
    subTierCounts,
    tcConsumption,
    mxConsumption,
    ttConsumption,
    nativeTotals,
  };
  return t;
}

/** @param {any} t @param {number} units */
function addTallyPaid(t, units) {
  if (!(units > 0)) return;
  t.paidGiftCount += 1;
  t.paidGiftUnits += units;
}

/** SHOWROOM・ふわっちの、値段(pt・点)の無い名前つきのギフトの行か(投げの演出が出る行・isSupportEventRow と同じ決まり) @param {Record<string, unknown>} rec */
function isUnpricedSrWwGiftRow(rec) {
  const plat = String(rec.ytPlatform || rec.platform || '').trim().toLowerCase();
  const ch = String(rec.channelId || '').trim().toLowerCase();
  if (!(plat === 'showroom' || plat === 'whowatch' || (!plat && (ch.startsWith('sr:') || ch.startsWith('ww:'))))) return false;
  return isSupportEventRow(rec);
}

/** @param {any} subTierCounts @param {unknown} rawTier @param {number} n */
function addTallySubTier(subTierCounts, rawTier, n) {
  if (n <= 0) return;
  const tier = normalizeTwitchSubTier(rawTier);
  if (tier === 'Prime') subTierCounts.prime += n;
  else if (tier === 'Tier 2') subTierCounts.tier2 += n;
  else if (tier === 'Tier 3') subTierCounts.tier3 += n;
  else subTierCounts.tier1 += n;
}

/**
 * 集計に1行足す(tallySupportItems と同じ決まり・同じ順に足せば同じ答え)。2026-12-05: 会場は記録が届くたびに
 *   全行を数え直していた(2万行で1回 3〜5ms・4倍遅い PC で 15〜20ms と、捨てる文字列)。届いた分だけ足せるようにする。
 * @param {ReturnType<typeof createSupportTally>} t
 * @param {unknown} item
 */
export function addSupportTallyRow(t, item) {
  const { amounts, subTierCounts, tcConsumption, mxConsumption, ttConsumption, nativeTotals } = t;
  if (!item || typeof item !== 'object') return t;
  const rec = /** @type {Record<string, unknown>} */ (item);
  const at = Number(rec.recordedAt);
  if (Number.isFinite(at) && at > 0 && (t.firstRecordedAt === 0 || at < t.firstRecordedAt)) t.firstRecordedAt = at;
  const kind = String(rec.kind || '');
  const amount = Number(rec.amount);
  const currency = String(rec.currency || '').trim().toUpperCase();
  if ((kind === 'superchat' || kind === 'sticker') && Number.isFinite(amount) && amount > 0 && currency) {
    amounts[currency] = Math.round(((amounts[currency] || 0) + amount) * 100) / 100;
  }
  // SHOWROOM の pt・ふわっちの個数は、そのサービスの単位のまま合計する(値段は公式に無いので円にしない)
  if (kind === 'superchat' && Number.isFinite(amount) && amount > 0 && NATIVE_UNIT_CURRENCIES.has(currency)) {
    nativeTotals[currency] = Math.round(((nativeTotals[currency] || 0) + amount) * 100) / 100;
    if (currency === 'SRPT' || currency === 'WWPT' || currency === 'WWITEM') {
      // 件数は1行=1件・個数は giftCount。以前の版のふわっち(WWITEM)は amount が個数だった
      const gc = Number(rec.giftCount);
      addTallyPaid(t, currency === 'WWITEM' ? Math.floor(amount) : (Number.isFinite(gc) && gc > 0 ? Math.floor(gc) : 1));
    }
  } else if (!(amount > 0) && isUnpricedSrWwGiftRow(rec)) {
    // SHOWROOM の一覧に無いギフト・ふわっちの点の出ないアイテム(kind=text・金額0・名前あり)も、ミクチャ/TikTok の
    //   値段の分からないギフトと同じく1行=1件・個数は giftCount。前は数えず「3件・個数にすると 10 個」と値段の分かる分だけの個数だった
    const gc = Number(rec.giftCount);
    addTallyPaid(t, Number.isFinite(gc) && gc > 0 ? Math.floor(gc) : 1);
  }
  if (
    currency === 'TCSCORE' ||
    String(rec.channelId || '').startsWith('tc:') ||
    String(rec.ytPlatform || '').toLowerCase() === 'twitcasting'
  ) {
    // 有料の個数は、推定の累積が数えた分(公式表のアイテム・有料の印のあるアイテム)の差で見る。無料のお茶は増えない
    const before = (tcConsumption.ticketCount || 0) + tcConsumption.unknownPaidCount;
    accumulateTwitcastingGiftItem(tcConsumption, rec);
    addTallyPaid(t, (tcConsumption.ticketCount || 0) + tcConsumption.unknownPaidCount - before);
    if (isTcTeaBombRow(rec)) t.tcTeaBombCount += 1;
  }
  const recPlat = String(rec.ytPlatform || rec.platform || '').trim().toLowerCase();
  const recCh = String(rec.channelId || '').trim();
  const isOtherServiceRow =
    (recPlat && recPlat !== 'mixch') ||
    (recCh && /^(?:tc|tw|kk|sr|tt|ww|ab):/i.test(recCh)) ||
    (currency && currency !== 'MXCOIN');
  if (
    !isOtherServiceRow &&
    (currency === 'MXCOIN' || recCh.startsWith('mx:') || recPlat === 'mixch' || Boolean(rec.giftName || rec.ytGiftName))
  ) {
    const before = mxConsumption.giftCount + mxConsumption.unknownGiftCount;
    accumulateMixchGiftItem(mxConsumption, rec);
    addTallyPaid(t, mxConsumption.giftCount + mxConsumption.unknownGiftCount - before);
  }
  const isNonTiktokRow =
    (recPlat && recPlat !== 'tiktok') ||
    (recCh && /^(?:tc|tw|kk|sr|mx|ww|ab):/i.test(recCh)) ||
    (currency && currency !== 'TTCOIN');
  if (
    !isNonTiktokRow &&
    (currency === 'TTCOIN' || recCh.startsWith('tt:') || recPlat === 'tiktok' || Boolean(rec.giftName || rec.ytGiftName))
  ) {
    const before = ttConsumption.giftCount + ttConsumption.unknownGiftCount;
    accumulateTiktokGiftItem(ttConsumption, rec);
    addTallyPaid(t, ttConsumption.giftCount + ttConsumption.unknownGiftCount - before);
  }
  if (isSupportEventRow(rec)) {
    t.supportEventCount += 1;
    if (kind !== 'membership' && kind !== 'membership_gift') t.giftEventCount += 1;
  }
  if (kind === 'superchat') t.superchatCount += 1;
  else if (kind === 'sticker') t.stickerCount += 1;
  else if (kind === 'yt_gift') t.ytGiftCount += 1;
  else if (kind === 'membership' && isYtMemberMilestoneRow(rec)) t.memberMilestoneCount += 1;
  else if (kind === 'membership') {
    t.membershipCount += 1;
    if (rec.subEvent === 'resub') t.resubCount += 1;
    addTallySubTier(subTierCounts, rec.subTier, 1);
  } else if (kind === 'membership_gift') {
    const gc = rec.giftPartOf ? 0 : Number(rec.giftCount);
    const count = Number.isFinite(gc) ? Math.max(0, Math.floor(gc)) : 1;
    t.membershipGiftCount += count;
    addTallySubTier(subTierCounts, rec.subTier, count);
  } else if (kind === 'tw_raid') {
    t.raidCount += 1;
    if (Number.isFinite(amount) && amount > 0) t.raidViewers += Math.floor(amount);
  } else if (kind === 'kk_host') {
    t.hostCount += 1;
    if (Number.isFinite(amount) && amount > 0) t.hostViewers += Math.floor(amount);
  } else if (kind === 'mx_fan') {
    t.fanCount += 1;
  } else if (kind === 'follow') {
    t.followCount += 1;
  }
  return t;
}

/**
 * 記録の行から、画面に出してよい合計だけを数える。
 * membership_gift の giftCount が 0 の行は、まとめて贈った内訳なので足さない。
 * giftCount が無い行は 1 件。
 * @param {unknown} items
 */
export function tallySupportItems(items) {
  const t = createSupportTally();
  if (!Array.isArray(items)) return t;
  for (const item of items) addSupportTallyRow(t, item);
  return t;
}

/**
 * @param {string|{ platform?: unknown, id?: unknown, streamKey?: unknown, videoId?: unknown, hostname?: unknown, liveId?: unknown }} input
 * @returns {string}
 */
export function resolvePlatformId(input) {
  const src = typeof input === 'string' ? { platform: input } : (input || {});
  const explicit = String(src.platform || src.id || '').trim().toLowerCase();
  if (explicit === 'niconico' || explicit === 'youtube' || explicit === 'twitch' || explicit === 'kick' || explicit === 'abema'
    || explicit === 'whowatch' || explicit === 'showroom' || explicit === 'mixch' || explicit === 'tiktok' || explicit === 'twitcasting' || explicit === 'instagram') {
    return explicit;
  }
  const key = String(src.streamKey || src.videoId || '');
  if (/^ab\./i.test(key)) return 'abema';
  const host = String(src.hostname || '').toLowerCase();
  if (/(^|\.)abema\.tv$/.test(host)) return 'abema';
  const plat = platformOfStreamKey(key);
  if (plat) return plat.id;
  if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') return 'youtube';
  if (/^lv\d+$/i.test(String(src.liveId || '')) && !/^lv9\d{11}$/i.test(String(src.liveId || ''))) return 'niconico';
  return explicit || 'niconico';
}

/**
 * 「ギフト貢献度」の欄に、そのサービス公式の順位表(トップファン・Bits/KICKs ランキング)を入れているときの見出し。
 *   入れていないとき(アーカイブ等)は、このPCの記録から数えた「合計順」の見出しのまま。
 */
const OFFICIAL_MAIN_LABEL = Object.freeze({
  youtube: 'トップファン',
  twitch: 'Twitch 公式の Bits ランキング',
  kick: 'Kick 公式の KICKs ランキング',
});

/**
 * ニコ生以外で、ギフト欄の見出し。rankOfficial は公式の順位表を入れているときだけ。
 * 出典: extension-youtube/src の sr/mx/tt/tc-content-entry.js が YT_LEADERBOARD に渡す名前
 * （SHOWROOM 貢献ランキング、ミクチャ今月のファンランキング、TikTok 視聴者ランキング、ツイキャス サポーターランキング、
 * ふわっち今月のフォロワーランキング）。ふわっちのギフトはアイテム（streamPlatform.js の paid）。
 */
/** 公式の順位表を入れた欄の下の小さな文 */
const OFFICIAL_RANK_SUB = '配信ページの公式の値です。';

const FOREIGN_LANES = Object.freeze({
  // SHOWROOM の上の欄は summary_ranking(部屋の通算の pt)。部屋の画面の「貢献ユーザー」(イベントの分)は2つめの欄(2026-12-05 PC 実配信で別物と確認)。
  showroom: Object.freeze({ rank: 'ギフトの合計順', rankOfficial: '累計のギフトランキング', gift: 'ギフト' }),
  mixch: Object.freeze({ rank: 'ギフトの合計順', rankOfficial: '今月のファンランキング', gift: 'ギフト' }),
  tiktok: Object.freeze({ rank: 'ギフトの合計順', rankOfficial: '視聴者ランキング', gift: 'ギフト' }),
  twitcasting: Object.freeze({ rank: 'ギフトの合計順', rankOfficial: 'サポーターランキング', gift: 'ギフト' }),
  whowatch: Object.freeze({ rank: 'アイテムの合計順', rankOfficial: '今月のフォロワーランキング', gift: 'アイテム' }),
});

/**
 * @param {string} platformId
 * @param {{ officialBoard?: boolean }} [opts] officialBoard: ギフト貢献度の欄に公式の順位表を入れている
 */
export function platformSectionPlan(platformId, opts) {
  const id = resolvePlatformId(platformId);
  const official = opts?.officialBoard === true;
  const cap = platformCapability(id);
  if (id === 'niconico') {
    return {
      id,
      native: true,
      visitorCard: true,
      concurrentLabel: '推定同時接続',
      nameplate: true,
      commentPost: true,
      subBoard: false,
      hide: /** @type {string[]} */ ([]),
      note: '',
      trio: /** @type {{ rink: string, konta: string, tanu: string }|null} */ (null),
      sections: /** @type {Record<string, { show: boolean, label?: string, sub?: string }>} */ ({}),
    };
  }
  /** @type {Record<string, { show: boolean, label?: string, sub?: string }>} */
  const sections = {
    contributionRanking: { show: true },
    giftHistory: { show: true },
  };
  /** @type {{ rink: string, konta: string, tanu: string }|null} */
  let trio = { rink: 'りんく', konta: 'こん太', tanu: 'たぬ姉' };
  const concurrentLabel = cap.concurrentLabel || '視聴者数';
  const subBoard = 'officialSubBoard' in cap && cap.officialSubBoard === true;
  // 公式の順位表の合計は公式の行を足した数(このPCの記録ではない)。どちらも出ているときは分けて書く(2026-12-05 PC 実配信・SHOWROOM)。
  let note = official || subBoard
    ? '公式の数と公式の順位表は、配信ページが出している値です。それ以外の合計は、このPCの記録から数えています。'
    : '公式の数は、配信ページが出しているものだけです。合計は、このPCの記録から数えています。';
  const hide = NICONICO_ONLY_SECTIONS.filter((s) => !(subBoard && s === 'adRanking'));
  // 2つめの公式ランキングの欄: 前の配信で隠した印だけ外す(中身の有無で出すかはニコ生版の部品が決める)
  if (subBoard) sections.adRanking = { show: true };
  // 合計順の説明文は言葉の置き換え（公式ランキングの文）に任せる。ここで上書きすると消える。
  if (id === 'youtube') {
    sections.contributionRanking = {
      show: true,
      label: official ? OFFICIAL_MAIN_LABEL.youtube : 'スパチャの合計順',
    };
    sections.giftHistory = {
      show: true,
      label: 'スーパーチャット・ギフト',
      sub: 'このPCの記録です。',
    };
    trio = { rink: 'りんく（スパチャの合計順）', konta: 'こん太（メンバー加入）', tanu: 'たぬ姉（スーパーチャット・ギフト）' };
  } else if (id === 'twitch') {
    sections.contributionRanking = {
      show: true,
      label: official ? OFFICIAL_MAIN_LABEL.twitch : 'Bits・ギフトサブの合計順',
    };
    sections.giftHistory = {
      show: true,
      label: 'サブスク・ギフトサブ',
      sub: 'このPCの記録です。',
    };
    trio = { rink: 'りんく（Bits・ギフトサブ）', konta: 'こん太（サブスク）', tanu: 'たぬ姉（サブスク・ギフトサブ）' };
  } else if (id === 'kick') {
    sections.contributionRanking = {
      show: true,
      label: official ? OFFICIAL_MAIN_LABEL.kick : 'KICKs・ギフトサブの合計順',
    };
    sections.giftHistory = {
      show: true,
      label: 'ギフトサブ',
      sub: 'このPCの記録です。',
    };
    trio = { rink: 'りんく（KICKs・ギフトサブ）', konta: 'こん太（サブスク）', tanu: 'たぬ姉（ギフトサブ）' };
  } else if (id === 'abema') {
    note = '公式の視聴数とコメント数だけを出します。';
    sections.contributionRanking = { show: false };
    sections.giftHistory = { show: false };
    hide.push('contributionRanking', 'giftHistory');
    trio = { rink: 'りんく', konta: 'こん太', tanu: 'たぬ姉' };
  } else if (Object.prototype.hasOwnProperty.call(FOREIGN_LANES, id)) {
    // 見出しだけそのサービスの順位表の名前にする（欄の部品はニコ生版のまま。数は作らない）。
    const lane = FOREIGN_LANES[/** @type {keyof typeof FOREIGN_LANES} */ (id)];
    const rankOfficial = 'rankOfficial' in lane ? lane.rankOfficial : '';
    const rankLabel = official && rankOfficial ? rankOfficial : lane.rank;
    // 下の小さな文は欄の出どころに合わせる。最初の描画(extension/yt-loading-boot.js)は「このPCの記録です。」なので、
    //   公式の順位表を入れたら書き換える(見出しは「公式の…」なのに「このPCの記録です。」が残っていた・2026-12-05 PC 実配信)。
    sections.contributionRanking = { show: true, label: rankLabel, sub: official ? OFFICIAL_RANK_SUB : 'このPCの記録です。' };
    sections.giftHistory = { show: true, label: lane.gift, sub: 'このPCの記録です。' };
  }
  const known = Object.prototype.hasOwnProperty.call(PLATFORM_CAPABILITIES, id);
  return {
    id,
    native: false,
    visitorCard: cap.visitorCard === true,
    // なふだは能力表で true のサービスだけ。コメント欄は、送信口があるサービスだけ残す。
    nameplate: 'nameplate' in cap && cap.nameplate === true,
    commentPost: known && (!('commentPost' in cap) || cap.commentPost === true),
    concurrentLabel,
    subBoard,
    // 欄全体の見出し(ニコ生版は「公式の数字」)。公式の順位表が無く記録の合計順だけのときは「公式」と書かない(2026-12-05 PC 実配信・ふわっち)
    lanesTitle: official || id === 'abema' ? '公式の数字' : '応援の順位と記録',
    hide,
    note,
    trio,
    sections,
  };
}

/**
 * 過去の分を取り出す口が公開されていないサービス(開いた後に来た分しか数えられない)。
 *   2026-11-16 りんく「開く前の3時間ぶんもカウントできますか」→ Twitch のチャット接続・Kick のリアルタイム・
 *   YouTube のライブチャットは、つないだ後の分しか流さない。数をさかのぼれないので、数え始めた時刻を見える所に出す
 *   (どこからの正確な数かが分かれば、数字そのものは正確)。SHOWROOM・ミクチャは開いた時に過去分を取りに行っている。
 */
const SERVICE_NAME = Object.freeze({ twitch: 'Twitch', kick: 'Kick', youtube: 'YouTube', tiktok: 'TikTok' });

/**
 * 数え始めた時刻のチップ(例「13:02〜」)。時刻が分からなければ出さない(空の配列)。
 * 2026-12-29: 今(nowMs)が渡されて日本時間の日が違えば月日も付ける(「12/30 20:00〜」・大みそかの記録を元日に見ると「12/31 23:59〜」)。
 *   24時間を超える配信(年越しの耐久・YouTube の24時間配信)で、きのう 20:00 からの数が「20:00〜」=1時間前からの数に読めていた。
 *   チップは5列に並ぶ細い枠なので年は付けない(説明の「12月30日 20:00 に…」と同じく月日まで)。
 *   今を渡さない呼び出し(会場・マーケ分析)は今までどおり時刻だけ。
 * @param {string} id
 * @param {any} support
 * @param {number} [nowMs] 見ている今
 * @returns {Array<{ key: string, label: string, text: string, unit: string, placeholder: boolean, title: string }>}
 */
function countSinceChip(id, support, nowMs) {
  const at = num(support?.firstRecordedAt);
  if (at == null || at <= 0) return [];
  const d = jstParts(new Date(at)); // 日本時間(PC の時間帯によらない)
  const hm = `${d.hour}:${String(d.minute).padStart(2, '0')}`;
  const day = `${d.month}月${d.day}日`;
  const now = Number(nowMs) > 0 ? jstParts(new Date(Number(nowMs))) : null;
  const dayHead = !now || (now.year === d.year && now.month === d.month && now.day === d.day) ? '' : `${d.month}/${d.day} `;
  const svc = SERVICE_NAME[/** @type {keyof typeof SERVICE_NAME} */ (id)] || 'この配信サービス';
  return [{
    key: 'countSince',
    label: '記録の開始',
    text: `${dayHead}${hm}〜`,
    unit: '',
    placeholder: false,
    title: `${day} ${hm} にこのPCで記録を始めました。横の数字はこの時刻から後に来た分です。それより前の分は、${svc} が過去の分を出していないため数えられません。`,
  }];
}

/**
 * 推定のチップ。値があればその表示(ツイキャスは円と pt の最大2つ)、式があるのに 0 なら「推定 —」(placeholder)。
 *   ニコ生はここを通らない(0 のときは公式pt 待ちと区別できないので出さない・nicoEstimatedSpendChip.js)。
 * @param {string} id
 * @param {any} est formatEstimatedViewerSpendDisplays に渡す推定(null 可)
 * @param {string} [extraTitle] placeholder の説明に足す文(例: Bits は円にしていない)
 * @returns {Array<{ key: string, label: string, text: string, unit: string, placeholder: boolean, title: string }>}
 */
function estimateChips(id, est, extraTitle = '') {
  const disps = formatEstimatedViewerSpendDisplays(est);
  if (disps.length) {
    return disps.map((d) => ({
      key: d.key,
      label: d.label,
      text: d.text,
      unit: '',
      placeholder: false,
      title: extraTitle && d.key === 'estimatedViewerSpend' ? `${d.title}${extraTitle}` : d.title,
    }));
  }
  if (!ESTIMATED_VIEWER_SPEND_PLATFORMS.includes(id)) return [];
  return [{
    key: 'estimatedViewerSpend',
    label: ESTIMATED_VIEWER_SPEND_LABEL,
    text: '—',
    unit: '',
    placeholder: true,
    title: `${ESTIMATED_VIEWER_SPEND_EMPTY_TITLE}${extraTitle}`,
  }];
}

/** 受取（推定）のチップ。推定（視聴者の購入額）のすぐ後ろに置く(v0.1.2227) @param {string} id @param {any} support */
function takeHomeChip(id, support) {
  const d = formatStreamerTakeHomeDisplay(id, estimateStreamerTakeHomeJpy(id, support));
  return { key: d.key, label: d.label, text: d.text, unit: '', placeholder: d.placeholder, title: d.title };
}

/**
 * 数えた合計のチップ。まだ数えていなければ出さない(0 と「まだ数えていない」を混ぜない)。
 *   並び(v0.1.2207・全サービス共通): 推定 → そのサービスの単位の合計 → 件数 → 反応 → (公式の数) → 数え始め。
 *   数え始めは panelExtraChips が公式の数の後ろに回す。
 * @param {string} id
 * @param {any} support
 * @param {number} [nowMs] 見ている今(数え始めの月日)
 * @returns {Array<{ key: string, label: string, text: string, unit: string, placeholder: boolean, title: string }>}
 */
function supportChips(id, support, nowMs) {
  const base = supportChipsBase(id, support, nowMs);
  if (!base.length || !TAKE_HOME_CHIP_PLATFORMS.has(id)) return base;
  // 推定（視聴者の購入額・消費）の直後に受取（推定）を置く。率の無いサービスは理由つきの「—」(v0.1.2227)
  let at = 0;
  while (at < base.length && /^estimat/.test(base[at].key)) at += 1;
  return [...base.slice(0, at), takeHomeChip(id, support), ...base.slice(at)];
}

/** 受取（推定）のチップを出すサービス=応援を記録する全サービス。同じ場所(推定の後ろ・無ければ先頭)に置く。
 *   金額は公式の率・単価がある YouTube・Kick・Twitch だけ。ほかは「—（公式の率が非公開）」(2026-11-25 りんくさん決定)。
 *   ニコ生は横欄(nicoEstimatedSpendChip.js)・会場の帯(venueStatStrip.js)で同じ欄を出す。ABEMA は応援を記録しないので出さない。 */
const TAKE_HOME_CHIP_PLATFORMS = new Set(['youtube', 'twitch', 'kick', 'twitcasting', 'mixch', 'tiktok', 'showroom', 'whowatch']);

/** @param {string} id @param {any} support @param {number} [nowMs] 見ている今(数え始めの月日) */
function supportChipsBase(id, support, nowMs) {
  if (!support || support.ready !== true) return [];
  const amounts = support.amounts && typeof support.amounts === 'object' ? support.amounts : {};
  const native = support.nativeTotals && typeof support.nativeTotals === 'object' ? support.nativeTotals : {};
  /** @param {string} prefer @param {string} unit */
  const money = (prefer, unit) => {
    const codes = Object.keys(amounts).filter((c) => Number(amounts[c]) > 0);
    const main = prefer && Number(amounts[prefer]) > 0 ? prefer : (!prefer ? codes.sort((a, b) => Number(amounts[b]) - Number(amounts[a]))[0] : '');
    if (!main) return { text: '0', unit: unit || '', extra: '' };
    const formatted = formatMoney(Number(amounts[main]), main);
    const rest = codes.filter((c) => c !== main).map((c) => formatMoney(Number(amounts[c]), c).text);
    return { text: formatted.text, unit: formatted.unit || unit || '', extra: rest.length ? `ほか ${rest.join(' · ')}。通貨の換算はしていません。` : '' };
  };
  /** @param {string} key @param {string} label @param {string} text @param {string} unit @param {string} title */
  const chip = (key, label, text, unit, title) => ({ key, label, text, unit, placeholder: false, title });
  /** @param {string} code */
  const nativeTotal = (code) => formatInt(Math.max(0, Number(native[code]) || 0));
  // 新しいチップの単位は数のすぐ後ろに付ける(横欄で単位が別の行に落ちると「60」「コイン」と2行に割れる・officialChips と同じ)
  // 件数のチップは、会場の投げの演出と同じ決まりで数えた行数(isSupportEventRow・v0.1.2227)。
  //   前は値段の表で数えた行だけで、ツイキャスのお茶・SHOWROOM の一覧に無いギフトは演出が出ても件数が動かなかった
  const paidRows = Math.max(num(support.giftEventCount) || 0, num(support.paidGiftCount) || 0);
  const paidUnits = num(support.paidGiftUnits) || 0;
  const unitsNote = paidUnits > paidRows ? `個数にすると ${formatInt(paidUnits)} 個です。` : '';
  if (id === 'youtube') {
    const paid = money('', '');
    const count = (num(support.superchatCount) || 0) + (num(support.stickerCount) || 0);
    const cap = platformCapability(id);
    // superchatWhenPositive はスパチャの欄にだけ効く(推定の「—」は出す・v0.1.2207)
    const hideSuperchat = 'superchatWhenPositive' in cap && cap.superchatWhenPositive && paid.text === '0' && count === 0;
    const out = estimateChips(id, estimateYoutubeSupportSpendJpy(amounts));
    if (!hideSuperchat) {
      // ★v0.1.2227: 件数を添える。合計はいちばん多い通貨だけなので、ほかの通貨のスパチャ(メキシコの配信の USD 等)が来ても
      //   数字が動かなかった(投げと効果音は出るのに・2026-11-25 りんくさん)。件数は通貨によらず1件ごとに必ず増える
      // 2026-12-06: スーパーステッカーも同じ件数に入るので、あるときは同じ枠の中に「うちステッカー」を添える
      const stickers = num(support.stickerCount) || 0;
      const countText = `${formatInt(count)}件${stickers > 0 ? `（うちステッカー ${formatInt(stickers)}）` : ''}`;
      out.push(chip(
        'superchat',
        'スパチャ',
        count > 0 ? (paid.text === '0' ? countText : `${paid.text} · ${countText}`) : paid.text,
        paid.unit,
        `${RECORDED}スーパーチャット ${formatInt(support.superchatCount || 0)}・スーパーステッカー ${formatInt(support.stickerCount || 0)}。${paid.extra}`.trim(),
      ));
    }
    const members = num(support.membershipCount) || 0;
    const memberGifts = num(support.membershipGiftCount) || 0;
    if (members > 0) out.push(chip('members', 'メンバー加入', `${formatInt(members)}人`, '', RECORDED));
    // メンバー歴(「メンバー歴 12 か月」のチャット)は続けている人のお知らせ。加入とは別に数える
    const milestones = num(support.memberMilestoneCount) || 0;
    if (milestones > 0) out.push(chip('memberMilestones', YT_MEMBER_MILESTONE_LABEL, `${formatInt(milestones)}件`, '', `${RECORDED}メンバー歴（続けているメンバーのお知らせ）は、メンバー加入には数えていません。`));
    if (memberGifts > 0) out.push(chip('memberGifts', 'メンバーギフト', `${formatInt(memberGifts)}件`, '', RECORDED));
    // YouTube の「ギフト」(ジュエル)。会場では投げと効果音が出るのに、どの数字にも入っていなかった(v0.1.2227)。値段は出ないので件数だけ
    const ytGifts = num(support.ytGiftCount) || 0;
    if (ytGifts > 0) out.push(chip('ytGifts', 'ギフト', `${formatInt(ytGifts)}件`, '', `${RECORDED}YouTube のギフト（ジュエル）は値段が出ていないので、円にも推定にも入れていません。`));
    return out.concat(countSinceChip(id, support, nowMs));
  }
  if (id === 'twitch') {
    const bits = money('BITS', 'Bits');
    const tierCounts = support.subTierCounts && typeof support.subTierCounts === 'object'
      ? support.subTierCounts
      : { tier1: (num(support.membershipCount) || 0) + (num(support.membershipGiftCount) || 0), tier2: 0, tier3: 0, prime: 0 };
    const out = estimateChips(id, estimateTwitchSubSpendJpy(tierCounts), 'Bits は円にしていません。');
    const subs = num(support.membershipCount) || 0;
    const resubs = Math.min(num(support.resubCount) || 0, subs);
    out.push(
      chip('bits', 'Bits', bits.text, '', `${RECORDED}Bits は円にしていません。${bits.extra}`.trim()),
      // 2026-12-06: 新しいサブスクと継続(再サブ)を同じ枠の中で分ける(受信の subEvent で分かる分だけ)
      chip('subs', 'サブスク', resubs > 0 ? `${formatInt(subs)}（うち再サブ ${formatInt(resubs)}）` : formatInt(subs), '人', RECORDED),
      // 贈ったサブスクの数(5人へのまとめ贈り=5)。メンバーギフト・マーケの「ギフトサブ N件」と同じ「件」
      chip('gifts', 'ギフトサブ', formatInt(num(support.membershipGiftCount) || 0), '件', RECORDED),
      chip(
        'raids',
        'レイド',
        formatInt(num(support.raidCount) || 0),
        '回',
        `${RECORDED}届いた人数の合計 ${formatInt(num(support.raidViewers) || 0)} 人。`,
      ),
    );
    return out.concat(countSinceChip(id, support, nowMs));
  }
  if (id === 'kick') {
    const kicks = money('KICKS', 'KICKs');
    const out = estimateChips(
      id,
      estimateKickSubSpendJpy({ subCount: support.membershipCount, giftSubCount: support.membershipGiftCount }),
      'KICKs は円にしていません。',
    );
    out.push(
      chip('kicks', 'KICKs', kicks.text, '', `${RECORDED}KICKs は円にしていません。${kicks.extra}`.trim()),
      chip('subs', 'サブスク', formatInt(num(support.membershipCount) || 0), '人', RECORDED),
      chip('gifts', 'ギフトサブ', formatInt(num(support.membershipGiftCount) || 0), '件', RECORDED),
      chip(
        'hosts',
        'ホスト',
        `${formatInt(num(support.hostCount) || 0)}回`,
        '',
        `${RECORDED}届いた人数の合計 ${formatInt(num(support.hostViewers) || 0)} 人。`,
      ),
    );
    return out.concat(countSinceChip(id, support, nowMs));
  }
  if (id === 'twitcasting') {
    const out = estimateChips(id, estimateTwitcastingConsumptionPt(support.tcConsumption));
    out.push(chip('paidItems', 'アイテム（記録）', `${formatInt(paidRows)}件`, '', `${RECORDED}お茶も入っています。推定には、値段の分かるアイテムだけを入れています。${unitsNote}`));
    // v0.1.2289: お茶爆はアイテムの内訳(上の件数に含まれる・tcItemTally.js)。記録を読めたときだけ(0件も出す)
    out.push(chip('teaBombs', 'うちお茶爆（記録）', `${formatInt(Math.min(num(support.tcTeaBombCount) || 0, paidRows))}件`, '', `${RECORDED}お茶爆はアイテムの一部で、アイテム（記録）の件数に含まれています。`));
    return out;
  }
  if (id === 'mixch' || id === 'tiktok') {
    const est = id === 'mixch' ? estimateMixchCoinSpendJpy(support.mxConsumption) : estimateTiktokCoinSpendJpy(support.ttConsumption);
    const code = id === 'mixch' ? 'MXCOIN' : 'TTCOIN';
    const out = estimateChips(id, est);
    out.push(
      chip('nativeTotal', 'コイン（記録）', `${nativeTotal(code)}コイン`, '', `${RECORDED}ギフトのコインの合計です。コイン数が分からないギフトは入っていません。`),
      chip('paidGifts', 'ギフト', `${formatInt(paidRows)}件`, '', `${RECORDED}${unitsNote}`),
    );
    if (id === 'mixch') {
      const fans = num(support.fanCount) || 0;
      if (fans > 0) out.push(chip('fanSignups', 'ファン登録', `${formatInt(fans)}人`, '', RECORDED));
    } else {
      const follows = num(support.followCount) || 0;
      if (follows > 0) out.push(chip('follows', 'フォロー', `${formatInt(follows)}人`, '', RECORDED));
      // TikTok もコメントのソケットをつないだ後の分しか流さない(過去の分の口が無い)= 数え始めを出す
      return out.concat(countSinceChip(id, support, nowMs));
    }
    return out;
  }
  if (id === 'showroom') {
    return [
      chip('nativeTotal', 'ギフト（記録）', `${nativeTotal('SRPT')}pt`, '', `${RECORDED}SHOWROOM のギフトの pt です。円にはしていません。`),
      chip('paidGifts', 'ギフト', `${formatInt(paidRows)}件`, '', `${RECORDED}${unitsNote}`),
    ];
  }
  if (id === 'whowatch') {
    return [
      chip('nativeTotal', 'アイテム（記録）', `${nativeTotal('WWPT')}点`, '', `${RECORDED}ふわっちのアイテムの点（コメントの「(500点)」の数）の合計です。円にはしていません。点の出ないアイテム（表彰状など）は点に入らず、件数にだけ入ります。`),
      chip('paidGifts', 'アイテム', `${formatInt(paidRows)}件`, '', RECORDED),
    ];
  }
  return [];
}

/**
 * そのサービス特有の公式の数字(facts.official = platformStats.js が拾った値)のチップ。
 *   能力表の chips にある欄で、値が来ているものだけ出す(無い数字は枠ごと出さない・「推定」と書かない)。
 * @param {string} id
 * @param {any} official
 */
function officialChips(id, official) {
  const o = official && typeof official === 'object' ? official : null;
  if (!o) return [];
  const cap = platformCapability(id);
  const want = new Set(cap.chips || []);
  /** @type {Array<{ key: string, label: string, text: string, unit: string, placeholder: boolean, title: string }>} */
  const out = [];
  /** @param {string} key @param {string} label @param {number|null} n @param {string} unit @param {string} [extra] @param {string} [textOverride] */
  const add = (key, label, n, unit, extra = '', textOverride = '') => {
    if (!want.has(key) || n == null) return;
    // 単位は数のすぐ後ろに付ける(別の行に落ちると「4」「位」と2行に割れて読みにくい・2026-11-11 スクショで確認)
    out.push({ key, label, text: textOverride || `${formatInt(n)}${unit}`, unit: '', placeholder: false, title: `${OFFICIAL}${extra}`.trim() });
  };
  const eventName = typeof o.eventName === 'string' ? o.eventName : '';
  const events = Array.isArray(o.events) ? o.events : [];
  const eventsTitle = events.length > 1
    ? `出ているイベント: ${events.map((/** @type {any} */ e) => `${e.name}${e.group ? `(${e.group})` : ''} ${formatInt(Number(e.rank))}位`).join(' / ')}`
    : (eventName ? `イベント: ${eventName}` : '');
  const gap = num(o.eventGap);
  const remDays = num(o.eventRemainingDays);
  const rankN = num(o.eventRank);
  const srRankParts = [];
  if (id === 'showroom' && gap != null) srRankParts.push(`上+${formatInt(gap)}pt`);
  if (id === 'showroom' && remDays != null) srRankParts.push(`残${formatInt(remDays)}日`);
  const rankTextOverride = rankN != null && srRankParts.length ? `${formatInt(rankN)}位（${srRankParts.join('・')}）` : '';
  add('eventRank', 'イベント順位', rankN, '位', `${eventsTitle}${gap != null && id === 'showroom' ? ` 上の順位まで ${formatInt(gap)} pt。` : ''}${remDays != null && id === 'showroom' ? ` 残り ${formatInt(remDays)} 日。` : ''}`, rankTextOverride);
  add('eventPoint', 'イベントpt', num(o.eventPoint), 'pt', eventName ? `イベント: ${eventName}` : '');
  const qLv = num(o.questLevel);
  if (qLv != null) {
    const cur = num(o.questPoint);
    const goal = num(o.questGoal);
    add('quest', '目標', qLv, '', cur != null && goal != null ? `目標レベルまでの支援pt ${formatInt(cur)} / ${formatInt(goal)}。` : '', `Lv${formatInt(qLv)}`);
  }
  add('level', 'レベル', num(o.level), '', '', num(o.level) != null ? `Lv${formatInt(Number(o.level))}` : '');
  add('fans', 'ファン', num(o.fans), '人');
  // ミクチャの画面の言葉(2026-11-11 実ページ): スーパーファン=「ガチファン」、ランクは記号(B1 等)でその横がポイント
  add('superfans', 'ガチファン', num(o.superfans), '人');
  const bonus = num(o.superfanBonus);
  add('liverRank', 'ライバーランクpt', num(o.liverRankScore), '', `ランクの記号(B1 など)の横に出ているポイントです。${bonus != null ? `ガチファンボーナス ${formatInt(bonus)}%。` : ''}`);
  add('totalViews', '累計視聴', num(o.totalViews), '');
  add('commentTotal', 'コメント', num(o.commentTotal), '');
  add('moviePoint', 'MP', num(o.moviePoint), '');
  add('likes', likesLabelFor(id), num(o.likes), '');
  // 並びは能力表の順(そのサービスの画面で目に入る順)
  const order = [...want];
  return out.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}

/** 横の欄のこん太カードで、動画・録画の再生回数に使う見出し。 */
export const SIDE_PANEL_PLAYBACK_LABEL = '再生回数';

/**
 * 横の欄のこん太カードに出す数。正本はここ。
 * 動画・録画は公式の再生回数だけ。無ければ出さない。ライブの同時の数に再生回数は入れない。
 * ABEMA のライブだけ、ページの視聴数を見出し「視聴数」で出す。
 * @param {string} platformId
 * @param {any} facts
 * @param {unknown} officialViewerCount
 * @returns {{ kind: 'playback'|'live'|'empty', label: string, unit: string, value: number|null, text: string }}
 */
export function sidePanelKontaCount(platformId, facts, officialViewerCount) {
  const id = resolvePlatformId(platformId);
  const cap = platformCapability(id);
  const liveLabel = String(cap.concurrentLabel || '視聴者数');
  const liveUnit = 'countUnit' in cap ? String(cap.countUnit) : '人';
  if (isVideoVenueContentKind(facts?.contentKind)) {
    const views = num(facts?.viewCount);
    if (views == null) return { kind: 'empty', label: SIDE_PANEL_PLAYBACK_LABEL, unit: '回', value: null, text: '' };
    return { kind: 'playback', label: SIDE_PANEL_PLAYBACK_LABEL, unit: '回', value: views, text: formatInt(views) };
  }
  if ('headlineCount' in cap && cap.headlineCount === 'views') {
    const views = num(facts?.viewCount);
    if (views != null && views > 0) return { kind: 'live', label: liveLabel, unit: liveUnit, value: views, text: formatInt(views) };
    return { kind: 'live', label: liveLabel, unit: liveUnit, value: null, text: '' };
  }
  const viewers = num(officialViewerCount);
  if (viewers != null && viewers > 0) return { kind: 'live', label: liveLabel, unit: liveUnit, value: viewers, text: formatInt(viewers) };
  return { kind: 'live', label: liveLabel, unit: liveUnit, value: null, text: '' };
}

/**
 * 公式の小さいチップ(経過以外)。ABEMA のコメント数は公式の数があるときだけ。
 * @param {string} platformId
 * @param {any} facts
 * @param {number} [nowMs] 見ている今。渡すと、今日(日本時間)でない数え始めに月日を付ける(横の欄だけが渡す)
 */
export function panelExtraChips(platformId, facts, nowMs) {
  const id = resolvePlatformId(platformId);
  if (id === 'niconico') return [];
  // 並び(v0.1.2207): 推定・合計・件数・反応(記録) → 公式の数 → 数え始め。いちばん知りたい応援の数を先頭に。
  const support = supportChips(id, facts?.support, nowMs);
  const since = support.filter((c) => c.key === 'countSince');
  const officialList = officialChips(id, facts?.official);
  const capWant = new Set(platformCapability(id).chips || []);
  // YouTube ライブの高評価数(slotLikeCount → facts.likeCount)。値が無いときは出さない
  if (id === 'youtube' && capWant.has('likes') && facts?.contentKind !== 'video' && !officialList.some((c) => c.key === 'likes')) {
    const lk = num(facts?.likeCount);
    if (lk != null) officialList.push({ key: 'likes', label: '高評価', text: formatInt(lk), unit: '', placeholder: false, title: OFFICIAL });
  }
  // 全サービスの登録者・フォロワー・サポーター数(followerCountSample.js で取得済みの値。無ければ出さない)
  if (capWant.has('followers') && !officialList.some((c) => c.key === 'followers')) {
    const fc = num(facts?.followerCount);
    if (fc != null) {
      const noun = /** @type {Record<string, string>} */ (FOLLOWER_NOUN)[id] || 'フォロワー';
      const raw = typeof facts?.followerRaw === 'string' && facts.followerRaw.trim() ? facts.followerRaw.trim() : '';
      // ページが縮めて書いている数は縮めたまま出す(「44.2k」を 44,200人 と細かく見せない)
      const valText = formatFollowerSampleText({ count: fc, rounded: !!raw, raw }, raw ? 'ja-compact' : followerNotationOf(id));
      officialList.push({ key: 'followers', label: noun, text: valText, unit: '', placeholder: false, title: OFFICIAL });
    }
  }
  const chips = [...support.filter((c) => c.key !== 'countSince'), ...officialList, ...since];
  if (id === 'abema') {
    const n = num(facts?.commentCount);
    chips.push({
      key: 'comments',
      label: 'コメント',
      text: n == null ? LOADING : formatInt(n),
      unit: '',
      placeholder: n == null,
      title: OFFICIAL,
    });
  }
  // アーカイブの再生回数はこん太カード(sidePanelKontaCount)に出す。チップを足すと二重になる。
  // 終わった配信では、読めない数は待っても埋まらない。「読み込み中」のまま止めずに出さない
  if (facts?.contentKind === 'live_replay') {
    for (let i = chips.length - 1; i >= 0; i -= 1) if (chips[i].placeholder === true) chips.splice(i, 1);
  }
  if (id === 'youtube' && facts?.contentKind === 'video') {
    const n = num(facts?.commentCount ?? facts?.slotCommentCount);
    if (n != null) {
      chips.unshift({
        key: 'comments',
        label: 'コメント',
        text: formatInt(n),
        unit: '件',
        placeholder: false,
        title: 'いまページに出ているコメントの件数です（このPCの記録ではありません）。',
      });
    }
  }
  // v0.1.2375: YouTube の公式ハイプ ランク(順位が出ている動画だけ。無ければチップを作らない)
  if (id === 'youtube') {
    const rankChip = youtubeHypeRankChip(facts?.hypeRank);
    if (rankChip) chips.push({ ...rankChip, placeholder: false });
  }
  // v0.1.2367: YouTube 右の関連動画欄でライブ中（N人が視聴中）の件数。取れない・0件のときは出さない
  if (id === 'youtube') {
    const relLive = num(facts?.relatedLiveCount);
    if (relLive != null && relLive > 0) {
      chips.push({
        key: 'relatedLive',
        label: '関連でライブ中',
        text: formatInt(relLive),
        unit: '件',
        placeholder: false,
        title: '右の関連動画欄でいまライブ配信中の本数です（ページに出ている分だけ）。',
      });
    }
  }
  return chips;
}

/** @param {any} facts */
export function streamAgeTitle(facts) {
  if (facts?.streamAgeProvenance === 'official') return '配信ページの開始時刻からの経過です。';
  if (facts?.streamAgeProvenance === 'recorded') return '記録を始めた時刻からの経過です。配信ページの開始時刻が取れていないときの目安です。';
  return '';
}

/**
 * 会場の帯。ニコ生は null(今までの8つを使う)。
 * 視聴者数は公式の数だけ。推定(~)は公式の視聴者数として出さない。
 * @param {string} platformId
 * @param {{ records: { text: string, isPlaceholder: boolean }, concurrent: { text: string, isPlaceholder: boolean }, streamAge: { text: string, isPlaceholder: boolean }, facts?: any }} bag
 */
export function venueItemsForPlatform(platformId, bag) {
  const id = resolvePlatformId(platformId);
  if (id === 'niconico') return null;
  const plan = platformSectionPlan(id);
  const facts = bag?.facts && typeof bag.facts === 'object' ? bag.facts : {};
  // v0.1.2263(りんく「全部のサービスで」): 動画・録画のページの会場は、どのサービスも同じ形(再生・コメントだけ・動画のカードの数)。
  //   ライブ・アーカイブは下の今までの形のまま。
  // いま配信中でない動画・アーカイブは、チャットリプレイの有無に関係なく動画の帯(再生・コメント)。ライブの帯は変えない
  if (isVideoVenueContentKind(facts.contentKind)) return videoVenueItems(facts, id);
  const cap = platformCapability(id);
  // 視聴数のサービスは、同時接続(viewers)で視聴数の欄を埋めない。
  // YouTube の通常動画だけ、同じ欄を「再生」にして総再生を出す（ライブの同時視聴者数は変えない）。
  const viewLeak = id === 'youtube' && num(facts.viewers) != null && num(facts.viewCount) != null && num(facts.viewers) === num(facts.viewCount);
  const youtubeVideo = id === 'youtube' && (
    facts.contentKind === 'video' ||
    facts.contentKind === 'live_replay' ||
    facts.isLive === false ||
    viewLeak
  );
  // v0.1.2265: アーカイブ(live_replay)はどのサービスも「再生 N回」= ページの再生数だけ(前の同時視聴者数・画面の数で埋めない)
  const replay = facts.contentKind === 'live_replay';
  const playback = youtubeVideo || replay;
  const pageViews = ('headlineCount' in cap && cap.headlineCount === 'views') || playback;
  const fromFacts = pageViews ? num(facts.viewCount) : num(facts.viewers);
  const concText = String(bag?.concurrent?.text || '').trim();
  // ページに出ている数だけを出す。数でない文字(—・推定中・接続中・読み込み中 等)や推定(~)は「読み込み中」にまとめる。
  // 視聴数の欄は、同時接続の文字でも埋めない（別の数を視聴数と書かない）。
  const concIsCount = pageViews
    ? false
    : (/^[\d,]+$/.test(concText) && bag?.concurrent?.isPlaceholder !== true);
  const viewer = fromFacts != null
    ? { text: formatInt(fromFacts), isPlaceholder: false }
    : (concIsCount ? { text: concText, isPlaceholder: false } : { text: LOADING, isPlaceholder: true });
  const rawAge = bag.streamAge || { text: LOADING, isPlaceholder: true };
  // 開始時刻が無いのに「0分」になるのを、公式の開始時刻があるとき以外は出さない。
  const age = rawAge.text === '0分' && facts.streamAgeProvenance !== 'official'
    ? { text: LOADING, isPlaceholder: true }
    : rawAge;
  /** @type {Array<{ key: string, label: string, text: string, unit: string, isPlaceholder: boolean, face: ''|'link'|'konta'|'tanu', title: string }>} */
  const items = [
    {
      key: 'records',
      label: '記録',
      text: bag.records.text,
      unit: bag.records.isPlaceholder ? '' : '件',
      isPlaceholder: bag.records.isPlaceholder,
      face: 'link',
      title: 'このPCに記録した件数です。',
    },
    {
      key: 'concurrent',
      label: playback ? '再生' : plan.concurrentLabel,
      text: viewer.text,
      unit: viewer.isPlaceholder ? '' : (playback ? '回' : ('countUnit' in cap ? cap.countUnit : '人')),
      isPlaceholder: viewer.isPlaceholder,
      face: 'konta',
      title: OFFICIAL,
    },
    {
      key: 'streamAge',
      label: '経過',
      text: age.text,
      unit: '',
      isPlaceholder: age.isPlaceholder,
      face: '',
      title: age.isPlaceholder ? '' : streamAgeTitle(facts),
    },
  ];
  // v0.1.2265: アーカイブ(live_replay)はいま配信中ではない。経過は出さず、読めない再生数も「読み込み中」で止めずに隠す(どのサービスも同じ)
  if (replay) {
    for (let i = items.length - 1; i >= 0; i -= 1) {
      if (items[i].key === 'streamAge' || (items[i].key === 'concurrent' && items[i].isPlaceholder)) items.splice(i, 1);
    }
  }
  for (const chip of panelExtraChips(id, facts)) {
    if (chip.key === 'views') continue; // 会場の帯では再生は「再生」の欄(concurrent)に出す(二重にしない)
    items.push({
      key: chip.key,
      label: chip.label,
      text: chip.text,
      unit: chip.placeholder ? '' : (chip.unit || ''),
      isPlaceholder: chip.placeholder === true,
      face: '',
      title: chip.title || '',
    });
  }
  return items;
}

/**
 * v0.1.2263(りんく 11-27「会場モードでもコメント確認できるようにしたい」・11-28「全部のサービスで」): 動画・録画のページの会場の帯。
 *   ライブだけの数(経過・推定・受取・数え始め)は出さない。再生と、読み込んだ記録と、ページのコメント数(動画のカードの数)。
 *   記録が無いときは記録の欄を出さない（公式のコメント数で埋めない）。
 *   読めない数は出さない(「再生 読み込み中」のまま止めない・動画の再生数は1回読めば変わらないので、待っても埋まらないことがある)。
 * @param {any} facts
 * @param {string} [platformId]
 */
export function videoVenueItems(facts, platformId = facts?.platform) {
  /** @type {Array<{ key: string, label: string, text: string, unit: string, isPlaceholder: boolean, face: ''|'link'|'konta'|'tanu', title: string }>} */
  const items = [];
  const views = num(facts?.viewCount);
  if (views != null) {
    items.push({ key: 'concurrent', label: '再生', text: formatInt(views), unit: '回', isPlaceholder: false, face: 'konta', title: OFFICIAL });
  }
  // 記録は読み込んだ件数だけ。公式のコメント数（commentCount）では埋めない。
  const loaded = num(facts?.readComments);
  if (loaded != null && loaded > 0) {
    items.push({
      key: 'records',
      label: '記録',
      text: formatInt(loaded),
      unit: '件',
      isPlaceholder: false,
      face: 'link',
      title: 'このPCに読み込んだコメントの件数です（ページの公式の件数ではありません）。',
    });
  }
  const n = num(facts?.commentCount ?? facts?.slotCommentCount);
  if (n != null) {
    items.push({
      key: 'comments',
      label: 'コメント',
      text: formatInt(n),
      unit: '件',
      isPlaceholder: false,
      face: '',
      title: 'いまページに出ているコメントの件数です（このPCの記録ではありません）。',
    });
  }
  const official = officialMetricsFromFacts(facts, { platform: String(facts?.platform || '').trim(), contentKind: 'video' });
  const likeN = officialMetricValue(official.likes);
  if (likeN != null) {
    items.push({
      key: 'likes',
      label: likesLabelFor(platformId),
      text: formatInt(likeN),
      unit: OFFICIAL_METRIC_UNITS.likes,
      isPlaceholder: false,
      face: '',
      title: `ページに出ている公式の${likesLabelFor(platformId)}です（このPCの記録ではありません）。`,
    });
  }
  // v0.1.2375: 公式のハイプ ランクがあるときは、ポイントの代わりに順位を出す(無ければ今までどおりポイント)
  const hypeRankChip = youtubeHypeRankChip(facts?.hypeRank);
  if (hypeRankChip) items.push({ ...hypeRankChip, isPlaceholder: false, face: '' });
  const hypeN = hypeRankChip ? null : officialMetricValue(official.hype);
  if (hypeN != null) {
    items.push({
      key: 'hype',
      label: OFFICIAL_METRIC_LABELS.hype,
      text: formatInt(hypeN),
      unit: OFFICIAL_METRIC_UNITS.hype,
      isPlaceholder: false,
      face: '',
      title: 'ページに出ている公式のハイプポイントです（このPCの記録ではありません）。',
    });
  }
  const plat = String(facts?.platform || '').trim().toLowerCase();
  const bookmarkN = officialMetricValue(official.bookmarks);
  if (bookmarkN != null) {
    const bmLabel = plat === 'tiktok' ? '保存' : OFFICIAL_METRIC_LABELS.bookmarks;
    items.push({
      key: 'bookmarks',
      label: bmLabel,
      text: formatInt(bookmarkN),
      unit: OFFICIAL_METRIC_UNITS.bookmarks,
      isPlaceholder: false,
      face: '',
      title: `ページに出ている公式の${bmLabel}です（このPCの記録ではありません）。`,
    });
  }
  const adN = officialMetricValue(official.ads);
  if (adN != null) {
    items.push({
      key: 'ads',
      label: 'ニコニ広告',
      text: formatInt(adN),
      unit: 'pt',
      isPlaceholder: false,
      face: '',
      title: 'ページに出ている公式のニコニ広告ポイントです（このPCの記録ではありません）。',
    });
  }
  const giftN = officialMetricValue(official.gifts);
  if (giftN != null) {
    items.push({
      key: 'gifts',
      label: OFFICIAL_METRIC_LABELS.gifts,
      text: formatInt(giftN),
      unit: OFFICIAL_METRIC_UNITS.gifts,
      isPlaceholder: false,
      face: '',
      title: 'いまページに出ているギフトの件数です（このPCの記録ではありません）。',
    });
  }
  const shareN = num(official.extras && official.extras.shares);
  if (shareN != null) {
    items.push({
      key: 'shares',
      label: 'シェア',
      text: formatInt(shareN),
      unit: '回',
      isPlaceholder: false,
      face: '',
      title: 'ページに出ている公式のシェアです（このPCの記録ではありません）。',
    });
  }
  const mpN = num(official.extras && official.extras.mp);
  if (mpN != null) {
    items.push({
      key: 'mp',
      label: 'MP',
      text: formatInt(mpN),
      unit: '',
      isPlaceholder: false,
      face: '',
      title: 'ページに出ている公式のMPです（このPCの記録ではありません）。',
    });
  }
  const supporterN = num(official.extras && official.extras.supporters);
  if (supporterN != null) {
    items.push({
      key: 'supporters',
      label: 'サポーター',
      text: roundedPeopleText(facts?.broadcasterCount, supporterN) || formatInt(supporterN),
      unit: '',
      isPlaceholder: false,
      face: '',
      title: 'いまページに出ているサポーターの件数です（このPCの記録ではありません）。',
    });
  }
  const followerN = supporterN == null ? num(official.extras && official.extras.followers) : null;
  if (followerN != null) {
    const noun = /** @type {Record<string, string>} */ (FOLLOWER_NOUN)[plat] || 'フォロワー';
    const roundedText = roundedPeopleText(facts?.broadcasterCount, followerN);
    items.push({
      key: 'followers',
      label: noun,
      text: roundedText || formatInt(followerN),
      unit: roundedText ? '' : '人',
      isPlaceholder: false,
      face: '',
      title: `ページに出ている公式の${noun}数です（このPCの記録ではありません）。`,
    });
  }
  const relLiveN = num(facts?.relatedLiveCount);
  if (relLiveN != null && relLiveN > 0) {
    items.push({
      key: 'relatedLive',
      label: '関連でライブ中',
      text: formatInt(relLiveN),
      unit: '件',
      isPlaceholder: false,
      face: '',
      title: '右の関連動画欄でいまライブ配信中の本数です（ページに出ている分だけ）。',
    });
  }
  return items;
}

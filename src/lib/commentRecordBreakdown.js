/**
 * v0.1.627: コメント記録カードの「内訳」表示用・純関数。
 *
 * ユーザー証言「コメント記録の数があわないし、何処に反映されているかわからない レポートとPOPに」
 * の解消用。`公式 N / 記録 M` の M が何で構成されているかを目に見える形で出すための集計。
 *
 * 設計判断:
 *   - ギフト/広告(nicoad) は persistableCommentRow.js:32-36 で**保存時点で除外済み**のため、
 *     記録には含まれない。よって本関数の対象は「保存された後の rows」のみ。
 *   - 内訳カテゴリ:
 *       normal           - 通常コメント(一般人 + 配信者本人含む応援系)
 *       interestArrival  - ニコ生の来場通知（好きなタグ・大百科・放送者の好み・放送者のサポーター）。
 *                          公式どうしは時刻が違えばそれぞれ。約2秒で1回なのは公式と画面の二重だけ。
 *       followNotice     - フォロー通知(ページが出したときだけ。コメント件数には入れない)
 *       otherSystem      - その他システムメッセージ(運営アナウンス等)
 *       paid             - ニコ生以外でコメントと同じ記録に入る有料の応援(TikTok のギフト・YouTube のスパチャ・
 *                          メンバー・Twitch の Bits 等)。ニコ生のギフトは記録に入らないので 0 のまま。
 *                          以前は「通常」に数えていた(2026-12-05 TikTok 実ページ: 記録41のうちギフト37が「通常 41」)。
 *       event            - お金ではない応援の知らせ(Twitch のレイド・ポイント交換・ハイプトレイン、Kick のホスト、ミクチャのファン登録等)。
 *                          2026-12-06 まで「通常」(コメント)に数えていた。
 *   - 有料と知らせは、表示のとき各サービスの言葉で種類ごとに分ける(recordRowSupportLabel・りんく 2026-12-06
 *     「コメントと返信わけたように 分けたほうがいい要素あれば対応して」)。
 *   - 「ギフト・広告は別カウント」をユーザーに明示するため、合計テキスト表示側で
 *     "ギフト・広告は別カードを参照" を出すのが UX 上の正解。
 *
 * @module commentRecordBreakdown
 */

import { createArrivalNoticeGate, niconicoArrivalSentence } from './arrivalNoticeRows.js';
import { YT_MEMBER_MILESTONE_LABEL } from './youtube/ytMembershipEvent.js';

/** 記録の行の kind のうち、有料の応援(ギフト等)。どのサービスの入口もこの名前で書く。 */
const PAID_ROW_KINDS = new Set(['superchat', 'sticker', 'superthanks', 'membership', 'membership_gift', 'yt_gift']);

/** 記録の行の kind のうち、お金ではない応援の知らせ。 */
const EVENT_ROW_KINDS = new Set(['tw_raid', 'tw_reward', 'tw_hype', 'tw_milestone', 'tw_prediction', 'kk_host', 'kk_reward', 'mx_fan']);

/**
 * 有料・知らせの行の、そのサービスでの呼び名。kind の名前はどのサービスも同じ(superchat 等)なので、行のサービスで引く。
 */
const SUPPORT_ROW_LABEL = /** @type {Readonly<Record<string, Readonly<Record<string, string>>>>} */ (Object.freeze({
  youtube: Object.freeze({ superchat: 'スーパーチャット', sticker: 'スーパーステッカー', superthanks: 'Super Thanks', membership: 'メンバー加入', membership_gift: 'メンバーギフト', yt_gift: 'ギフト' }),
  twitch: Object.freeze({ superchat: 'Bits', membership: 'サブスク', membership_gift: 'ギフトサブ', tw_raid: 'レイド', tw_reward: 'ポイント交換', tw_hype: 'ハイプトレイン', tw_milestone: '連続視聴の記念', tw_prediction: '予想' }),
  kick: Object.freeze({ superchat: 'KICKs', membership: 'サブスク', membership_gift: 'ギフトサブ', kk_host: 'ホスト', kk_reward: 'リワード' }),
  showroom: Object.freeze({ superchat: 'ギフト' }),
  mixch: Object.freeze({ superchat: 'ギフト', mx_fan: 'ファン登録' }),
  tiktok: Object.freeze({ superchat: 'ギフト' }),
  twitcasting: Object.freeze({ superchat: 'アイテム' }),
  whowatch: Object.freeze({ superchat: 'アイテム' }),
}));

/** channelId の頭の印 → サービス(exportStoredComments.js と同じ印) */
const CHANNEL_PREFIX_PLATFORM = /** @type {Readonly<Record<string, string>>} */ (Object.freeze({
  mx: 'mixch', tc: 'twitcasting', tw: 'twitch', kk: 'kick', sr: 'showroom', tt: 'tiktok', ww: 'whowatch', ab: 'abema', ig: 'instagram',
}));

/**
 * 行のサービス。書いてある名前 → channelId の印 → YouTube のチャンネル(UC…)の順。分からなければ ''(呼び名で分けない)。
 * @param {any} c
 */
function recordRowPlatform(c) {
  const named = String(c.ytPlatform || c.platform || '').trim().toLowerCase();
  if (named) return named;
  const ch = String(c.channelId || '').trim();
  const m = /^([a-z]{2}):/.exec(ch);
  if (m) return CHANNEL_PREFIX_PLATFORM[m[1]] || '';
  return /^UC[\w-]{20,}$/.test(ch) ? 'youtube' : '';
}

/**
 * 有料・知らせの行の呼び名。分からない組み合わせは ''(呼び出し側はまとめの名前で出す)。
 * @param {unknown} row
 * @returns {string}
 */
export function recordRowSupportLabel(row) {
  const c = /** @type {any} */ (row && typeof row === 'object' ? row : {});
  const kind = String(c.ytKind || c.kind || '');
  const plat = recordRowPlatform(c);
  // Twitch は受信の時点で新しいサブスクと継続(再サブ)を区別している(twIrcParse.js の subEvent)
  if (plat === 'twitch' && kind === 'membership' && c.subEvent === 'resub') return '再サブ';
  // YouTube のメンバー歴(「メンバー歴 12 か月」のチャット)は加入ではない(ytMembershipEvent.js)
  if (plat === 'youtube' && kind === 'membership' && c.subEvent === 'resub') return YT_MEMBER_MILESTONE_LABEL;
  return SUPPORT_ROW_LABEL[plat]?.[kind] || '';
}

/** @param {unknown} kind */
export function isPaidRecordKind(kind) {
  return PAID_ROW_KINDS.has(String(kind || ''));
}

/** お金ではない知らせ(レイド・ポイント交換・連続視聴の記念・フォローなど)の kind か。 @param {unknown} kind */
export function isEventRecordKind(kind) {
  return kind === 'follow' || EVENT_ROW_KINDS.has(String(kind || ''));
}

/**
 * @typedef {{
 *   total: number,
 *   normal: number,
 *   interestArrival: number,
 *   followNotice: number,
 *   otherSystem: number,
 *   paid?: number,
 *   event?: number,
 *   paidParts?: ReadonlyArray<readonly [string, number]>,
 *   eventParts?: ReadonlyArray<readonly [string, number]>
 * }} CommentRecordBreakdown
 */

/**
 * 保存されたコメント配列の内訳を集計する。
 *
 * @param {readonly object[]} comments 保存後の rows(各々 `{text, commentType?, isSystem?}` を持つ想定)
 * @returns {CommentRecordBreakdown}
 */
export function summarizeCommentRecordBreakdown(comments) {
  let interestArrival = 0;
  let followNotice = 0;
  let otherSystem = 0;
  let normal = 0;
  let paid = 0;
  let event = 0;
  const total = Array.isArray(comments) ? comments.length : 0;
  if (!total) {
    return { total: 0, normal: 0, interestArrival: 0, followNotice: 0, otherSystem: 0, paid: 0, event: 0 };
  }
  const arrivalGate = createArrivalNoticeGate();
  for (const c of comments) {
    if (!c || typeof c !== 'object') continue;
    const arrival = arrivalGate.accept(c);
    if (arrival === 'count') {
      interestArrival += 1;
      continue;
    }
    if (arrival === 'dup') continue;
    const commentType = /** @type {any} */ (c).commentType;
    const kind = String(/** @type {any} */ (c).ytKind || /** @type {any} */ (c).kind || '');
    if (commentType === 'followNotice' || kind === 'follow') {
      followNotice += 1;
      continue;
    }
    if (isPaidRecordKind(kind)) {
      paid += 1;
      continue;
    }
    if (EVENT_ROW_KINDS.has(kind)) {
      event += 1;
      continue;
    }
    const isSystem = /** @type {any} */ (c).isSystem === true;
    if (commentType === 'generalSystemMessage' || isSystem) {
      otherSystem += 1;
      continue;
    }
    normal += 1;
  }
  return { total, normal, interestArrival, followNotice, otherSystem, paid, event };
}

/**
 * v0.1.2256: 記録の1行を内訳の分類に振り分ける(記録の行ごとの正本・summarizeCommentRecordBreakdown と同じ判定)。
 *   来場の二重受信(約2秒の窓)も、記録に入っている1行なので「興味来場」に数える(内訳の合計=記録の数)。
 * @param {unknown} row
 * @returns {'interestArrival'|'followNotice'|'otherSystem'|'paid'|'event'|'normal'}
 */
export function classifyRecordRow(row) {
  const c = /** @type {any} */ (row && typeof row === 'object' ? row : {});
  if (niconicoArrivalSentence(c)) return 'interestArrival';
  const kind = String(c.ytKind || c.kind || '');
  if (c.commentType === 'followNotice' || kind === 'follow') return 'followNotice';
  if (isPaidRecordKind(kind)) return 'paid';
  if (EVENT_ROW_KINDS.has(kind)) return 'event';
  if (c.commentType === 'generalSystemMessage' || c.isSystem === true) return 'otherSystem';
  return 'normal';
}

/**
 * 人の発言ではない知らせの行か(ニコ生の来場のお知らせ・フォロー・レイドや連続視聴の記念などの知らせ・運営のお知らせ)。
 *   記録の内訳(classifyRecordRow)で「通常」でも「有料」でもない行。保存した行は書き換えない。
 * @param {unknown} row
 * @returns {boolean}
 */
export function isNoticeRecordRow(row) {
  const k = classifyRecordRow(row);
  return k !== 'normal' && k !== 'paid';
}

/**
 * 内訳を popup の sub 行用テキストに整形する。0 件カテゴリは省略。
 * v0.1.628: 「全部 normal なら空文字」設計を撤廃(ユーザー証言「何処に反映されているか
 *   わからない」)。total > 0 なら常に「内訳: 通常 N」だけでも出して、機能の有無を
 *   ユーザーが確認できるようにする。
 * v0.1.685: broadcasterCount を受け取り「配信者 N」を表示。配信者コメントは記録に保存
 *   されるが表示から除外されるため、countToShow との差がユーザーに不透明だった問題を解消。
 *
 * @param {CommentRecordBreakdown} breakdown
 * @param {{ broadcasterCount?: number }} [opts]
 * @returns {string}
 */
export function formatCommentRecordBreakdownLine(breakdown, opts = {}) {
  if (!breakdown || breakdown.total <= 0) return '';
  /** @type {string[]} */
  const parts = [];
  if (breakdown.normal > 0) parts.push(`通常 ${breakdown.normal.toLocaleString('ja-JP')}`);
  pushSupportParts(parts, Number(breakdown.paid) || 0, breakdown.paidParts, 'ギフト等');
  pushSupportParts(parts, Number(breakdown.event) || 0, breakdown.eventParts, '応援の知らせ');
  if (breakdown.interestArrival > 0) {
    parts.push(`興味来場 ${breakdown.interestArrival.toLocaleString('ja-JP')}`);
  }
  if (breakdown.followNotice > 0) {
    parts.push(`フォロー通知 ${breakdown.followNotice.toLocaleString('ja-JP')}`);
  }
  if (breakdown.otherSystem > 0) {
    parts.push(`システム ${breakdown.otherSystem.toLocaleString('ja-JP')}`);
  }
  const bc = Number(opts && opts.broadcasterCount);
  if (Number.isFinite(bc) && bc > 0) {
    parts.push(`配信者 ${bc.toLocaleString('ja-JP')}`);
  }
  if (!parts.length) return '';
  return `内訳: ${parts.join(' / ')}`;
}

/**
 * 有料・知らせを種類ごとに足す。種類ごとの数の合計がまとめの数と同じときだけ分ける(違うときはまとめの名前で1つ)。
 * @param {string[]} parts
 * @param {number} total
 * @param {ReadonlyArray<readonly [string, number]> | undefined} split
 * @param {string} fallbackLabel
 */
function pushSupportParts(parts, total, split, fallbackLabel) {
  if (!(total > 0)) return;
  const list = Array.isArray(split) ? split.filter(([, n]) => n > 0) : [];
  if (list.length && list.reduce((a, [, n]) => a + n, 0) === total) {
    for (const [label, n] of list) parts.push(`${label} ${n.toLocaleString('ja-JP')}`);
    return;
  }
  parts.push(`${fallbackLabel} ${total.toLocaleString('ja-JP')}`);
}

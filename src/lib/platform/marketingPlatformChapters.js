/**
 * ニコ生以外のマーケHTMLに足す章。見た目のクラスは既存の mkt-* を使う。
 * 数は渡された記録にあるものだけ。円は公式の値段が確認済みのものだけ「推定（視聴者の購入額）」として出典つきで出す。
 */

import { escapeHtml } from '../htmlEscape.js';
import { marketingSpanDisplay } from '../marketingTimeSpan.js';
import {
  ESTIMATED_VIEWER_SPEND_LABEL,
  ESTIMATED_VIEWER_SPEND_EMPTY_NOTE,
  ESTIMATED_VIEWER_SPEND_PLATFORMS
} from '../estimatedViewerSpend.js';
import { maskLabelForShare } from '../privacyDisplay.js';
import { isMarketingSupportRow } from '../marketingAggregate.js';
import { isNoticeRecordRow } from '../commentRecordBreakdown.js';
import { GIFT_MOMENT_FORBIDDEN_WORDS } from '../giftMomentAnalytics.js';
import { panelExtraChips } from './platformMetrics.js';
import { analyzeSupportArrivals } from './supportArrival.js';
import { currencyUnit } from '../reportMoneyText.js';
import { isYtMemberMilestoneRow, ytMembershipRowLabel, YT_MEMBER_MILESTONE_LABEL } from '../youtube/ytMembershipEvent.js';
import { ytMembershipGiftUnits } from '../youtube/ytMembershipGift.js';
import { kickRowSubEvent } from '../kick/kickChatParse.js';
import { giftCountText } from '../giftLedgerItemLabel.js';
import { followerKpiTexts } from './followerCountSample.js';
import { splitKpiText, orderKpiCards, kpiCardHtml } from '../kpiValueSplit.js';
import { followerSeriesForPlatform } from './followerSampleStore.js';
import { buildSpeechReactionBuckets, readSpeechLog, speechBefore, speechCovered } from './speechTranscript.js';

const FLOW_CAP = 24;
const WORD_CONTEXT_MAX_COMMENTS = 4000;
const WINDOW_MS = 5 * 60_000;

/**
 * @param {number} ms
 */
function clock(ms) {
  if (!(ms > 0)) return '';
  return new Date(ms).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });
}

/**
 * @param {Array<Record<string, unknown>>} comments
 * @param {{ giftWord: string }} view
 * @param {{ maskShare?: boolean }} [opts] maskShare: 共有用に表示名を伏せる(ほかの章と同じ伏せ字)
 */
export function sectionSupportFlowHtml(comments, view, opts = {}) {
  const mask = opts?.maskShare === true;
  if (!view) return '';
  const rows = Array.isArray(comments) ? comments : [];
  /** @type {Array<Record<string, unknown>>} */
  const support = [];
  /** @type {Array<Record<string, unknown>>} */
  const speech = [];
  for (const c of rows) {
    if (isMarketingSupportRow(c)) support.push(c);
    else if (c && String(c.text || '').trim()) speech.push(c);
  }
  if (!support.length) return '';
  const events = support
    .slice()
    .sort((a, b) => (Number(a.capturedAt) || 0) - (Number(b.capturedAt) || 0))
    .slice(0, FLOW_CAP);
  const withWords = speech.length > 0 && speech.length <= WORD_CONTEXT_MAX_COMMENTS;
  /** @type {Array<Record<string, unknown>> | null} */
  const speechSorted = withWords
    ? speech.slice().sort((a, b) => (Number(a.capturedAt) || 0) - (Number(b.capturedAt) || 0))
    : null;
  /** @type {Map<string, Record<string, unknown>>} */
  const firstByUser = new Map();
  if (speechSorted) {
    for (const c of speechSorted) {
      const uid = String(c.userId || '').trim();
      if (!uid || firstByUser.has(uid)) continue;
      firstByUser.set(uid, c);
    }
  }
  const items = events.map((ev) => {
    const uid = String(ev.userId || '').trim();
    const rawName = String(ev.nickname || ev.name || '').trim();
    const name = rawName ? (mask ? maskLabelForShare(rawName) : rawName) : '名前なし';
    const when = clock(Number(ev.capturedAt) || 0);
    const what = String(ev.text || ev.ytGiftName || view.giftWord || '').trim();
    const first = uid ? firstByUser.get(uid) : null;
    const firstAt = first ? Number(first.capturedAt) || 0 : 0;
    const firstBit = first
      ? `最初のコメントは ${clock(firstAt)}`
      : 'この記録では、その前のコメントは見えていません';
    let near = '';
    if (speechSorted && (Number(ev.capturedAt) || 0) > 0) {
      const t = Number(ev.capturedAt);
      const bits = [];
      for (const c of speechSorted) {
        const ct = Number(c.capturedAt) || 0;
        if (ct < t - WINDOW_MS) continue;
        if (ct > t) break;
        const text = String(c.text || '').trim();
        if (text) bits.push(text);
        if (bits.length >= 3) break;
      }
      if (bits.length) near = `直前に見えていたコメント: ${bits.join(' / ')}`;
    }
    return `<li>${escapeHtml([when, name, what, firstBit, near].filter(Boolean).join(' · '))}</li>`;
  });
  const note = '推定（同じ時間に起きたこと・原因とは限らない）。';
  for (const word of GIFT_MOMENT_FORBIDDEN_WORDS) {
    if (note.includes(word)) return '';
  }
  const more = support.length > events.length
    ? `<p class="mkt-note">表示は ${events.length} 件まで（記録 ${support.length} 件）。</p>`
    : '';
  return `<section class="mkt-section" id="mkt-support-flow">
<h2>登録・応援してくれた人の流れ</h2>
<p class="mkt-note">${escapeHtml(note)}</p>
<ul class="mkt-mini-stats">${items.join('')}</ul>
${more}
</section>`;
}

/** パーサが kind として残しているものだけ。無い kind は数えない。 */
/** @type {Readonly<Record<string, string>>} */
const EXTRA_KIND_LABEL = Object.freeze({
  yt_gift: '新しいギフト',
  sticker: 'ステッカー',
  tw_milestone: '連続視聴の記念',
  tw_reward: 'ポイント交換',
  tw_hype: 'ハイプトレイン',
  kk_reward: 'リワード',
  mx_fan: 'ファン登録',
});

/** 記録の通貨コードを、そのサービスの単位の名前にする。知らないコードはそのまま出す。 */
/** @type {Readonly<Record<string, string>>} */
const CURRENCY_LABEL = Object.freeze({
  JPY: '円の合計（記録）',
  USD: 'USD の合計（記録）',
  BITS: 'Bits の合計（記録）',
  KICKS: 'KICKs の合計（記録）',
  WWPT: 'アイテムの点（記録）',
  WWITEM: 'アイテム（個・以前の記録）',
  SRPT: 'ギフトpt（記録）',
  MXCOIN: 'コイン（記録）',
  TTCOIN: 'コイン（記録）',
  TCSCORE: 'スコア（記録）',
});

/** ギフト名の横に付ける、そのサービスの単位(個数そのものの WWITEM は付けない) */
/** @type {Readonly<Record<string, string>>} */
const GIFT_UNIT_LABEL = Object.freeze({ MXCOIN: 'コイン', TTCOIN: 'コイン', SRPT: 'pt', WWPT: '点' });

const GIFT_NAME_CAP = 10;

/**
 * @typedef {{ label: string, isCurrent: boolean, supportCount: number | null, estimateText: string }} SupportCompareRow
 */

/**
 * @param {Array<Record<string, unknown>>} comments
 * @param {{ id: string, pageCountLabel: string, showMember: boolean, hideGift: boolean, pointEstimate: boolean, giftWord?: string }} view
 * @param {number} pageCount
 * @param {object | null} [pageFacts]
 * @param {{ estimatedSpends?: ReadonlyArray<{ key: string, label: string, text: string, note: string, sourceUrl: string }>, supportCompare?: ReadonlyArray<SupportCompareRow> | null, programWord?: string }} [extra]
 *   estimatedSpends: 推定の表示(先頭のカードにする・v0.1.2207)。supportCompare: 前回までの配信との応援の比較(今回が先頭)。
 *   programWord: 動画・録画のページのときだけ、その呼び方(videoPageWordFor の「動画」「録画」「VOD」等・v0.1.2287)。無ければ「配信」のまま。
 */
export function sectionPlatformDedicatedHtml(comments, view, pageCount, pageFacts = null, extra = {}) {
  if (!view) return '';
  const rows = Array.isArray(comments) ? comments : [];
  /** @type {Map<string, number>} */
  const byCur = new Map();
  /** @type {Map<string, number>} */
  const extraKinds = new Map();
  /** @type {Map<string, { n: number, rows: number, sum: number, unit: string }>} */
  const giftNames = new Map();
  /** @type {Map<string, number>} */
  const commentTypes = new Map();
  /** @type {Set<string>} */
  const tiers = new Set();
  /** @type {string[]} */
  const recipients = [];
  let raids = 0;
  let raidViewers = 0;
  let hosts = 0;
  let hostViewers = 0;
  let subs = 0;
  let resubs = 0;
  /** Twitch・Kick のギフトサブの件数(横の欄の「ギフトサブ N件」と同じ数) */
  let giftSubs = 0;
  /** YouTube のメンバーシップギフトの件数(giftCount を足す・横の欄の「メンバーギフト N件」と同じ数) */
  let ytMemberGifts = 0;
  let memberBadges = 0;
  let milestoneMax = 0;
  /** ギフト・アイテムの名前がある応援の行数(件数のカード・v0.1.2207) */
  let giftRows = 0;
  /** YouTube のスーパーチャット・ステッカーの件数(横の欄の「スパチャ N件」と同じ数・v0.1.2227) */
  let paidChatRows = 0;
  /** @type {number[]} */
  const months = [];
  for (const c of rows) {
    if (!isMarketingSupportRow(c)) {
      if (view.showMember && Array.isArray(c?.badges) && c.badges.includes('member')) memberBadges += 1;
      if (view.id === 'whowatch' && Array.isArray(c?.badges)) {
        for (const b of c.badges) {
          const name = String(b || '').trim();
          if (name) commentTypes.set(name, (commentTypes.get(name) || 0) + 1);
        }
      }
      continue;
    }
    const kind = String(c.ytKind || '');
    const cur = String(c.ytCurrency || '').trim().toUpperCase();
    const amt = Number(c.ytAmount);
    if (cur && Number.isFinite(amt) && amt > 0) byCur.set(cur, (byCur.get(cur) || 0) + amt);
    const giftName = String(c.ytGiftName || '').trim();
    if (giftName) {
      giftRows += 1;
      // 量の多い順に並べるため、個数(giftCount)を足す。単位のあるサービスは単位の合計も持つ(v0.1.2207)
      const gc = Number(c.ytGiftCount);
      const pieces = Number.isFinite(gc) && gc > 0 ? Math.floor(gc) : 1;
      const unit = GIFT_UNIT_LABEL[cur] || '';
      const prev = giftNames.get(giftName) || { n: 0, rows: 0, sum: 0, unit };
      prev.n += pieces;
      prev.rows += 1;
      if (unit && Number.isFinite(amt) && amt > 0) prev.sum += amt;
      if (!prev.unit) prev.unit = unit;
      giftNames.set(giftName, prev);
    }
    if (kind === 'superchat' || kind === 'sticker') paidChatRows += 1;
    if (EXTRA_KIND_LABEL[kind]) extraKinds.set(kind, (extraKinds.get(kind) || 0) + 1);
    if (kind === 'tw_milestone' && Number.isFinite(amt) && amt > 0) milestoneMax = Math.max(milestoneMax, Math.floor(amt));
    if (kind === 'tw_raid') {
      raids += 1;
      if (Number.isFinite(amt) && amt > 0) raidViewers += Math.floor(amt);
    }
    if (kind === 'kk_host') {
      hosts += 1;
      if (Number.isFinite(amt) && amt > 0) hostViewers += Math.floor(amt);
    }
    if (kind === 'membership') {
      // YouTube は加入も sub を持つが、「新しいサブスク」は Twitch の言葉。YouTube はメンバー歴だけ別に数える(加入は今まで通り出さない)
      if (view.id === 'youtube') {
        if (isYtMemberMilestoneRow(c)) resubs += 1;
      } else {
        // Kick は何か月目かで分ける(kickChatParse.js・subEvent の無い以前の行も同じ決まり)
        const ev = view.id === 'kick' ? kickRowSubEvent(c) : c.subEvent;
        if (ev === 'resub') resubs += 1;
        else if (ev === 'sub') subs += 1;
      }
      const m = Number(c.subMonths);
      if (m > 0) months.push(Math.floor(m));
      const tier = String(c.subTier || '').trim();
      if (tier) tiers.add(tier);
    }
    if (kind === 'membership_gift') {
      // 横の欄と同じ決まりで、贈ったサブスク・メンバーシップの数を足す(まとめ贈りは件数・受け取った人の行 giftPartOf は 0)。
      //   YouTube は「メンバーギフト」、Twitch・Kick は「ギフトサブ」の言葉で出す
      const units = ytMembershipGiftUnits({ giftCount: c.ytGiftCount, giftPartOf: c.giftPartOf });
      if (view.id === 'youtube') ytMemberGifts += units;
      else giftSubs += units;
      const tier = String(c.subTier || '').trim();
      if (tier) tiers.add(tier);
      if (Array.isArray(c.giftRecipients)) {
        for (const name of c.giftRecipients) {
          const s = String(name || '').trim();
          if (s && recipients.length < 8) recipients.push(s);
        }
      }
    }
    if (view.showMember && Array.isArray(c.badges) && c.badges.includes('member')) memberBadges += 1;
  }
  /** @type {Array<[string, string]>} */
  const cards = [];
  // 推定（視聴者の購入額）を先頭に置く。0 のとき(式はあるのに値段が確認できる応援が無い)は「—」と注記(v0.1.2207)
  const spends = Array.isArray(extra?.estimatedSpends) ? extra.estimatedSpends : [];
  /** @type {string[]} */
  const spendNotes = [];
  const viewerSpends = spends.filter((sp) => sp.key !== 'estimatedStreamerTakeHome');
  if (viewerSpends.length) {
    for (const sp of viewerSpends) {
      cards.push([sp.label, sp.text]);
      spendNotes.push(`${sp.note}（出典: ${sp.sourceUrl}）`);
    }
  } else if (ESTIMATED_VIEWER_SPEND_PLATFORMS.includes(view.id)) {
    cards.push([ESTIMATED_VIEWER_SPEND_LABEL, '—']);
    spendNotes.push(ESTIMATED_VIEWER_SPEND_EMPTY_NOTE);
  }
  // 配信者の受取（推定）は視聴者の推定のすぐ後ろ。公式の率が無いサービスは理由つきの「—」(v0.1.2227)
  for (const sp of spends.filter((x) => x.key === 'estimatedStreamerTakeHome')) {
    cards.push([sp.label, sp.text]);
    spendNotes.push(sp.sourceUrl ? `${sp.note}（${sp.sourceUrl}）` : sp.note);
  }
  if (view.pageCountLabel && pageCount > 0) cards.push([view.pageCountLabel, `${pageCount.toLocaleString('ja-JP')}`]);
  for (const [cur, sum] of byCur) {
    cards.push([CURRENCY_LABEL[cur] || `${cur} の合計（記録）`, sum.toLocaleString('ja-JP')]);
  }
  if (view.id === 'youtube') {
    // YouTube で名前のある応援はジュエルのギフトだけ。スパチャの件数とは分けて、横の欄と同じ言葉で出す(v0.1.2227)
    if (paidChatRows > 0) cards.push(['スーパーチャット・ステッカーの件数（記録）', `${paidChatRows.toLocaleString('ja-JP')}件`]);
    if (giftRows > 0) cards.push(['ギフトの件数（記録）', `${giftRows.toLocaleString('ja-JP')}件`]);
  } else if (giftRows > 0) cards.push([`${view.giftWord || 'ギフト'}の件数（記録）`, `${giftRows.toLocaleString('ja-JP')}件`]);
  if (subs > 0) cards.push(['新しいサブスク', `${subs}件`]);
  if (resubs > 0) cards.push([view.id === 'youtube' ? YT_MEMBER_MILESTONE_LABEL : '継続のサブスク', `${resubs}件`]);
  if (ytMemberGifts > 0) cards.push(['メンバーギフト', `${ytMemberGifts.toLocaleString('ja-JP')}件`]);
  if (giftSubs > 0) cards.push(['ギフトサブ', `${giftSubs.toLocaleString('ja-JP')}件`]);
  if (months.length) cards.push([view.id === 'youtube' ? 'メンバー歴の月数（記録にあるもの）' : 'サブスク月数（記録にあるもの）', months.join('、')]);
  if (tiers.size) cards.push(['段階（記録）', [...tiers].join('、')]);
  if (recipients.length) cards.push(['受け取った人（記録にある名前）', recipients.join('、')]);
  if (raids > 0) cards.push(['レイド', raidViewers > 0 ? `${raids}回 / ${raidViewers}人` : `${raids}回`]);
  if (hosts > 0) cards.push(['ホスト', hostViewers > 0 ? `${hosts}回 / ${hostViewers}人` : `${hosts}回`]);
  for (const [kind, n] of extraKinds) {
    const label = EXTRA_KIND_LABEL[kind];
    if (!label || !(n > 0)) continue;
    const value = kind === 'tw_milestone' && milestoneMax > 0 ? `${n}件（${milestoneMax}回）` : `${n}件`;
    cards.push([label, value]);
  }
  // 名前がそのサービスの決まった呼び名(ミクチャの「ギフト」等)1種類だけなら、内訳にならないので出さない
  //   (「ギフトの件数（記録）」と同じ数になる・v0.1.2208)
  const onlyName = giftNames.size === 1 ? [...giftNames.keys()][0] : '';
  const genericOnly = Boolean(onlyName) && (onlyName === view.giftWord || onlyName === 'ギフト');
  if (giftNames.size && !genericOnly) {
    const names = [...giftNames.entries()]
      .sort((a, b) => b[1].n - a[1].n || b[1].sum - a[1].sum)
      .slice(0, GIFT_NAME_CAP)
      // 「×N」は個数。名前に個数が入っているもの(ツイキャス「お茶ｘ10」)は回数「N回」(一覧と同じ・giftCountText)
      .map(([name, g]) => `${name} ${giftCountText(name, g.n, g.rows)}${g.unit && g.sum > 0 ? `（${Math.round(g.sum).toLocaleString('ja-JP')} ${g.unit}）` : ''}`);
    cards.push(['ギフトの内訳（記録・多い順）', names.join('、')]);
  }
  if (commentTypes.size) {
    const types = [...commentTypes.entries()].slice(0, 6).map(([name, n]) => `${name} ×${n}`);
    cards.push(['コメントの種類（記録）', types.join('、')]);
  }
  if (view.showMember && memberBadges > 0) cards.push(['メンバーの印', `${memberBadges}件`]);
  if (pageFacts) {
    for (const chip of panelExtraChips(view.id, pageFacts)) {
      if (chip.placeholder) continue;
      if (chip.key === 'totalViews' && pageCount > 0) continue;
      if (chip.key === 'estimatedViewerSpend' || chip.key === 'estimatedViewerConsumption' || chip.key === 'estimatedStreamerTakeHome') continue;
      cards.push([`ページの${chip.label}`, chip.text]);
    }
  }
  if (!cards.length) return '';
  const estimate = view.pointEstimate
    ? '<p class="mkt-note">通貨ごとの合計は、チャットに書いてあった金額です。円への換算はしていません。円換算の列がある表は推定です。</p>'
    : '';
  const spendNoteHtml = spendNotes.map((t) => `<p class="mkt-note">${escapeHtml(t)}</p>`).join('');
  const videoWord = typeof extra?.programWord === 'string' ? extra.programWord.trim() : '';
  const compareHtml = supportCompareHtml(extra?.supportCompare, videoWord);
  // 大きい数字は数字だけ、末尾の（但し書き）は下の小さい行へ。値の無いカードは後ろへ(v0.1.2315)
  const inner = orderKpiCards(cards.map(([label, value]) => ({ label, ...splitKpiText(value) })))
    .map((c) => kpiCardHtml(c, escapeHtml, 'mkt-kpi--compact'))
    .join('');
  return `<section class="mkt-section" id="mkt-platform-dedicated">
<h2>${videoWord ? `この${escapeHtml(videoWord)}の記録` : 'この配信の記録'}</h2>
<p class="mkt-note">このPCの記録に残っている数だけです。ページに無い数は出していません。</p>
${estimate}
<div class="mkt-kpi-grid">${inner}</div>
${spendNoteHtml}${compareHtml}
</section>`;
}

/**
 * 前回までの配信との応援の比較(今回 + 同じサービスの直近 4 配信まで)。記録の形が無い配信は「—」(作らない)。
 *   動画・録画のページ(videoWord あり)では、比べる相手が配信とは限らないので「記録」と呼ぶ(v0.1.2287)。
 * @param {ReadonlyArray<SupportCompareRow> | null | undefined} rows
 * @param {string} [videoWord]
 */
function supportCompareHtml(rows, videoWord = '') {
  if (!Array.isArray(rows) || rows.length < 2) return '';
  // 記録の形が無い(件数も推定も「—」)行は表に並べず、表の下に1行でまとめる(v0.1.2315)。
  //   比べる相手が1つも残らないときは表を出さず、その1行だけ。
  const isBlank = (/** @type {SupportCompareRow} */ r) => !r.isCurrent && r.supportCount == null && (!r.estimateText || r.estimateText === '—');
  const shown = rows.filter((r) => !isBlank(r));
  const blank = rows.filter(isBlank);
  const word = videoWord ? '記録' : '配信';
  const omit = blank.length
    ? `<p class="mkt-note mkt-compare-omit">${escapeHtml(`${blank.map((r) => r.label).join('・')}の${word}は、このPCに応援の記録の形が残っていないため比べていません。`)}</p>`
    : '';
  const heading = videoWord ? 'これまでの記録との比較' : '前回までの配信との比較';
  if (shown.length < 2) return `<h3>${heading}</h3>
${omit}`;
  const body = shown
    .map((r) => {
      const n = r.supportCount == null ? '—' : `${r.supportCount.toLocaleString('ja-JP')}件`;
      return `<tr${r.isCurrent ? ' class="is-current"' : ''}><th>${escapeHtml(r.label)}</th><td>${escapeHtml(n)}</td><td>${escapeHtml(r.estimateText || '—')}</td></tr>`;
    })
    .join('');
  const lead = `同じサービスの直近の${word}を、このPCの記録から同じ式で数えています。`;
  return `<h3>${heading}</h3>
<p class="mkt-note">${escapeHtml(lead)}</p>
<div class="mkt-table-scroll"><table class="mkt-rank"><thead><tr><th>${word}</th><th>応援の件数</th><th>${escapeHtml(ESTIMATED_VIEWER_SPEND_LABEL)}</th></tr></thead><tbody>${body}</tbody></table></div>
${omit}`;
}

const MOMENT_LIST_CAP = 6;
/**
 * 書き出す回を選ぶ。まとめ贈りは件数の多い回から、ほかは早い順。並びは時刻の順。
 * @param {Array<{ at: number, tag: string, units: number }>} times
 */
function pickMoments(times) {
  return [...times]
    .sort((a, b) => b.units - a.units || a.at - b.at)
    .slice(0, MOMENT_LIST_CAP)
    .sort((a, b) => a.at - b.at);
}

const RAID_CAP = 3;
const RAID_WINDOW_MS = 15 * 60_000;

/**
 * @param {readonly unknown[]} rows
 * @returns {Array<{ at: number, value: number, estimated: boolean }>}
 */
function momentSamples(rows) {
  /** @type {Array<{ at: number, value: number, estimated: boolean }>} */
  const out = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const rec = /** @type {{ capturedAt?: unknown, officialViewerCount?: unknown, peakConcurrentEstimate?: unknown }} */ (row);
    const at = Number(rec.capturedAt);
    if (!(at > 0)) continue;
    const official = Number(rec.officialViewerCount);
    const estimated = Number(rec.peakConcurrentEstimate);
    if (Number.isFinite(official) && official >= 0) out.push({ at, value: official, estimated: false });
    else if (Number.isFinite(estimated) && estimated >= 0) out.push({ at, value: estimated, estimated: true });
  }
  out.sort((a, b) => a.at - b.at);
  return out;
}

/**
 * @param {Array<{ at: number, value: number, estimated: boolean }>} samples
 * @param {number} at
 * @param {boolean} before
 */
function sampleNear(samples, at, before) {
  let found = null;
  for (const s of samples) {
    if (before) {
      if (s.at > at) break;
      if (at - s.at <= RAID_WINDOW_MS) found = s;
    } else if (s.at >= at && s.at - at <= RAID_WINDOW_MS) {
      return s;
    }
  }
  return found;
}

/**
 * 記録の時刻から、そのサービスの山を1回の走査で出す。無い列は作らない。
 * @param {Array<Record<string, unknown>>} comments
 * @param {{ id?: string, moments?: {
 *   title: string,
 *   besideSpeech?: boolean,
 *   speech?: boolean,
 *   pageCountAside?: boolean,
 *   raidKind?: string,
 *   tracks: readonly { kinds: readonly string[], mode: 'amount' | 'times' | 'text', label: string, currency?: string }[]
 * } | null } | null} view
 * @param {readonly unknown[]} sessionRows
 * @param {number} pageCount
 */
export function sectionStreamerMomentsHtml(comments, view, sessionRows, pageCount) {
  const plan = view && view.moments;
  if (!plan) return '';
  const rows = Array.isArray(comments) ? comments : [];
  /** @type {Map<number, number>} */
  const speech = new Map();
  /** @type {Array<{ at: number, viewers: number }>} */
  const raids = [];
  const tracks = plan.tracks.map(() => ({
    /** @type {Map<string, Map<number, { sum: number, n: number }>>} */
    byCur: new Map(),
    /** @type {Array<{ at: number, tag: string, units: number }>} */
    times: [],
    /** @type {Array<{ at: number, text: string }>} */
    texts: [],
  }));
  for (const c of rows) {
    if (!c) continue;
    const at = Number(c.capturedAt) || 0;
    if (!(at > 0)) continue;
    const minute = Math.floor(at / 60_000) * 60_000;
    const support = isMarketingSupportRow(c);
    if ((plan.speech || plan.besideSpeech) && !support) {
      speech.set(minute, (speech.get(minute) || 0) + 1);
    }
    if (!support) continue;
    const kind = String(c.ytKind || '');
    if (plan.raidKind && kind === plan.raidKind && raids.length < RAID_CAP) {
      const viewers = Math.floor(Number(c.ytAmount) || 0);
      raids.push({ at, viewers: viewers > 0 ? viewers : 0 });
    }
    for (let i = 0; i < plan.tracks.length; i += 1) {
      const spec = plan.tracks[i];
      if (!spec.kinds.includes(kind)) continue;
      const cur = spec.currency || String(c.ytCurrency || '').trim().toUpperCase();
      if (spec.currency && cur !== spec.currency) continue;
      const slot = tracks[i];
      if (spec.mode === 'amount') {
        let bucket = slot.byCur.get(cur);
        if (!bucket) {
          bucket = new Map();
          slot.byCur.set(cur, bucket);
        }
        const prev = bucket.get(minute) || { sum: 0, n: 0 };
        const amt = Number(c.ytAmount);
        if (Number.isFinite(amt) && amt > 0) prev.sum += amt;
        prev.n += 1;
        bucket.set(minute, prev);
      } else if (spec.mode === 'times') {
        let tag = spec.label;
        let units = 0;
        if (kind === 'membership_gift') {
          // Twitch のまとめ贈りの内訳の行(giftPartOf)は親の行が件数を持つので、1行ずつは出さない
          if (c.giftPartOf) continue;
          // 加入(YouTube「メンバー」・Kick「サブスク」)と分ける。まとめ贈りの1行は件数も書く(横の欄・「この配信の記録」と同じ数)
          const word = view?.id === 'youtube' ? 'メンバーギフト' : 'ギフトサブ';
          units = ytMembershipGiftUnits({ giftCount: c.ytGiftCount, giftPartOf: c.giftPartOf });
          tag = units > 0 ? `${word} ${units.toLocaleString('ja-JP')}件` : word;
        } else if (view?.id === 'youtube') {
          if (isYtMemberMilestoneRow(c)) tag = ytMembershipRowLabel(c);
        } else {
          const ev = view?.id === 'kick' ? kickRowSubEvent(c) : c.subEvent;
          if (ev === 'sub') tag = '新しいサブスク';
          else if (ev === 'resub') tag = '継続のサブスク';
        }
        slot.times.push({ at, tag, units });
      } else if (spec.mode === 'text' && slot.texts.length < 4) {
        const text = String(c.text || '').trim().slice(0, 40);
        if (text) slot.texts.push({ at, text });
      }
    }
  }
  /** @type {string[]} */
  const lines = [];
  if (plan.speech) {
    let bestMin = 0;
    let bestN = 0;
    for (const [minute, n] of speech) {
      if (n > bestN) {
        bestN = n;
        bestMin = minute;
      }
    }
    if (bestN > 0) lines.push(`${clock(bestMin)} にコメント ${bestN}件（この分の記録）`);
    if (plan.pageCountAside && pageCount > 0) {
      lines.push(`ページの視聴数は ${pageCount.toLocaleString('ja-JP')}（この配信で見えていた数）。配信中の増え方は記録に無いので、コメントの波とは別の数です。`);
    }
  }
  for (let i = 0; i < plan.tracks.length; i += 1) {
    const spec = plan.tracks[i];
    const slot = tracks[i];
    if (spec.mode === 'amount') {
      for (const [cur, bucket] of slot.byCur) {
        let bestMin = 0;
        let bestSum = 0;
        let bestN = 0;
        for (const [minute, cell] of bucket) {
          const score = cell.sum > 0 ? cell.sum : cell.n;
          const best = bestSum > 0 ? bestSum : bestN;
          if (score > best) {
            bestMin = minute;
            bestSum = cell.sum;
            bestN = cell.n;
          }
        }
        if (!(bestSum > 0) && !(bestN > 0)) continue;
        const unit = spec.currency || !cur ? spec.label : `${spec.label} ${cur}`;
        // 通貨のある行(YouTube のスパチャ)は、運営者向けの章と同じ「500円」「5 USD」。前は「JPY 500」とコードのまま出ていた
        // 円ではない単位(Bits・KICKs・pt・コイン・スコア・点)も同じ章の「10,000 Bits」「1,500pt」。前は「Bits 10000」と桁区切りなしで単位が前だった
        const amountText = `${bestSum.toLocaleString('ja-JP')}${currencyUnit(cur)}`;
        const sumText = !cur ? `${unit} ${bestSum}` : spec.currency ? amountText : `${spec.label} ${amountText}`;
        const body = bestSum > 0
          ? `${clock(bestMin)} に ${sumText}（この分の記録）`
          : `${clock(bestMin)} に ${unit} ${bestN}件（金額は記録にありません）`;
        const near = plan.besideSpeech ? speech.get(bestMin) || 0 : 0;
        const aside = near > 0 ? ` 推定（同じ分のコメント ${near}件・原因とは限らない）` : '';
        lines.push(body + aside);
      }
    }
    for (const ev of pickMoments(slot.times)) lines.push(`${clock(ev.at)} ${ev.tag}（記録）`);
    if (slot.times.length > MOMENT_LIST_CAP) lines.push(`${spec.label}はほかに ${(slot.times.length - MOMENT_LIST_CAP).toLocaleString('ja-JP')}回`);
    for (const ev of slot.texts) lines.push(`${clock(ev.at)} ${ev.text}`);
  }
  if (raids.length) {
    const samples = momentSamples(sessionRows);
    for (const raid of raids) {
      const who = raid.viewers > 0 ? ` ${raid.viewers}人` : '';
      const before = sampleNear(samples, raid.at, true);
      const after = sampleNear(samples, raid.at, false);
      /** @param {{ estimated: boolean, value: number } | null} s */
      const side = (s) => (s ? `${s.estimated ? '推定の視聴者数' : '視聴者数'} ${s.value}人` : '');
      const around = [before ? `直前の${side(before)}` : '', after && after !== before ? `その後の${side(after)}` : '']
        .filter(Boolean)
        .join('、');
      const guess = around
        ? `。${around}。推定（同じ時間の視聴者数。レイドで来た人の残りは記録にありません）`
        : '。その前後の視聴者数はこの記録にありません';
      lines.push(`${clock(raid.at)} レイド${who}（記録）${guess}`);
    }
  }
  if (!lines.length) return '';
  const items = lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
  return `<section class="mkt-section" id="mkt-streamer-moments">
<h2>${escapeHtml(plan.title)}</h2>
<p class="mkt-note">このPCの記録にある時刻だけです。</p>
<ul class="mkt-mini-stats">${items}</ul>
</section>`;
}

/**
 * 来場・広告の枠を出さない参加の章。ページの累計があるときだけその数を出す。
 * @param {{ totalComments: number, identifiedUsers?: number, uniqueUsers: number }} report
 * @param {{ pageCountLabel: string, hideGift: boolean, giftWord: string }} view
 * @param {number} pageCount
 */
export function sectionParticipationForPlatform(report, view, pageCount) {
  const people = Math.max(0, Number(report.identifiedUsers ?? report.uniqueUsers) || 0);
  const comments = Math.max(0, Number(report.totalComments) || 0);
  const showPage = Boolean(view.pageCountLabel) && pageCount > 0;
  const pageCard = showPage
    ? `<div class="mkt-participation-lead-card mkt-participation-lead-card--visitors">
<span class="mkt-participation-lead-card__label">${escapeHtml(view.pageCountLabel)}</span>
<strong class="mkt-participation-lead-card__value">${escapeHtml(pageCount.toLocaleString('ja-JP'))}</strong>
<span class="mkt-participation-lead-card__hint">ページに出ている数です。同時に見ている人数ではありません。</span>
</div>`
    : '';
  const headline = showPage
    ? `${view.pageCountLabel} ${pageCount.toLocaleString('ja-JP')} — コメント ${people.toLocaleString('ja-JP')}人`
    : `${people.toLocaleString('ja-JP')} 人がコメント`;
  return `<section class="mkt-section mkt-section--participation-lead" id="mkt-participation-lead" aria-label="コメント参加">
<h2>コメント参加</h2>
<p class="mkt-note">このPCの記録にある発言です。${view.hideGift ? '' : `${escapeHtml(view.giftWord)}は下の章に分けています。`}</p>
<p class="mkt-participation-headline">${escapeHtml(headline)}</p>
<div class="mkt-participation-lead-grid">
${pageCard}
<div class="mkt-participation-lead-card mkt-participation-lead-card--commenters">
<span class="mkt-participation-lead-card__label">コメントした人</span>
<strong class="mkt-participation-lead-card__value">${escapeHtml(`${people.toLocaleString('ja-JP')}人`)}</strong>
<span class="mkt-participation-lead-card__hint">${escapeHtml(`${comments.toLocaleString('ja-JP')}件`)}</span>
</div>
</div>
</section>`;
}

/**
 * 広告pt・来場を入れないサマリ。同接のピークはサンプルがあるときだけ。
 * @param {{ totalComments: number, uniqueUsers: number, identifiedUsers?: number, commentsPerMinute: number, durationMinutes: number }} report
 * @param {{ concurrentLabel: string }} view
 * @param {{ points?: Array<{ value: number }>, source?: string } | null} series
 * @param {{ peakValue?: number } | null} peak
 * @param {number} pageCount
 */
export function sectionPlatformSummaryHtml(report, view, series, peak, pageCount) {
  const points = series && Array.isArray(series.points) ? series.points : [];
  /** @type {Array<{ label: string, value: string, hint: string }>} */
  const cards = [];
  if (points.length && peak && Number(peak.peakValue) > 0) {
    cards.push({
      label: `最大${view.concurrentLabel}`,
      value: `${Number(peak.peakValue).toLocaleString('ja-JP')}人`,
      hint: `${points.length}点`,
    });
  }
  if (pageCount > 0 && view && 'pageCountLabel' in view && view.pageCountLabel) {
    cards.push({
      label: String(view.pageCountLabel),
      value: pageCount.toLocaleString('ja-JP'),
      hint: 'ページの数',
    });
  }
  cards.push(
    { label: 'コメント', value: `${Number(report.totalComments || 0).toLocaleString('ja-JP')}件`, hint: 'このPCの記録' },
    { label: 'コメントした人', value: `${Number(report.identifiedUsers ?? report.uniqueUsers ?? 0).toLocaleString('ja-JP')}人`, hint: 'このPCの記録' },
    // v0.1.2263: 7日を超える幅(動画のコメント)は「コメント/分」「N分」を出さない(何百万分になる)
    ...(marketingSpanDisplay(report.durationMinutes).long
      ? [{ label: 'コメントの期間', value: marketingSpanDisplay(report.durationMinutes).value, hint: '最初と最後のコメントのあいだ' }]
      : [{ label: 'コメント/分', value: String(report.commentsPerMinute ?? ''), hint: `${report.durationMinutes}分` }]),
  );
  const inner = cards
    .map(
      (c) => `<div class="mkt-data-card">
<span class="mkt-data-card__label">${escapeHtml(c.label)}</span>
<strong class="mkt-data-card__value">${escapeHtml(c.value)}</strong>
<span class="mkt-data-card__hint">${escapeHtml(c.hint)}</span>
</div>`
    )
    .join('');
  return `<section class="mkt-section mkt-section--data-summary" id="mkt-data-summary">
<h2>配信の記録サマリ</h2>
<p class="mkt-note">このPCの記録と、ページに出ていた数だけをまとめています。</p>
<div class="mkt-data-card-grid">${inner}</div>
</section>`;
}

/**
 * @param {number} ms
 */
function offsetLabel(ms) {
  if (!(ms >= 0)) return '';
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/**
 * @param {{ platformId?: string, comments?: unknown[], giftEvents?: unknown[] | null }} input
 */
function followerWindowTimes(input) {
  /** @type {number[]} */
  const supportAts = [];
  /** @type {number[]} */
  const commentAts = [];
  const comments = Array.isArray(input?.comments) ? input.comments : [];
  for (const c of comments) {
    const row = /** @type {{ capturedAt?: unknown, text?: unknown }} */ (c);
    const at = Number(row?.capturedAt);
    if (!(at > 0)) continue;
    if (isMarketingSupportRow(c)) supportAts.push(at);
    // 知らせの行(ニコ生の来場のお知らせ・フォロー・運営のお知らせ等・isNoticeRecordRow)はコメントに数えない
    else if (String(row.text || '').trim() && !isNoticeRecordRow(c)) commentAts.push(at);
  }
  if ((input?.platformId || 'niconico') === 'niconico') {
    const gifts = Array.isArray(input?.giftEvents) ? input.giftEvents : [];
    for (const g of gifts) {
      const at = Number(/** @type {{ capturedAt?: unknown }} */ (g)?.capturedAt);
      if (at > 0) supportAts.push(at);
    }
  }
  return { supportAts, commentAts };
}

/**
 * @param {NonNullable<ReturnType<typeof followerSeriesForPlatform>>} series
 */
function followerBlockHtml(series) {
  const texts = followerKpiTexts(series);
  if (series.rounded) {
    const head = `${series.noun} ${texts.countText}。増えた人数は出していません。`;
    for (const word of GIFT_MOMENT_FORBIDDEN_WORDS) {
      if (head.includes(word)) return '';
    }
    return `<p class="mkt-arrival-summary">${escapeHtml(head)}</p>`;
  }
  // 1回しか読んでいない人数は、増減も増えた時間も言わない
  if (series.delta == null) return `<p class="mkt-arrival-summary">${escapeHtml(`${series.noun} ${texts.countText}`)}</p>`;
  const head = `${series.noun} ${texts.countText}（${texts.gainedText}）`;
  const wins = (series.windows || []).map((w) => {
    const a = clock(w.t0) || '—';
    const b = clock(w.t1) || '—';
    return `${a}〜${b} ＋${w.delta.toLocaleString('ja-JP')}人（そのあいだの応援 ${w.supportCount.toLocaleString('ja-JP')}件・コメント ${w.commentCount.toLocaleString('ja-JP')}件）`;
  });
  const body = wins.length ? `増えた時間: ${wins.join('、')}` : 'この記録では、増えた時間はありません。';
  const text = `${head}\n${body}`;
  for (const word of GIFT_MOMENT_FORBIDDEN_WORDS) {
    if (text.includes(word)) return '';
  }
  return `<p class="mkt-arrival-summary">${escapeHtml(head)}</p><p class="mkt-arrival-summary">${escapeHtml(body)}</p>`;
}

/**
 * 応援が届いた瞬間。応援も人数の標本も無ければ空（章を出さない）。
 * @param {{ platformId: string, comments?: unknown[], giftEvents?: unknown[] | null, startedAtMs?: number, maskShare?: boolean, cap?: number, followerSamples?: unknown[], followerEndedAtMs?: number | null, speechLog?: unknown }} input
 */
export function sectionSupportArrivalHtml(input) {
  const speech = readSpeechLog(input?.speechLog);
  const platformId = input?.platformId || 'niconico';
  const analysis = analyzeSupportArrivals({
    platformId,
    comments: input?.comments,
    giftEvents: input?.giftEvents || [],
    startedAtMs: input?.startedAtMs,
    cap: input?.cap,
  });
  const times = followerWindowTimes(input);
  const series = followerSeriesForPlatform(platformId, input?.followerSamples, {
    supportAts: times.supportAts,
    commentAts: times.commentAts,
    endedAtMs: input?.followerEndedAtMs,
  });
  const followHtml = series ? followerBlockHtml(series) : '';
  // 応援が無く、人数の標本（正確な2件、または概数の説明）も無ければ章を出さない。
  if (!analysis && !followHtml) return '';
  const mask = input?.maskShare === true;
  const whoOf = (/** @type {string} */ name) => escapeHtml(mask ? maskLabelForShare(name) : name);
  const renderRow = (/** @type {NonNullable<typeof analysis>['rows'][number]} */ row) => {
    const when = clock(row.at);
    const offset = row.offsetMs == null ? '' : `（開始から ${offsetLabel(row.offsetMs)}）`;
    const kind = row.itemName ? `${row.kindLabel}（${row.itemName}）` : row.kindLabel;
    const meta = [when ? `${when}${offset}` : offset, kind, row.amountText].filter(Boolean);
    let trigger = row.beforeRecording
      ? '記録開始前のためコメントなし'
      : `推定: 直前60秒のコメント ${row.commentCount.toLocaleString('ja-JP')}件`;
    if (!row.beforeRecording && !mask && row.excerpts.length) {
      trigger += row.excerpts.map((t) => `「${t}」`).join('');
    }
    if (!row.beforeRecording && row.contextCount > 0) {
      trigger += `。同じ1分の通知 ${row.contextCount.toLocaleString('ja-JP')}件`;
      if (!mask && row.contexts.length) trigger += `（${row.contexts.join('、')}）`;
    }
    if (!row.beforeRecording && mask && (row.excerpts.length || row.contexts.length)) trigger += '。共有用に本文は出していません';
    // 話した内容を文字にしていた時間だけ、直前60秒の発言を添える(共有用には出さない)
    if (!mask && speechCovered(speech.sessions, row.at)) {
      const said = speechBefore(speech.segments, row.at);
      trigger += said.length ? `。直前の発言${said.map((t) => `「${t.slice(0, 40)}」`).join('')}` : '。直前60秒の発言なし';
    }
    return `<li class="mkt-arrival-row"><p class="mkt-arrival-row__meta">${meta.map((part) => escapeHtml(part)).join('<span class="mkt-arrival-row__dot"> · </span>')} · ${whoOf(row.who)}</p><p class="mkt-arrival-row__trigger">${escapeHtml(trigger)}</p></li>`;
  };
  const ranked = (analysis ? analysis.rows : []).map((row, i) => ({ row, i }));
  ranked.sort((a, b) => (b.row.amountValue || 0) - (a.row.amountValue || 0) || b.row.at - a.row.at || a.i - b.i);
  const notableIx = new Set(ranked.slice(0, 10).map((x) => x.i));
  /** @type {NonNullable<typeof analysis>['rows']} */
  const headRows = [];
  /** @type {NonNullable<typeof analysis>['rows']} */
  const restRows = [];
  (analysis ? analysis.rows : []).forEach((row, i) => (notableIx.has(i) ? headRows : restRows).push(row));
  headRows.sort((a, b) => b.at - a.at);
  restRows.sort((a, b) => b.at - a.at);
  const counts = analysis
    ? analysis.counts.map((c) => `${escapeHtml(c.label)} ${c.count.toLocaleString('ja-JP')}件`).join('、')
    : '';
  const windows = analysis
    ? analysis.windows.map((w) => `${escapeHtml(clock(w.startAt) || '—')} からの5分に ${w.count.toLocaleString('ja-JP')}件`).join('、')
    : '';
  // まとめ贈りがあると件数と行の数が違うので、行の数の方は「お知らせ」と書く
  const units = analysis ? analysis.counts.reduce((n, c) => n + c.count, 0) : 0;
  const rowWord = analysis && units !== analysis.total ? 'お知らせ' : '';
  const headHtml = headRows.map(renderRow).join('');
  const restHtml = restRows.map(renderRow).join('');
  const truncated = analysis && analysis.total > analysis.rows.length;
  const summary = truncated
    ? `さらに${restRows.length.toLocaleString('ja-JP')}件を見る`
    : `すべて見る（${rowWord}${analysis?.total.toLocaleString('ja-JP')}件）`;
  const folded = restHtml && analysis
    ? `<details class="mkt-arrival-more"><summary>${summary}</summary><ol class="mkt-arrival-list">${restHtml}</ol></details>`
    : '';
  const more = truncated
    ? `<p class="mkt-note">表示は ${analysis.rows.length.toLocaleString('ja-JP')} 件まで（記録 ${rowWord}${analysis.total.toLocaleString('ja-JP')} 件）。新しい方から出しています。</p>`
    : '';
  const moreCss = folded
    ? '\n.mkt-arrival-more{margin:.7rem 0 0}.mkt-arrival-more > summary{cursor:pointer;color:#e2e8f0;font-size:.9rem}.mkt-arrival-more > summary:focus-visible{outline:2px solid #93c5fd;outline-offset:2px}'
    : '';
  const note = '推定（同じ時間に起きたこと・原因とは限らない）。';
  for (const word of GIFT_MOMENT_FORBIDDEN_WORDS) {
    if (note.includes(word)) return '';
  }
  return `<section class="mkt-section" id="mkt-support-arrival">
<style>
.mkt-arrival-summary{margin:.2rem 0 .7rem;color:#e2e8f0;font-size:.92rem;line-height:1.5}
.mkt-arrival-list{list-style:none;margin:.4rem 0 0;padding:0;display:flex;flex-direction:column;gap:.55rem}
.mkt-arrival-row{background:#0f172a;border:1px solid #334155;border-radius:.7rem;padding:.65rem .8rem}
.mkt-arrival-row__meta{margin:0;color:#e2e8f0;font-size:.9rem;line-height:1.45}
.mkt-arrival-row__dot{color:#94a3b8}
.mkt-arrival-row__trigger{margin:.25rem 0 0;color:#fde68a;font-size:.82rem;line-height:1.45}${moreCss}
</style>
<h2>応援が届いた瞬間</h2>
${counts ? `<p class="mkt-arrival-summary">${counts}</p>\n` : ''}${followHtml ? `${followHtml}\n` : ''}${analysis ? `<p class="mkt-note">5分で多かった時間: ${windows}</p>
<ol class="mkt-arrival-list">${headHtml}</ol>
${folded ? `${folded}\n` : ''}${more}
<p class="mkt-note">${escapeHtml(note)}</p>` : ''}
</section>`;
}

/** @param {number} ms */
function clockSec(ms) {
  if (!(ms > 0)) return '';
  return new Date(ms).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Tokyo' });
}

/**
 * 話したことと反応。話した内容を文字にしていた時間だけ、5分ごとに「発言・コメント数・応援数・30秒以上の無言」を並べる。
 * 文字にしていなければ空(章を出さない)。共有用には出さない(配信者の声の文字は PC の中だけ・2026-12-08 りんく)。
 * @param {{ platformId?: string, speechLog?: unknown, comments?: unknown[], giftEvents?: unknown[] | null, maskShare?: boolean }} input
 */
export function sectionSpeechReactionHtml(input) {
  if (input?.maskShare === true) return '';
  const log = readSpeechLog(input?.speechLog);
  if (!log.segments.length) return '';
  const times = followerWindowTimes({ platformId: input?.platformId, comments: input?.comments, giftEvents: input?.giftEvents });
  const buckets = buildSpeechReactionBuckets({
    log,
    comments: times.commentAts.map((at) => ({ capturedAt: at })),
    supportAts: times.supportAts,
  });
  if (!buckets.length) return '';
  const rows = buckets.map((b) => {
    const said = b.speech.length ? b.speech.map((t) => `「${t}」`).join('') : '（発言なし）';
    const silence = b.silences.length
      ? `<p class="mkt-speech-row__silence">${escapeHtml(`30秒以上の無言: ${b.silences.map((x) => `${clockSec(x.from)}〜${clockSec(x.to)}`).join('、')}`)}</p>`
      : '';
    return `<li class="mkt-speech-row"><p class="mkt-speech-row__meta">${escapeHtml(`${clock(b.startAt)} から5分 · 発言 ${b.speechCount.toLocaleString('ja-JP')}件 · コメント ${b.commentCount.toLocaleString('ja-JP')}件 · 応援 ${b.supportCount.toLocaleString('ja-JP')}件`)}</p><p class="mkt-speech-row__said">${escapeHtml(said)}</p>${silence}</li>`;
  }).join('');
  return `<section class="mkt-section" id="mkt-speech-reaction">
<style>
.mkt-speech-list{list-style:none;margin:.4rem 0 0;padding:0;display:flex;flex-direction:column;gap:.55rem}
.mkt-speech-row{background:#0f172a;border:1px solid #334155;border-radius:.7rem;padding:.65rem .8rem}
.mkt-speech-row__meta{margin:0;color:#e2e8f0;font-size:.9rem;line-height:1.45}
.mkt-speech-row__said{margin:.25rem 0 0;color:#fde68a;font-size:.85rem;line-height:1.5}
.mkt-speech-row__silence{margin:.25rem 0 0;color:#94a3b8;font-size:.8rem}
</style>
<h2>話したことと反応</h2>
<p class="mkt-note">「話した内容を文字にする」を使っていた時間だけ。発言は各5分の最初の3つです。自動の文字起こしなので聞き間違いがあります。同じ時間に起きたことで、原因とは限りません。</p>
<ol class="mkt-speech-list">${rows}</ol>
</section>`;
}

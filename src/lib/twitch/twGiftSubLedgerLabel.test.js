/** @vitest-environment happy-dom */
// 「レポート」→ マーケ分析の「Bits・サブスクの履歴」(贈り物の一覧)で、Twitch のまとめ贈りのギフトサブが
//   送り主別「ギフトサブ ×5 ×1」・アイテム別「ギフトサブ ×5×1」と × が2つ並んでいた。
//   記録の名前「ギフトサブ ×5」(ytGiftToNico.js が件数を「×5」で付ける)のうしろに、一覧が回数「×1」を足すため。
//   同じレポートの「Bits・サブスク・レイドの時刻」は「ギフトサブ 5件」と書く(twGiftSubMoments.test.js)。一覧も同じ書き方にする。
//   保存の名前・台帳の数(回数・アイテム別の数)は変えない。ツイキャスの「お茶ｘ10」のようにサービス自身の名前に × が入るものは今まで通り。
//   数の書き方(giftLedgerCountWording.test.js): 送り主別は回数「N回」、アイテム別は個数「×N」(名前に個数が入っていれば回数「N回」)。
// 実際の道筋: Twitch IRC の USERNOTICE → parseTwChatLine → 保存した行 → exportCommentFromStoredRow
//   → buildYtGiftBags(nls_gift_subapp_history_<lv> の形) → aggregateMarketingReport / buildMarketingDashboardHtml
import { describe, expect, it } from 'vitest';
import { parseTwChatLine } from './twIrcParse.js';
import { exportCommentFromStoredRow } from '../youtube/exportStoredComments.js';
import { buildYtGiftBags } from '../../../extension-youtube/src/ytGiftToNico.js';
import { buildMarketingGiftThrowLedger } from '../marketingGiftThrowLedger.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';

const T = Date.parse('2026-12-20T12:00:00.000Z');
const LV = 'tw.rinkch.981429131700';

/** まとめて count 件贈ったギフトサブ(submysterygift)と、受け取った人ごとの行(配信の入口は記録しない) */
function mysteryLines(/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ uid, /** @type {number} */ count, /** @type {number} */ ts) {
  const lines = [
    `@badges=;display-name=${name};id=${id};login=${name.toLowerCase()};msg-id=submysterygift;msg-param-mass-gift-count=${count};msg-param-sub-plan=1000;room-id=1;tmi-sent-ts=${ts};user-id=${uid} :tmi.twitch.tv USERNOTICE #rinkch`,
  ];
  for (let i = 0; i < count; i += 1) {
    lines.push(`@badges=;display-name=${name};id=${id}-${i};login=${name.toLowerCase()};msg-id=subgift;msg-param-community-gift-id=${id}cg;msg-param-recipient-display-name=r${i};msg-param-sub-plan=1000;room-id=1;tmi-sent-ts=${ts + 1 + i};user-id=${uid} :tmi.twitch.tv USERNOTICE #rinkch`);
  }
  return lines;
}
const singleGift = (/** @type {string} */ id, /** @type {number} */ ts) =>
  `@badges=;display-name=Pair;id=${id};login=pair;msg-id=subgift;msg-param-recipient-display-name=solo;msg-param-sub-plan=1000;room-id=1;tmi-sent-ts=${ts};user-id=7 :tmi.twitch.tv USERNOTICE #rinkch`;

/** 配信の入口(tw-content-entry.js)と同じく、まとめの内訳(giftPartOf)は記録しない → 保存した行 → マーケ出力の行 */
function exported(/** @type {string[]} */ lines) {
  return lines
    .map((l) => parseTwChatLine(l))
    .filter((r) => r && !r.giftPartOf)
    .map((r, i) => exportCommentFromStoredRow({ ...r, recordedAt: T + i * 60_000, platform: 'twitch' }, i, LV, {}));
}

/** 「レポート」と同じ形で HTML を作り、章を DOM にして返す */
function report(/** @type {any[]} */ comments) {
  const { subApp } = buildYtGiftBags(comments, LV, { startedAt: T - 60_000, now: T + 3_600_000 });
  const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), {
    platform: 'twitch',
    giftSubAppHistory: subApp,
    commentsForAnalytics: comments,
  });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const text = (/** @type {string} */ sel) => [...doc.querySelectorAll(sel)].map((e) => String(e.textContent).replace(/\s+/g, ' ').trim());
  return { subApp, text };
}

// みんみん: 5件のまとめを1回、Rich: 10件のまとめを2回、Pair: 1件ずつを1回
const LINES = [
  ...mysteryLines('m1', 'みんみん', '42', 5, 100),
  ...mysteryLines('r1', 'Rich', '43', 10, 200),
  ...mysteryLines('r2', 'Rich', '43', 10, 300),
  singleGift('p1', 400),
];

describe('Bits・サブスクの履歴: まとめ贈りのギフトサブに × を2つ並べない', () => {
  it('前提: 保存の名前は「ギフトサブ ×5」、アイテム別の数はまとめ1回 = 1(この PR では変えない)', () => {
    const comments = exported(LINES);
    const { subApp } = report(comments);
    expect(subApp?.totalCounts).toEqual(expect.arrayContaining([
      expect.objectContaining({ itemName: 'ギフトサブ ×5', count: 1 }),
      expect.objectContaining({ itemName: 'ギフトサブ ×10', count: 2 }),
      expect.objectContaining({ itemName: 'ギフトサブ', count: 1 }),
    ]));
    const ledger = buildMarketingGiftThrowLedger({ giftSubAppHistory: subApp, officialGiftHistory: [], giftEvents: [] }, { keepNoAmount: true });
    const rich = ledger.senderAggregates.find((s) => s.senderLabel === 'Rich');
    expect(rich?.items).toEqual([expect.objectContaining({ itemName: 'ギフトサブ ×10', throwCount: 2 })]);
  });

  it('送り主別は「ギフトサブ 5件 1回」「ギフトサブ 10件 2回」、1件ずつは「ギフトサブ 1回」', () => {
    const { text } = report(exported(LINES));
    const items = text('#mkt-gift-ledger .mkt-gift-sender-item');
    expect(items).toEqual(expect.arrayContaining(['ギフトサブ 5件 1回 —', 'ギフトサブ 10件 2回 —', 'ギフトサブ 1回 —']));
    for (const t of items) expect(t).not.toMatch(/×\s*\d+\s*×/);
  });

  it('アイテム別の投げ数・投げ一覧・応援者とギフトも同じ「ギフトサブ 5件」', () => {
    const { text } = report(exported(LINES));
    const chips = text('#mkt-gift-ledger .mkt-gift-ledger-item');
    expect(chips).toEqual(expect.arrayContaining(['ギフトサブ 10件 2回', 'ギフトサブ 5件 1回', 'ギフトサブ ×1']));
    for (const t of chips) expect(t).not.toMatch(/×\s*\d+\s*×/);

    const rows = text('#mkt-gift-ledger .mkt-gift-ledger-itemcell');
    expect(rows).toEqual(expect.arrayContaining(['ギフトサブ 5件', 'ギフトサブ 10件', 'ギフトサブ']));
    expect(rows.join('|')).not.toContain('×');

    const sg = text('#mkt-supporters-gifts .mkt-sg__table tbody td:nth-child(2)');
    expect(sg).toEqual(expect.arrayContaining(['ギフトサブ 5件', 'ギフトサブ 10件']));
    expect(sg.join('|')).not.toContain('×');
  });

  it('Kick・YouTube のまとめも「N件」(giftLedgerCountWording.test.js)、ツイキャスの「お茶ｘ10」は名前を言い換えない', () => {
    /** @param {string} platform @param {any[]} comments */
    const ledgerText = (platform, comments) => {
      const { subApp } = buildYtGiftBags(comments, LV, { startedAt: T - 60_000, now: T + 3_600_000 });
      const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), { platform, giftSubAppHistory: subApp, commentsForAnalytics: comments });
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return [...doc.querySelectorAll('#mkt-gift-ledger .mkt-gift-sender-item__name, #mkt-gift-ledger .mkt-gift-ledger-item__name')].map((e) => e.textContent);
    };
    expect(ledgerText('kick', [{ id: 'k1', userId: 'kk:@rich', nickname: 'rich', capturedAt: T, ytPlatform: 'kick', ytKind: 'membership_gift', ytGiftCount: 5, ytAmount: 0, ytCurrency: '' }]))
      .toEqual(['ギフトサブ 5件', 'ギフトサブ 5件']);
    expect(ledgerText('youtube', [{ id: 'y1', userId: 'UCaaaaaaaaaaaaaaaaaaaaaa', nickname: 'y', capturedAt: T, ytKind: 'membership_gift', ytGiftCount: 5, ytAmount: 0, ytCurrency: '' }]))
      .toEqual(['メンバーシップギフト 5件', 'メンバーシップギフト 5件']);
    expect(ledgerText('twitcasting', [{ id: 't1', userId: 'tc:a', nickname: 'a', capturedAt: T, ytPlatform: 'twitcasting', ytKind: 'superchat', ytGiftName: 'お茶ｘ10', ytGiftCount: 10, ytAmount: 900, ytCurrency: 'TCSCORE' }]))
      .toEqual(['お茶ｘ10', 'お茶ｘ10']);
  });
});

// Kick のサブスクを、マーケの「新しいサブスク」「継続のサブスク」にも入れる(横の欄の「サブスク」と同じ数)。
//   前は Kick の SubscriptionEvent・再サブのお祝い(celebration)の行に subEvent が無く、マーケの2つの札にも
//   時刻の言葉にも出ていなかった。横の欄(platformMetrics)の「サブスク」と何か月目かの列には数えていたので、数が食い違った。
// 決まり(受信と同じ1つ): 何か月目かが 2 以上なら 'resub'(継続)、それ以外は 'sub'(新しい)。Twitch と同じ言葉。
//   ギフトサブ(GiftedSubscriptionsEvent)は贈った人の新しいサブスクにしない(#1866 の件数のまま)。
// 実際の道筋: Pusher の1通(文字列) → parsePusherFrame → parseKickEvent → 保存層の行 → exportCommentsFromStoredRows
//   → aggregateMarketingReport → buildMarketingDashboardHtml / 横の欄: tallySupportItems → panelExtraChips
import { describe, it, expect } from 'vitest';
import { parsePusherFrame, parseKickEvent } from './kickChatParse.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { exportCommentsFromStoredRows } from '../youtube/exportStoredComments.js';
import { tallySupportItems, panelExtraChips } from '../platform/platformMetrics.js';

const T0 = Date.parse('2026-11-08T09:40:00Z');
const LV = 'kk.rinkch.981429131600';
/** Kick のイベント名(ページが送る形のまま 'App' + バックスラッシュ + 'Events' + …) @param {string} name */
const EV = (name) => ['App', 'Events', name].join('\\');

/** Pusher の1通(文字列・data も JSON 文字列)。形は kickRealtime.test.js / kick-recording.spec.js の実測から写した */
function pusher(/** @type {string} */ event, /** @type {Record<string, unknown>} */ data) {
  return JSON.stringify({ event, channel: 'chatrooms.77.v2', data: JSON.stringify(data) });
}

const FRAMES = [
  pusher(EV('ChatMessageEvent'), { id: 'm1', chatroom_id: 77, content: 'こんばんは', type: 'message', created_at: '2026-11-08T09:41:00+00:00', sender: { id: 1007, username: 'New_Sub', slug: 'new_sub', identity: { color: '#00ff00', badges: [] } } }),
  pusher(EV('SubscriptionEvent'), { chatroom_id: 77, username: 'New_Sub', months: 1 }),
  pusher(EV('SubscriptionEvent'), { chatroom_id: 77, username: 'Fan_A', months: 3 }),
  pusher(EV('ChatMessageEvent'), { id: 'c1', chatroom_id: 77, content: 'ok', type: 'celebration', created_at: '2026-11-08T09:49:53+00:00', sender: { id: 1008, username: 'reema_505a', slug: 'reema-505a', identity: { badges: [] } }, metadata: { celebration: { type: 'subscription_renewed', total_months: 26 } } }),
  pusher(EV('GiftedSubscriptionsEvent'), { chatroom_id: 77, correlation_id: 'cor-1', gifted_usernames: ['a', 'b', 'c', 'd', 'e'], gifter_username: '1B7R', gifted_total: 5, gifter_total: 6, chunk_details: null }),
];

/** 受信 → 保存層の行(入口と同じく parseKickEvent の結果に platform と受け取った時刻を足す) */
function storedRows() {
  const rows = [];
  for (let i = 0; i < 30; i += 1) {
    rows.push({ id: `t${i}`, channelId: `kk:${100 + (i % 3)}`, name: `v${i % 3}`, text: ['こんばんは', 'www', 'がんばれ'][i % 3], kind: 'text', platform: 'kick', recordedAt: T0 + i * 20_000 });
  }
  FRAMES.forEach((raw, j) => {
    const at = T0 + (2 + j) * 60_000;
    const item = parseKickEvent(/** @type {any} */ (parsePusherFrame(raw)), { chatroomId: '77', nowMs: at, who: (n) => (n.toLowerCase() === 'new_sub' ? { id: '1007', slug: 'new_sub' } : null) });
    expect(item).not.toBeNull();
    rows.push({ ...item, platform: 'kick', recordedAt: at });
  });
  return rows;
}

/** @param {any[]} rows */
async function marketingHtml(rows) {
  const comments = await exportCommentsFromStoredRows(rows, LV);
  return buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), { platform: 'kick', commentsForAnalytics: comments, programStartAtMs: T0 });
}

/** @param {string} html @param {string} id */
function section(html, id) {
  const start = html.indexOf(`id="${id}"`);
  return start < 0 ? '' : html.slice(start, html.indexOf('</section>', start));
}

/** マーケの章の札(数字の文字) @param {string} html @param {string} label */
function card(html, label) {
  const m = section(html, 'mkt-platform-dedicated').match(new RegExp(`mkt-kpi__val">([^<]*)</span><span class="mkt-kpi__label">${label}</span>`));
  return m ? m[1] : null;
}

/** @param {any[]} rows */
function panelSubs(rows) {
  const support = { ...tallySupportItems(rows), ready: true };
  return panelExtraChips('kick', { support }).find((x) => x.key === 'subs')?.text ?? null;
}

describe('Kick のサブスク: マーケの「新しいサブスク」「継続のサブスク」と横の欄の「サブスク」を同じ数にする', () => {
  it('受信の時点で何か月目かから新しい・継続を決める(Twitch と同じ言葉)。ギフトサブには付けない', () => {
    const rows = storedRows();
    const subs = rows.filter((r) => r.kind === 'membership');
    expect(subs.map((r) => [r.name, r.subMonths, r.subEvent])).toEqual([
      ['New_Sub', 1, 'sub'],
      ['Fan_A', 3, 'resub'],
      ['reema_505a', 26, 'resub'],
    ]);
    const gift = rows.find((r) => r.kind === 'membership_gift');
    expect(gift).toMatchObject({ giftCount: 5, name: '1B7R' });
    expect(gift).not.toHaveProperty('subEvent');
  });

  it('マーケの札: 新しいサブスク 1件・継続のサブスク 2件(合わせて横の欄の 3)・ギフトサブ 5件は #1866 のまま', async () => {
    const rows = storedRows();
    const html = await marketingHtml(rows);
    expect(panelSubs(rows)).toBe('3');
    expect(card(html, '新しいサブスク')).toBe('1件');
    expect(card(html, '継続のサブスク')).toBe('2件');
    expect(card(html, 'ギフトサブ')).toBe('5件');
  });

  it('「KICKs とサブスクの時刻」: 新しいサブスク 1・継続のサブスク 2・ギフトサブ 5件(贈った人は新しいサブスクにしない)', async () => {
    const sec = section(await marketingHtml(storedRows()), 'mkt-streamer-moments');
    expect(sec.match(/\d{2}:\d{2} 新しいサブスク（記録）/g) || []).toHaveLength(1);
    expect(sec.match(/\d{2}:\d{2} 継続のサブスク（記録）/g) || []).toHaveLength(2);
    expect(sec).toMatch(/\d{2}:\d{2} ギフトサブ 5件（記録）/);
  });

  it('subEvent の無い以前の Kick の行も、読むときに同じ決まりで分ける(保存した記録は書き換えない)', async () => {
    const rows = storedRows().map((r) => {
      const old = { ...r };
      delete old.subEvent;
      return old;
    });
    const html = await marketingHtml(rows);
    expect(card(html, '新しいサブスク')).toBe('1件');
    expect(card(html, '継続のサブスク')).toBe('2件');
    expect(panelSubs(rows)).toBe('3');
  });
});

import { describe, expect, it } from 'vitest';
import { buildMediaKitSupporters } from './mediaKitStats.js';
import { buildMediaKitHtml } from './mediaKitHtml.js';

/**
 * 2026-12-28: メディアキット(「レポート」の1章)の「💬 コメント応援」が、ギフト・サブスク・レイド・フォロー・ファン登録の行も
 *   コメントとして数えていた。同じ表の「コメント数（累計）」(liveCommenterStats.js → isViewerCommentRow)は数えないので、
 *   7件書いて1回ギフトを贈った人が「8件」と出て、ギフトの多い人がコメントの多い人より上に並んでいた
 *   (SHOWROOM・TikTok はギフトの行が多く、TikTok はフォローの通知も1件ずつ足されていた)。
 *   行の形は記録の行(ytNicoShim → readAllCommentsForLive)のとおり ytKind / ytPlatform を持つ。
 */
const T0 = Date.UTC(2026, 11, 27, 11, 0, 0);

/** @param {string} uid @param {number} n @param {string} platform */
function chats(uid, n, platform) {
  return Array.from({ length: n }, (_, i) => ({
    userId: uid,
    nickname: uid,
    text: `こんばんは ${i}`,
    capturedAt: T0 + i * 60_000,
    ytKind: 'text',
    ytPlatform: platform,
  }));
}

describe('メディアキットのコメント応援: 応援の行(ギフト・サブスク・レイド・フォロー)をコメントに数えない', () => {
  const cases = [
    {
      platform: 'showroom',
      support: { text: 'ハート ×10', ytKind: 'superchat', ytAmount: 100, ytCurrency: 'SRPT', ytGiftName: 'ハート', ytGiftCount: 10 },
    },
    { platform: 'tiktok', support: { text: 'フォローしました', ytKind: 'follow' } },
    { platform: 'tiktok', support: { text: 'バラ ×10', ytKind: 'superchat', ytAmount: 10, ytCurrency: 'TTCOIN', ytGiftName: 'バラ', ytGiftCount: 10 } },
    { platform: 'twitch', support: { text: '42人でレイドしてきました', ytKind: 'tw_raid', ytAmount: 42 } },
    { platform: 'twitch', support: { text: 'ギフトサブを5件贈りました', ytKind: 'membership_gift', ytGiftCount: 5 } },
    { platform: 'kick', support: { text: '20人でホストしてきました', ytKind: 'kk_host', ytAmount: 20 } },
    { platform: 'mixch', support: { text: 'ファンになりました', ytKind: 'mx_fan' } },
    { platform: '', support: { text: 'メンバーになりました', ytKind: 'membership', subEvent: 'sub' } },
    // 値段の出ないアイテム(ふわっちの表彰状・ツイキャスのスター)は kind=text で名前だけ持つ
    { platform: 'whowatch', support: { text: '表彰状', ytKind: 'text', ytGiftName: '表彰状' } },
  ];

  for (const { platform, support } of cases) {
    it(`${platform || 'youtube'} の ${support.ytKind}${support.ytGiftName ? `(${support.ytGiftName})` : ''} の行を、その人のコメント件数に足さない`, () => {
      const rows = [
        ...chats('gifter', 7, platform),
        { userId: 'gifter', nickname: 'gifter', capturedAt: T0 + 10 * 60_000, ytPlatform: platform, ...support },
        ...chats('talker', 7, platform),
      ];
      const out = buildMediaKitSupporters({ commentRowsByLive: { lv900000000123: rows } });
      expect(out.commentTop.find((e) => e.userId === 'gifter')?.count).toBe(7);
      expect(out.commentTop.find((e) => e.userId === 'talker')?.count).toBe(7);
    });
  }

  it('応援の行しか無い人はコメント応援に並ばず、常連の分母(集計できた応援者)にも入らない', () => {
    const rows = [
      ...chats('talker', 3, 'showroom'),
      { userId: 'gift-only', nickname: 'gift-only', text: '花火', capturedAt: T0, ytKind: 'superchat', ytAmount: 500, ytCurrency: 'SRPT', ytGiftName: '花火', ytPlatform: 'showroom' },
    ];
    const out = buildMediaKitSupporters({ commentRowsByLive: { lv900000000123: rows } });
    expect(out.commentTop.map((e) => e.userId)).toEqual(['talker']);
    expect(out.regulars.supporters).toBe(1);
  });

  it('メディアキットの表でも、ギフトを贈った人の件数はコメントの数だけ(「7 件」)', () => {
    const rows = [
      ...chats('gifter', 7, 'showroom'),
      { userId: 'gifter', nickname: 'gifter', text: 'ハート ×10', capturedAt: T0, ytKind: 'superchat', ytAmount: 100, ytCurrency: 'SRPT', ytGiftName: 'ハート', ytGiftCount: 10, ytPlatform: 'showroom' },
    ];
    const supporters = buildMediaKitSupporters({ commentRowsByLive: { lv900000000123: rows } });
    const html = buildMediaKitHtml(/** @type {any} */ ({ windows: [], broadcaster: null, supporters }), { generatedAtMs: T0, platformId: 'showroom' });
    expect(html).toContain('7 件・1 配信');
    expect(html).not.toContain('8 件・1 配信');
  });

  it('ニコ生の普通のコメント(ytKind の無い行)は今までどおり全部数える', () => {
    const rows = [
      { userId: '101', nickname: 'たろう', text: 'こんばんは' },
      { userId: '101', nickname: 'たろう', text: '8888' },
      { userId: '102', nickname: 'はなこ', text: 'わこつ' },
    ];
    const out = buildMediaKitSupporters({ commentRowsByLive: { lv351735139: rows } });
    expect(out.commentTop[0]).toEqual({ userId: '101', name: 'たろう', count: 2, liveCount: 1 });
  });
});

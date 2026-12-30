import { describe, expect, it } from 'vitest';
import { isChatBot } from './chatBots.js';
import { buildInfluenceRanking, reportInfluenceLabel, withoutChatBotCounts } from './reportInfluence.js';

const NOW = Date.parse('2026-12-25T18:00:00+09:00');

describe('チャット bot', () => {
  it('名前がぴったり同じアカウントだけを bot とする', () => {
    expect(isChatBot({ login: 'streamelements' })).toBe(true);
    expect(isChatBot({ nickname: 'StreamElements' })).toBe(true);
    expect(isChatBot({ name: '@Nightbot' })).toBe(true);
    expect(isChatBot({ login: 'ananonymousgifter' })).toBe(true);
    expect(isChatBot({ name: 'StreamElements（8123456789）' })).toBe(true);
    for (const nickname of ['nightbot_fan', 'ボット好き', 'robot', '', null]) expect(isChatBot({ nickname })).toBe(false);
  });

  it('影響力ランキングと人数の表示に出さない', () => {
    const cache = { 'tw:100135110': { count: 978_780, at: NOW - 1000 }, 'tw:58355428': { count: 542, at: NOW - 1000 } };
    const bot = { userId: 'tw:100135110', nickname: 'StreamElements' };
    const fan = { userId: 'tw:58355428', nickname: 'あおい' };
    const cleaned = withoutChatBotCounts(cache, [bot, fan]);
    // 名前を渡さない章(ID だけで引く)でも出ない
    expect(reportInfluenceLabel([{ userId: bot.userId }], cleaned, 'twitch', NOW)).toBe('');
    expect(reportInfluenceLabel([{ userId: fan.userId }], cleaned, 'twitch', NOW)).toBe('フォロワー 542');
    expect(cache['tw:100135110'].count, '元の控えは変えない').toBe(978_780);
    const people = [bot, fan].map((c) => ({ uid: c.userId, comments: [c], commentCount: 1 }));
    const ranking = buildInfluenceRanking({ people, platformId: 'twitch', influenceCache: cleaned, now: NOW });
    expect(ranking.rows.map((r) => [r.rank, r.uid, r.followerCount])).toEqual([[1, 'tw:58355428', 542]]);
  });
});

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildVenueFallbackSupportPicks,
  composeVenueFallbackLaneBuckets
} from './venueFallbackSupportPicks.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('buildVenueFallbackSupportPicks', () => {
  it('panel mirror が無くても保存済みギフト・公式ギフト順位・広告順位から段を作る', () => {
    const support = buildVenueFallbackSupportPicks({
      liveId: 'lv123',
      giftUsers: [{ userId: '123456', nickname: '記録済み', capturedAt: 10 }],
      giftRankingRows: [{
        rank: 1,
        name: '公式ギフト',
        contribution: 250,
        userPageUrl: 'https://www.nicovideo.jp/user/234567'
      }],
      adRankingRows: [{
        rank: 1,
        name: '公式広告',
        contribution: 500,
        userPageUrl: 'https://www.nicovideo.jp/user/345678'
      }]
    });

    expect(support.gift.map((item) => item.entry.userId)).toEqual(['123456', '234567']);
    expect(support.gift[1].stats.giftPt).toBe(250);
    expect(support.ad.map((item) => item.entry.userId)).toEqual(['345678']);
    expect(support.ad[0].stats.adPt).toBe(500);
  });

  it('liveId が無いときや壊れた入力から値を作らない', () => {
    expect(buildVenueFallbackSupportPicks({ giftUsers: [{ userId: '123456' }] })).toEqual({
      gift: [],
      ad: []
    });
    expect(buildVenueFallbackSupportPicks({
      liveId: 'lv123',
      giftUsers: 'broken',
      giftRankingRows: { rows: [{ contribution: 999 }] },
      adRankingRows: [null, 'broken']
    })).toEqual({ gift: [], ad: [] });
  });

  it('鏡なしの席段に独立取得したギフト・広告段を加え、入力配列を変更しない', () => {
    const fallback = {
      link: [{ entry: { userId: '111111' } }],
      konta: [],
      tanu: []
    };
    const support = {
      gift: [{ entry: { userId: '222222' } }],
      ad: [{ entry: { userId: '333333' } }]
    };
    const result = composeVenueFallbackLaneBuckets(fallback, support);

    expect(result.gift).toBe(support.gift);
    expect(result.ad).toBe(support.ad);
    expect(result.link).toBe(fallback.link);
    expect(fallback).not.toHaveProperty('gift');
  });
});

describe('venue fallback source wiring', () => {
  it('会場がstorageから自身でギフト・ランキングを読み、fallback段へ供給する', () => {
    const venue = fs.readFileSync(path.join(root, 'src/extension/venueBar.js'), 'utf8');
    expect(venue).toContain('giftThrowerStorageKeys(lid)');
    expect(venue).toContain('kokenContribStorageKey(lid)');
    expect(venue).toContain('nls_nicoad_api_ranking_${lid}');
    expect(venue).toContain('buildVenueFallbackSupportPicks({');
    expect(venue).toContain('composeVenueFallbackLaneBuckets(fallbackLaneBuckets, fallbackSupport)');
    expect(venue).toContain('refreshVenueFallbackSupportPicks(liveId, false)');
    expect(venue).toContain('supportSourceKeys.some((key) => changes[key])');
    expect(venue).toContain('venueFallbackSupportReadSeq += 1');
  });
});

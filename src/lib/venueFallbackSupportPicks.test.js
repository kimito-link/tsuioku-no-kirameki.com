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

describe('ギフト列の顔', () => {
  it('人の控えに無い人(ニコ生以外)は、ギフトの記録についてきた顔を出す', () => {
    const icon = 'https://files.kick.com/images/user/7007/profile_image/a.webp';
    const { gift } = buildVenueFallbackSupportPicks({
      liveId: 'lv900000000001',
      giftUsers: [{ userId: '8000007007', nickname: 'おくりぬし', capturedAt: 1, avatarUrl: icon }],
      profileAvatarMap: {}
    });
    expect(gift.map((g) => g.displaySrc)).toEqual([icon]);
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

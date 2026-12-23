import { describe, expect, it } from 'vitest';
import { commenterFollowLiveStorageKey } from './storageKeys.js';
import { buildPriorFollowEntries, FOLLOW_LIVE_PREFIX, pickPriorFollowLiveKeys } from './priorFollowEntries.js';
import { analyzeCommenterFollowDeltas } from './commenterFollowAnalytics.js';

const snap = (/** @type {any[]} */ ...rows) => ({ rows });
const row = (/** @type {string} */ userId, /** @type {number} */ followerCount, /** @type {number} */ followFetchedAt) => ({ userId, commentCount: 1, nickname: '', followerCount, followFetchedAt });

describe('priorFollowEntries', () => {
  it('配信ごとの控えのキーと接頭辞が同じ', () => {
    expect(commenterFollowLiveStorageKey('lv1')).toBe(`${FOLLOW_LIVE_PREFIX}lv1`);
  });

  it('今回の配信とほかのキーを除き、新しい配信から上限まで選ぶ', () => {
    const keys = ['lv9', 'lv11', 'lv10', 'lv12', 'bad'].map((id) => FOLLOW_LIVE_PREFIX + id).concat('nls_comments_lv13');
    expect(pickPriorFollowLiveKeys(keys, 'lv12', 2)).toEqual([FOLLOW_LIVE_PREFIX + 'lv11', FOLLOW_LIVE_PREFIX + 'lv10']);
  });

  it('今回より後の配信は枠に入れず、チャンネル放送の控えも落とさない', () => {
    const keys = ['lv30', 'lv20', 'lv10', 'lv9', 'ch5'].map((id) => FOLLOW_LIVE_PREFIX + id);
    expect(pickPriorFollowLiveKeys(keys, 'lv20', 2)).toEqual([FOLLOW_LIVE_PREFIX + 'lv10', FOLLOW_LIVE_PREFIX + 'ch5']);
  });

  it('今回より前に取った値のうち一番新しいものを選ぶ(同じ時刻の使い回しは前の値にしない)', () => {
    const prior = buildPriorFollowEntries([snap(row('1', 10, 100)), null, snap(row('1', 20, 200)), snap(row('1', 30, 300))], () => 300);
    expect(prior['1']).toMatchObject({ followerCount: 20, fetchedAt: 200 });
    expect(buildPriorFollowEntries([snap(row('1', 30, 300))], () => 0)).toEqual({});
  });

  it('増減の表まで値が届く。フォロー数が片方しか無い人は増減0', () => {
    const prior = buildPriorFollowEntries([snap(row('1', 10, 100))], () => 300);
    const out = analyzeCommenterFollowDeltas(/** @type {any} */ ([{ userId: '1', nickname: '', commentCount: 1, followerCount: 15, followeeCount: 50, followFetchedAt: 300 }]), prior);
    expect(out.increased).toMatchObject([{ followerDelta: 5, followeeDelta: 0 }]);
  });
});

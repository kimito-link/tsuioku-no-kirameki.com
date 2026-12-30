import { describe, expect, it } from 'vitest';
import {
  INFLUENCE_CACHE_MAX,
  INFLUENCE_CACHE_TTL_MS,
  INFLUENCE_HIGHLIGHT_MS,
  INFLUENCE_MIN_FOLLOWERS,
  applyPopInfluenceLabels,
  followerCountMark,
  formatInfluenceCount,
  influenceAnnounceText,
  influenceCacheFresh,
  influenceCacheKey,
  influenceKeysForPerson,
  influenceLabelFor,
  normalizeInfluenceCache,
  noteInfluenceHighlight,
  planInfluenceReads,
  readInfluenceCount,
  writeInfluenceCache,
} from './influentialViewer.js';

// 作り物の ID だけを使う。実在の配信者・視聴者・コメントは書かない。
const YT_ID = `UC${'a'.repeat(22)}`;
const INVALID_COUNTS = [
  null,
  undefined,
  '5000',
  5000.5,
  -1,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  2_000_000_001,
  true,
  {},
  [],
];

describe('定数', () => {
  it('しきい値・控えの期限・上限・光る時間', () => {
    expect(INFLUENCE_MIN_FOLLOWERS).toBe(5000);
    expect(INFLUENCE_CACHE_TTL_MS).toBe(86_400_000);
    expect(INFLUENCE_CACHE_MAX).toBe(4000);
    expect(INFLUENCE_HIGHLIGHT_MS).toBe(5000);
  });
});

describe('formatInfluenceCount', () => {
  it('0 と 1万未満はそのまま、万・億は小数1桁を切り捨てる', () => {
    const cases = [
      [0, '0'],
      [1, '1'],
      [9999, '9999'],
      [10000, '1万'],
      [10001, '1万'],
      [10999, '1万'],
      [11000, '1.1万'],
      [19999, '1.9万'],
      [99999, '9.9万'],
      [100000, '10万'],
      [99999999, '9999.9万'],
      [100000000, '1億'],
      [109999999, '1億'],
      [110000000, '1.1億'],
      [999999999, '9.9億'],
      [1000000000, '10億'],
      [2000000000, '20億'],
    ];
    for (const [count, label] of cases) {
      expect(formatInfluenceCount(count)).toBe(label);
    }
    expect(formatInfluenceCount(-0)).toBe('0');
  });

  it('人数が作れない値では空にし、0 や推測の数を作らない', () => {
    for (const count of INVALID_COUNTS) {
      expect(formatInfluenceCount(count)).toBe('');
    }
  });
});

describe('influenceLabelFor', () => {
  it('5,000 以上かつ配信者の 10% 以上のときだけ短い人数を出す', () => {
    expect(influenceLabelFor(5000, 50000)).toBe('5000');
    expect(influenceLabelFor(5000, 50001)).toBe('');
    expect(influenceLabelFor(4999, 0)).toBe('');
    expect(influenceLabelFor(5000, 0)).toBe('5000');
    expect(influenceLabelFor(10000, 100000)).toBe('1万');
    expect(influenceLabelFor(10001, 100010)).toBe('1万');
    expect(influenceLabelFor(10001, 100011)).toBe('');
    expect(influenceLabelFor(12345, 100000)).toBe('1.2万');
  });

  it('視聴者の人数が作れない値では空', () => {
    for (const viewerCount of INVALID_COUNTS) {
      expect(influenceLabelFor(viewerCount, 0)).toBe('');
    }
  });

  it('配信者の人数が作れない値では空（上限超えも含む）', () => {
    for (const streamerCount of INVALID_COUNTS) {
      expect(influenceLabelFor(10000, streamerCount)).toBe('');
    }
    expect(influenceLabelFor(2_000_000_000, 2_000_000_001)).toBe('');
  });
});

describe('followerCountMark', () => {
  it('分かっている人数は出し、金色は影響力のある人だけ', () => {
    expect(followerCountMark(0, null)).toEqual({ label: '0', gold: false });
    expect(followerCountMark(4999, 0)).toEqual({ label: '4999', gold: false });
    expect(followerCountMark(5000, 50000)).toEqual({ label: '5000', gold: true });
    expect(followerCountMark(5000, 50001)).toEqual({ label: '5000', gold: false });
    expect(followerCountMark(12345, 100000)).toEqual({ label: '1.2万', gold: true });
    expect(followerCountMark(12345, 200000)).toEqual({ label: '1.2万', gold: false });
  });

  it('配信者の人数が不明でも人数は出すが金色にしない', () => {
    for (const streamerCount of [null, undefined, '50000', Number.NaN, -1, 50000.5]) {
      expect(followerCountMark(5000, streamerCount)).toEqual({ label: '5000', gold: false });
    }
  });

  it('視聴者の人数が作れない値では null', () => {
    for (const viewerCount of INVALID_COUNTS) {
      expect(followerCountMark(viewerCount, 0)).toBeNull();
    }
  });
});

describe('applyPopInfluenceLabels', () => {
  it('人数が分かる人にだけ印を付け、金色は影響力のある人だけ', () => {
    const picked = [
      { entry: { userId: '111' } },
      { entry: { userId: '222' } },
      { entry: { userId: '333' } },
    ];
    const counts = { 'nico:111': 6000, 'nico:222': 4999, 'nico:333': 0 };
    applyPopInfluenceLabels(picked, (key) => counts[key], 50000);
    expect(picked[0]).toEqual({ entry: { userId: '111' }, influenceLabel: '6000', influenceGold: true });
    expect(picked[1]).toEqual({ entry: { userId: '222' }, influenceLabel: '4999', influenceGold: false });
    expect(picked[2]).toEqual({ entry: { userId: '333' }, influenceLabel: '0', influenceGold: false });
  });

  it('配信者の人数が不明でも人数は付け、金色にしない', () => {
    const picked = [{ entry: { userId: '111' } }];
    applyPopInfluenceLabels(picked, () => 6000, null);
    expect(picked[0].influenceLabel).toBe('6000');
    expect(picked[0].influenceGold).toBe(false);
  });

  it('人数が無い・作れない人は古い印を消す', () => {
    for (const count of [undefined, null, ...INVALID_COUNTS]) {
      const person = {
        entry: { userId: '111' },
        influenceLabel: '9.9万',
        influenceGold: true,
      };
      applyPopInfluenceLabels([person], () => count, 0);
      expect(person).toEqual({ entry: { userId: '111' } });
    }
  });

  it('countOf が関数でなければ古い印を消し、picked が配列でなければ何もしない', () => {
    const person = { entry: { userId: '111' }, influenceLabel: '6000', influenceGold: true };
    applyPopInfluenceLabels([person], null, 0);
    expect(person).toEqual({ entry: { userId: '111' } });
    expect(() => applyPopInfluenceLabels(null, () => 6000, 0)).not.toThrow();
    expect(() => applyPopInfluenceLabels(undefined, () => 6000, 0)).not.toThrow();
    expect(() => applyPopInfluenceLabels('テストA', () => 6000, 0)).not.toThrow();
  });

  it('オブジェクトでない要素は飛ばす', () => {
    const person = { entry: { userId: '111' } };
    const picked = [null, 'テストA', 42, person];
    applyPopInfluenceLabels(picked, () => 6000, 50000);
    expect(person.influenceLabel).toBe('6000');
    expect(person.influenceGold).toBe(true);
  });

  it('最初のキーで数が取れなければ次のキーを引き、取れたらそこで止まる', () => {
    const calls = [];
    const person = { entry: { id: 'tw:Sample_Login', login: 'sample_login' } };
    applyPopInfluenceLabels(
      [person],
      (key) => {
        calls.push(key);
        return key === 'tw:@sample_login' ? 6000 : undefined;
      },
      50000,
    );
    expect(calls).toEqual(['tw:sample_login', 'tw:@sample_login']);
    expect(person.influenceLabel).toBe('6000');

    const calls2 = [];
    const person2 = { entry: { id: 'tw:Sample_Login', login: 'sample_login' } };
    applyPopInfluenceLabels(
      [person2],
      (key) => {
        calls2.push(key);
        return key === 'tw:sample_login' ? 0 : 6000;
      },
      50000,
    );
    expect(calls2).toEqual(['tw:sample_login']);
    expect(person2.influenceLabel).toBe('0');
    expect(person2.influenceGold).toBe(false);
  });

  it('文字列の人数は数として扱わず、次のキーを引く', () => {
    const person = { entry: { id: 'tw:Sample_Login', login: 'sample_login' } };
    applyPopInfluenceLabels(
      [person],
      (key) => (key === 'tw:sample_login' ? '6000' : 7000),
      50000,
    );
    expect(person.influenceLabel).toBe('7000');
  });

  it('他サービスの行の仮の数字 ID ではニコニコの控えを引かない', () => {
    const calls = [];
    const person = {
      entry: { channelId: `yt:${YT_ID}`, userId: '12345' },
      influenceLabel: '9.9万',
      influenceGold: true,
    };
    applyPopInfluenceLabels(
      [person],
      (key) => {
        calls.push(key);
        return key === 'nico:12345' ? 9999 : undefined;
      },
      0,
    );
    expect(calls).toEqual([`yt:${YT_ID}`]);
    expect(person).toEqual({ entry: { channelId: `yt:${YT_ID}`, userId: '12345' } });
  });
});

describe('influenceCacheFresh', () => {
  it('24時間未満だけ新しく、ちょうど24時間と未来の時刻は古い扱い', () => {
    const entry = { count: 6000, at: 1000 };
    expect(influenceCacheFresh(entry, 1000)).toBe(true);
    expect(influenceCacheFresh(entry, 1000 + 86_399_999)).toBe(true);
    expect(influenceCacheFresh(entry, 1000 + 86_400_000)).toBe(false);
    expect(influenceCacheFresh(entry, 999)).toBe(false);
  });

  it('ttl を渡したときはその境界で判定する', () => {
    const entry = { count: 6000, at: 1000 };
    expect(influenceCacheFresh(entry, 5999, 5000)).toBe(true);
    expect(influenceCacheFresh(entry, 6000, 5000)).toBe(false);
    expect(influenceCacheFresh(entry, 1000, 0)).toBe(false);
    expect(influenceCacheFresh(entry, 1000, -1)).toBe(false);
  });

  it('件の形や時刻が数でなければ新しくない', () => {
    for (const entry of [null, undefined, 'テストA', 42, {}, { at: '1000' }, { at: null }, { at: Number.NaN }]) {
      expect(influenceCacheFresh(entry, 1000)).toBe(false);
    }
    const entry = { count: 6000, at: 1000 };
    for (const now of ['1000', null, undefined, Number.NaN]) {
      expect(influenceCacheFresh(entry, now)).toBe(false);
    }
    for (const ttl of ['5000', null, Number.NaN]) {
      expect(influenceCacheFresh(entry, 1000, ttl)).toBe(false);
    }
  });

  it('新しさは時刻だけで決まり、件数の形は見ない', () => {
    expect(influenceCacheFresh({ count: '6000', at: 1000 }, 1000)).toBe(true);
  });
});

describe('readInfluenceCount', () => {
  const now = 100_000;

  it('新しい控えからは人数・0・null（無かった人）を読む', () => {
    expect(readInfluenceCount({ 'nico:1': { count: 6000, at: now - 1000 } }, 'nico:1', now)).toBe(6000);
    expect(readInfluenceCount({ 'nico:1': { count: 0, at: now } }, 'nico:1', now)).toBe(0);
    expect(readInfluenceCount({ 'nico:1': { count: null, at: now - 1000 } }, 'nico:1', now)).toBeNull();
    expect(readInfluenceCount({ 'nico:1': { count: 2_000_000_000, at: now - 1000 } }, 'nico:1', now))
      .toBe(2_000_000_000);
  });

  it('30日たった控え・未来の控えは未読（undefined）', () => {
    expect(readInfluenceCount({ 'nico:1': { count: 6000, at: now - 30 * 86_400_000 } }, 'nico:1', now))
      .toBeUndefined();
    expect(readInfluenceCount({ 'nico:1': { count: 6000, at: now + 1 } }, 'nico:1', now)).toBeUndefined();
  });

  it('壊れた件数は人数として読まず未読にする', () => {
    for (const count of ['6000', 6000.5, -1, Number.NaN, 2_000_000_001, true, undefined]) {
      expect(readInfluenceCount({ 'nico:1': { count, at: now - 1000 } }, 'nico:1', now)).toBeUndefined();
    }
    expect(readInfluenceCount({ 'nico:1': { at: now - 1000 } }, 'nico:1', now)).toBeUndefined();
  });

  it('キーや控え全体の形が壊れていれば未読', () => {
    const map = { 'nico:1': { count: 6000, at: now - 1000 } };
    expect(readInfluenceCount(map, 'nico:2', now)).toBeUndefined();
    expect(readInfluenceCount(map, '', now)).toBeUndefined();
    expect(readInfluenceCount(map, null, now)).toBeUndefined();
    expect(readInfluenceCount(null, 'nico:1', now)).toBeUndefined();
    expect(readInfluenceCount([], 'nico:1', now)).toBeUndefined();
    expect(readInfluenceCount('テストA', 'nico:1', now)).toBeUndefined();
    expect(readInfluenceCount(map, 'nico:1', '100000')).toBeUndefined();
    expect(readInfluenceCount(map, 'nico:1', Number.NaN)).toBeUndefined();
  });

  it('数字のキーは文字列にして引く', () => {
    expect(readInfluenceCount({ 123: { count: 6000, at: now - 1000 } }, 123, now)).toBe(6000);
  });
});

describe('writeInfluenceCache', () => {
  it('1人分を控え、入力のオブジェクトは変えない', () => {
    const input = { 'nico:1': { count: 100, at: 1000 } };
    const out = writeInfluenceCache(input, 'nico:2', 6000, 2000);
    expect(out).toEqual({
      'nico:1': { count: 100, at: 1000 },
      'nico:2': { count: 6000, at: 2000 },
    });
    expect(out).not.toBe(input);
    expect(input).toEqual({ 'nico:1': { count: 100, at: 1000 } });

    const overwritten = writeInfluenceCache(input, 'nico:1', 7000, 3000);
    expect(overwritten).toEqual({ 'nico:1': { count: 7000, at: 3000 } });
    expect(input).toEqual({ 'nico:1': { count: 100, at: 1000 } });
  });

  it('0 と上限はそのまま控え、壊れた数は null（無い）として控える', () => {
    expect(writeInfluenceCache({}, 'nico:1', 0, 1000)).toEqual({ 'nico:1': { count: 0, at: 1000 } });
    expect(writeInfluenceCache({}, 'nico:1', 2_000_000_000, 1000))
      .toEqual({ 'nico:1': { count: 2_000_000_000, at: 1000 } });
    for (const count of INVALID_COUNTS) {
      expect(writeInfluenceCache({}, 'nico:1', count, 1000)).toEqual({ 'nico:1': { count: null, at: 1000 } });
    }
  });

  it('控え全体の形が壊れていれば空から書き、キーや時刻が無ければ書かない', () => {
    for (const map of [null, undefined, [], 'テストA']) {
      expect(writeInfluenceCache(map, 'nico:1', 6000, 1000)).toEqual({ 'nico:1': { count: 6000, at: 1000 } });
    }
    const input = { 'nico:1': { count: 100, at: 1000 } };
    for (const key of ['', null, undefined, 0]) {
      const out = writeInfluenceCache(input, key, 6000, 2000);
      expect(out).toEqual(input);
      expect(out).not.toBe(input);
    }
    const out = writeInfluenceCache(input, 'nico:2', 6000, '2000');
    expect(out).toEqual(input);
    expect(writeInfluenceCache({}, 123, 6000, 1000)).toEqual({ 123: { count: 6000, at: 1000 } });
  });

  it('上限 4000 を超えたら古い at から消え、入力は変えない', () => {
    const input = {};
    for (let i = 0; i < 4000; i += 1) {
      input[`k${String(i).padStart(4, '0')}`] = { count: i, at: i };
    }
    const out = writeInfluenceCache(input, 'k4000', 6000, 4000);
    expect(Object.keys(out)).toHaveLength(4000);
    expect(out.k0000).toBeUndefined();
    expect(out.k0001).toEqual({ count: 1, at: 1 });
    expect(out.k3999).toEqual({ count: 3999, at: 3999 });
    expect(out.k4000).toEqual({ count: 6000, at: 4000 });
    expect(Object.keys(input)).toHaveLength(4000);
    expect(input.k0000).toEqual({ count: 0, at: 0 });
  });

  it('上限を大きく超えたら超えた分だけ古い順に消える', () => {
    const input = {};
    for (let i = 0; i < 4002; i += 1) {
      input[`k${String(i).padStart(4, '0')}`] = { count: i, at: i };
    }
    const out = writeInfluenceCache(input, 'k4002', 6000, 4002);
    expect(Object.keys(out)).toHaveLength(4000);
    expect(out.k0000).toBeUndefined();
    expect(out.k0001).toBeUndefined();
    expect(out.k0002).toBeUndefined();
    expect(out.k0003).toEqual({ count: 3, at: 3 });
    expect(out.k4002).toEqual({ count: 6000, at: 4002 });
  });

  it('いちばん古い人を書き直したら、その人は残り次の古い人が消える', () => {
    const input = {};
    for (let i = 0; i < 4001; i += 1) {
      input[`k${String(i).padStart(4, '0')}`] = { count: i, at: i };
    }
    const out = writeInfluenceCache(input, 'k0000', 777, 99_999);
    expect(Object.keys(out)).toHaveLength(4000);
    expect(out.k0000).toEqual({ count: 777, at: 99_999 });
    expect(out.k0001).toBeUndefined();
    expect(out.k4000).toEqual({ count: 4000, at: 4000 });
  });

  it('新しく書いた件がいちばん古ければ、その件自体が消える', () => {
    const input = {};
    for (let i = 0; i < 4000; i += 1) {
      input[`k${String(i).padStart(4, '0')}`] = { count: i, at: 10_000 + i };
    }
    const out = writeInfluenceCache(input, 'k4000', 6000, 0);
    expect(Object.keys(out)).toHaveLength(4000);
    expect(out.k4000).toBeUndefined();
    expect(out.k0000).toEqual({ count: 0, at: 10_000 });
  });

  it('at が無い件は古い扱いで先に消え、at が同じなら先に入っていた件が消える', () => {
    const withBroken = { bad: { count: 1 } };
    for (let i = 0; i < 3999; i += 1) {
      withBroken[`k${String(i).padStart(4, '0')}`] = { count: i, at: 10_000 + i };
    }
    const out1 = writeInfluenceCache(withBroken, 'k3999', 6000, 99_999);
    expect(Object.keys(out1)).toHaveLength(4000);
    expect(out1.bad).toBeUndefined();
    expect(out1.k0000).toEqual({ count: 0, at: 10_000 });

    const tied = {};
    for (let i = 0; i < 4000; i += 1) {
      tied[`k${String(i).padStart(4, '0')}`] = { count: i, at: 1000 };
    }
    const out2 = writeInfluenceCache(tied, 'k4000', 6000, 2000);
    expect(Object.keys(out2)).toHaveLength(4000);
    expect(out2.k0000).toBeUndefined();
    expect(out2.k0001).toEqual({ count: 1, at: 1000 });
  });
});

describe('normalizeInfluenceCache', () => {
  it('人数か null の件だけを残し、余分な欄は落とす', () => {
    const raw = {
      'nico:1': { count: 6000, at: 1000, extra: 'テストA' },
      'nico:2': { count: 0, at: 0 },
      'nico:3': { count: null, at: 2000 },
      'nico:4': { count: 2_000_000_000, at: 3000.5 },
      'nico:5': { count: 5, at: -100 },
    };
    const out = normalizeInfluenceCache(raw);
    expect(out).toEqual({
      'nico:1': { count: 6000, at: 1000 },
      'nico:2': { count: 0, at: 0 },
      'nico:3': { count: null, at: 2000 },
      'nico:4': { count: 2_000_000_000, at: 3000.5 },
      'nico:5': { count: 5, at: -100 },
    });
    expect(out['nico:1']).not.toBe(raw['nico:1']);
    expect(raw['nico:1']).toEqual({ count: 6000, at: 1000, extra: 'テストA' });
  });

  it('壊れた件数・at が数でない件・件でない値は落とす', () => {
    const raw = {
      'nico:1': { count: '6000', at: 1000 },
      'nico:2': { count: 6000.5, at: 1000 },
      'nico:3': { count: -1, at: 1000 },
      'nico:4': { count: 2_000_000_001, at: 1000 },
      'nico:5': { count: Number.NaN, at: 1000 },
      'nico:6': { at: 1000 },
      'nico:7': { count: 6000, at: '1000' },
      'nico:8': { count: 6000 },
      'nico:9': { count: 6000, at: null },
      'nico:10': { count: 6000, at: true },
      'nico:11': null,
      'nico:12': 'テストA',
      'nico:13': 42,
      'nico:14': [{ count: 6000, at: 1000 }],
      'nico:15': { count: 6000, at: 1000 },
    };
    expect(normalizeInfluenceCache(raw)).toEqual({ 'nico:15': { count: 6000, at: 1000 } });
  });

  it('保存値全体がオブジェクトでなければ空の控えにする', () => {
    for (const raw of [null, undefined, [], [{ count: 6000, at: 1000 }], 'テストA', 42, true]) {
      expect(normalizeInfluenceCache(raw)).toEqual({});
    }
  });

  it('キーの形は見ず、件の形が合えばそのまま残す', () => {
    expect(normalizeInfluenceCache({
      '': { count: 1, at: 2 },
      'unknown:1': { count: null, at: 3 },
    })).toEqual({
      '': { count: 1, at: 2 },
      'unknown:1': { count: null, at: 3 },
    });
  });

  // BUG: at が NaN の件は時刻として使えないのに、数として残ってしまう
  it.fails('at が NaN の件は落とす', () => {
    expect(normalizeInfluenceCache({ 'nico:1': { count: 6000, at: Number.NaN } })).toEqual({});
  });
});

describe('planInfluenceReads', () => {
  const now = 100_000;

  it('既定では一度に1人、limit は最大2人まで', () => {
    const ids = ['nico:1', 'nico:2', 'nico:3'];
    expect(planInfluenceReads(ids, {}, now)).toEqual(['nico:1']);
    expect(planInfluenceReads(ids, {}, now, {})).toEqual(['nico:1']);
    expect(planInfluenceReads(ids, {}, now, { limit: 2 })).toEqual(['nico:1', 'nico:2']);
    expect(planInfluenceReads(ids, {}, now, { limit: 3 })).toEqual(['nico:1', 'nico:2']);
  });

  // BUG: limit が 0 以下でも、先に1人入れてから止まるため1人読んでしまう
  it.fails('limit が 0 以下なら誰も読まない', () => {
    const ids = ['nico:1', 'nico:2', 'nico:3'];
    expect(planInfluenceReads(ids, {}, now, { limit: 0 })).toEqual([]);
    expect(planInfluenceReads(ids, {}, now, { limit: -1 })).toEqual([]);
  });

  it('整数でない limit は既定の1人として扱う', () => {
    const ids = ['nico:1', 'nico:2'];
    for (const limit of [1.5, '2', Number.NaN, null]) {
      expect(planInfluenceReads(ids, {}, now, { limit })).toEqual(['nico:1']);
    }
  });

  it('混雑中・画面が隠れているときは読まない（true のときだけ）', () => {
    const ids = ['nico:1'];
    expect(planInfluenceReads(ids, {}, now, { busy: true })).toEqual([]);
    expect(planInfluenceReads(ids, {}, now, { hidden: true })).toEqual([]);
    expect(planInfluenceReads(ids, {}, now, { busy: 1 })).toEqual(['nico:1']);
    expect(planInfluenceReads(ids, {}, now, { hidden: 'true' })).toEqual(['nico:1']);
    expect(planInfluenceReads(ids, {}, now, { busy: false, hidden: false })).toEqual(['nico:1']);
  });

  it('新しい控えがある人（0・null を含む）は飛ばし、古い・壊れた・未来の控えは読む', () => {
    const map = {
      'nico:1': { count: 0, at: now - 1000 },
      'nico:2': { count: null, at: now - 1000 },
      'nico:3': { count: 6000, at: now - 1000 },
      'nico:4': { count: 6000, at: now - 86_400_000 },
      'nico:5': { count: '6000', at: now - 1000 },
      'nico:6': { count: 6000, at: now + 1 },
    };
    expect(planInfluenceReads(['nico:1', 'nico:2', 'nico:3', 'nico:4'], map, now, { limit: 2 }))
      .toEqual(['nico:4']);
    expect(planInfluenceReads(['nico:5', 'nico:6'], map, now, { limit: 2 }))
      .toEqual(['nico:5', 'nico:6']);
  });

  it('重複と空の id は飛ばし、数字の id は文字列にする', () => {
    expect(planInfluenceReads(
      ['nico:1', 'nico:1', '', null, undefined, 0, 123, 'nico:2'],
      {},
      now,
      { limit: 2 },
    )).toEqual(['nico:1', '123']);
  });

  it('ids が配列でなければ空、控えが無ければ未読として読む', () => {
    for (const ids of [null, undefined, 'nico:1', {}]) {
      expect(planInfluenceReads(ids, {}, now)).toEqual([]);
    }
    expect(planInfluenceReads(['nico:1', 'nico:2'], null, now, { limit: 2 }))
      .toEqual(['nico:1', 'nico:2']);
  });

  // BUG: opts に null を渡すと例外になる（shouldDeferInfluenceRead は null を受け付ける）
  it.fails('opts が null でも既定で読む計画を立てる', () => {
    expect(planInfluenceReads(['nico:1'], {}, now, null)).toEqual(['nico:1']);
  });
});

describe('influenceAnnounceText', () => {
  it('人数の印の形だけを読み上げる文にする', () => {
    const cases = [
      ['0', 'フォロワー0'],
      ['5000', 'フォロワー5000'],
      ['9999', 'フォロワー9999'],
      ['1万', 'フォロワー1万'],
      ['1.2万', 'フォロワー1.2万'],
      ['9999.9万', 'フォロワー9999.9万'],
      ['1億', 'フォロワー1億'],
      ['20億', 'フォロワー20億'],
      [' 1.2万 ', 'フォロワー1.2万'],
    ];
    for (const [label, text] of cases) {
      expect(influenceAnnounceText(label)).toBe(text);
    }
    expect(influenceAnnounceText(5000)).toBe('フォロワー5000');
  });

  it('人数の形でない文字は空にし、コメントらしい文は読み上げない', () => {
    const labels = [
      '',
      '   ',
      null,
      undefined,
      Number.NaN,
      true,
      'テストです',
      'こんにちは',
      '5000人',
      'フォロワー5000',
      '1.2万人',
      '1.25万',
      '1.2.3万',
      '-5000',
      '+5000',
      '5,000',
      '５０００',
      '1.2 万',
      '万',
      '億',
      '.5万',
      '5.万',
      '1.2千',
      'abc123',
      '123abc',
    ];
    for (const label of labels) {
      expect(influenceAnnounceText(label)).toBe('');
    }
  });
});

describe('noteInfluenceHighlight', () => {
  it('初めて印が付いたときだけ開始し、5秒未満だけ光る', () => {
    const first = noteInfluenceHighlight({}, 'nico:1', 1000);
    expect(first).toEqual({ memory: { 'nico:1': 1000 }, fresh: true, started: true });

    expect(noteInfluenceHighlight(first.memory, 'nico:1', 1000))
      .toEqual({ memory: { 'nico:1': 1000 }, fresh: true, started: false });
    expect(noteInfluenceHighlight(first.memory, 'nico:1', 5999))
      .toEqual({ memory: { 'nico:1': 1000 }, fresh: true, started: false });
    expect(noteInfluenceHighlight(first.memory, 'nico:1', 6000))
      .toEqual({ memory: { 'nico:1': 1000 }, fresh: false, started: false });
    expect(noteInfluenceHighlight(first.memory, 'nico:1', 999))
      .toEqual({ memory: { 'nico:1': 1000 }, fresh: false, started: false });
  });

  it('入力の控えは変えず、別の人は独立して開始する', () => {
    const input = { 'nico:1': 1000 };
    const out = noteInfluenceHighlight(input, 'nico:2', 2000);
    expect(out).toEqual({ memory: { 'nico:1': 1000, 'nico:2': 2000 }, fresh: true, started: true });
    expect(out.memory).not.toBe(input);
    expect(input).toEqual({ 'nico:1': 1000 });
  });

  it('開始時刻 0 も記録として扱い、数でない記録は上書きして開始する', () => {
    expect(noteInfluenceHighlight({ 'nico:1': 0 }, 'nico:1', 0))
      .toEqual({ memory: { 'nico:1': 0 }, fresh: true, started: false });
    expect(noteInfluenceHighlight({ 'nico:1': 'テストA' }, 'nico:1', 1000))
      .toEqual({ memory: { 'nico:1': 1000 }, fresh: true, started: true });
    expect(noteInfluenceHighlight({ 'nico:1': null }, 'nico:1', 1000))
      .toEqual({ memory: { 'nico:1': 1000 }, fresh: true, started: true });
  });

  it('id や時刻が無ければ開始せず、控えの形が壊れていれば空から始める', () => {
    const input = { 'nico:1': 1000 };
    for (const id of ['', null, undefined, 0]) {
      const out = noteInfluenceHighlight(input, id, 2000);
      expect(out).toEqual({ memory: { 'nico:1': 1000 }, fresh: false, started: false });
      expect(out.memory).not.toBe(input);
    }
    expect(noteInfluenceHighlight(input, 'nico:2', '2000'))
      .toEqual({ memory: { 'nico:1': 1000 }, fresh: false, started: false });
    for (const memory of [null, undefined, [], 'テストA']) {
      expect(noteInfluenceHighlight(memory, 'nico:1', 1000))
        .toEqual({ memory: { 'nico:1': 1000 }, fresh: true, started: true });
    }
    expect(noteInfluenceHighlight({}, 123, 1000))
      .toEqual({ memory: { 123: 1000 }, fresh: true, started: true });
  });
});

describe('influenceCacheKey', () => {
  it('知っているサービスだけキーにし、Twitch 以外は id の大小を保つ', () => {
    expect(influenceCacheKey('nico', '12345')).toBe('nico:12345');
    expect(influenceCacheKey('yt', YT_ID)).toBe(`yt:${YT_ID}`);
    expect(influenceCacheKey('tw', 'Sample_Login')).toBe('tw:sample_login');
    expect(influenceCacheKey('ww', 'SampleId')).toBe('ww:SampleId');
    expect(influenceCacheKey('sr', 'SampleId')).toBe('sr:SampleId');
    expect(influenceCacheKey('mx', 'SampleId')).toBe('mx:SampleId');
    expect(influenceCacheKey('kk', 'Sample_Slug')).toBe('kk:sample_slug');
    expect(influenceCacheKey('tc', 'C:Sample_User')).toBe('tc:c:sample_user');
    expect(influenceCacheKey('tt', '@Sample.User')).toBe('tt:@sample.user');
    expect(influenceCacheKey('tc', 'c:tw1')).toBe('');
    expect(influenceCacheKey('KK', '@Sample-Slug')).toBe('kk:@sample-slug');
  });

  it('サービス名の大文字と前後の空白を揃え、id の前後の空白も落とす', () => {
    expect(influenceCacheKey(' NICO ', ' 12345 ')).toBe('nico:12345');
    expect(influenceCacheKey('Tw', ' Sample_Login ')).toBe('tw:sample_login');
    expect(influenceCacheKey('TW', '@Sample_Login')).toBe('tw:@sample_login');
    expect(influenceCacheKey(' YT ', ` ${YT_ID} `)).toBe(`yt:${YT_ID}`);
  });

  it('知らないサービスや空の id は空', () => {
    for (const platform of ['', '   ', null, undefined, 'youtube', 'twitter', 'niconico', 'ni co', 123]) {
      expect(influenceCacheKey(platform, '12345')).toBe('');
    }
    for (const id of ['', '   ', null, undefined, 0]) {
      expect(influenceCacheKey('nico', id)).toBe('');
    }
  });

  it('数字の id は文字列にし、id の中の文字はそのまま残す', () => {
    expect(influenceCacheKey('nico', 12345)).toBe('nico:12345');
    expect(influenceCacheKey('nico', 'a:b')).toBe('nico:a:b');
    expect(influenceCacheKey('nico', 'a b')).toBe('nico:a b');
  });
});

describe('influenceKeysForPerson', () => {
  it('行の形が壊れていればキーなし', () => {
    for (const entry of [null, undefined, 'テストA', 42, {}]) {
      expect(influenceKeysForPerson(entry)).toEqual([]);
    }
  });

  it('数字だけの id はニコニコのキーにし、欄の順に並べて重複を除く', () => {
    expect(influenceKeysForPerson({ userId: '12345' })).toEqual(['nico:12345']);
    expect(influenceKeysForPerson({ id: 12345 })).toEqual(['nico:12345']);
    expect(influenceKeysForPerson({ userId: '111', channelId: '222', id: '333' }))
      .toEqual(['nico:111', 'nico:222', 'nico:333']);
    expect(influenceKeysForPerson({ userId: '111', channelId: '111', id: '111' }))
      .toEqual(['nico:111']);
    expect(influenceKeysForPerson({ userId: ' 00123 ' })).toEqual(['nico:00123']);
  });

  it('数字の id は1桁から18桁までで、それ以外はニコニコのキーにしない', () => {
    expect(influenceKeysForPerson({ userId: '1' })).toEqual(['nico:1']);
    expect(influenceKeysForPerson({ userId: '123456789012345678' }))
      .toEqual(['nico:123456789012345678']);
    for (const userId of ['1234567890123456789', '-123', '12.3', '１２３', '12a']) {
      expect(influenceKeysForPerson({ userId })).toEqual([]);
    }
  });

  it('接頭辞付きの id はそのサービスのキーにし、接頭辞の大小は問わない', () => {
    expect(influenceKeysForPerson({ userId: 'nico:12345' })).toEqual(['nico:12345']);
    expect(influenceKeysForPerson({ channelId: `yt:${YT_ID}` })).toEqual([`yt:${YT_ID}`]);
    expect(influenceKeysForPerson({ userId: 'tw:Sample_Login' })).toEqual(['tw:sample_login', 'tw:@sample_login']);
    expect(influenceKeysForPerson({ channelId: 'tc:Sample_User', userId: '12345' })).toEqual(['tc:sample_user']);
    expect(influenceKeysForPerson({ channelId: 'tc:c:tw1', userId: '12345' })).toEqual([]);
    expect(influenceKeysForPerson({ channelId: 'ab:some_user', userId: '12345' })).toEqual([]);
    expect(influenceKeysForPerson({ channelId: 'tt:7000000000000000999', userId: '7000000000000000999', login: 'Sample.User' }))
      .toEqual(['tt:7000000000000000999', 'tt:@sample.user']);
    expect(influenceKeysForPerson({ ytKind: 'text', login: '@sample_channel' })).toEqual(['yt:@sample_channel']);
    expect(influenceKeysForPerson({ userId: 'ww:SampleId' })).toEqual(['ww:SampleId']);
    expect(influenceKeysForPerson({ userId: 'sr:SampleId' })).toEqual(['sr:SampleId']);
    expect(influenceKeysForPerson({ userId: 'mx:SampleId' })).toEqual(['mx:SampleId']);
    expect(influenceKeysForPerson({ userId: 'NICO:12345' })).toEqual(['nico:12345']);
    expect(influenceKeysForPerson({ userId: 'Tw:Sample_Login' })).toEqual(['tw:sample_login', 'tw:@sample_login']);
    expect(influenceKeysForPerson({ userId: ' tw: Sample_Login ' })).toEqual(['tw:sample_login', 'tw:@sample_login']);
  });

  it('接頭辞付きの欄は ytChannelId・channelId・userId・id の順に並ぶ', () => {
    expect(influenceKeysForPerson({
      ytChannelId: YT_ID,
      channelId: 'ww:SampleId',
      userId: 'sr:SampleId',
      id: 'mx:SampleId',
    })).toEqual([`yt:${YT_ID}`, 'ww:SampleId', 'sr:SampleId', 'mx:SampleId']);
  });

  it('UC で始まる24文字の id だけ YouTube のキーにする', () => {
    expect(influenceKeysForPerson({ channelId: YT_ID })).toEqual([`yt:${YT_ID}`]);
    expect(influenceKeysForPerson({ ytChannelId: YT_ID, userId: '12345' })).toEqual([`yt:${YT_ID}`]);
    for (const channelId of [
      `UC${'a'.repeat(21)}`,
      `UC${'a'.repeat(23)}`,
      `uc${'a'.repeat(22)}`,
      `UC${'a'.repeat(21)}!`,
    ]) {
      expect(influenceKeysForPerson({ channelId })).toEqual([]);
    }
  });

  it('他サービス（yt/tw/ww/sr/mx/kk/tc/tt）の行の仮の数字 ID を nico: にしない', () => {
    for (const platform of ['yt', 'tw', 'ww', 'sr', 'mx', 'kk', 'tc', 'tt']) {
      expect(influenceKeysForPerson({ channelId: `${platform}:sample_id`, userId: '12345', id: '67890' }))
        .toEqual(platform === 'tw' || platform === 'kk' || platform === 'tt' ? [`${platform}:sample_id`, `${platform}:@sample_id`] : [`${platform}:sample_id`]);
    }
    expect(influenceKeysForPerson({ channelId: 'kk:名前だけ', userId: '12345' })).toEqual(['kk:名前だけ']);
  });

  it('YouTube の行を示す欄があれば、数字 ID を nico: にしない', () => {
    expect(influenceKeysForPerson({ ytKind: 'sample', userId: '12345' })).toEqual([]);
    expect(influenceKeysForPerson({ ytPlatform: 'sample', id: '12345' })).toEqual([]);
    expect(influenceKeysForPerson({ ytChannelId: 'sample_id', userId: '12345' })).toEqual([]);
    expect(influenceKeysForPerson({ ytKind: '', ytPlatform: false, userId: '12345' }))
      .toEqual(['nico:12345']);
  });

  it('知らない接頭辞はキーにせず、別の欄の数字 ID はニコニコとして読む', () => {
    expect(influenceKeysForPerson({ userId: 'xx:12345' })).toEqual([]);
    expect(influenceKeysForPerson({ userId: 'youtube:12345' })).toEqual([]);
    expect(influenceKeysForPerson({ userId: 'xx:12345', id: '67890' })).toEqual(['nico:67890']);
    expect(influenceKeysForPerson({ userId: 'nico:111', id: '222' })).toEqual(['nico:111', 'nico:222']);
  });

  it('login だけの行は tw:@… になり、大小と前後の空白を揃える', () => {
    expect(influenceKeysForPerson({ login: 'sample_login' })).toEqual(['tw:@sample_login']);
    expect(influenceKeysForPerson({ login: ' Sample_Login ' })).toEqual(['tw:@sample_login']);
    expect(influenceKeysForPerson({ login: 'abc' })).toEqual(['tw:@abc']);
    expect(influenceKeysForPerson({ login: 'a'.repeat(25) })).toEqual([`tw:@${'a'.repeat(25)}`]);
    expect(influenceKeysForPerson({ login: '123' })).toEqual(['tw:@123']);
  });

  it('login の形が合わなければ tw: のキーにしない', () => {
    for (const login of ['ab', 'a'.repeat(26), '@sample_login', 'sample-login', 'sample.login', '']) {
      expect(influenceKeysForPerson({ login })).toEqual([]);
    }
  });

  it('login は他サービスのキーが既にあれば足さず、Twitch のキーがあれば両方引く', () => {
    expect(influenceKeysForPerson({ userId: '12345', login: 'sample_login' }))
      .toEqual(['nico:12345']);
    expect(influenceKeysForPerson({ channelId: `yt:${YT_ID}`, login: 'sample_login' }))
      .toEqual([`yt:${YT_ID}`]);
    expect(influenceKeysForPerson({ userId: 'ww:SampleId', login: 'sample_login' }))
      .toEqual(['ww:SampleId']);
    expect(influenceKeysForPerson({ id: 'tw:Sample_Login', login: 'sample_login' }))
      .toEqual(['tw:sample_login', 'tw:@sample_login']);
    expect(influenceKeysForPerson({ id: 'tw:other_login', login: 'sample_login' }))
      .toEqual(['tw:other_login', 'tw:@other_login', 'tw:@sample_login']);
    expect(influenceKeysForPerson({ id: 'tw:@Sample_Login', login: 'sample_login' }))
      .toEqual(['tw:@sample_login']);
  });
});

describe('influencePairsFromFollowCache', () => {
  it('フォローの控えにだけ人数がある人を写す', async () => {
    const { influencePairsFromFollowCache } = await import('./influentialViewer.js');
    const now = Date.now();
    const follow = { 55462986: { followerCount: 8 }, 111: { followerCount: 5 }, 222: {} };
    const influence = { 'nico:111': { count: 5, at: now } };
    expect(influencePairsFromFollowCache(['55462986', '111', '222', '333'], follow, influence, now)).toEqual([{ key: 'nico:55462986', count: 8 }]);
  });
});

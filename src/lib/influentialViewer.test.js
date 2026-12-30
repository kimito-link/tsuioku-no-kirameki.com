import { describe, expect, it } from 'vitest';
import {
  INFLUENCE_CACHE_TTL_MS,
  INFLUENCE_HIGHLIGHT_MS,
  INFLUENCE_SHOW_MS,
  applyPopInfluenceLabels,
  followerCountMark,
  formatInfluenceCount,
  influenceAnnounceEnabled,
  influenceKeysForPerson,
  influenceAnnounceText,
  influenceCacheFresh,
  influenceReadDue,
  isInfluentialViewer,
  noteInfluenceHighlight,
  planInfluenceReads,
  readInfluenceCount,
  influenceMissingText,
  shouldDeferInfluenceRead,
  writeInfluenceCache,
} from './influentialViewer.js';
import { followerCountFromWwProfile, followerCountFromWwUser } from './whowatch/wwParse.js';
import { followerCountFromSrUserProfile } from './showroom/srParse.js';
import { followerCountFromMxUser } from './mixch/mxParse.js';
import { parseTwUsersFollowerCounts } from './twitch/twGql.js';
import { parseKickUserProfile } from './kick/kickApi.js';
import { mirrorPlatformId } from './laneMirror.js';

describe('影響力のしきい値', () => {
  it('配信者の10%以上かつ5,000人以上のときだけ印を付ける', () => {
    expect(isInfluentialViewer(5000, 50000)).toBe(true);
    expect(isInfluentialViewer(4999, 10000)).toBe(false);
    expect(isInfluentialViewer(5000, 50001)).toBe(false);
    expect(isInfluentialViewer(12000, 100000)).toBe(true);
  });

  it('人数が無いときは印を付けない', () => {
    expect(isInfluentialViewer(null, 1000)).toBe(false);
    expect(isInfluentialViewer(9000, null)).toBe(false);
    expect(isInfluentialViewer(undefined, 1000)).toBe(false);
    expect(isInfluentialViewer(9000.5, 1000)).toBe(false);
  });
});

describe('人数の短い表示', () => {
  it('万と億は小数1桁を切り捨て、1万未満はそのまま', () => {
    expect(formatInfluenceCount(5000)).toBe('5000');
    expect(formatInfluenceCount(9999)).toBe('9999');
    expect(formatInfluenceCount(10000)).toBe('1万');
    expect(formatInfluenceCount(12345)).toBe('1.2万');
    expect(formatInfluenceCount(19999)).toBe('1.9万');
    expect(formatInfluenceCount(20000)).toBe('2万');
    expect(formatInfluenceCount(100000000)).toBe('1億');
    expect(formatInfluenceCount(123456789)).toBe('1.2億');
  });

  it('作れない値は空', () => {
    expect(formatInfluenceCount(null)).toBe('');
    expect(formatInfluenceCount(-1)).toBe('');
    expect(formatInfluenceCount(1.2)).toBe('');
    expect(formatInfluenceCount('1.2万')).toBe('');
  });
});

describe('分かっている人数は全員', () => {
  it('金色は影響力のある人だけ。少ない人数も出す。上限は無い', () => {
    const picked = Array.from({ length: 12 }, (_, i) => ({ entry: { userId: String(10000 + i) } }));
    const counts = Object.fromEntries(picked.map((p, i) => [`nico:${p.entry.userId}`, i === 11 ? 40 : 20000 - i]));
    applyPopInfluenceLabels(picked, (key) => counts[key], 100000);
    expect(picked.filter((p) => p.influenceLabel)).toHaveLength(12);
    expect(picked[0].influenceLabel).toBe('2万');
    expect(picked[0].influenceGold).toBe(true);
    expect(picked[11].influenceLabel).toBe('40');
    expect(picked[11].influenceGold).toBe(false);
    expect(followerCountMark(40, 100000)).toEqual({ label: '40', gold: false });
    expect(followerCountMark(12000, 100000)).toEqual({ label: '1.2万', gold: true });
  });

  it('配信者の人数が不明でも視聴者の人数は出し、金色にはしない', () => {
    const person = { entry: { userId: '1572' } };
    applyPopInfluenceLabels([person], () => 1572, null);
    expect(person.influenceLabel).toBe('1572');
    expect(person.influenceGold).toBe(false);
  });

  it('控えが null の人は人数を作らない', () => {
    const person = { entry: { userId: '1572' }, influenceLabel: '9', influenceGold: true };
    applyPopInfluenceLabels([person], () => null, 10000);
    expect(person.influenceLabel).toBeUndefined();
    expect(person.influenceGold).toBeUndefined();
    expect(followerCountMark(null, 10000)).toBeNull();
  });
});

describe('人数が無い人の一言', () => {
  const now = 1_700_000_000_000;
  const map = {
    'yt:UCaaaaaaaaaaaaaaaaaaaaaa': { count: null, at: now },
    'yt:UCbbbbbbbbbbbbbbbbbbbbbb': { count: 12, at: now },
    'tw:@kk': { count: null, at: now },
  };

  it('読み終えて無かった人だけ、サービスの言葉で出す', () => {
    expect(influenceMissingText({ ytChannelId: 'UCaaaaaaaaaaaaaaaaaaaaaa' }, map, now)).toBe('登録者数は出ていません');
    expect(influenceMissingText({ userId: 'tw:kk' }, map, now)).toBe('フォロワー数は出ていません');
  });

  it('人数がある人・まだ読んでいない人・匿名には出さない', () => {
    expect(influenceMissingText({ ytChannelId: 'UCbbbbbbbbbbbbbbbbbbbbbb' }, map, now)).toBe('');
    expect(influenceMissingText({ ytChannelId: 'UCcccccccccccccccccccccc' }, map, now)).toBe('');
    expect(influenceMissingText({ userId: 'a:xyz' }, map, now)).toBe('');
  });
});

describe('24時間の控え', () => {
  const now = 1_700_000_000_000;

  it('人数は読んでから30日まで返し、ちょうど24時間で読み直す番になる', () => {
    const map = writeInfluenceCache({}, 'nico:1', 12000, now);
    expect(readInfluenceCount(map, 'nico:1', now)).toBe(12000);
    expect(readInfluenceCount(map, 'nico:1', now + INFLUENCE_CACHE_TTL_MS - 1)).toBe(12000);
    expect(influenceReadDue(map, 'nico:1', now + INFLUENCE_CACHE_TTL_MS - 1)).toBe(false);
    expect(readInfluenceCount(map, 'nico:1', now + INFLUENCE_CACHE_TTL_MS)).toBe(12000);
    expect(influenceReadDue(map, 'nico:1', now + INFLUENCE_CACHE_TTL_MS)).toBe(true);
    expect(planInfluenceReads(['nico:1'], map, now + INFLUENCE_CACHE_TTL_MS)).toEqual(['nico:1']);
    expect(readInfluenceCount(map, 'nico:1', now + INFLUENCE_SHOW_MS - 1)).toBe(12000);
    expect(readInfluenceCount(map, 'nico:1', now + INFLUENCE_SHOW_MS)).toBeUndefined();
    expect(influenceCacheFresh(map['nico:1'], now + 1000)).toBe(true);
  });

  it('無かった人も24時間は読み直さない。壊れた数は人数にしない', () => {
    const map = writeInfluenceCache({}, 'yt:UCownchannelownchannelow', null, now);
    expect(readInfluenceCount(map, 'yt:UCownchannelownchannelow', now)).toBeNull();
    expect(influenceReadDue(map, 'yt:UCownchannelownchannelow', now)).toBe(false);
    expect(readInfluenceCount(map, 'yt:UCownchannelownchannelow', now + INFLUENCE_CACHE_TTL_MS)).toBeUndefined();
    expect(influenceReadDue(map, 'yt:UCownchannelownchannelow', now + INFLUENCE_CACHE_TTL_MS)).toBe(true);
    const bad = writeInfluenceCache({}, 'nico:2', 'たくさん', now);
    expect(bad['nico:2'].count).toBeNull();
  });

  it('混雑中と隠れている間は読みに行かない', () => {
    expect(shouldDeferInfluenceRead({ busy: true, hidden: false })).toBe(true);
    expect(shouldDeferInfluenceRead({ busy: false, hidden: true })).toBe(true);
    expect(planInfluenceReads(['nico:1', 'nico:2'], {}, now, { busy: true })).toEqual([]);
    expect(planInfluenceReads(['nico:1', 'nico:2', 'nico:3'], {}, now, { limit: 2 })).toEqual(['nico:1', 'nico:2']);
    const fresh = writeInfluenceCache({}, 'nico:1', 8000, now);
    expect(planInfluenceReads(['nico:1', 'nico:9'], fresh, now)).toEqual(['nico:9']);
  });
});

describe('画面の人の控えキー', () => {
  const own = 'UCownchannelownchannelow';

  it('YouTube の仮の数字はニコニコの人数にしない', () => {
    const entry = { userId: '8123456789', ytChannelId: own, ytKind: 'text' };
    expect(influenceKeysForPerson(entry)).toEqual([`yt:${own}`]);
    const person = { entry };
    const counts = { 'nico:8123456789': 999999, [`yt:${own}`]: 12000 };
    applyPopInfluenceLabels([person], (key) => counts[key], 10000);
    expect(person.influenceLabel).toBe('1.2万');
  });

  it('Twitch は tw: の人数を使う', () => {
    const entry = { userId: '8345678901', ytChannelId: 'tw:58355428' };
    expect(influenceKeysForPerson(entry)).toEqual(['tw:58355428']);
    const person = { entry };
    applyPopInfluenceLabels([person], (key) => (key === 'tw:58355428' ? 20000 : 8000), 1000);
    expect(person.influenceLabel).toBe('2万');
  });

  it('Kick は kk: の人数を使い、ニコニコや Twitch へ誤爆しない', () => {
    const entry = { userId: '8345678901', ytChannelId: 'kk:58355428', login: 'kick_fan' };
    expect(influenceKeysForPerson(entry)).toEqual(['kk:58355428', 'kk:@kick_fan']);
    expect(mirrorPlatformId(entry, '8345678901')).toBe('kk:58355428');
    expect(mirrorPlatformId({ channelId: 'kk:@kick_fan' }, '8345678901')).toBe('kk:@kick_fan');
    const person = { entry };
    const counts = { 'nico:8345678901': 999999, 'tw:@kick_fan': 888888, 'kk:58355428': 15000 };
    applyPopInfluenceLabels([person], (key) => counts[key], 10000);
    expect(person.influenceLabel).toBe('1.5万');
    expect(person.influenceGold).toBe(true);
  });

  it('ニコニコの数字IDはそのまま引く', () => {
    expect(influenceKeysForPerson({ userId: '1572' })).toEqual(['nico:1572']);
  });

  it('人数の控えが無い人は印を付けない', () => {
    const person = { entry: { userId: '1572' } };
    applyPopInfluenceLabels([person], () => undefined, 10000);
    expect(person.influenceLabel).toBeUndefined();
  });
});

describe('読み上げは最初オフ', () => {
  it('true のときだけ読む', () => {
    expect(influenceAnnounceEnabled(undefined)).toBe(false);
    expect(influenceAnnounceEnabled(false)).toBe(false);
    expect(influenceAnnounceEnabled('true')).toBe(false);
    expect(influenceAnnounceEnabled(true)).toBe(true);
  });

  it('読む文は人数だけ', () => {
    expect(influenceAnnounceText('1.2万')).toBe('フォロワー1.2万');
    expect(influenceAnnounceText('こんにちは')).toBe('');
    expect(influenceAnnounceText('1.2万 わこつ')).toBe('');
  });
});

describe('会場の5秒', () => {
  it('初めてだけ始まり、2回目は時刻を動かさない', () => {
    const first = noteInfluenceHighlight({}, 'u:1', 1000);
    expect(first.started).toBe(true);
    expect(first.fresh).toBe(true);
    const again = noteInfluenceHighlight(first.memory, 'u:1', 1000 + 1000);
    expect(again.started).toBe(false);
    expect(again.fresh).toBe(true);
    expect(again.memory['u:1']).toBe(1000);
    const later = noteInfluenceHighlight(again.memory, 'u:1', 1000 + INFLUENCE_HIGHLIGHT_MS);
    expect(later.fresh).toBe(false);
    expect(later.started).toBe(false);
  });
});

describe('各サービスの本人の人数', () => {
  it('ふわっちはプロフィールの follower_count。本人と違う応答は捨てる', () => {
    expect(followerCountFromWwProfile({ user_id: 8, follower_count: 46 }, '8')).toBe(46);
    expect(followerCountFromWwProfile({ user_id: 9, follower_count: 99999 }, '8')).toBeNull();
    expect(followerCountFromWwUser({ id: 8 })).toBeNull();
    expect(followerCountFromWwUser({ id: 8, follower_count: 12 })).toBe(12);
  });

  it('SHOWROOM は部屋がある人の follower_num だけ', () => {
    expect(followerCountFromSrUserProfile({ room_profile: null, fan_level: 42 })).toBeNull();
    expect(followerCountFromSrUserProfile({ room_profile: { follower_num: 40 } })).toBe(40);
    expect(followerCountFromSrUserProfile({ user_id: 8, room_profile: { follower_num: 40 } }, '8')).toBe(40);
    expect(followerCountFromSrUserProfile({ user_id: 9, room_profile: { follower_num: 40 } }, '8')).toBeNull();
  });

  it('ミクチャは本人の fan だけ。ファン一覧の点数は見ない', () => {
    expect(followerCountFromMxUser({ id: 5, fan: 3744, fans: [{ id: 9, score: 999999 }] }, '5')).toBe(3744);
    expect(followerCountFromMxUser({ id: 9, fan: 1 }, '5')).toBeNull();
  });

  it('Twitch は問い合わせた人の followers だけ', () => {
    const counts = parseTwUsersFollowerCounts({
      data: {
        users: [{ id: '12826', login: 'Twitch', followers: { totalCount: 2512607 } }],
        recommended: [{ followers: { totalCount: 999999999 } }],
      },
    });
    expect(counts.get('twitch')).toEqual({ id: '12826', login: 'twitch', count: 2512607 });
    expect([...counts.keys()]).toEqual(['twitch']);
  });

  it('Kick は既存アイコン応答の slug と userId を本人照合し、不一致や配信者の人数は捨てる', () => {
    const ok = parseKickUserProfile({
      slug: 'Kick_Fan',
      user_id: 777,
      followers_count: 12345,
      user: { id: 777, profile_pic: 'https://files.kick.com/images/user/777/profile_image/a.webp' },
    }, 'kick_fan', '777');
    expect(ok).toEqual({
      iconUrl: 'https://files.kick.com/images/user/777/profile_image/a.webp',
      verified: true,
      slug: 'kick_fan',
      userId: '777',
      followerCount: 12345,
    });
    // 配信者など別人の slug 応答は転用しない
    const wrongSlug = parseKickUserProfile({ slug: 'broadcaster_slug', user_id: 1, followers_count: 999999 }, 'kick_fan', '777');
    expect(wrongSlug.verified).toBe(false);
    expect(wrongSlug.followerCount).toBeNull();
    // slug が一致してもチャット確認済みの userId と食い違えば捨てる
    const wrongUid = parseKickUserProfile({ slug: 'kick_fan', user_id: 999, followers_count: 55555 }, 'kick_fan', '777');
    expect(wrongUid.verified).toBe(false);
    expect(wrongUid.followerCount).toBeNull();
    // expectedUserId 指定時に応答から userId が欠けている場合も捨てる
    const missingUid = parseKickUserProfile({ slug: 'kick_fan', followers_count: 55555 }, 'kick_fan', '777');
    expect(missingUid.verified).toBe(false);
    expect(missingUid.followerCount).toBeNull();
    // 0人は有効、負数や文字列ノイズは null
    expect(parseKickUserProfile({ slug: 'kick_fan', user_id: 777, followers_count: 0 }, 'kick_fan', '777').followerCount).toBe(0);
    expect(parseKickUserProfile({ slug: 'kick_fan', user_id: 777, followers_count: -5 }, 'kick_fan', '777').followerCount).toBeNull();
  });
});

describe('他サービスの仮の10桁(2026-12-24)', () => {
  it('引ける関数があれば元の鍵で引き、無ければ nico: にしない', async () => {
    const { influenceKeysForPerson, setPseudoUidKeyResolver } = await import('./influentialViewer.js');
    expect(influenceKeysForPerson({ userId: '8537781038' })).toEqual([]);
    setPseudoUidKeyResolver((uid) => (uid === '8537781038' ? 'kk:1002' : uid === '8000000001' ? 'name:だれか' : ''));
    try {
      expect(influenceKeysForPerson({ userId: '8537781038' })).toEqual(['kk:1002']);
      expect(influenceKeysForPerson({ userId: '8000000001' })).toEqual([]);
      expect(influenceKeysForPerson({ userId: '12345' })).toEqual(['nico:12345']);
    } finally {
      setPseudoUidKeyResolver(null);
    }
  });
});

describe('ミクチャの ID の無い人(2026-12-24)', () => {
  it('mx:n:<名前> は鍵にしない', async () => {
    const { influenceKeysForPerson } = await import('./influentialViewer.js');
    expect(influenceKeysForPerson({ channelId: 'mx:n:匿名' })).toEqual([]);
    expect(influenceKeysForPerson({ channelId: 'mx:14' })).toEqual(['mx:14']);
  });
});

import { describe, it, expect } from 'vitest';
import {
  parseWwItemPoints,
  isWwLiveId,
  isWwUserPath,
  parseWwLiveIdFromUrl,
  wwLiveApiUrl,
  wwUserProfileUrl,
  isWwApiUrl,
  wwTimeMs,
  safeWwImageUrl,
  parseWwLive,
  parseWwComment,
  parseWwItem,
  wwPlainText,
  buildWwStreamKey,
  isWwStreamKey,
  wwLiveIdOfStreamKey,
  wwPageUrl,
  wwFollowerRankingUrl,
  parseWwFollowerRanking,
} from './wwParse.js';
import { officialWords } from '../youtube/ytWording.js';
import { platformOfStreamKey, platformOfPersonKey, platformChannelOfUrl, platformOfHostname, STREAM_PLATFORMS } from '../platform/streamPlatform.js';

describe('ふわっちの URL', () => {
  it('視聴ページから配信の番号を取る', () => {
    expect(parseWwLiveIdFromUrl('https://whowatch.tv/viewer/12345678')).toBe('12345678');
    expect(parseWwLiveIdFromUrl('https://whowatch.tv/viewer/12345678/')).toBe('12345678');
    expect(parseWwLiveIdFromUrl('https://whowatch.tv/profile/w:abc')).toBe('');
    expect(parseWwLiveIdFromUrl('https://whowatch.tv/viewer/abc')).toBe('');
    expect(parseWwLiveIdFromUrl('https://evil.example/viewer/1')).toBe('');
    expect(parseWwLiveIdFromUrl('nope')).toBe('');
  });
  it('API の URL', () => {
    expect(wwLiveApiUrl('99')).toBe('https://api.whowatch.tv/lives/99?last_updated_at=0');
    expect(wwLiveApiUrl('99', 1700000000123)).toBe('https://api.whowatch.tv/lives/99?last_updated_at=1700000000123');
    expect(wwLiveApiUrl('99', 0, 500)).toBe('https://api.whowatch.tv/lives/99?last_updated_at=0&limit=500');
    expect(wwLiveApiUrl('x')).toBe('');
    expect(isWwApiUrl(wwLiveApiUrl('99', 5))).toBe(true);
    expect(isWwApiUrl(wwLiveApiUrl('99', 0, 500))).toBe(true);
    expect(wwUserProfileUrl('348122')).toBe('https://api.whowatch.tv/users/348122/profile');
    expect(wwUserProfileUrl('w:mippeko33')).toBe('');
    expect(isWwApiUrl(wwUserProfileUrl('348122'))).toBe(true);
    expect(isWwApiUrl('https://api.whowatch.tv/users/1')).toBe(false);
    expect(isWwApiUrl('https://api.whowatch.tv.evil.com/lives/1')).toBe(false);
  });
  it('番号と user_path の見分け', () => {
    expect(isWwLiveId('123')).toBe(true);
    expect(isWwLiveId('')).toBe(false);
    expect(isWwUserPath('w:abc')).toBe(true);
    expect(isWwUserPath('123')).toBe(false);
    expect(isWwUserPath('a/b')).toBe(false);
    expect(wwPageUrl('123')).toBe('https://whowatch.tv/viewer/123');
    expect(wwPageUrl('w:abc')).toBe('https://whowatch.tv/profile/w:abc');
    expect(wwPageUrl('')).toBe('');
  });
});

describe('時刻と画像', () => {
  it('秒でも ms でも ms にする', () => {
    expect(wwTimeMs(1700000000123)).toBe(1700000000123);
    expect(wwTimeMs(1700000000)).toBe(1700000000000);
    expect(wwTimeMs('2025-01-01T00:00:00Z')).toBe(Date.UTC(2025, 0, 1));
    expect(wwTimeMs(0)).toBe(0);
    expect(wwTimeMs('x')).toBe(0);
  });
  it('https のふわっちの画像だけ通す', () => {
    expect(safeWwImageUrl('https://img.whowatch.tv/user_files/1/icon.jpg')).toBe('https://img.whowatch.tv/user_files/1/icon.jpg');
    expect(safeWwImageUrl('https://d1.cloudfront.net/a.png')).toBe('https://d1.cloudfront.net/a.png');
    expect(safeWwImageUrl('http://img.whowatch.tv/a.jpg')).toBe('');
    expect(safeWwImageUrl('https://evil.com/a.jpg')).toBe('');
    expect(safeWwImageUrl('https://img.whowatch.tv/default_icon.png')).toBe('');
  });
});

const LIVE = {
  live: {
    id: 555,
    title: 'ざつだん',
    user: { id: 42, name: 'はいしんしゃ', user_path: 'w:host', icon_url: 'https://img.whowatch.tv/u/42.jpg' },
    started_at: 1700000000000,
    view_count: 120,
    total_view_count: 3000,
    comment_count: 50,
    live_status: 'PUBLISHING',
  },
  comments: [
    { id: 2, user: { id: 7, name: 'ファンB', user_path: 'w:fanb' }, message: 'こんばんは', posted_at: 1700000002000, comment_type: 'BY_PUBLIC' },
    { id: 1, user: { id: 8, name: 'ファンA', user_path: 'w:fana', icon_url: 'https://img.whowatch.tv/u/8.jpg' }, message: 'わこつ', posted_at: 1700000001000 },
  ],
  updated_at: 1700000002500,
};

describe('配信の情報', () => {
  it('形どおりの応答を読む', () => {
    const info = parseWwLive(LIVE, '555');
    expect(info?.liveId).toBe('555');
    expect(info?.title).toBe('ざつだん');
    expect(info?.user).toEqual({ id: '42', anonymous: false, name: 'はいしんしゃ', userPath: 'w:host', iconUrl: 'https://img.whowatch.tv/u/42.jpg' });
    expect(info?.isLive).toBe(true);
    expect(info?.viewers).toBe(120);
    expect(info?.updatedAt).toBe(1700000002500);
    expect(info?.comments.length).toBe(2);
  });
  it('終わった配信を見分ける', () => {
    expect(parseWwLive({ live: { ...LIVE.live, live_status: 'FINISHED' } })?.isLive).toBe(false);
    expect(parseWwLive({ live: { ...LIVE.live, live_status: '', ended_at: 1700000009000 } })?.isLive).toBe(false);
    expect(parseWwLive({ live: { ...LIVE.live, live_status: 'UNKNOWN_X' } })?.isLive).toBe(null);
  });
  it('形が違えば null', () => {
    expect(parseWwLive(null)).toBe(null);
    expect(parseWwLive({})).toBe(null);
    expect(parseWwLive({ live: { title: 'x' } })).toBe(null);
    // 番号が応答に無くても、ページの番号で読む
    expect(parseWwLive({ comments: [], updated_at: 1 }, '9')?.liveId).toBe('9');
  });
});

describe('コメント', () => {
  it('普通のコメント → 記録の形', () => {
    const r = parseWwComment(LIVE.comments[1], { liveId: '555' });
    expect(r).toMatchObject({
      id: 'ww-1',
      channelId: 'ww:8',
      name: 'ファンA',
      login: 'w:fana',
      iconUrl: 'https://img.whowatch.tv/u/8.jpg',
      text: 'わこつ',
      kind: 'text',
      amount: 0,
      postedAtMs: 1700000001000,
      channel: '555',
    });
    expect(parseWwComment(LIVE.comments[0], { liveId: '555' })?.badges).toEqual([]);
  });
  it('点の出るアイテムは本文の「(N点)」の点をそのまま金額にする(2026-12-05 api.whowatch.tv で確認した本物の形)', () => {
    // 本物: message に個数ぶんの合計の点が付く。play_item_pattern に値段は無い
    const c = { id: 3, comment_type: 'BY_PLAYITEM', not_escaped: false, anonymized: false, user: { id: 9, name: 'ファンC' }, message: 'スターダストイルミネーションをプレゼントしました (500点)', item_count: 1, play_item_pattern: { id: 5, name: 'スターダストイルミネーション', image_url: 'https://img.whowatch.tv/items/heart.png', quantity: 1, purchasable: true } };
    const r = parseWwComment(c, { liveId: '555' });
    expect(r).toMatchObject({ kind: 'superchat', amount: 500, currency: 'WWPT', giftName: 'スターダストイルミネーション', giftImageUrl: 'https://img.whowatch.tv/items/heart.png', text: 'スターダストイルミネーションをプレゼントしました (500点)' });
    expect(r?.badges).toEqual([]);
    // 個数ぶんの合計がもう出ている(スロット4個 = 40点)。個数を掛け直さない
    const four = parseWwComment({ ...c, id: 6, item_count: 4, message: 'イルミネーションスロットを4個プレゼントしました (40点)' }, { liveId: '555' });
    expect(four).toMatchObject({ amount: 40, currency: 'WWPT', giftCount: 4 });
    // 3桁区切り・HTML 入り・利用者の一言つき
    const big = parseWwComment({ ...c, id: 7, not_escaped: true, message: '<b><span style="font-size:130%">暖かくして頑張ってねイェーイ (2,500点)</span></b>' }, { liveId: '555' });
    expect(big).toMatchObject({ amount: 2500, currency: 'WWPT', text: '暖かくして頑張ってねイェーイ (2,500点)' });
    expect(parseWwItem({ play_item_pattern: { name: 'x' } })).toMatchObject({ name: 'x', count: 1 });
    expect(parseWwItem({ play_item_pattern: {} })).toBe(null);
    // 名前の無いアイテムは普通のコメント
    expect(parseWwComment({ id: 4, comment_type: 'BY_PLAYITEM', user: { id: 9 }, message: 'a', play_item_pattern: {} }, { liveId: '1' })).toMatchObject({ kind: 'text' });
  });
  it('点の出ないアイテムは点を作らず、名前だけの応援(kind=text・金額0)にする', () => {
    const c = { id: 8, comment_type: 'BY_PLAYITEM', item_count: 3, anonymized: true, user: { id: 1523, name: '匿名盛り上げ係長' }, message: '表彰状を3個プレゼントしました', play_item_pattern: { id: 11167, name: '表彰状', image_url: 'https://img.whowatch.tv/events/2026/12_award2026/item_free.png', purchasable: false, quantity: 1 } };
    const r = parseWwComment(c, { liveId: '555' });
    expect(r).toMatchObject({ kind: 'text', amount: 0, currency: '', giftName: '表彰状', giftCount: 3 });
  });
  it('parseWwItemPoints は終わりの「(N点)」だけを読む', () => {
    expect(parseWwItemPoints('ジェイクから (25点)')).toBe(25);
    expect(parseWwItemPoints('タバコ代（500点）')).toBe(500);
    expect(parseWwItemPoints('(2,500点)')).toBe(2500);
    expect(parseWwItemPoints('100点満点の配信')).toBe(0);
    expect(parseWwItemPoints('(10点) のあとに文字')).toBe(0);
    expect(parseWwItemPoints('')).toBe(0);
    expect(parseWwItemPoints(null)).toBe(0);
  });
  it('HTML の入った本文は文字だけにする', () => {
    expect(wwPlainText('<b>A</b>&amp;B<br/>C <img src="x" alt="★"> &#12354;&lt;3')).toBe('A&B C ★ あ<3');
    expect(parseWwComment({ id: 7, user: { id: 2 }, not_escaped: true, message: '<b>こんにちは</b>' }, { liveId: '1' })?.text).toBe('こんにちは');
  });
  it('匿名の人は共有の id でなく名前で見分ける', () => {
    const a = parseWwComment({ id: 8, user: { id: 1, name: 'たぬきA', anonymized: true, user_path: 'w:anon' }, message: 'x' }, { liveId: '1' });
    const b = parseWwComment({ id: 9, user: { id: 1, name: 'たぬきB', is_tanuki: true }, message: 'y' }, { liveId: '1' });
    expect(a?.channelId).toBe('ww:n:たぬきA');
    expect(a?.login).toBe('');
    expect(b?.channelId).toBe('ww:n:たぬきB');
    // 本物の形: 匿名の印はコメントの直下
    // 2026-12-28 PC 実測: 「きつねN号」は印が全部 false のまま、全員が id 1184
    const fox = (/** @type {number} */ n) => parseWwComment({ id: 20 + n, anonymized: false, is_tanuki: false, comment_type: 'BY_PUBLIC', user: { id: 1184, name: `きつね${n}号`, user_path: 'w:きつね' }, message: 'x' }, { liveId: '1' });
    expect([fox(10)?.channelId, fox(35)?.channelId]).toEqual(['ww:n:きつね10号', 'ww:n:きつね35号']);
    const real = parseWwComment({ id: 60, user: { id: 777, name: '花火2号', user_path: 'w:hanabi2' }, message: 'x' }, { liveId: '1' });
    expect(real?.channelId).toBe('ww:777');
    const c = parseWwComment({ id: 12, anonymized: true, is_tanuki: true, user: { id: 1, name: 'たぬきC', user_path: 'w:shared' }, message: 'z' }, { liveId: '1' });
    expect(c?.channelId).toBe('ww:n:たぬきC');
    expect(c?.login).toBe('');
  });
  it('運営のお知らせは人として記録しない', () => {
    expect(parseWwComment({ id: 10, comment_type: 'BY_SYSTEM', user: { id: 3, name: 'x' }, message: 'お知らせ' }, { liveId: '1' })).toBe(null);
    expect(parseWwComment({ id: 11, user: { id: 3, name: 'ふわっち運営' }, message: 'お知らせ' }, { liveId: '1' })).toBe(null);
    expect(parseWwComment({ id: 13, comment_type: 'BY_PLAYITEM', user: { id: 3, name: 'ふわっち運営＠ねこにゃんず学園 文化祭' }, message: 'a', play_item_pattern: { name: 'x' } }, { liveId: '1' })).toBe(null);
    // 2026-12-25 api.whowatch.tv の本物の形: 催し用の運営アカウントは名前に「運営」が無く、is_admin と user_path にだけ出る(影響力の順位に人として並んでいた)
    const xmas = { id: 1823, name: 'クリスマスアイテム', user_path: 'w:ふわっち運営@クリスマスアイテム2026', is_admin: true, can_follow: false };
    expect(parseWwComment({ id: 14, comment_type: 'BY_PLAYITEM', user: xmas, message: '<b>ジャックポット当たり🎉</b><br>積み立てポイントの10%を獲得しました！（448pt）', not_escaped: true, item_count: 1, play_item_pattern: { id: 11297, name: 'ジャックポットチャンス' } }, { liveId: '1' })).toBe(null);
    expect(parseWwComment({ id: 15, comment_type: 'BY_PUBLIC', user: { id: 9, name: 'x', user_path: 'w:ふわっち運営@x' }, message: 'a' }, { liveId: '1' })).toBe(null);
    // ふつうの人は is_admin: false でも記録する
    expect(parseWwComment({ id: 16, comment_type: 'BY_PUBLIC', user: { id: 301, name: 'はな', user_path: 'w:hana', is_admin: false }, message: 'こんにちは' }, { liveId: '1' })?.name).toBe('はな');
  });
  it('形が違う1件は捨てる', () => {
    expect(parseWwComment(null, { liveId: '1' })).toBe(null);
    expect(parseWwComment({ id: 1, message: 'x' }, { liveId: '1' })).toBe(null);
    expect(parseWwComment({ id: 1, user: { id: 2 }, message: '' }, { liveId: '1' })).toBe(null);
    expect(parseWwComment({ id: '../x', user: { id: 2 }, message: 'a' }, { liveId: '1' })).toBe(null);
  });
  it('名前が無い人も名無しにしない', () => {
    expect(parseWwComment({ id: 5, user: { id: 123456 }, message: 'a' }, { liveId: '1' })?.name).toBe('ふわっち3456');
  });
});

describe('配信キーとサービスの表', () => {
  it('ww.<番号>.<配信者>', () => {
    expect(buildWwStreamKey('555', { userId: 42 })).toBe('ww.555.42');
    expect(buildWwStreamKey('555')).toBe('ww.555.0');
    expect(buildWwStreamKey('x')).toBe('');
    expect(isWwStreamKey('ww.555.42')).toBe(true);
    expect(isWwStreamKey('ww.abc.42')).toBe(false);
    expect(wwLiveIdOfStreamKey('ww.555.42')).toBe('555');
  });
  it('表から引ける', () => {
    expect(platformOfStreamKey('ww.555.42')).toBe(STREAM_PLATFORMS.whowatch);
    expect(platformOfPersonKey('ww:8')).toBe(STREAM_PLATFORMS.whowatch);
    expect(platformChannelOfUrl('https://whowatch.tv/viewer/555')).toEqual({ platform: STREAM_PLATFORMS.whowatch, login: '555' });
    expect(platformOfHostname('whowatch.tv')).toBe(STREAM_PLATFORMS.whowatch);
    expect(STREAM_PLATFORMS.whowatch.channelUrl(STREAM_PLATFORMS.whowatch.loginOfStreamKey('ww.555.42'))).toBe('https://whowatch.tv/viewer/555');
    // ほかのサービスの鍵と取り違えない
    expect(platformOfStreamKey('kk.foo.1')).toBe(STREAM_PLATFORMS.kick);
    expect(platformOfPersonKey('kk:1')).toBe(STREAM_PLATFORMS.kick);
  });
});

// 2026-12-05 PC 実測の形(名前・番号は作りもの)。視聴ページの「フォロワーランキングを見る」と同じ口。
describe('ふわっち公式のフォロワーランキング', () => {
  const pub = {
    label: '2026年12月',
    previous: '202611',
    first_record_date: '202301',
    is_displayed_follower: true,
    followers: [
      { rank: 1, point: 229, user: { id: 1, name: 'いちばんさん', icon_url: 'https://img.whowatch.tv/user_files/1/a.jpg', user_path: 'w:one', user_profile: {} }, is_follow: false },
      { rank: 2, point: 1200000, user: { id: 2, name: 'にばんさん', icon_url: 'https://evil.example/x.jpg', user_path: 'w:two' } },
      { rank: 3, point: 0, user: { id: 3, name: 'ゼロさん' } },
      { rank: 4, point: 5, user: { id: 4, name: '' } },
      null,
      { rank: 6, point: 'abc', user: { id: 6, name: '数じゃない' } },
    ],
  };

  it('URL は期間3つだけ・配信者の番号だけ。バックグラウンドが代わりに読める形', () => {
    expect(wwFollowerRankingUrl('29503300', 'monthly')).toBe('https://api.whowatch.tv/users/29503300/follower/rankings/monthly?count=10');
    expect(wwFollowerRankingUrl(29503300, 'daily', 30)).toBe('https://api.whowatch.tv/users/29503300/follower/rankings/daily?count=30');
    expect(wwFollowerRankingUrl('29503300', 'total', 999)).toBe('https://api.whowatch.tv/users/29503300/follower/rankings/total?count=100');
    expect(wwFollowerRankingUrl('w:abc', 'monthly')).toBe('');
    expect(wwFollowerRankingUrl('1', /** @type {any} */ ('weekly'))).toBe('');
    for (const t of /** @type {const} */ (['daily', 'monthly', 'total'])) expect(isWwApiUrl(wwFollowerRankingUrl('1', t))).toBe(true);
    expect(isWwApiUrl('https://api.whowatch.tv/users/1/follower/list?count=10')).toBe(false);
    expect(isWwApiUrl('https://api.whowatch.tv/users/1/follower/rankings/monthly/202611?count=10')).toBe(false);
  });

  it('公開ならページの順位と pt そのまま。0pt・名前なし・壊れた行だけ捨てる。よその画像は使わない', () => {
    expect(parseWwFollowerRanking(pub)).toEqual([
      { rank: 1, name: 'いちばんさん', xp: 229, iconUrl: 'https://img.whowatch.tv/user_files/1/a.jpg', id: 'ww:1' },
      { rank: 2, name: 'にばんさん', xp: 1200000, iconUrl: '', id: 'ww:2' },
    ]);
  });

  it('非公開・エラー・形違いは null(公式の表を置かず、記録から数えた合計順のまま)', () => {
    expect(parseWwFollowerRanking({ label: '2026年12月', previous: '202611', is_displayed_follower: false })).toBeNull();
    expect(parseWwFollowerRanking({ error_code: 'F-999', error_message: 'フォロワーリストが非公開です' })).toBeNull();
    expect(parseWwFollowerRanking({ ...pub, is_displayed_follower: undefined })).toBeNull();
    expect(parseWwFollowerRanking({ is_displayed_follower: true })).toBeNull();
    expect(parseWwFollowerRanking(null)).toBeNull();
    expect(parseWwFollowerRanking([])).toBeNull();
    // 公開で誰もいない → 空(合計順のまま)
    expect(parseWwFollowerRanking({ is_displayed_follower: true, followers: [] })).toEqual([]);
  });

  it('欄の言葉はふわっちの画面の名前(フォロワーランキング・今月・pt)', () => {
    const w = officialWords({ ...STREAM_PLATFORMS.whowatch, boardPeriod: 'MONTH' });
    expect(w.heading).toBe('ふわっち 公式のフォロワーランキング（今月）');
    expect(w.sentence).toBe('ふわっち 公式のフォロワーランキング（今月・上位）を表示します。ふわっち の視聴ページの「フォロワーランキング」と同じ値です。');
    expect(STREAM_PLATFORMS.whowatch.boardUnit).toBe('pt');
  });
});

import { describe, it, expect } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';

const BASE = Date.now() - 600_000;

function c(no, uid, text, offsetMs = 0, extra = {}) {
  return {
    id: `id-${no}`,
    liveId: 'lv1',
    commentNo: String(no),
    text,
    userId: uid,
    nickname: extra.nickname || '',
    avatarUrl: extra.avatarUrl || '',
    selfPosted: false,
    capturedAt: BASE + offsetMs,
    ...extra
  };
}

describe('参加者数: ID のあるユーザーだけを人として数える(v0.1.1668)', () => {
  it('★userId 空のコメントは別人にせず、人数には入れずに件数だけ別に出す', () => {
    const comments = [c(1, 'u1', 'a'), c(2, 'u1', 'b', 1000), c(3, '', 'x', 2000), c(4, '', 'y', 3000), c(5, 'u2', 'z', 4000)];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.identifiedUsers).toBe(2);
    expect(r.unattributedComments).toBe(2);
    // 人数を出すほかの値も同じ人だけで数える
    expect(r.uniqueUsers).toBe(2);
    expect(r.topUsers.map((u) => u.userId)).toEqual(['u1', 'u2']);
    expect(r.segmentCounts).toEqual({ heavy: 0, mid: 0, light: 1, once: 1 });
    expect(r.avgCommentsPerUser).toBe(1.5);
    expect(r.timeline.reduce((n, b) => Math.max(n, b.uniqueUsers), 0)).toBe(2);
  });
  it('ID 空が無ければ identifiedUsers と uniqueUsers は一致する', () => {
    const r = aggregateMarketingReport([c(1, 'u1', 'a'), c(2, 'u2', 'b', 1000)], 'lv1');
    expect(r.identifiedUsers).toBe(2);
    expect(r.unattributedComments).toBe(0);
    expect(r.uniqueUsers).toBe(2);
  });
  it('空配列は 0', () => {
    const r = aggregateMarketingReport([], 'lv1');
    expect(r.identifiedUsers).toBe(0);
    expect(r.unattributedComments).toBe(0);
  });
});

describe('aggregateMarketingReport', () => {
  it('空配列で安全に返る', () => {
    const r = aggregateMarketingReport([], 'lv1');
    expect(r.totalComments).toBe(0);
    expect(r.uniqueUsers).toBe(0);
    expect(r.timeline.length).toBeGreaterThanOrEqual(1);
    expect(r.textStats.avgChars).toBe(0);
    expect(r.selfPostedCount).toBe(0);
    expect(r.is184.knownCount).toBe(0);
    expect(r.premium.knownCount).toBe(0);
    expect(r.premium.pctPremiumOfKnown).toBe(0);
    expect(r.timelineCumulative.length).toBe(r.timeline.length);
    expect(r.vposThirds).toBeNull();
    expect(r.quarterEngagement.skippedShortSpan).toBe(true);
    expect(r.quarterEngagement.uniqueCommentersBothQuarters).toBe(0);
    expect(r.interestArrivalSummary).toEqual({
      totalArrivals: 0,
      uniqueTags: 0,
      messageCount: 0,
      topTags: []
    });
  });

  it('ユーザー別の集計・セグメント分類が正しい', () => {
    const comments = [
      ...Array.from({ length: 12 }, (_, i) => c(i, 'heavy1', `h${i}`, i * 10000)),
      ...Array.from({ length: 5 }, (_, i) => c(100 + i, 'mid1', `m${i}`, i * 10000)),
      c(200, 'light1', 'l1', 0),
      c(201, 'light1', 'l2', 10000),
      c(300, 'once1', 'o1', 0)
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.totalComments).toBe(20);
    expect(r.uniqueUsers).toBe(4);
    expect(r.segmentCounts.heavy).toBe(1);
    expect(r.segmentCounts.mid).toBe(1);
    expect(r.segmentCounts.light).toBe(1);
    expect(r.segmentCounts.once).toBe(1);
    expect(r.topUsers[0].userId).toBe('heavy1');
    expect(r.topUsers[0].count).toBe(12);
  });

  it('allNumericCommenters は数値 userId のみコメ数順で全件返す', () => {
    const comments = [
      c(1, '1001', 'a', 0),
      c(2, '1001', 'b', 1000),
      c(3, '2002', 'c', 2000),
      c(4, 'a:hash', 'd', 3000)
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.allNumericCommenters.length).toBe(2);
    expect(r.allNumericCommenters[0].userId).toBe('1001');
    expect(r.allNumericCommenters[0].count).toBe(2);
  });

  it('別の liveId のコメントはフィルタされる', () => {
    const comments = [
      c(1, 'u1', 'yes', 0),
      { ...c(2, 'u2', 'no', 0), liveId: 'lv999' }
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.totalComments).toBe(1);
    expect(r.uniqueUsers).toBe(1);
  });

  it('タイムラインのピーク検出', () => {
    const comments = [
      ...Array.from({ length: 20 }, (_, i) => c(i, `u${i % 5}`, `t${i}`, 120_000)),
      c(50, 'u0', 'early', 0)
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.peakMinuteCount).toBe(20);
    expect(r.peakMinute).toBe(2);
  });

  it('nickname と avatarUrl を最後に見つけた値で補完', () => {
    const comments = [
      c(1, 'u1', 'a', 0),
      c(2, 'u1', 'b', 1000, { nickname: 'Nick', avatarUrl: 'https://example.com/av.jpg' })
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.topUsers[0].nickname).toBe('Nick');
    expect(r.topUsers[0].avatarUrl).toBe('https://example.com/av.jpg');
  });

  it('medianCommentsPerUser の計算', () => {
    const comments = [
      ...Array.from({ length: 10 }, (_, i) => c(i, 'many', `m${i}`, i * 1000)),
      c(100, 'once1', 'o', 0),
      c(101, 'once2', 'o', 0)
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.medianCommentsPerUser).toBe(1);
  });

  it('textStats・184・累積・沈黙・vpos 三分割', () => {
    // 保存の形: is184 は true のときだけ付く(false は保存されない)。184 の母数は userId のある行。
    const comments = [
      { ...c(1, 'a:AbCdEfGhIjKlMnOp', 'short', 0), is184: true, vpos: 0 },
      { ...c(2, 'a', 'https://x.test/y 😊', 30_000), vpos: 100 },
      { ...c(3, 'b', 'bb', 90_000), vpos: 200 },
      { ...c(4, 'b', 'cc', 120_000), vpos: 500 },
      { ...c(5, 'c', 'dd', 400_000), vpos: 1000 },
      { ...c(6, 'c', 'ee', 450_000), vpos: 1500 },
      { ...c(7, 'd', 'ff', 500_000), vpos: 2000, selfPosted: true }
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.textStats.withUrlCount).toBeGreaterThanOrEqual(1);
    expect(r.textStats.withEmojiCount).toBeGreaterThanOrEqual(1);
    expect(r.is184.knownCount).toBe(7);
    expect(r.is184.count184).toBe(1);
    expect(r.selfPostedCount).toBe(1);
    const lastCum = r.timelineCumulative[r.timelineCumulative.length - 1];
    expect(lastCum).toBe(r.totalComments);
    expect(r.maxSilenceGapMs).toBeGreaterThanOrEqual(400_000 - 120_000);
    expect(r.vposThirds).not.toBeNull();
    if (r.vposThirds) {
      expect(r.vposThirds.early + r.vposThirds.mid + r.vposThirds.late).toBe(7);
    }
  });

  it('プレミアム会員率は accountStatus(公式の定義: 0=一般/1=プレミアム)の既知行のみで計算する', () => {
    const comments = [
      { ...c(1, 'a', 'p1', 0), accountStatus: 1 },
      { ...c(2, 'b', 'p2', 1000), accountStatus: 1 },
      { ...c(3, 'c', 's1', 2000), accountStatus: 0 },
      { ...c(4, 'd', 's2', 3000), accountStatus: 0 },
      { ...c(5, 'e', 'undefined-enum', 4000), accountStatus: 2 },
      { ...c(6, 'f', 'noattr', 5000) }
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    // 既知 = premium(2) + standard(2) = 4。定義に無い数(2)/属性なしは母数から除外。
    expect(r.premium.premiumCount).toBe(2);
    expect(r.premium.standardCount).toBe(2);
    expect(r.premium.knownCount).toBe(4);
    expect(r.premium.pctPremiumOfKnown).toBe(50);
  });

  it('プレミアム判定の対象行が無ければ既知0・割合0', () => {
    const comments = [c(1, 'a', 'x', 0), c(2, 'b', 'y', 1000)];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.premium.knownCount).toBe(0);
    expect(r.premium.pctPremiumOfKnown).toBe(0);
  });

  it('四分位エンゲージメント（長いスパンで冒頭・終盤の人数）', () => {
    const comments = [
      c(1, 'early', 'a', 0),
      c(2, 'early', 'b', 30_000),
      c(3, 'late', 'c', 500_000),
      c(4, 'both', 'd', 20_000),
      c(5, 'both', 'e', 480_000)
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.quarterEngagement.skippedShortSpan).toBe(false);
    expect(r.quarterEngagement.uniqueCommentersFirstQuarter).toBeGreaterThanOrEqual(2);
    expect(r.quarterEngagement.uniqueCommentersLastQuarter).toBeGreaterThanOrEqual(2);
    expect(r.quarterEngagement.uniqueCommentersBothQuarters).toBe(1);
  });
});

/*
 * 0.1.46 (AB): aggregateMarketingReport が broadcasterUserId 指定時に
 *   配信者本人のコメントを集計から除外する純粋ロジックの確認。
 */
describe('aggregateMarketingReport - broadcaster 除外', () => {
  it('broadcasterUserId 指定 → 該当ユーザーのコメは KPI / unique / timeline 全部から除外', () => {
    const comments = [
      c(1, 'broadcaster-uid', '配信者の合いの手 1', 0),
      c(2, 'broadcaster-uid', '配信者の合いの手 2', 1_000),
      c(3, 'viewer-uid-1', '視聴者 1', 2_000),
      c(4, 'viewer-uid-2', '視聴者 2', 3_000),
      c(5, 'viewer-uid-1', '視聴者 1 again', 4_000)
    ];
    const r = aggregateMarketingReport(comments, 'lv1', {
      broadcasterUserId: 'broadcaster-uid'
    });
    expect(r.totalComments).toBe(3);
    expect(r.uniqueUsers).toBe(2);  // 視聴者 1, 視聴者 2
    expect(r.topUsers.find((u) => u.userId === 'broadcaster-uid')).toBeUndefined();
  });

  it('broadcasterUserId 未指定（旧挙動）→ 全員集計', () => {
    const comments = [
      c(1, 'broadcaster-uid', '合いの手', 0),
      c(2, 'viewer-uid-1', '視聴者', 1_000)
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.totalComments).toBe(2);
    expect(r.uniqueUsers).toBe(2);
  });

  it('broadcasterUserId が空文字 → 全員集計（除外条件を満たさない）', () => {
    const comments = [
      c(1, 'broadcaster-uid', '合いの手', 0),
      c(2, 'viewer-uid-1', '視聴者', 1_000)
    ];
    const r = aggregateMarketingReport(comments, 'lv1', {
      broadcasterUserId: ''
    });
    expect(r.totalComments).toBe(2);
  });

  it('broadcasterUserId が前後空白 → trim して比較', () => {
    const comments = [
      c(1, '12345', '配信者', 0),
      c(2, 'viewer-1', '視聴者', 1_000)
    ];
    const r = aggregateMarketingReport(comments, 'lv1', {
      broadcasterUserId: '  12345  '
    });
    expect(r.totalComments).toBe(1);
    expect(r.topUsers.find((u) => u.userId === '12345')).toBeUndefined();
  });

  it('userId 空のコメは broadcaster と一致しないので除外されない', () => {
    const comments = [
      c(1, '', '匿名コメ', 0),
      c(2, 'broadcaster', '合いの手', 1_000)
    ];
    const r = aggregateMarketingReport(comments, 'lv1', {
      broadcasterUserId: 'broadcaster'
    });
    expect(r.totalComments).toBe(1);
    expect(r.unattributedComments).toBe(1);
    expect(r.topUsers).toEqual([]);
  });
});

describe('aggregateMarketingReport - liveId 表記 / avatar 補正', () => {
  it('lvId のみの行も集計に含める（正規化一致）', () => {
    const row = {
      ...c(1, 'u1', 'text', 0),
      liveId: undefined,
      lvId: '1'
    };
    const r = aggregateMarketingReport([row], 'lv1');
    expect(r.totalComments).toBe(1);
  });

  it('viewer に配信者アイコン URL が焼き込まれている場合は topUsers で avatar を空にする', () => {
    const bIcon =
      'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1/12.jpg';
    const comments = [
      {
        ...c(1, '99999', 'viewer', 0),
        avatarUrl: bIcon
      }
    ];
    const r = aggregateMarketingReport(comments, 'lv1', {
      broadcasterUserId: '123',
      broadcasterIconUrl: bIcon
    });
    const top = r.topUsers.find((u) => u.userId === '99999');
    expect(top?.avatarUrl).toBe('');
  });

  it('興味タグ来場システムコメは KPI から除外し interestArrivalSummary に集計', () => {
    const comments = [
      c(1, 'u1', 'hello', 0),
      c(2, null, '「料理」が好きな1人が来場しました', 1000),
      c(3, null, '「料理」が好きな2人が来場しました', 2000),
      c(4, null, '「雑談」が好きな1人が来場しました', 3000)
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.totalComments).toBe(1);
    expect(r.uniqueUsers).toBe(1);
    expect(r.interestArrivalSummary).toEqual({
      totalArrivals: 4,
      uniqueTags: 2,
      messageCount: 3,
      topTags: [
        { tag: '料理', arrivals: 3, messageCount: 2 },
        { tag: '雑談', arrivals: 1, messageCount: 1 }
      ],
      routes: [{ id: 'like', label: '好きなタグ', arrivals: 4, messageCount: 3 }],
      buckets: [{ offsetMin: 0, arrivals: 4, comments: 1 }],
      bucketTotal: 1
    });
  });

  it('来場の4形式と全角空白を人数どおり足し、コメント数には入れない', () => {
    const fw = '\u3000';
    const comments = [
      c(1, 'u1', 'hello', 0),
      c(2, null, `${fw}「VOCALOID」が好きな3人が来場しました${fw}`, 1000),
      c(3, null, `「A」が好きな2人、${fw}「B」が好きな1人が来場しました`, 6 * 60_000),
      c(4, null, `${fw}大百科記事「X」から4人が来場しました${fw}`, 11 * 60_000),
      c(5, null, `大百科記事「P」から1人、${fw}「Q」から2人が来場しました`, 12 * 60_000),
      c(6, null, `${fw}放送者の好み「夜」に興味のある5人が来場しました${fw}`, 20 * 60_000),
      c(7, 'u2', 'あとから', 21 * 60_000),
      c(8, 'yt', '「VOCALOID」が好きな9人が来場しました', 1000, { ytPlatform: 'youtube' })
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.totalComments).toBe(3);
    const s = r.interestArrivalSummary;
    expect(s.messageCount).toBe(5);
    expect(s.totalArrivals).toBe(3 + 3 + 4 + 3 + 5);
    expect(s.topTags.map((row) => row.arrivals).reduce((a, b) => a + b, 0)).toBe(s.totalArrivals);
    expect(s.routes).toEqual([
      { id: 'like', label: '好きなタグ', arrivals: 6, messageCount: 2 },
      { id: 'dictionary', label: '大百科', arrivals: 7, messageCount: 2 },
      { id: 'interest', label: '放送者の好み', arrivals: 5, messageCount: 1 }
    ]);
    const vocaloid = s.topTags.find((row) => row.tag === 'VOCALOID');
    expect(vocaloid).toEqual({ tag: 'VOCALOID', arrivals: 3, messageCount: 1 });
    expect(s.buckets.map((b) => b.arrivals)).toEqual([3, 3, 7, 5]);
    const later = s.buckets.find((b) => b.offsetMin === 20);
    expect(later.comments).toBe(1);
    expect(s.buckets.find((b) => b.offsetMin === 0).comments).toBe(2);
  });

  it('放送者のサポーターは自分の経路になり、コメント数には入らない', () => {
    const comments = [
      c(1, 'u1', 'hello', 0),
      c(2, null, '放送者のサポーターが1人来場しました', 1000)
    ];
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.totalComments).toBe(1);
    expect(r.interestArrivalSummary.messageCount).toBe(1);
    expect(r.interestArrivalSummary.totalArrivals).toBe(1);
    expect(r.interestArrivalSummary.routes).toEqual([
      { id: 'supporter', label: '放送者のサポーター', arrivals: 1, messageCount: 1 }
    ]);
    expect(r.interestArrivalSummary.topTags[0]).toEqual({
      tag: 'サポーター',
      arrivals: 1,
      messageCount: 1
    });
  });
});

describe('時刻の無い行は時間帯の図に入れない(古い/取り込みの行・JST で9時に化けていた)', () => {
  function rowAt(no, uid, capturedAt) {
    return { id: `t-${no}`, liveId: 'lv1', commentNo: String(no), text: `c${no}`, userId: uid, nickname: '', avatarUrl: '', selfPosted: false, capturedAt };
  }
  // 時間帯は日本時間の時で数える(2026-12-25)。PC の時間帯に依らないよう日本時間で作る。
  const at10 = Date.parse('2026-12-22T10:15:00+09:00');
  const at11 = Date.parse('2026-12-22T11:15:00+09:00');
  const comments = [rowAt(1, 'u1', at10), rowAt(2, 'u2', at11), rowAt(3, 'u3', undefined)];

  it('★10時と11時に1件ずつ・時刻0(JST なら9時)のマスは0・時間帯の合計は2', () => {
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.hourDistribution[10]).toBe(1);
    expect(r.hourDistribution[11]).toBe(1);
    expect(r.hourDistribution[9]).toBe(0);
    expect(r.hourDistribution.reduce((a, b) => a + b, 0)).toBe(2);
  });

  it('★1分ごとの山にも時刻の無い行を入れない(合計2)・時間に依らない合計は3のまま', () => {
    const r = aggregateMarketingReport(comments, 'lv1');
    expect(r.timeline.reduce((a, b) => a + b.count, 0)).toBe(2);
    expect(r.totalComments).toBe(3);
  });

  it('★7日を超える記録でも、時刻の無い行の塊を「一番多い分」にしない', () => {
    const day = 24 * 60 * 60 * 1000;
    const long = [
      rowAt(1, 'u1', at10 - 8 * day),
      rowAt(2, 'u2', at10),
      rowAt(3, 'u3', undefined),
      rowAt(4, 'u4', undefined)
    ];
    const r = aggregateMarketingReport(long, 'lv1');
    expect(r.peakMinute).toBeGreaterThanOrEqual(0);
    expect(r.peakMinuteCount).toBe(1);
  });
});

describe('textStats: 平均文字数・中央値文字数は絵文字を見た目の1文字で数える', () => {
  it('★「草🌱」は2字・「がんばれ👍🏻」は5字（UTF-16 の .length だと 3字・8字になっていた）', () => {
    const r = aggregateMarketingReport(
      [c(1, 'u1', ' 草🌱 '), c(2, 'u2', 'がんばれ👍🏻', 1000), c(3, 'u3', '🇯🇵応援', 2000)],
      'lv1'
    );
    // [2, 5, 3] → 平均 3.3 / 中央 3
    expect(r.textStats.avgChars).toBe(3.3);
    expect(r.textStats.medianChars).toBe(3);
  });
  it('絵文字の無い本文は今までと同じ数', () => {
    const r = aggregateMarketingReport([c(1, 'u1', 'こんばんは'), c(2, 'u2', 'ww', 1000)], 'lv1');
    expect(r.textStats.avgChars).toBe(3.5);
    expect(r.textStats.medianChars).toBe(3.5);
  });
});

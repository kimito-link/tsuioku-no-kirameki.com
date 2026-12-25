import { describe, expect, it } from 'vitest';
import {
  OPERATOR_SECTION_ORDER,
  buildOperatorReportModel,
  officialEstimatesForOperator,
  inventedNumberViolations,
  resolveOperatorContentKind,
  operatorServiceLabel,
  operatorPublicId,
  operatorDisplayName,
  liveIconUrlForComment,
  isInternalMarketingId,
  findMissedRegulars,
} from './marketingOperatorReport.js';
import { renderOperatorReportHtml, wrapLegacyAnalysisAppendix } from './marketingOperatorReportHtml.js';

const T0 = Date.parse('2026-11-27T20:00:00+09:00');

function comment(over = {}) {
  return {
    id: over.id || `c_${Math.random().toString(36).slice(2, 8)}`,
    liveId: 'lv123',
    text: 'わこつ',
    userId: 'u1',
    nickname: '灯台メモ',
    capturedAt: T0,
    ...over,
  };
}

describe('OPERATOR_SECTION_ORDER', () => {
  it('決まっている順である', () => {
    expect([...OPERATOR_SECTION_ORDER]).toEqual([
      'thanks',
      'cheers',
      'who',
      'missed',
      'influence',
      'top',
      'threads',
      'gifts',
      'peaks',
      'related',
    ]);
  });
});

describe('buildOperatorReportModel', () => {
  it('出る章は決まった順で、埋まらない章は落ちる', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv123',
      platformId: 'niconico',
      comments: [
        comment({ userId: 'u1', nickname: '灯台', capturedAt: T0, text: 'わこつ' }),
        comment({ userId: 'u2', nickname: '月見', capturedAt: T0 + 60_000, text: '面白い' }),
        comment({
          userId: 'u1',
          nickname: '灯台',
          capturedAt: T0 + 120_000,
          text: 'ギフト',
          ytKind: 'niconico_gift',
          ytAmount: 500,
          ytCurrency: 'PT',
        }),
      ],
    });
    expect(inventedNumberViolations(model)).toEqual([]);
    expect(model.sectionKeys).toEqual(model.sectionKeys.filter((k) => OPERATOR_SECTION_ORDER.includes(k)));
    for (let i = 1; i < model.sectionKeys.length; i += 1) {
      expect(OPERATOR_SECTION_ORDER.indexOf(model.sectionKeys[i])).toBeGreaterThan(
        OPERATOR_SECTION_ORDER.indexOf(model.sectionKeys[i - 1]),
      );
    }
    expect(model.sectionKeys).not.toContain('related');
    expect(model.sectionKeys).not.toContain('threads');
    expect(model.sectionKeys).toContain('thanks');
    expect(model.sectionKeys).toContain('top');
    expect(model.sections.find((s) => s.key === 'thanks')?.title).toBe('声をかけてくれた人');
  });

  it('過去配信が無いとき、新しい人の数を作らない', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv123',
      platformId: 'niconico',
      comments: [comment(), comment({ userId: 'u2', nickname: '月見' })],
      pastBroadcasts: [],
    });
    expect(model.basisOk).toBe(false);
    expect(model.returningCount).toBeNull();
    expect(model.unmatchedCount).toBeNull();
    expect(inventedNumberViolations(model)).toEqual([]);
    expect(model.sectionKeys).not.toContain('who');
    const html = renderOperatorReportHtml(model);
    expect(html).not.toMatch(/新規\s*100%/);
    expect(html).not.toMatch(/全員が.?新規/);
    expect(html).not.toContain('誰が来てくれたか');
    expect(html).not.toMatch(/過去の配信を読み込んでいない|また来てくれた人の数は出していません/);
  });

  it('過去配信があるときだけ、また来てくれた人を出す', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv999',
      platformId: 'niconico',
      comments: [
        comment({ userId: 'u1', nickname: '灯台', text: 'また来た' }),
        comment({ userId: 'u2', nickname: '新人', text: '初めてです' }),
      ],
      pastBroadcasts: [
        {
          liveId: 'lv100',
          comments: [{ userId: 'u1', nickname: '灯台', text: '前の回' }],
        },
      ],
    });
    expect(model.basisOk).toBe(true);
    expect(model.returningCount).toBe(1);
    expect(model.unmatchedCount).toBe(1);
    expect(inventedNumberViolations(model)).toEqual([]);
    expect(model.sectionKeys).toContain('who');
    const html = renderOperatorReportHtml(model);
    expect(html).toMatch(/灯台/);
    expect(html).toMatch(/誰が来てくれたか/);
    expect(html).toMatch(/以前の配信でも書いてくれた人/);
    expect(html).not.toMatch(/新しい人 1/);
  });

  it('匿名(184)の人は「この配信が初めて」と書かず、照合できない人に数え、名前は「匿名」と出す', () => {
    const anon = 'a:AbCdEfGhIjKlMnOp';
    const model = buildOperatorReportModel({
      liveId: 'lv999',
      platformId: 'niconico',
      comments: [
        comment({ userId: '12345', nickname: '灯台', text: 'また来た', capturedAt: T0 }),
        comment({ userId: anon, nickname: '', is184: true, text: 'こんばんは', capturedAt: T0 + 1000 }),
        comment({ userId: anon, nickname: '', is184: true, text: 'たのしい', capturedAt: T0 + 2000 }),
      ],
      pastBroadcasts: [{ liveId: 'lv100', comments: [{ userId: '12345', nickname: '灯台', text: '前の回' }] }],
    });
    expect(model.returningCount).toBe(1);
    expect(model.unmatchedCount).toBe(0);
    const who = model.sections.find((s) => s.key === 'who');
    expect(who?.data?.incomparableCount).toBe(1);
    const thanks = model.sections.find((s) => s.key === 'thanks');
    expect((thanks?.data?.items || []).filter((x) => x.kind === 'first')).toEqual([]);
    const top = model.sections.find((s) => s.key === 'top');
    // 184 の人もこの配信の中では1人(2件)にまとまる
    const anonTop = (top?.data?.people || top?.data?.rows || []).find((p) => p.uid === anon);
    expect(anonTop?.commentCount).toBe(2);
    expect(operatorDisplayName(anonTop, { platformId: 'niconico' })).toBe('匿名');
    const html = renderOperatorReportHtml(model);
    expect(html).not.toContain('この配信が初めて');
    expect(html).not.toContain('名前未取得');
    expect(html).toContain('匿名などにより過去との照合ができませんでした');
  });

  it('184 の ID は過去の配信に何度出ても「いつも来てくれる人」に入れない', () => {
    const anon = 'a:AbCdEfGhIjKlMnOp';
    const past = ['lv101', 'lv102', 'lv103'].map((liveId) => ({
      liveId,
      comments: [
        { userId: anon, nickname: '', is184: true, text: 'わこつ', capturedAt: T0 },
        { userId: '12345', nickname: '灯台', text: 'わこつ', capturedAt: T0 },
      ],
    }));
    const r = findMissedRegulars({ pastBroadcasts: past, currentLiveId: 'lv999', currentComments: [] });
    expect(r.rows.map((x) => x.uid)).toEqual(['12345']);
  });

  it('YouTube 動画ではおへんじできるコメントを出し、ハートか投稿者返信があるものは外す', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv900000000001',
      platformId: 'youtube',
      contentKind: 'video',
      comments: [comment({ userId: 'UC1111111111111111111111', nickname: '春風', text: '好きです' })],
      pastBroadcasts: [{ liveId: 'lv1', comments: [{ userId: 'x', nickname: '過去' }] }],
      videoThreads: [
        {
          commentId: 'c1',
          parentId: '',
          channelId: 'UC1111111111111111111111',
          name: '春風ごま',
          text: '夜の歌が好きです',
          likeCount: 46,
          replyCount: 0,
          creatorHeart: false,
          isCreator: false,
          replyLevel: 0,
          timeText: '3日前',
        },
        {
          commentId: 'c2',
          parentId: '',
          channelId: 'UC2222222222222222222222',
          name: '暦の端っこ',
          text: 'サビが良い',
          likeCount: 9,
          creatorHeart: true,
          isCreator: false,
          replyLevel: 0,
          timeText: '6日前',
        },
        {
          commentId: 'c2r',
          parentId: 'c2',
          channelId: 'UCowner00000000000000000',
          name: '君斗りんく',
          text: 'ありがとう',
          isCreator: true,
          replyLevel: 1,
          timeText: '5日前',
        },
      ],
    });
    const thanks = model.sections.find((s) => s.key === 'thanks');
    expect(thanks?.title).toBe('おへんじできるコメント');
    expect(thanks.data.items.map((i) => i.name)).toEqual(['春風ごま']);
    expect(model.sectionKeys).toContain('threads');
    expect(model.kpis.some((k) => k.key === 'pending' && k.value === '1件')).toBe(true);
  });

  it('チップが無いときは related 章を出さない。あるときだけ出す', () => {
    const base = {
      liveId: 'lv900000000001',
      platformId: 'youtube',
      contentKind: 'video',
      comments: [comment({ capturedAt: T0, text: 'a' }), comment({ userId: 'u2', capturedAt: T0 + 1000, text: 'b' })],
    };
    expect(buildOperatorReportModel(base).sectionKeys).not.toContain('related');
    const withChip = buildOperatorReportModel({
      ...base,
      relatedChip: {
        chipLabel: 'すべて',
        chipLabels: ['すべて', '関連動画'],
        videos: [
          { title: '自分の本編', channel: '君斗りんく', videoId: 'abcdefghijk', href: '/watch?v=abcdefghijk', duration: '8:20', isOwn: true },
          { title: '他の動画', channel: '海辺のラジオ', videoId: 'bcdefghijkl', href: '/watch?v=bcdefghijkl', duration: '12:04', isOwn: false },
        ],
        ownCount: 1,
        capturedAt: T0,
      },
    });
    expect(withChip.sectionKeys).toContain('related');
    const html = renderOperatorReportHtml(withChip);
    expect(html).toMatch(/すべて/);
    expect(html).toMatch(/自分の動画/);
    expect(html).toMatch(/新しい通信はせず|自動では開いていません/);
  });
});

describe('officialEstimatesForOperator', () => {
  it('単価のない応援では金額を作らず、公式単価があるときだけ推定を出す', () => {
    const kicksOnly = officialEstimatesForOperator('kick', [
      { ytKind: 'superchat', ytAmount: 100, ytCurrency: 'KICKS', ytPlatform: 'kick' },
    ]);
    expect(kicksOnly).toEqual([]);
    const subs = officialEstimatesForOperator('kick', [
      { ytKind: 'membership', ytPlatform: 'kick', subEvent: 'sub' },
    ]);
    expect(subs.length).toBeGreaterThan(0);
    expect(subs[0].text).toMatch(/[0-9]/);
    expect(subs[0].label).toMatch(/推定/);
  });

  it('ニコ生は公式ptがあるときだけ、既存の 1pt=1円 の推定を出す', () => {
    expect(officialEstimatesForOperator('niconico', [], {})).toEqual([]);
    const withPts = officialEstimatesForOperator('niconico', [], { officialGiftPts: 12400 });
    expect(withPts.length).toBe(1);
    expect(withPts[0].text).toMatch(/12,400|12400/);
  });
});

describe('renderOperatorReportHtml', () => {
  it('リードが先で、値が無い推定ダッシュを出さない', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv123',
      platformId: 'niconico',
      comments: [
        comment({ capturedAt: T0, text: 'わこつ' }),
        comment({ userId: 'u2', nickname: '月見', capturedAt: T0 + 30 * 60_000, text: '面白い' }),
      ],
      officialGiftPts: 12400,
    });
    const html = renderOperatorReportHtml(model);
    expect(html.indexOf('mkt-op-lead')).toBeGreaterThanOrEqual(0);
    expect(html).toMatch(/コメントした/);
    expect(html).not.toMatch(/>—</);
    const appendix = wrapLegacyAnalysisAppendix('<section id="mkt-kpi">old</section>');
    expect(appendix).toMatch(/<details class="mkt-appendix"/);
    expect(appendix).toMatch(/詳しい分析（従来のグラフと表）/);
    expect(appendix).not.toMatch(/<details[^>]*open/);
    expect(appendix).toMatch(/id="mkt-kpi"/);
  });
});

describe('resolveOperatorContentKind', () => {
  it('明示とニコの ID から判断し、YouTube の仮 lv では推測しない', () => {
    expect(resolveOperatorContentKind({ liveId: 'lv123', platformId: 'niconico' })).toBe('live');
    expect(resolveOperatorContentKind({ liveId: 'sm123', platformId: 'niconico' })).toBe('video');
    expect(resolveOperatorContentKind({ liveId: 'lv912345678901', platformId: 'youtube' })).toBe('live');
    expect(resolveOperatorContentKind({
      liveId: 'lv912345678901',
      platformId: 'youtube',
      contentKind: 'video',
    })).toBe('video');
    expect(resolveOperatorContentKind({
      liveId: 'lv912345678901',
      platformId: 'youtube',
      pageFacts: { contentKind: 'video' },
    })).toBe('video');
  });
});

describe('operatorServiceLabel / operatorPublicId', () => {
  it('YouTube 動画は公式の呼び方と watch id を出し、仮 lv は出さない', () => {
    expect(operatorServiceLabel('youtube', 'video')).toBe('YouTube 動画');
    expect(operatorServiceLabel('youtube', 'live')).toBe('YouTube ライブ');
    expect(operatorServiceLabel('niconico', 'live')).toBe('ニコニコ生放送');
    expect(operatorServiceLabel('niconico', 'video')).toBe('ニコニコ動画');
    expect(operatorPublicId({ platformId: 'youtube', liveId: 'lv927058321372', watchId: 'kKl0E22tU78' })).toBe('kKl0E22tU78');
    expect(operatorPublicId({ platformId: 'youtube', liveId: 'lv927058321372' })).toBe('');
    expect(operatorPublicId({ platformId: 'niconico', liveId: 'lv351899008' })).toBe('lv351899008');
  });
});

describe('運営者レポートの顔', () => {
  it('Twitch の控えアイコンがあれば本物の URL を出す', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv900000000003',
      platformId: 'twitch',
      comments: [
        comment({
          userId: '8123456789',
          nickname: 'lantern',
          login: 'lantern',
          text: 'Hi',
          ytPlatform: 'twitch',
        }),
      ],
      liveIcons: { twitch: { lantern: 'https://static-cdn.jtvnw.net/jtv_user_pictures/lantern-profile.png' } },
    });
    const html = renderOperatorReportHtml(model);
    expect(html).toContain('src="https://static-cdn.jtvnw.net/jtv_user_pictures/lantern-profile.png"');
    expect(html).toContain('referrerpolicy="no-referrer"');
    expect(html).toMatch(/lantern-profile\.png"[^>]*data-face-on-error/);
  });

  it('アイコンが無いときはゆっくり顔で、灰色の既定アイコンは出さない', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv900000000003',
      platformId: 'twitch',
      comments: [
        comment({
          userId: '8123456789',
          nickname: 'ghost',
          login: 'ghost',
          avatarUrl: 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/defaults/blank.jpg',
          text: 'Hi',
          ytPlatform: 'twitch',
        }),
      ],
    });
    const html = renderOperatorReportHtml(model);
    expect(html).not.toContain('usericon/defaults/');
    expect(html).toMatch(/src="data:image\//);
    expect(html).not.toMatch(/class="mkt-op-av"[^>]*background:/);
  });

  it('声をかけてくれた人でも、公式の灰色の既定アイコンはゆっくり顔にする', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv900000000003',
      platformId: 'twitch',
      comments: [
        comment({
          userId: '8123456789',
          nickname: '歌は寺',
          login: 'uta',
          avatarUrl: 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/defaults/blank.jpg',
          text: 'subscribed',
          ytKind: 'tw_sub',
          ytPlatform: 'twitch',
        }),
      ],
    });
    expect(model.sectionKeys).toContain('thanks');
    const html = renderOperatorReportHtml(model);
    expect(html).toContain('声をかけてくれた人');
    expect(html).not.toContain('usericon/defaults/');
    const thanks = (html.split('id="mkt-op-thanks"')[1] || '').split('</section>')[0];
    expect(thanks).toMatch(/src="data:image\//);
    expect(thanks).not.toContain('usericon/defaults/');
  });

  it('ニコニコの数値 ID は既定 CDN の顔を使う', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv123',
      platformId: 'niconico',
      comments: [comment({ userId: '4046119', nickname: '灯台', text: 'わこつ' })],
    });
    const html = renderOperatorReportHtml(model);
    expect(html).toContain('https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/404/4046119.jpg');
  });
});

describe('operatorDisplayName', () => {
  it('マスク時は視聴者', () => {
    expect(operatorDisplayName({ name: '灯台' }, { maskShare: true })).toBe('視聴者');
  });

  it('名前があればそのまま出す', () => {
    expect(operatorDisplayName({ name: '灯台', comparable: true, uid: '4046119' }, { platformId: 'niconico' })).toBe('灯台');
  });

  it('照合できない人や匿名は「匿名」', () => {
    expect(operatorDisplayName({ name: '', comparable: false }, { platformId: 'niconico' })).toBe('匿名');
    expect(operatorDisplayName({ name: '', is184: true, userId: 'a:AbCdEfGhIjKlMnOp' }, { platformId: 'niconico' })).toBe('匿名');
  });

  it('★数値 ID の人に旧い取り込みの is184:true が残っていても「匿名」にしない(userId が正本)', () => {
    expect(operatorDisplayName({ name: '', is184: true, userId: '4046119' }, { platformId: 'niconico' })).toBe('ID 4046119');
  });

  it('Twitch と Kick は、名前が無くても login を出す', () => {
    expect(operatorDisplayName({ name: '', comparable: true, login: 'lantern', uid: '8123456789' }, { platformId: 'twitch' })).toBe('lantern');
    expect(operatorDisplayName({ name: '', comparable: true, login: 'slugger', uid: '8123456789' }, { platformId: 'kick' })).toBe('slugger');
  });

  it('ニコの数値 ID だけ「ID 123456」と出し、内部 ID は出さない', () => {
    expect(operatorDisplayName({ name: '', comparable: true, uid: '4046119' }, { platformId: 'niconico' })).toBe('ID 4046119');
    expect(operatorDisplayName({ name: '', comparable: true, uid: 'a:abcdefg' }, { platformId: 'niconico' })).toBe('名前未取得');
    expect(operatorDisplayName({ name: '', comparable: true, uid: '8123456789' }, { platformId: 'twitch' })).toBe('名前未取得');
  });
});

function kpiMainNumber(value) {
  const m = String(value || '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

describe('測れていない 0 はサマリーに出さない', () => {
  const platforms = ['niconico', 'youtube', 'twitch', 'kick', 'twitcasting', 'showroom', 'mixch', 'abema', 'tiktok', 'whowatch'];

  it('測れていないページの数 0 は出さず、視聴者数の山があればそちらを出す', () => {
    for (const platformId of platforms) {
      const model = buildOperatorReportModel({
        liveId: platformId === 'niconico' ? 'lv123' : 'lv900000000001',
        platformId,
        contentKind: 'live',
        comments: [comment({ userId: 'u1', nickname: '灯台', ytPlatform: platformId === 'niconico' ? '' : platformId })],
        pageCount: 0,
        visitorCount: 0,
        pageFacts: { viewCount: 0, commentCount: 0 },
        concurrentPeak: 4975,
      });
      for (const kpi of model.kpis) {
        const n = kpiMainNumber(kpi.value);
        expect(n, `${platformId} ${kpi.label}=${kpi.value}`).not.toBe(0);
        if (n != null) expect(n, `${platformId} ${kpi.label}`).toBeGreaterThan(0);
        expect(kpi.label, platformId).not.toBe('ページの数');
      }
      const peak = model.kpis.find((k) => k.key === 'concurrent');
      expect(peak, platformId).toBeTruthy();
      expect(peak.value).toBe('4,975人');
      expect(peak.label).toMatch(/の山$/);
    }
  });

  it('測れているページの数は、そのサービスの言葉のまま出す', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv900000000001',
      platformId: 'abema',
      contentKind: 'live',
      comments: [comment({ userId: 'u1', nickname: '灯台', ytPlatform: 'abema' })],
      pageCount: 1200,
      concurrentPeak: 4975,
    });
    const views = model.kpis.find((k) => k.key === 'views');
    expect(views?.value).toBe('1,200');
    expect(views?.label).toBe('視聴数（ページの数）');
    expect(model.kpis.some((k) => k.key === 'concurrent')).toBe(false);
  });

  it('動画の再生数が測れていれば再生数を出し、0 なら出さない', () => {
    const withViews = buildOperatorReportModel({
      liveId: 'vid1',
      platformId: 'youtube',
      contentKind: 'video',
      comments: [comment({ userId: 'u1', nickname: '灯台', ytPlatform: 'youtube' })],
      pageCount: 12345,
    });
    expect(withViews.kpis.find((k) => k.key === 'views')?.label).toBe('再生数');
    expect(withViews.kpis.find((k) => k.key === 'views')?.value).toBe('12,345');

    const zero = buildOperatorReportModel({
      liveId: 'vid1',
      platformId: 'youtube',
      contentKind: 'video',
      comments: [comment({ userId: 'u1', nickname: '灯台', ytPlatform: 'youtube' })],
      pageCount: 0,
    });
    expect(zero.kpis.some((k) => k.key === 'views' || k.label === '再生数' || k.label === 'ページの数')).toBe(false);
    for (const kpi of zero.kpis) {
      const n = kpiMainNumber(kpi.value);
      expect(n).not.toBe(0);
    }
  });
});

const ALL_PLATFORMS = ['niconico', 'youtube', 'twitch', 'kick', 'twitcasting', 'showroom', 'mixch', 'abema', 'tiktok', 'whowatch'];

describe('測れていない値と空文字は 0 と混ぜない', () => {
  it('どのサービスでも、未計測・空・本当の 0・正の数を区別する', () => {
    for (const platformId of ALL_PLATFORMS) {
      const base = {
        liveId: platformId === 'niconico' ? 'lv123' : 'lv900000000001',
        platformId,
        contentKind: 'live',
        comments: [comment({ userId: 'u1', nickname: '灯台', ytPlatform: platformId === 'niconico' ? '' : platformId })],
      };
      const unmeasured = buildOperatorReportModel({ ...base, pageCount: undefined, visitorCount: undefined });
      const empty = buildOperatorReportModel({ ...base, pageCount: '', visitorCount: '  ', pageFacts: { viewCount: '', commentCount: null } });
      const zero = buildOperatorReportModel({ ...base, pageCount: 0, visitorCount: 0, pageFacts: { viewCount: 0, commentCount: 0 } });
      const positive = buildOperatorReportModel({
        ...base,
        pageCount: platformId === 'abema' || platformId === 'whowatch' || platformId === 'twitcasting' ? 1200 : undefined,
        visitorCount: platformId === 'niconico' ? 800 : undefined,
        concurrentPeak: 4975,
      });
      for (const model of [unmeasured, empty, zero]) {
        expect(model.kpis.some((k) => k.key === 'views' || k.key === 'visitors'), platformId).toBe(false);
        for (const kpi of model.kpis) {
          const n = kpiMainNumber(kpi.value);
          expect(n, `${platformId} ${kpi.label}=${kpi.value}`).not.toBe(0);
        }
      }
      if (platformId === 'niconico') {
        expect(positive.kpis.some((k) => k.key === 'visitors' && k.value === '800人')).toBe(true);
      } else if (platformId === 'abema' || platformId === 'whowatch' || platformId === 'twitcasting') {
        expect(positive.kpis.some((k) => k.key === 'views' && k.value === '1,200')).toBe(true);
      } else {
        expect(positive.kpis.some((k) => k.key === 'concurrent' && k.value === '4,975人'), platformId).toBe(true);
      }
    }
  });

  it('YouTube 動画のいいね合計は、測れていない null を 0 にせず、測れた 0 と正の数は残す', () => {
    const none = buildOperatorReportModel({
      liveId: 'vid1',
      platformId: 'youtube',
      contentKind: 'video',
      comments: [
        comment({ userId: 'UC1111111111111111111111', nickname: 'A', likeCount: null, ytPlatform: 'youtube' }),
        comment({ userId: 'UC1111111111111111111111', nickname: 'A', likeCount: undefined, ytPlatform: 'youtube' }),
      ],
    });
    expect(none.sections.find((s) => s.key === 'top')?.data.rows[0].likeTotal).toBeNull();

    const realZero = buildOperatorReportModel({
      liveId: 'vid1',
      platformId: 'youtube',
      contentKind: 'video',
      comments: [
        comment({ userId: 'UC1111111111111111111111', nickname: 'A', likeCount: 0, ytPlatform: 'youtube' }),
      ],
    });
    expect(realZero.sections.find((s) => s.key === 'top')?.data.rows[0].likeTotal).toBe(0);

    const positive = buildOperatorReportModel({
      liveId: 'vid1',
      platformId: 'youtube',
      contentKind: 'video',
      comments: [
        comment({ userId: 'UC1111111111111111111111', nickname: 'A', likeCount: 3, ytPlatform: 'youtube' }),
        comment({ userId: 'UC1111111111111111111111', nickname: 'A', likeCount: 4, ytPlatform: 'youtube' }),
      ],
      pageFacts: { commentCount: 100, loadedCommentCount: 2 },
    });
    expect(positive.sections.find((s) => s.key === 'top')?.data.rows[0].likeTotal).toBe(7);
    expect(positive.kpis.find((k) => k.key === 'commenters')?.hint).toContain('画面に出ていた 2件から');
    expect(positive.kpis.some((k) => k.key === 'pageComments' && k.value === '100件')).toBe(true);
  });
});

describe('内部 ID は表示名に出さない', () => {
  it('a: や不正な login、サービス不明の数字ハッシュを名前にしない', () => {
    expect(isInternalMarketingId('a:abcdefg', 'niconico')).toBe(true);
    expect(operatorDisplayName({ name: 'a:abcdefg', comparable: false }, { platformId: 'niconico' })).toBe('匿名');
    expect(operatorDisplayName({ name: 'a:abcdefg', comparable: true, uid: '4046119' }, { platformId: 'niconico' })).toBe('ID 4046119');
    expect(operatorDisplayName({ name: '', comparable: true, login: 'a:notlogin', uid: '8123456789' }, { platformId: 'twitch' })).toBe('名前未取得');
    expect(operatorDisplayName({ name: '', comparable: true, uid: '8123456789' }, { platformId: '' })).toBe('名前未取得');
    expect(operatorDisplayName({ name: '', comparable: true, uid: '8123456789' }, { platformId: 'youtube' })).toBe('名前未取得');
    expect(operatorDisplayName({ name: '', comparable: true, login: 'login:lantern', uid: '8123456789' }, { platformId: 'twitch' })).toBe('名前未取得');
  });
});

describe('顔の控えはサービスごとに分ける', () => {
  it('同じ表示名でも、別サービスのアイコンは使わない', () => {
    const icons = {
      twitch: { alice: 'https://static-cdn.jtvnw.net/jtv_user_pictures/alice.png' },
      kick: { alice: 'https://files.kick.com/icons/alice.png' },
    };
    expect(liveIconUrlForComment({ login: 'alice', ytPlatform: 'twitch' }, icons, 'twitch')).toBe(
      'https://static-cdn.jtvnw.net/jtv_user_pictures/alice.png',
    );
    expect(liveIconUrlForComment({ login: 'alice', ytPlatform: 'kick' }, icons, 'kick')).toBe(
      'https://files.kick.com/icons/alice.png',
    );
    expect(liveIconUrlForComment({ name: 'alice', nickname: 'alice', ytPlatform: 'twitch' }, icons, 'twitch')).toBe('');
    expect(liveIconUrlForComment({ login: 'bob', name: 'alice', ytPlatform: 'twitch' }, icons, 'twitch')).toBe('');
  });

  it('運営者欄は、https と控えが両方壊れても最後に identicon を残し、img を消さない', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv900000000003',
      platformId: 'twitch',
      comments: [
        comment({
          userId: '8123456789',
          nickname: 'lantern',
          login: 'lantern',
          avatarUrl: 'https://example.invalid/broken.png',
          text: 'Hi',
          ytPlatform: 'twitch',
        }),
      ],
    });
    const html = renderOperatorReportHtml(model);
    expect(html).toMatch(/broken\.png"[^>]*data-face-on-error="[^"]/);
    expect(html).not.toContain('usericon/defaults/');
    expect(html).not.toContain('this.remove()');
  });
});


describe('サマリーに全体の割合を出す', () => {
  it('Kick ではコメントした人を視聴者数の山の割合で出し、ギフトはコメントした人の割合で出す', () => {
    const comments = [];
    for (let i = 0; i < 10; i += 1) {
      comments.push(comment({
        liveId: 'lv900000000001',
        userId: `u${i}`,
        nickname: `n${i}`,
        ytPlatform: 'kick',
        capturedAt: T0 + i * 1000,
      }));
    }
    comments.push(comment({
      liveId: 'lv900000000001',
      userId: 'u0',
      nickname: 'n0',
      ytPlatform: 'kick',
      ytKind: 'superchat',
      text: 'KICKs',
      capturedAt: T0 + 11_000,
    }));
    comments.push(comment({
      liveId: 'lv900000000001',
      userId: 'u1',
      nickname: 'n1',
      ytPlatform: 'kick',
      ytKind: 'membership',
      text: 'サブスク',
      capturedAt: T0 + 12_000,
    }));
    const model = buildOperatorReportModel({
      liveId: 'lv900000000001',
      platformId: 'kick',
      contentKind: 'live',
      comments,
      concurrentPeak: 67112,
    });
    const people = model.kpis.find((k) => k.key === 'commenters');
    expect(people?.hint).toContain('視聴者数の山 67,112人のうち 0.01%');
    expect(model.leadSentence).toContain('視聴者数の山の 0.01%');
    const gifts = model.kpis.find((k) => k.key === 'gifts');
    expect(gifts).toBeTruthy();
    expect(gifts.hint).toContain('コメントした人の 20%');
    expect(model.leadSentence).toContain('コメントした人の 20%');
    const html = renderOperatorReportHtml(model);
    expect(html).toContain('視聴者数の山 67,112人のうち 0.01%');
    expect(html).toContain('コメントした人の 20%');
  });

  it('ニコ生では旧来どおり来場を分母にする', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv123',
      platformId: 'niconico',
      comments: [
        comment({ userId: 'u1', nickname: '灯台' }),
        comment({ userId: 'u2', nickname: '月見' }),
      ],
      visitorCount: 6052,
    });
    const people = model.kpis.find((k) => k.key === 'commenters');
    expect(people?.hint).toContain('来場 6,052人のうち 0.03%');
    expect(model.leadSentence).toContain('来場の 0.03%');
    const html = renderOperatorReportHtml(model);
    expect(html).toContain('来場 6,052人のうち 0.03%');
    expect(html).toContain('来場の 0.03%');
  });

  it('分母が無い・0 のときは割合を — にし、NaN や Infinity は出さない', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv900000000001',
      platformId: 'kick',
      comments: [comment({ userId: 'u1', nickname: '灯台', ytPlatform: 'kick' })],
      visitorCount: 0,
      concurrentPeak: 0,
      pageCount: 0,
    });
    const people = model.kpis.find((k) => k.key === 'commenters');
    expect(people?.hint).not.toMatch(/%/);
    expect(people?.hint).not.toContain('—');
    expect(model.leadSentence).not.toMatch(/NaN|Infinity|の —）/);
    const html = renderOperatorReportHtml(model);
    expect(html).not.toMatch(/NaN|Infinity/);
  });
});

describe('コメントの山が1つしか無い記録', () => {
  /** @param {number[]} minutes @param {Record<string, unknown>} [over] */
  const htmlFor = (minutes, over = {}) => {
    const model = buildOperatorReportModel({
      liveId: 'lv123',
      platformId: 'niconico',
      comments: minutes.map((m, i) => comment({ id: `p${i}`, userId: `u${i}`, capturedAt: T0 + m * 60_000 })),
      ...over,
    });
    return { lead: model.leadSentence, html: renderOperatorReportHtml(model) };
  };

  it('6分の配信では「いちばん多い」と言わず、棒も1本だけでは描かない', () => {
    const { lead, html } = htmlFor([0, 2, 6]);
    expect(lead).not.toContain('いちばん多い');
    expect(lead).not.toContain('15分以内');
    expect(html).not.toContain('いちばん多いのは');
    expect(html).not.toContain('<div class="mkt-op-bars">');
    expect(html).toContain('ごろの15分以内に収まっています（3件）');
  });

  it('時刻の無いコメントが混ざるときは、時刻の分かる分だけの件数だと書く', () => {
    const { html } = htmlFor([], {
      comments: [comment({ id: 'a', userId: 'a' }), comment({ id: 'b', userId: 'b', capturedAt: 0 })],
    });
    expect(html).toContain('このPCの記録 2件から');
    expect(html).toMatch(/時刻の分かるコメントは .+ごろの15分以内に収まっています（1件）/);
  });

  it('時間帯が2つあれば、多い順に出して棒も描く', () => {
    const { lead, html } = htmlFor([0, 2, 20]);
    expect(lead).toMatch(/いちばん多いのは .+（2件）です。 次は .+（1件）です。/);
    expect(html).toContain('<div class="mkt-op-bars">');
  });

  it('動画で全部のコメントが同じ日なら、その日の件数だけを書く', () => {
    const { lead, html } = htmlFor([0, 60], { contentKind: 'video', platformId: 'youtube', liveId: 'yt_abc' });
    expect(lead).not.toContain('いちばん多い');
    expect(html).toContain('11月27日の1日分です（2件）');
  });
});

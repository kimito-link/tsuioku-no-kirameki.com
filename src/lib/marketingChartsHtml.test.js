import { Window } from 'happy-dom';
import { describe, it, expect } from 'vitest';
import { failInlineImg } from '../../tests/helpers/failInlineImg.js';
import { avatarFallbackFaceForUrl } from './avatarFallbackFromUrl.js';
import { faceOnErrorAttr } from './faceOnError.js';
import {
  collectIdAttrValues,
  buildMarketingDashboardHtml,
  buildAudienceParticipationLeadSectionHtml,
  MKT_SECTION_REVEAL_ENABLED,
  eagerInlineImages,
  MARKETING_RENDER_IDLE_SCRIPT_HTML
} from './marketingChartsHtml.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { analyzeAudienceEngagementGap } from './audienceEngagementGap.js';

/** @returns {import('./marketingAggregate.js').MarketingReport} */
function minimal() {
  const base = Date.now() - 3_600_000;
  /** @type {import('./commentRecord.js').StoredComment[]} */
  const comments = [];
  for (let i = 0; i < 50; i++) {
    const minute = i % 30;
    const offsetInMin = minute * 60_000 + (i % 17) * 900;
    comments.push({
      id: `c${i}`,
      liveId: 'lv123',
      commentNo: String(2000 + i),
      text:
        i === 3
          ? 'see https://example.com/x 😀'
          : i % 11 === 0
            ? `link https://nico.jp/${i}`
            : `hello ${i}`,
      userId: i === 0 ? 'u1' : `u${(i % 10) + 1}`,
      nickname: i < 20 ? 'Alice' : '',
      avatarUrl: i === 1 ? 'https://example.com/av.jpg' : '',
      capturedAt: base + offsetInMin,
      vpos: i * 400,
      is184: i % 6 === 0,
      selfPosted: i === 0
    });
  }
  return aggregateMarketingReport(comments, 'lv123');
}

/** @param {Partial<import('./eventRankingReportModel.js').EventRankingReportModel>} [overrides] */
function eventRankingFixture(overrides = {}) {
  return {
    eventName: '5月病なんか銀河系まで飛んでいけ！',
    self: {
      rank: 2,
      score: 12345,
      diffToNext: 100,
      broadcasterName: '公開配信者Link'
    },
    rows: [
      {
        rank: 1,
        score: 23456,
        name: 'こん太Channel',
        isAnonymous: false,
        thumbnailUrl: 'https://example.test/konta.jpg',
        userId: '111'
      },
      {
        rank: 2,
        score: 12345,
        name: '公開配信者Link',
        isAnonymous: false,
        thumbnailUrl: 'data:image/png;base64,evil',
        userId: '222'
      }
    ],
    capturedAt: Date.now() - 30_000,
    ageMs: 30_000,
    isStale: false,
    ...overrides
  };
}

describe('広告の「気づいた時刻」の章(v0.1.1673)', () => {
  const T0 = Date.now() - 3 * 3_600_000;
  const MIN = 60_000;
  const cm = [];
  for (let m = 0; m < 30; m++) cm.push({ id: `ad-${m}`, liveId: 'lv9', commentNo: `${m}`, text: `t${m}`, userId: `u${m % 3}`, nickname: '', avatarUrl: '', selfPosted: false, capturedAt: T0 + m * MIN });
  const adRows = [
    { rank: 1, name: '広告主A', contribution: 800, isAnonymous: false, userPageUrl: 'https://www.nicovideo.jp/user/111', thumbnailUrl: 'https://example.com/ad.png' },
    { rank: 2, name: '広告主B', contribution: 100, isAnonymous: false, userPageUrl: 'https://www.nicovideo.jp/user/222' }
  ];
  const obs = {
    '111': { firstAt: T0 + 5 * MIN, firstTotal: 500, lastAt: T0 + 20 * MIN + 12_000, lastDelta: 300, lastTotal: 800, n: 2 },
    '222': { firstAt: T0 + 6 * MIN, firstTotal: 100, lastAt: 0, lastDelta: 0, lastTotal: 100, n: 0 }
  };
  const opts = (extra = {}) => ({ commentsForAnalytics: cm, officialEventDomBundle: { adContributionRanking: adRows }, adObservations: obs, ...extra });
  it('★記録があると章が出る。公式の時刻ではなく「気づいた時刻」であること・誤差を必ず注記する', () => {
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(cm, 'lv9'), opts());
    const i = html.indexOf('id="mkt-ad-observed"');
    expect(i).toBeGreaterThan(0);
    const sec = html.slice(i, html.indexOf('</section>', i));
    expect(sec).toContain('広告主A');
    expect(sec).toContain('広告主B');
    expect(sec).toContain('+300');
    expect(sec).toContain('増えたのは未検知'); // 増加を検知していない人は「未検知」と言う(0を捏造しない)
    expect(sec).toContain('拡張が気づいた時刻');
    expect(sec).toContain('約30秒');
    expect(html).toContain('href="#mkt-ad-observed"');
  });
  it('★位置は来場とコメント参加の後(ギフト・応援の並び)。履歴が無くても広告の章は出る', () => {
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(cm, 'lv9'), opts());
    const i = html.indexOf('id="mkt-ad-observed"');
    expect(html).not.toContain('id="mkt-analysis-skills"'); // v0.1.1854: 分析スキルボード(定型)は撤去
    expect(i).toBeGreaterThan(html.indexOf('id="mkt-participation-lead"'));
  });
  it('★記録が無い・空なら章も目次も出さない', () => {
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(cm, 'lv9'), opts({ adObservations: {} }));
    expect(html).not.toContain('id="mkt-ad-observed"');
    expect(html).not.toContain('href="#mkt-ad-observed"');
    const html2 = buildMarketingDashboardHtml(aggregateMarketingReport(cm, 'lv9'), { commentsForAnalytics: cm });
    expect(html2).not.toContain('id="mkt-ad-observed"');
  });
  it('★共有用に伏せるとき、広告主の実名・サムネURLを出さない', () => {
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(cm, 'lv9'), opts({ maskShareLabels: true }));
    const i = html.indexOf('id="mkt-ad-observed"');
    expect(i).toBeGreaterThan(0);
    const sec = html.slice(i, html.indexOf('</section>', i));
    expect(sec).not.toContain('広告主A');
    expect(sec).not.toContain('example.com/ad.png');
  });
  it('★名前の分からない uid は ID で出す(名前では引かない)', () => {
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(cm, 'lv9'), opts({ officialEventDomBundle: { adContributionRanking: [] } }));
    const i = html.indexOf('id="mkt-ad-observed"');
    expect(i).toBeGreaterThan(0);
    expect(html.slice(i, html.indexOf('</section>', i))).toContain('ID 111');
  });
});

describe('ギフトの瞬間の章(v0.1.1672)', () => {
  const T0 = Date.now() - 3 * 3_600_000;
  const MIN = 60_000;
  const cmt = (m, k) => ({
    id: `gm-${m}-${k}`, liveId: 'lv9', commentNo: `${m * 10 + k}`, text: `こんにちは${m}`, userId: `u${k}`, nickname: '', avatarUrl: '', selfPosted: false,
    capturedAt: T0 + m * MIN + k * 1000
  });
  const comments = [];
  for (let m = 0; m < 40; m++) for (let k = 0; k < 3; k++) comments.push(cmt(m, k));
  const hist = (extra = {}) => ({
    history: [
      { kokenHistoryId: 'h1', userId: '111', senderName: '花子さん', itemName: 'シャンパーン', points: 900, contribution: 9000, publishedAt: Math.floor((T0 + 20 * MIN) / 1000), senderAvatarUrl: 'https://example.com/a.png' }
    ],
    totalCounts: [],
    ...extra
  });
  it('★履歴を渡すと章が出る。位置は来場とコメント参加・視聴維持率の後。相関の注記を含む', () => {
    const report = aggregateMarketingReport(comments, 'lv9');
    const html = buildMarketingDashboardHtml(report, { giftSubAppHistory: hist(), commentsForAnalytics: comments });
    const i = html.indexOf('id="mkt-gift-moments"');
    expect(i).toBeGreaterThan(0);
    expect(i).toBeGreaterThan(html.indexOf('id="mkt-participation-lead"'));
    expect(i).toBeGreaterThan(html.indexOf('id="mkt-viewer-retention"'));
    expect(html).not.toContain('id="mkt-analysis-skills"');
    expect(html).toContain('ギフトの瞬間');
    expect(html).toContain('花子さん');
    expect(html).toContain('ギフトが原因とは限りません');
    expect(html).toContain('href="#mkt-gift-moments"'); // 目次にも出る
  });
  it('v0.1.1908: 1つの瞬間の送り主は8件まで並べ、残りは「ほか N件」(全部はギフト投げ履歴)', () => {
    const report = aggregateMarketingReport(comments, 'lv9');
    const many = Array.from({ length: 12 }, (_, n) => ({
      kokenHistoryId: `h${n}`, userId: String(200 + n), senderName: `送り主${n}さん`, itemName: '花', points: 10, contribution: 100,
      publishedAt: Math.floor((T0 + 20 * MIN + n * 1000) / 1000)
    }));
    const html = buildMarketingDashboardHtml(report, { giftSubAppHistory: hist({ history: many }), commentsForAnalytics: comments });
    const i = html.indexOf('id="mkt-gift-moments"');
    const sec = html.slice(i, html.indexOf('</section>', i));
    expect((sec.match(/class="mkt-gm-gift"/g) || []).length).toBe(8);
    expect(sec).toContain('ほか 4件(全部は「ギフト投げ履歴」の表にあります)');
  });
  it('2026-12-05: ニコ生以外はサービスの言葉と単位(TikTok=コイン)。視聴者の数が1つも無ければ「—」を並べない', () => {
    const report = aggregateMarketingReport(comments, 'lv9');
    const html = buildMarketingDashboardHtml(report, { platform: 'tiktok', giftSubAppHistory: hist(), commentsForAnalytics: comments });
    const i = html.indexOf('id="mkt-gift-moments"');
    expect(i).toBeGreaterThan(0);
    const sec = html.slice(i, html.indexOf('</section>', i));
    expect(sec).toContain('900 コイン');
    expect(sec).not.toMatch(/\d+pt</);
    expect(sec).not.toContain('同接');
    expect(sec).not.toContain('同時接続');
    expect(sec).not.toContain('mkt-gm-viewers');
  });
  it('ニコ生は今まで通り「同接」と pt', () => {
    const report = aggregateMarketingReport(comments, 'lv9');
    const html = buildMarketingDashboardHtml(report, { giftSubAppHistory: hist(), commentsForAnalytics: comments });
    const i = html.indexOf('id="mkt-gift-moments"');
    const sec = html.slice(i, html.indexOf('</section>', i));
    expect(sec).toContain('900pt');
    expect(sec).toContain('同時接続');
  });
  it('★履歴が無いと章も目次も出ない', () => {
    const report = aggregateMarketingReport(comments, 'lv9');
    const html = buildMarketingDashboardHtml(report, { commentsForAnalytics: comments });
    expect(html).not.toContain('id="mkt-gift-moments"');
    expect(html).not.toContain('href="#mkt-gift-moments"');
  });
  it('★共有用に伏せるとき、送り主の実名・サムネURL・話題語を出さない', () => {
    const report = aggregateMarketingReport(comments, 'lv9');
    const html = buildMarketingDashboardHtml(report, { giftSubAppHistory: hist(), maskShareLabels: true, commentsForAnalytics: comments });
    const i = html.indexOf('id="mkt-gift-moments"');
    expect(i).toBeGreaterThan(0);
    const sec = html.slice(i, html.indexOf('</section>', i));
    expect(sec).not.toContain('花子さん');
    expect(sec).not.toContain('example.com/a.png');
    expect(sec).not.toContain('話題');
  });
  it('★軸が合わない(別の時期)ときは瞬間カードを出さず、理由を出す', () => {
    const report = aggregateMarketingReport(comments, 'lv9');
    const h = hist();
    h.history[0].publishedAt = Math.floor((T0 + 400 * 24 * 60 * MIN) / 1000);
    const html = buildMarketingDashboardHtml(report, { giftSubAppHistory: h, commentsForAnalytics: comments });
    const i = html.indexOf('id="mkt-gift-moments"');
    expect(i).toBeGreaterThan(0);
    const sec = html.slice(i, html.indexOf('</section>', i));
    expect(sec).toContain('重なりません');
    expect(sec).not.toContain('mkt-gm-card');
  });
});

describe('参加者の人数(v0.1.1668): ID のない人を別人にして増やさない', () => {
  const mk = (no, uid, off = 0) => ({
    id: `p-${no}`, liveId: 'lv9', commentNo: String(no), text: `t${no}`, userId: uid, nickname: '', avatarUrl: '', selfPosted: false,
    capturedAt: Date.now() - 3_600_000 + off
  });
  it('★ヒーローの「参加者」は ID のある人数。ID 空のコメントは人数に入れず、件数として別に注記する', () => {
    const report = aggregateMarketingReport([mk(1, 'u1'), mk(2, 'u1', 1000), mk(3, '', 2000), mk(4, '', 3000), mk(5, '', 4000)], 'lv9');
    expect(report.uniqueUsers).toBe(4); // 旧: ID 空を1コメント=1人
    const html = buildMarketingDashboardHtml(report, { maskShareLabels: true });
    // 一言まとめ(共有用): 人数は ID のある 1 人。過大な 4 人にしない
    expect(html).toContain('5件 / 1人');
    expect(html).not.toContain('5件 / 4人');
    // ヒーローの参加者の数字
    const m = /mkt-hero-stat__val">1<\/span><span class="mkt-hero-stat__label">参加者/.exec(html);
    expect(m).toBeTruthy();
    expect(html).toContain('ID不明のコメント 3件');
  });
  it('ID 空が無ければ注記を出さない', () => {
    const report = aggregateMarketingReport([mk(1, 'u1'), mk(2, 'u2', 1000)], 'lv9');
    const html = buildMarketingDashboardHtml(report, { maskShareLabels: true });
    expect(html).not.toContain('ID不明のコメント');
  });
});

describe('buildMarketingDashboardHtml', () => {
  it('完全な HTML ドキュメントを返す', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('lv123');
  });

  it('★既定ではセクション順次発表(自動スクロール・音・操作パネル)を埋め込まない(ユーザー: ゆっくりスクロールは邪魔)', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(MKT_SECTION_REVEAL_ENABLED).toBe(false);
    expect(html).not.toContain('id="mktRevealControl"');
    expect(html).not.toContain('id="mktRevealSkipBtn"');
    expect(html).not.toContain('window.AudioContext');
    expect(html).not.toContain("scrollIntoView({behavior:'smooth'");
    // 区画を隠す CSS は html に mkt-section-reveal-enabled が付くときだけ効く。付ける script を埋めない=最初から全部見える。
    expect(html).not.toContain("classList.add('mkt-section-reveal-enabled')");
    expect(html).toContain('id="mkt-json"');
  });

  it('eventRanking opt が無いときはイベント順位セクションを出さない', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(html).not.toContain('id="mkt-event-ranking"');
    expect(html).not.toContain('<h2>🏆 イベント順位</h2>');
  });

  it('eventRanking opt があるとイベント名・本人順位・参加配信者TOPを出す', () => {
    const html = buildMarketingDashboardHtml(minimal(), {
      eventRanking: eventRankingFixture({ isStale: true })
    });
    expect(html).toContain('id="mkt-event-ranking"');
    expect(html).toContain('5月病なんか銀河系まで飛んでいけ！');
    expect(html).toContain('公開配信者Link');
    expect(html).toContain('2位');
    expect(html).toContain('12,345');
    expect(html).toContain('あと💎100 で 1位');
    expect(html).toContain('参加配信者TOP');
    expect(html).toContain('こん太Channel');
    expect(html).toContain('💎23,456');
    expect(html).toContain('少し前に取得した値');
  });

  it('eventRanking の data: サムネは落とし https サムネだけ残す', () => {
    const html = buildMarketingDashboardHtml(minimal(), {
      eventRanking: eventRankingFixture({
        eventName: '悪い<script>alert(1)</script>',
        rows: [
          {
            rank: 1,
            score: 50,
            name: '安全サムネ',
            isAnonymous: false,
            thumbnailUrl: 'https://example.test/safe.jpg'
          },
          {
            rank: 2,
            score: 40,
            name: '<b>危険サムネ</b>',
            isAnonymous: false,
            thumbnailUrl: 'data:image/png;base64,evil'
          }
        ]
      })
    });
    expect(html).toContain('https://example.test/safe.jpg');
    expect(html).not.toContain('data:image/png;base64,evil');
    expect(html).toContain(faceOnErrorAttr('https://example.test/safe.jpg'));
    expect(html).toContain('悪い&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;b&gt;危険サムネ&lt;/b&gt;');
    expect(html).not.toContain('悪い<script>alert(1)</script>');
  });

  it('イベント順位の読めない顔は、その画像の URL のゆっくり顔になる', async () => {
    const src = 'https://example.test/safe.jpg';
    const html = buildMarketingDashboardHtml(minimal(), {
      eventRanking: eventRankingFixture({
        rows: [{ rank: 1, score: 50, name: '安全サムネ', isAnonymous: false, thumbnailUrl: src }]
      })
    });
    const window = new Window();
    const holder = window.document.createElement('div');
    holder.innerHTML = html;
    window.document.body.appendChild(holder);
    const img = holder.querySelector('img.mkt-event-rank__thumb');
    expect(img).toBeTruthy();
    expect(img.getAttribute('src')).toBe(src);
    failInlineImg(img);
    expect(img.getAttribute('src')).toBe(avatarFallbackFaceForUrl(src));
    await window.happyDOM.close();
  });

  it('maskShareLabels=true でも公開イベントランキングの配信者名は伏せない', () => {
    const html = buildMarketingDashboardHtml(minimal(), {
      maskShareLabels: true,
      eventRanking: eventRankingFixture()
    });
    expect(html).toContain('共有向けに表示名を伏せた出力');
    expect(html).toContain('イベント順位は公開ランキング由来');
    expect(html).toContain('公開配信者Link');
    expect(html).toContain('こん太Channel');
    expect(html).toContain('https://example.test/konta.jpg');
  });

  it('KPI セクションが含まれる', () => {
    const r = minimal();
    const html = buildMarketingDashboardHtml(r);
    expect(html).toContain('KPI サマリ');
    expect(html).toContain(String(r.totalComments));
  });

  it('KPI の長さは HTML レポートと同じ名前「記録できた区間の長さ」(最初と最後の記録コメントの間・数は変えない)', () => {
    const r = minimal();
    const html = buildMarketingDashboardHtml(r);
    const kpi = html.slice(html.indexOf('KPI サマリ'));
    expect(kpi).toContain('記録できた区間の長さ');
    expect(kpi).toContain(`${r.durationMinutes} 分`);
    expect(kpi).not.toMatch(/>配信時間</);
  });

  it('タイムラインの SVG が含まれる', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(html).toContain('コメントタイムライン');
    expect(html).toContain('<svg');
    expect(html).toContain('<polyline');
  });

  it('セグメント円グラフが含まれる', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(html).toContain('ユーザーセグメント');
    expect(html).toContain('ヘビー');
  });

  it('トップコメンターが含まれる', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(html).toContain('トップコメンター');
    expect(html).toContain('Alice');
  });

  it('v0.1.1854: giftUsers を渡しても定型文の「ギフトの流れ」章（mkt-gift-flow）は出さない', () => {
    const html = buildMarketingDashboardHtml(minimal(), {
      giftUsers: [
        {
          userId: '88210441',
          nickname: 'ギフター',
          throwCount: 3,
          capturedAt: Date.now() - 60_000
        }
      ]
    });
    expect(html).not.toContain('id="mkt-gift-flow"');
    expect(html).not.toContain('href="#mkt-gift-flow"');
  });

  it('giftEvents と保存履歴を渡すとギフト深掘りセクションが含まれる', () => {
    const base = Date.now() - 900_000;
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      { id: 'g1', liveId: 'lv123', commentNo: '1', text: 'わこつ', userId: 'u1', nickname: '静かな支援者', capturedAt: base, vpos: 0, is184: false, selfPosted: false },
      { id: 'g2', liveId: 'lv123', commentNo: '2', text: 'ナイス', userId: 'u2', nickname: '見る人', capturedAt: base + 60_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'g3', liveId: 'lv123', commentNo: '3', text: 'ありがとう 8888', userId: 'u3', nickname: '見る人2', capturedAt: base + 230_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'g4', liveId: 'lv123', commentNo: '4', text: 'ありがとう 最高', userId: 'u4', nickname: '見る人3', capturedAt: base + 240_000, vpos: 0, is184: false, selfPosted: false }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'), {
      commentsForAnalytics: comments,
      giftEvents: [
        {
          userId: 'u1',
          nickname: '静かな支援者',
          itemId: 'gift1',
          itemName: '花束',
          point: 1200,
          message: '',
          contributionRank: 1,
          capturedAt: base + 180_000
        }
      ],
      giftHistoryThrows: [
        {
          userId: 'u1',
          nickname: '静かな支援者',
          throwCount: 2,
          totalPoints: 1200,
          capturedAt: base + 180_000
        }
      ],
      officialEventDomBundle: /** @type {any} */ ({
        programStats: { giftPoints: 2400 },
        contributionRanking: [
          { rank: 1, name: '静かな支援者', contribution: 1200, isAnonymous: false }
        ]
      })
    });

    expect(html).toContain('id="mkt-gift-deep"');
    expect(html).toContain('ギフト深掘り');
    expect(html).toContain('たくさんギフトが飛ぶ人の傾向');
    expect(html).toContain('ギフトが飛んだタイミング');
    expect(html).toContain('静かな支援者');
    expect(html).toContain('ランキング上位の応援者');
    expect(html).toContain('開始から約3分');
    expect(html).toContain('data-label="送り主"');
    expect(html).toContain('@media(max-width:560px)');
  });

  it('ギフト sub-app 履歴を渡すと投げ履歴セクション（誰が・何を・いくら）が含まれる', () => {
    const html = buildMarketingDashboardHtml(minimal(), {
      giftSubAppHistory: {
        history: [
          {
            itemName: '提灯',
            senderName: '名無し',
            points: 10,
            time: '2:45:10',
            thumbnailUrl: 'https://example.com/item.png'
          },
          {
            itemName: '提灯',
            senderName: '応援さん',
            points: 30,
            time: '2:30:33'
          }
        ],
        totalCounts: [{ itemName: '提灯', count: 5, thumbnailUrl: 'https://example.com/item.png' }]
      }
    });
    expect(html).toContain('id="mkt-gift-ledger"');
    expect(html).toContain('ギフト投げ履歴');
    expect(html).toContain('誰が・何を・いくら');
    expect(html).toContain('名無し');
    expect(html).toContain('提灯');
    expect(html).toContain('2:45:10');
    expect(html).toContain('×5');
    expect(html).toContain('data-label="アイテム"');
    expect(html).toContain('送り主別（誰が・何を・合計いくら）');
    expect(html).toContain('送り主別 pt（グラフ）');
    expect(html).toContain('アイテム別 pt（グラフ）');
    expect(html).toContain('mkt-gift-chart-table');
    expect(html).toContain('応援さん');
    expect(html).toContain('送り主 2 名');
    expect(html).toContain('data-label="サムネ"');
    expect(html).toContain('data-label="アカウント"');
    expect(html).toContain('data-label="ID"');
    expect(html).toContain('mkt-gift-ledger-item__thumb');
    expect(html).toContain('example.com/item.png');
    expect(html).toContain('分からなかった項目は「—」です');
  });

  it('koken API 形式の giftSubAppHistory で投げ履歴の出典が「公式履歴（一括）」になる', () => {
    const html = buildMarketingDashboardHtml(minimal(), {
      giftSubAppHistory: {
        source: 'koken-api',
        history: [
          {
            itemName: 'わこちゅ',
            senderName: 'spspspspsp',
            points: 300,
            time: '1:51:41',
            userId: '1532216'
          }
        ],
        totalCounts: [{ itemName: 'わこちゅ', count: 1 }]
      }
    });
    expect(html).toContain('公式履歴（一括）');
    expect(html).not.toMatch(/koken|sub-app|NDGR/);
    expect(html).toContain('わこちゅ');
    expect(html).toContain('spspspspsp');
    expect(html).toContain('1532216');
    expect(html).toContain('data-label="アカウント"');
  });

  it('コメント・ギフト・広告から応援者ちくらんβセクションを出す', () => {
    const base = Date.now() - 600_000;
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      { id: 'sc1', liveId: 'lv123', commentNo: '1', text: 'わこつ', userId: '88210441', nickname: '応援リーダー', capturedAt: base, vpos: 0, is184: false, selfPosted: false },
      { id: 'sc2', liveId: 'lv123', commentNo: '2', text: '8888', userId: '88210441', nickname: '応援リーダー', capturedAt: base + 120_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'sc3', liveId: 'lv123', commentNo: '3', text: '広告しました', userId: '900001', nickname: '広告の人', capturedAt: base + 180_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'sc4', liveId: 'lv123', commentNo: '4', text: '配信者コメント', userId: '55555', nickname: '配信者本人', capturedAt: base + 240_000, vpos: 0, is184: false, selfPosted: true },
      { id: 'sc5', liveId: 'lv123', commentNo: '5', text: '匿名応援', userId: '', nickname: '匿名', capturedAt: base + 300_000, vpos: 0, is184: true, selfPosted: false }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'), {
      commentsForAnalytics: comments,
      broadcasterUserId: '55555',
      giftEvents: [
        {
          userId: '88210441',
          nickname: '応援リーダー',
          itemId: 'gift-a',
          itemName: '花束',
          point: 500,
          capturedAt: base + 260_000
        }
      ],
      giftHistoryThrows: [
        {
          userId: '88210441',
          nickname: '応援リーダー',
          throwCount: 2,
          totalPoints: 800,
          capturedAt: base + 260_000
        }
      ],
      officialEventDomBundle: /** @type {any} */ ({
        adContributionRanking: [
          { userId: '900001', name: '広告の人', contribution: 1200 }
        ]
      })
    });
    const section = html.match(/<section class="mkt-section mkt-section--supporter-chikuran"[\s\S]*?<\/section>/)?.[0] || '';
    expect(section).toContain('id="mkt-supporter-chikuran"');
    expect(section).toContain('応援者ちくらん β');
    expect(section).toContain('公式順位ではありません');
    expect(section).toContain('応援リーダー');
    expect(section).toContain('href="https://www.nicovideo.jp/user/88210441"');
    expect(section).toContain('data-label="応援者"');
    expect(section).toContain('data-label="ローカル勢い"');
    expect(section).toContain('ギフト貢献度');
    expect(section).toContain('広告');
    expect(section).not.toContain('配信者本人');
    expect(html).toContain('応援者ちくらんβ');
    expect(html).toContain('.mkt-supporter-table');
  });

  it('共有伏せ字では応援者ちくらんβの実名リンクとサムネを出さない', () => {
    const base = Date.now() - 600_000;
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      { id: 'sm1', liveId: 'lv123', commentNo: '1', text: 'わこつ', userId: '88210441', nickname: '応援リーダー', avatarUrl: 'https://example.test/avatar.jpg', capturedAt: base, vpos: 0, is184: false, selfPosted: false },
      { id: 'sm2', liveId: 'lv123', commentNo: '2', text: '8888', userId: '88210441', nickname: '応援リーダー', avatarUrl: 'https://example.test/avatar.jpg', capturedAt: base + 120_000, vpos: 0, is184: false, selfPosted: false }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'), {
      commentsForAnalytics: comments,
      maskShareLabels: true,
      giftEvents: [
        {
          userId: '88210441',
          nickname: '応援リーダー',
          itemId: 'gift-a',
          itemName: '花束',
          point: 500,
          capturedAt: base + 260_000
        }
      ]
    });
    const section = html.match(/<section class="mkt-section mkt-section--supporter-chikuran"[\s\S]*?<\/section>/)?.[0] || '';
    expect(section).toContain('id="mkt-supporter-chikuran"');
    expect(section).not.toContain('href="https://www.nicovideo.jp/user/88210441"');
    expect(section).not.toContain('応援リーダー');
    expect(section).not.toContain('https://example.test/avatar.jpg');
  });

  it('総合サマリの「広告pt」はポップアップ・状態ページと同じ番組の広告pt(一覧の「貢」合計は別に添える)', async () => {
    const { resolveOfficialPoints } = await import('./resolveOfficialPoints.js');
    const base = Date.now() - 1_200_000;
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      { id: 'a1', liveId: 'lv777', commentNo: '1', text: 'わこつ', userId: '88210441', nickname: 'a', capturedAt: base, vpos: 0, is184: false, selfPosted: false }
    ];
    const adRows = [
      { userId: '30000001', name: 'X', contribution: 600 },
      { userId: '30000002', name: 'Y', contribution: 500 },
      { userId: '', name: '名無し', contribution: 300 }
    ];
    const section = (/** @type {Record<string, unknown>} */ extra) =>
      buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv777'), {
        commentsForAnalytics: comments,
        officialPointsSnapshot: { officialAdPointsNdgr: 1150 },
        ...extra
      }).match(/<section class="mkt-section mkt-section--data-summary"[\s\S]*?<\/section>/)?.[0] || '';
    // watch の広告pt があるとき: ポップアップの「広告pt」(resolveOfficialPoints)と同じ 1,200。貢の合計 1,400 ではない
    const programStats = { adPoints: 1200 };
    const popupAdPts = resolveOfficialPoints({ domValue: programStats.adPoints, ndgrValue: 1150 });
    const withDom = section({ officialEventDomBundle: /** @type {any} */ ({ programStats, adContributionRanking: adRows }) });
    expect(withDom).toMatch(new RegExp(`広告pt</span>\\s*<strong class="mkt-data-card__value">${popupAdPts.toLocaleString('ja-JP')}pt</strong>\\s*<span class="mkt-data-card__hint">一覧の「貢」合計 1,400（3件）</span>`));
    expect(withDom).not.toContain('1,400pt');
    expect(withDom).toContain('広告 1,200pt / 一覧の「貢」合計 1,400（3件）');
    expect(withDom).toContain('、広告 1,200pt');
    // watch の値が無いときは NDGR の値(ポップアップ・状態ページと同じ順)
    const ndgrOnly = section({ officialEventDomBundle: /** @type {any} */ ({ adContributionRanking: adRows }) });
    expect(ndgrOnly).toMatch(/広告pt<\/span>\s*<strong class="mkt-data-card__value">1,150pt/);
    // どちらも無ければ未取得(貢の合計で埋めない)
    const none = section({ officialPointsSnapshot: null, officialEventDomBundle: /** @type {any} */ ({ adContributionRanking: adRows }) });
    expect(none).toMatch(/広告pt<\/span>\s*<strong class="mkt-data-card__value">未取得/);
  });

  it('総合サマリに最大同接と平均を出す(YouTube は来場が無く同接だけ・v0.1.1892)', () => {
    const base = Date.now() - 1_200_000;
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      { id: 'c1', liveId: 'lv909222920668', commentNo: '1', text: 'こんにちは', userId: '1', nickname: 'a', capturedAt: base, vpos: 0, is184: false, selfPosted: false }
    ];
    const r = aggregateMarketingReport(comments, 'lv909222920668');
    const section = (/** @type {string} */ h) => h.match(/<section class="mkt-section mkt-section--data-summary"[\s\S]*?<\/section>/)?.[0] || '';
    const withSamples = section(buildMarketingDashboardHtml(r, {
      commentsForAnalytics: comments,
      sessionSummaryRows: [
        { liveId: 'lv909222920668', capturedAt: base, officialViewerCount: 18000 },
        { liveId: 'lv909222920668', capturedAt: base + 60_000, officialViewerCount: 19800 },
        { liveId: 'lv909222920668', capturedAt: base + 120_000, officialViewerCount: 19200 }
      ]
    }));
    expect(withSamples).toContain('最大同接');
    expect(withSamples).toContain('19,800人');
    expect(withSamples).toContain('平均 19,000人 · 公式 · 3点');
    const none = section(buildMarketingDashboardHtml(r, { commentsForAnalytics: comments }));
    expect(none).toContain('最大同接');
    expect(none).toMatch(/最大同接<\/span>\s*<strong class="mkt-data-card__value">未取得/);
  });

  it('多種類の入力データからマーケ総合サマリを出す', () => {
    const base = Date.now() - 1_200_000;
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      { id: 'md1', liveId: 'lv123', commentNo: '1', text: 'わこつ 最高', userId: '88210441', nickname: '応援リーダー', capturedAt: base, vpos: 0, is184: false, selfPosted: false },
      { id: 'md2', liveId: 'lv123', commentNo: '2', text: '8888', userId: '88210441', nickname: '応援リーダー', capturedAt: base + 60_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'md3', liveId: 'lv123', commentNo: '3', text: '広告しました', userId: '900001', nickname: '広告の人', capturedAt: base + 120_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'md4', liveId: 'lv123', commentNo: '4', text: 'ギフトだ', userId: '900002', nickname: 'ギフトの人', capturedAt: base + 180_000, vpos: 0, is184: false, selfPosted: false }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'), {
      commentsForAnalytics: comments,
      sessionSummaryRows: [
        { liveId: 'lv123', capturedAt: base, viewerCountFromDom: 400, officialCommentCount: 10 },
        { liveId: 'lv123', capturedAt: base + 300_000, viewerCountFromDom: 1200, officialCommentCount: 80 }
      ],
      pastBroadcasts: [
        { liveId: 'lv122', comments: comments.slice(0, 2) }
      ],
      giftUsers: [
        { userId: '88210441', nickname: '応援リーダー', throwCount: 2, capturedAt: base + 240_000 }
      ],
      giftEvents: [
        { userId: '88210441', nickname: '応援リーダー', itemId: 'gift-a', itemName: '花束', point: 500, capturedAt: base + 240_000 },
        { userId: '900002', nickname: 'ギフトの人', itemId: 'gift-b', itemName: 'クラッカー', point: 300, capturedAt: base + 360_000 }
      ],
      giftHistoryThrows: [
        { userId: '88210441', nickname: '応援リーダー', throwCount: 2, totalPoints: 500, capturedAt: base + 240_000 }
      ],
      officialEventDomBundle: /** @type {any} */ ({
        programStats: { watchCount: 1500, commentCount: 90, giftPoints: 900 },
        giftHistory: [
          { advertiserName: '応援リーダー', giftName: '花束', point: 500, time: '00:04' }
        ],
        contributionRanking: [
          { userId: '88210441', name: '応援リーダー', contribution: 500 }
        ],
        adContributionRanking: [
          { userId: '900001', name: '広告の人', contribution: 1200 }
        ]
      }),
      eventRanking: eventRankingFixture()
    });
    const section = html.match(/<section class="mkt-section mkt-section--data-summary"[\s\S]*?<\/section>/)?.[0] || '';
    expect(section).toContain('id="mkt-data-summary"');
    expect(section).toContain('マーケ総合サマリ');
    expect(section).toContain('10/10');
    expect(section).toContain('来場・公式コメント');
    expect(section).toContain('ギフト送信者・イベント');
    expect(section).toContain('ニコニ広告');
    expect(section).toContain('応援者ちくらんβ');
    expect(section).toContain('イベント順位');
    expect(section).toContain('花束');
    expect(section).toContain('クラッカー');
    expect(section).toContain('data-label="領域"');
    expect(section).toContain('data-label="データ"');
    expect(html).toContain('マーケ総合サマリ');
    expect(html).toContain('.mkt-data-matrix');
    // v0.1.1854: ファネル・層別診断・分析スキルボード・ハーネス設計(定型の読み物)は撤去した
    for (const gone of ['mkt-marketing-funnel', 'mkt-segment-action', 'mkt-analysis-skills', 'mkt-harness-scaling']) {
      expect(html).not.toContain(`id="${gone}"`);
      expect(html).not.toContain(`href="#${gone}"`);
    }
  });

  it('目次直下に来場とコメント参加の先頭ブロックを出す', () => {
    const base = Date.now() - 900_000;
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      { id: 'a1', liveId: 'lv123', commentNo: '1', text: 'わこつ', userId: 'u1', nickname: 'A', capturedAt: base, vpos: 0, is184: false, selfPosted: false },
      { id: 'a2', liveId: 'lv123', commentNo: '2', text: '8888', userId: 'u2', nickname: 'B', capturedAt: base + 60_000, vpos: 0, is184: false, selfPosted: false }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'), {
      commentsForAnalytics: comments,
      sessionSummaryRows: [
        { liveId: 'lv123', capturedAt: base, viewerCountFromDom: 500, officialCommentCount: 2 }
      ],
      officialEventDomBundle: /** @type {any} */ ({
        programStats: { watchCount: 1000, commentCount: 10 }
      })
    });
    expect(html).toContain('id="mkt-participation-lead"');
    expect(html).toContain('来場と応援参加');
    expect(html).toContain('来場 1,000 人');
    expect(html).toContain('アイテムを投げた人');
    expect(html).toContain('広告をした人');
    expect(html.indexOf('id="mkt-participation-lead"')).toBeLessThan(html.indexOf('id="mkt-timeline"') > 0 ? html.indexOf('id="mkt-timeline"') : Infinity);
  });

  it('buildAudienceParticipationLeadSectionHtml は HTML レポート向けに詳細リンクを省略できる', () => {
    const base = Date.now() - 900_000;
    const comments = [
      { id: 'a1', liveId: 'lv123', commentNo: '1', text: 'hi', userId: 'u1', nickname: 'A', capturedAt: base, vpos: 0, is184: false, selfPosted: false }
    ];
    const report = aggregateMarketingReport(comments, 'lv123');
    const html = buildAudienceParticipationLeadSectionHtml(
      analyzeAudienceEngagementGap(
        {
          liveId: 'lv123',
          comments,
          visitorCount: 500,
          officialCommentCount: 1
        },
        { liveId: 'lv123' }
      ),
      report,
      { sectionId: 'sec-participation-lead', showDetailLink: false, extraSectionClass: 'card' }
    );
    expect(html).toContain('id="sec-participation-lead"');
    expect(html).toContain('card mkt-section');
    expect(html).not.toContain('mkt-audience-gap');
  });

  it('来場未取得でも先頭ブロックにコメント人数と案内を出す', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(html).toContain('id="mkt-participation-lead"');
    expect(html).toContain('来場者数');
    expect(html).toContain('未取得');
    expect(html).toContain('コメントした人');
    expect(html).toContain('アイテムを投げた人');
    expect(html).toContain('広告をした人');
  });

  it('公式来場者数があると来場→コメント変換率セクションを出す', () => {
    const base = Date.now() - 900_000;
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      { id: 'a1', liveId: 'lv123', commentNo: '1', text: 'わこつ', userId: 'u1', nickname: 'A', capturedAt: base, vpos: 0, is184: false, selfPosted: false },
      { id: 'a2', liveId: 'lv123', commentNo: '2', text: '8888', userId: 'u2', nickname: 'B', capturedAt: base + 60_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'a3', liveId: 'lv123', commentNo: '3', text: 'ナイス', userId: 'u3', nickname: 'C', capturedAt: base + 120_000, vpos: 0, is184: false, selfPosted: false }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'), {
      commentsForAnalytics: comments,
      sessionSummaryRows: [
        { liveId: 'lv123', capturedAt: base, viewerCountFromDom: 300, officialCommentCount: 3 },
        { liveId: 'lv123', capturedAt: base + 300_000, viewerCountFromDom: 900, officialCommentCount: 20 }
      ],
      officialEventDomBundle: /** @type {any} */ ({
        programStats: { watchCount: 1200, commentCount: 24 }
      })
    });

    expect(html).toContain('id="mkt-audience-gap"');
    expect(html).toContain('来場→コメント変換率');
    expect(html).toContain('静かな観客');
    expect(html).toContain('100人あたりコメント');
    expect(html).toContain('来場が増えたのに静かだった時間');
    expect(html).toContain('data-label="来場増"');
  });

  it('トップコメンターの数値 ID は niconico ユーザーページへのリンクで包まれる（手元用）', () => {
    // minimal() の user u1..u10 は数値でないため、リンク化されない。
    // 数値 ID を持つレポートを作って挙動を確認する。
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      {
        id: 'x1',
        liveId: 'lv123',
        commentNo: '1',
        text: 'hello',
        userId: '88210441',
        nickname: 'のら',
        avatarUrl: '',
        capturedAt: Date.now(),
        vpos: 0,
        is184: false,
        selfPosted: false
      }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'));
    expect(html).toContain('href="https://www.nicovideo.jp/user/88210441"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    // 表示名は「のら」。内部ではない公式の数字 ID はリンク先に残す。
    expect(html).toContain('>のら</a>');
  });

  it('複数の匿名 (a:xxxx) ユーザーを TOP に載せると、shortId 付きラベルで識別できる', () => {
    // 旧実装は `nickname || userId` だけだったため、nickname='匿名' が複数人並ぶと
    // ランキング上で見分けが付かなかった。displayUserLabel を通して
    // 「匿名（<shortId>）」形になり、ユーザごとに区別できる。
    // shortUserKeyDisplay は 18 文字までは丸ごと出す（a:XXX…YYY に切るのは 19 文字以上）。
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      {
        id: 'a1',
        liveId: 'lv123',
        commentNo: '1',
        text: 'hi',
        userId: 'a:AbCdEfGhIjKlMnOp',
        nickname: '匿名',
        avatarUrl: '',
        capturedAt: Date.now(),
        vpos: 0,
        is184: true,
        selfPosted: false
      },
      {
        id: 'a2',
        liveId: 'lv123',
        commentNo: '2',
        text: 'hi',
        userId: 'a:ZyWvUtSrQpOnMlKj',
        nickname: '匿名',
        avatarUrl: '',
        capturedAt: Date.now(),
        vpos: 0,
        is184: true,
        selfPosted: false
      }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'));
    // 表示名に内部 ID (a:...) は出さない。検索用の data-search と顔で見分ける。
    expect(html).toContain('匿名');
    expect(html).not.toContain('匿名（a:');
    // 埋め込み JSON の userId は残し、表示名には出さない。
    expect(html).toContain('a:AbCdEfGhIjKlMnOp');
    expect(html).toContain('a:ZyWvUtSrQpOnMlKj');
    expect(html).not.toContain('href="https://www.nicovideo.jp/user/a:');
  });

  it('maskShareLabels のときはトップコメンター名をリンクにしない（共有配慮）', () => {
    // 伏せ字名をリンクで包むと、リンク先（/user/<uid>）から本人を特定できて台無しになる。
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      {
        id: 'x1',
        liveId: 'lv123',
        commentNo: '1',
        text: 'hello',
        userId: '88210441',
        nickname: 'のら',
        avatarUrl: '',
        capturedAt: Date.now(),
        vpos: 0,
        is184: false,
        selfPosted: false
      }
    ];
    const html = buildMarketingDashboardHtml(
      aggregateMarketingReport(comments, 'lv123'),
      { maskShareLabels: true }
    );
    expect(html).not.toContain('href="https://www.nicovideo.jp/user/88210441"');
  });

  it('時間帯ヒートマップが含まれる', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(html).toContain('時間帯ヒートマップ');
    expect(html).toContain('mkt-hour');
  });

  it('XSS: liveId にタグが入ってもエスケープされる', () => {
    const r = minimal();
    r.liveId = '<script>alert(1)</script>';
    const html = buildMarketingDashboardHtml(r);
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;');
  });

  it('v0.1.1856: 埋め込み画像(data:)は遅延読み込みをやめ、ネットの画像は遅延読み込みのまま', () => {
    const out = eagerInlineImages('<img src="data:image/svg+xml,x" loading="lazy" alt=""><img src="https://a/b.jpg" loading="lazy">');
    expect(out).toBe('<img src="data:image/svg+xml,x" alt=""><img src="https://a/b.jpg" loading="lazy">');
  });

  it('v0.1.1854: キャラの案内・機能一覧・作戦会議などの定型文は出さない(数字だけを出す)', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(html).not.toContain('りんく・こん太・たぬ姉から');
    expect(html).not.toContain('mkt-section--advice"');
    expect(html).not.toContain('このページでできること');
    expect(html).not.toContain('mkt-section--features');
    expect(html).not.toContain('作戦会議');
    expect(html).not.toContain('声かけ例');
    expect(html).not.toContain('リスナーが喜ぶお返し');
    expect(html).not.toContain('お願いの出しどころ');
    expect(html).not.toContain('次回に活かすなら');
    // データの章は残る
    expect(html).toContain('トップコメンター');
    expect(html).toContain('KPI サマリ');
  });

  it('maskShareLabels でトップコメンター名が伏せ字になり example.com のサムネURLが出ない', () => {
    const html = buildMarketingDashboardHtml(minimal(), { maskShareLabels: true });
    expect(html).toContain('共有向けに表示名を伏せた出力');
    expect(html).not.toContain('Alice');
    expect(html).toContain('A•••');
    expect(html).not.toContain('example.com');
  });

  it('本文・属性・累積・vpos のセクションが含まれる', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(html).toContain('コメント本文・属性の傾向');
    expect(html).toContain('累積コメント数と5分窓');
    expect(html).toContain('再生位置（vpos）の三分割');
    expect(html).toContain('自分投稿（selfPosted）');
    expect(html).toContain('184（ID のある行のみ）');
  });

  it('commentsForAnalytics があると配信内容の流れを時間帯別に出す', () => {
    const base = Date.now() - 1_000_000;
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      { id: 'n1', liveId: 'lv123', commentNo: '1', text: 'わこつ 初見です', userId: 'u1', nickname: '', capturedAt: base, vpos: 0, is184: false, selfPosted: false },
      { id: 'n2', liveId: 'lv123', commentNo: '2', text: '今日も楽しい', userId: 'u2', nickname: '', capturedAt: base + 60_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'n3', liveId: 'lv123', commentNo: '3', text: 'ゲーム展開がすごい', userId: 'u3', nickname: '', capturedAt: base + 360_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'n4', liveId: 'lv123', commentNo: '4', text: 'ナイス ナイス', userId: 'u4', nickname: '', capturedAt: base + 420_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'n5', liveId: 'lv123', commentNo: '5', text: '8888 おめでとう', userId: 'u5', nickname: '', capturedAt: base + 780_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'n6', liveId: 'lv123', commentNo: '6', text: 'ありがとう 最高', userId: 'u6', nickname: '', capturedAt: base + 840_000, vpos: 0, is184: false, selfPosted: false }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'), {
      commentsForAnalytics: comments
    });
    expect(html).toContain('id="mkt-narrative"');
    expect(html).toContain('配信内容の流れ');
    expect(html).toContain('冒頭');
    expect(html).toContain('中盤');
    expect(html).toContain('終盤');
    expect(html).toContain('初見');
    expect(html).toContain('8888 おめでとう');
  });

  it('maskShareLabels の配信内容の流れでは代表コメント本文を省略する', () => {
    const base = Date.now() - 1_000_000;
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      { id: 'm1', liveId: 'lv123', commentNo: '1', text: '秘密の代表コメント 初見', userId: 'u1', nickname: '', capturedAt: base, vpos: 0, is184: false, selfPosted: false },
      { id: 'm2', liveId: 'lv123', commentNo: '2', text: '最高', userId: 'u2', nickname: '', capturedAt: base + 60_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'm3', liveId: 'lv123', commentNo: '3', text: 'ナイス', userId: 'u3', nickname: '', capturedAt: base + 120_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'm4', liveId: 'lv123', commentNo: '4', text: '8888', userId: 'u4', nickname: '', capturedAt: base + 180_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'm5', liveId: 'lv123', commentNo: '5', text: 'ありがとう', userId: 'u5', nickname: '', capturedAt: base + 240_000, vpos: 0, is184: false, selfPosted: false },
      { id: 'm6', liveId: 'lv123', commentNo: '6', text: 'おつ', userId: 'u6', nickname: '', capturedAt: base + 300_000, vpos: 0, is184: false, selfPosted: false }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'), {
      commentsForAnalytics: comments,
      maskShareLabels: true
    });
    expect(html).toContain('共有向け出力では話題語と代表コメント本文を省略');
    const section = html.match(/<section id="mkt-narrative"[\s\S]*?<\/section>/)?.[0] || '';
    expect(section).not.toContain('秘密の代表コメント');
  });

  it('末尾に nl-marketing-export-v1 の JSON が埋め込まれパースできる', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(html).toContain('id="nl-marketing-export-v1"');
    const m = html.match(/id="nl-marketing-export-v1">([\s\S]*?)<\/script>/);
    expect(m, 'script 内 JSON').toBeTruthy();
    const p = JSON.parse(/** @type {string} */ (m?.[1]));
    expect(p.schemaVersion).toBe(1);
    expect(p.report.totalComments).toBeGreaterThan(0);
    expect(p.report.quarterEngagement).toBeDefined();
  });

  it('maskShareLabels 時は埋め込み JSON のトップユーザー名が伏せ字になる', () => {
    const html = buildMarketingDashboardHtml(minimal(), { maskShareLabels: true });
    const m = html.match(/id="nl-marketing-export-v1">([\s\S]*?)<\/script>/);
    expect(m).toBeTruthy();
    const p = JSON.parse(/** @type {string} */ (m?.[1]));
    const nick = String(p.report.topUsers[0]?.nickname || '');
    expect(nick).not.toContain('Alice');
    expect(nick.length).toBeGreaterThan(0);
  });

  /*
   * 0.1.12 (F1/F3) — 「最低サムネ」と「サムネ付きユーザー一覧」の追加。
   * - sectionTopUsers: avatarUrl 無しの数値 ID にニコ既定 CDN URL を当てる、
   *   匿名 a:... には identiconResolver を呼ぶ。
   * - sectionUsersWithThumbnails: 解決できたユーザーをグリッド表示。共有伏せ字は出さない。
   */
  it('数値 ID に avatarUrl 無しなら、ニコ既定 user icon CDN URL を最低サムネとして当てる', () => {
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      {
        id: 'x1',
        liveId: 'lv123',
        commentNo: '1',
        text: 'hello',
        userId: '4046119',
        nickname: '配信者応援ちゃんねる',
        avatarUrl: '',
        capturedAt: Date.now(),
        vpos: 0,
        is184: false,
        selfPosted: false
      }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'));
    expect(html).toContain(
      'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/404/4046119.jpg'
    );
    // ランキング表とサムネ付き一覧の両方に出る
    expect(html).toContain('class="mkt-rank-av"');
    expect(html).toContain('mkt-section--thumb-grid');
    expect(html).toContain('class="mkt-thumb-grid__avatar"');
    expect(html).toMatch(/onerror="this\.onerror=null;this\.src='data:image\//);
    expect(html).not.toContain('usericon/defaults/blank.jpg');
  });

  it('匿名 a: には identiconResolver の戻りを最低サムネとして当てる', () => {
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      {
        id: 'a1',
        liveId: 'lv123',
        commentNo: '1',
        text: 'hi',
        userId: 'a:qkmBBq0GJKpVURQb',
        nickname: '匿名',
        avatarUrl: '',
        capturedAt: Date.now(),
        vpos: 0,
        is184: true,
        selfPosted: false
      }
    ];
    const html = buildMarketingDashboardHtml(
      aggregateMarketingReport(comments, 'lv123'),
      {
        anonymousIdenticonResolver: (uid) =>
          `data:image/svg+xml;utf8,<svg data-uid="${uid}"/>`
      }
    );
    expect(html).toContain('data-uid=&quot;a:qkmBBq0GJKpVURQb&quot;');
    expect(html).toContain('mkt-section--thumb-grid');
  });

  it('avatarUrl が http/https ならそれを優先（identiconResolver より優先）', () => {
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      {
        id: 'a1',
        liveId: 'lv123',
        commentNo: '1',
        text: 'hi',
        userId: 'a:abcdefghij',
        nickname: '匿名',
        avatarUrl: 'https://example.test/real-avatar.jpg',
        capturedAt: Date.now(),
        vpos: 0,
        is184: true,
        selfPosted: false
      }
    ];
    const html = buildMarketingDashboardHtml(
      aggregateMarketingReport(comments, 'lv123'),
      {
        anonymousIdenticonResolver: () => 'data:image/svg+xml,<svg/>'
      }
    );
    expect(html).toContain('https://example.test/real-avatar.jpg');
    expect(html).not.toContain('data:image/svg+xml,<svg/>');
  });

  // 2026-07-31(ユーザー要望): マーケ分析HTMLには検索が1つも無く(input要素0個)、アイコンが
  //   並ぶだけで「あの人」を探せなかった。HTMLレポート側(htmlReportDocument.js:1610)と同じ
  //   data-search 方式の絞り込みを、サムネ付きユーザー一覧に付ける。
  describe('サムネ付きユーザー一覧の検索', () => {
    /** @returns {string} */
    const buildWithUsers = () => {
      /** @type {import('./commentRecord.js').StoredComment[]} */
      const comments = [
        {
          id: 'a1', liveId: 'lv1', commentNo: '1', text: 'やっほー', userId: '78759947',
          nickname: '多忙なあやりん', avatarUrl: 'https://example.test/a.jpg',
          capturedAt: Date.now(), vpos: 0, is184: false, selfPosted: false
        },
        {
          id: 'b1', liveId: 'lv1', commentNo: '2', text: 'こん', userId: '45574905',
          nickname: 'たっつん', avatarUrl: 'https://example.test/b.jpg',
          capturedAt: Date.now(), vpos: 0, is184: false, selfPosted: false
        }
      ];
      return buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv1'), {
        anonymousIdenticonResolver: () => 'data:image/svg+xml,<svg/>'
      });
    };

    it('検索窓(input)が出力される', () => {
      const html = buildWithUsers();
      expect(html).toContain('id="mktThumbGridSearch"');
      expect(html).toContain('type="search"');
      expect(html).toContain('id="mktThumbGridSearchResult"');
    });

    it('各セルに data-search(名前+ID・小文字化)が乗る', () => {
      const html = buildWithUsers();
      // 名前でもIDでも引けること。実際の絞り込みはこの属性の部分一致で行う。
      expect(html).toMatch(/data-search="[^"]*多忙なあやりん[^"]*"/);
      expect(html).toMatch(/data-search="[^"]*78759947[^"]*"/);
      expect(html).toMatch(/data-search="[^"]*たっつん[^"]*"/);
    });

    it('絞り込みスクリプトが data-search を読んで表示を切り替える', () => {
      const html = buildWithUsers();
      expect(html).toContain("getElementById('mktThumbGridSearch')");
      expect(html).toContain("getAttribute('data-search')");
      expect(html).toContain("addEventListener('input'");
    });

    it('0件のとき「60名上限」を明記する(居ないと誤解させない)', () => {
      const html = buildWithUsers();
      // この一覧はコメ件数上位60名までなので、該当なし=不在とは限らない。
      expect(html).toContain('該当なし');
      expect(html).toContain('最大 60 名');
    });
  });

  it('maskShareLabels=true のときは「サムネ付きユーザー一覧」セクションを出さない', () => {
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      {
        id: 'x1',
        liveId: 'lv123',
        commentNo: '1',
        text: 'hello',
        userId: '4046119',
        nickname: 'のら',
        avatarUrl: '',
        capturedAt: Date.now(),
        vpos: 0,
        is184: false,
        selfPosted: false
      }
    ];
    const html = buildMarketingDashboardHtml(
      aggregateMarketingReport(comments, 'lv123'),
      { maskShareLabels: true }
    );
    // CSS の class 名は <style> ブロックに常時含まれるので、section 要素そのものが
    // レンダリングされていないかをチェックする（aria-label 文言は section 内にしか出ない）。
    expect(html).not.toContain('aria-label="サムネ付きユーザー一覧"');
    expect(html).not.toContain('<h2>サムネ付きユーザー一覧</h2>');
    expect(html).not.toContain('class="mkt-thumb-grid__cell"');
  });

  it('maskShareLabels=true は sectionTopUsers でも avatar 画像を出さない（識別補助しない）', () => {
    /** @type {import('./commentRecord.js').StoredComment[]} */
    const comments = [
      {
        id: 'x1',
        liveId: 'lv123',
        commentNo: '1',
        text: 'hello',
        userId: '4046119',
        nickname: 'のら',
        avatarUrl: 'https://example.test/real-avatar.jpg',
        capturedAt: Date.now(),
        vpos: 0,
        is184: false,
        selfPosted: false
      }
    ];
    const html = buildMarketingDashboardHtml(
      aggregateMarketingReport(comments, 'lv123'),
      { maskShareLabels: true }
    );
    expect(html).toContain('mkt-rank-av--empty');
    expect(html).not.toContain('https://example.test/real-avatar.jpg');
    expect(html).not.toContain('https://secure-dcdn.cdn.nimg.jp/nicoaccount/');
  });

  it('興味タグ来場システムコメがあると専用セクションを出す', () => {
    const base = Date.now() - 600_000;
    const comments = [
      {
        id: 'ia1',
        liveId: 'lv123',
        commentNo: '100',
        text: '「料理」が好きな1人が来場しました',
        userId: null,
        capturedAt: base
      },
      {
        id: 'ia2',
        liveId: 'lv123',
        commentNo: '101',
        text: '「雑談」が好きな2人が来場しました',
        userId: null,
        capturedAt: base + 60_000
      },
      {
        id: 'u1',
        liveId: 'lv123',
        commentNo: '102',
        text: '通常コメント',
        userId: 'u1',
        capturedAt: base + 120_000
      }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'));
    expect(html).toContain('id="mkt-interest-arrival"');
    expect(html).toContain('興味タグ別来場（公式システムコメント）');
    expect(html).toContain('個人は特定できません');
    expect(html).toContain('放送者のサポーター');
    expect(html).toContain('時刻が違えばそれぞれ数えます');
    expect(html).toContain('公式と画面の二重だけ除く');
    expect(html).toContain('公式の通知どうしは1秒違ってもそれぞれ数えます');
    expect(html).toContain('好きなタグ');
    expect(html).toContain('同じ5分のコメント');
    expect(html).toContain('来た人が書いたかは記録にありません');
    expect(html).toContain('料理');
    expect(html).toContain('雑談');
    expect(html).toContain('来場人数（合算）');
  });

  describe('v0.1.611 Phase 3-A: 応援者パワー診断セクション', () => {
    it('数値ID コメンターがいるなら応援者パワー診断セクションが出る', () => {
      const base = Date.parse('2024-01-01T00:00:00Z');
      /** @type {import('./commentRecord.js').StoredComment[]} */
      const comments = [];
      // 数値 ID コメンター 6 名(smallSample mode で動く・5 名以上)
      for (let uid = 1; uid <= 6; uid += 1) {
        for (let i = 0; i < uid * 2; i += 1) {
          comments.push({
            id: `c-${uid}-${i}`,
            liveId: 'lv123',
            commentNo: String(uid * 100 + i),
            text: `コメ${uid}`,
            userId: String(uid),
            capturedAt: base + (uid * 1000 + i) * 1000
          });
        }
      }
      const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'));
      expect(html).toContain('id="mkt-supporter-power"');
      expect(html).toContain('応援者パワー診断');
      expect(html).toContain('mkt-spd-badge');
      expect(html).toContain('mkt-spd-tier-table');
      expect(html).toContain('mkt-spd-top-table');
      // 説明: 重み付けの示唆
      expect(html).toContain('応援量45%');
    });

    it('TOC に応援者パワー診断のリンクが含まれる', () => {
      const base = Date.parse('2024-01-01T00:00:00Z');
      /** @type {import('./commentRecord.js').StoredComment[]} */
      const comments = [];
      for (let uid = 1; uid <= 5; uid += 1) {
        comments.push({
          id: `c-${uid}`,
          liveId: 'lv123',
          commentNo: String(uid),
          text: 'x',
          userId: String(uid),
          capturedAt: base + uid * 1000
        });
      }
      const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'));
      expect(html).toContain('応援者パワー診断（S/A/B/C/D/E）');
    });

    describe('v0.1.612: サムネ + nicovideo.jp/user リンク', () => {
      /** @returns {import('./marketingAggregate.js').MarketingReport} */
      function makeReport() {
        const base = Date.parse('2024-01-01T00:00:00Z');
        /** @type {import('./commentRecord.js').StoredComment[]} */
        const comments = [];
        for (let uid = 1; uid <= 6; uid += 1) {
          for (let i = 0; i < uid * 2; i += 1) {
            comments.push({
              id: `c-${uid}-${i}`,
              liveId: 'lv123',
              commentNo: String(uid * 100 + i),
              text: 'x',
              userId: String(uid),
              avatarUrl: uid === 1 ? 'https://example.com/av.jpg' : '',
              capturedAt: base + (uid * 1000 + i) * 1000
            });
          }
        }
        return aggregateMarketingReport(comments, 'lv123');
      }

      it('応援者パワー診断の表に <a class="mkt-spd-user-link"> が含まれる(数値uid 名前リンク)', () => {
        const html = buildMarketingDashboardHtml(makeReport());
        expect(html).toContain('mkt-spd-user-link');
        // nicovideo.jp/user リンクが少なくとも 1 つ応援者パワー診断セクションに含まれる
        const spdSection = html.split('id="mkt-supporter-power"')[1] || '';
        expect(spdSection).toContain('https://www.nicovideo.jp/user/');
      });

      it('応援者パワー診断の表にサムネ class が含まれる', () => {
        const html = buildMarketingDashboardHtml(makeReport());
        expect(html).toContain('mkt-spd-thumb');
      });

      it('avatarUrl がある人は <img> でサムネが出る', () => {
        const html = buildMarketingDashboardHtml(makeReport());
        // 応援者パワー診断セクション内に <img class="mkt-spd-thumb" がある
        const spdSection = html.split('id="mkt-supporter-power"')[1] || '';
        expect(spdSection).toContain('mkt-spd-thumb');
      });

      it('表ヘッダに「サムネ」列が含まれる', () => {
        const html = buildMarketingDashboardHtml(makeReport());
        const spdSection = html.split('id="mkt-supporter-power"')[1] || '';
        expect(spdSection).toMatch(/<th>サムネ<\/th>/);
      });
    });
  });
});

describe('段B: 横断応援者ランキング(buildMarketingDashboardHtml統合)', () => {
  it('pastBroadcastsがあれば横断応援者ランキングセクションが描画される', () => {
    const base = Date.now() - 600_000;
    const comments = [
      { id: 'c1', liveId: 'lv123', commentNo: '1', text: 'hi', userId: '100', nickname: 'A', capturedAt: base, vpos: 0, is184: false, selfPosted: false }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'), {
      commentsForAnalytics: comments,
      pastBroadcasts: [
        { liveId: 'lv121', comments: [{ userId: '100', nickname: 'A' }, { userId: '200', nickname: 'B' }] },
        { liveId: 'lv122', comments: [{ userId: '100', nickname: 'A' }] }
      ]
    });
    const section = html.match(/<section class="mkt-section mkt-section--cross-supporter-ranking"[\s\S]*?<\/section>/)?.[0] || '';
    expect(section).toContain('id="mkt-cross-supporter-ranking"');
    expect(section).toContain('横断応援者ランキング');
    expect(section).toContain('>A<');
    // userId 100 は lv121+lv122 の2配信に出現
    expect(section).toContain('data-label="横断配信数" class="mkt-num">2<');
  });

  it('pastBroadcasts未指定なら横断応援者ランキングセクションは描画されない(空で非表示)', () => {
    const html = buildMarketingDashboardHtml(minimal());
    expect(html).not.toContain('id="mkt-cross-supporter-ranking"');
    expect(html).not.toContain('横断応援者ランキング');
  });

  it('TOCには実際に描画されたときだけ「横断応援者ランキングβ」項目が載る', () => {
    const base = Date.now() - 600_000;
    const comments = [
      { id: 'c1', liveId: 'lv123', commentNo: '1', text: 'hi', userId: '100', nickname: 'A', capturedAt: base, vpos: 0, is184: false, selfPosted: false }
    ];
    const withPast = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'), {
      commentsForAnalytics: comments,
      pastBroadcasts: [{ liveId: 'lv121', comments: [{ userId: '100', nickname: 'A' }] }]
    });
    expect(withPast).toContain('横断応援者ランキングβ');
    const withoutPast = buildMarketingDashboardHtml(minimal());
    expect(withoutPast).not.toContain('横断応援者ランキングβ');
  });

  it('匿名(184)の userId は番組ごとの ID なので横断ランキングに入れず、内部 ID も漏らさない', () => {
    const base = Date.now() - 600_000;
    const comments = [
      { id: 'c1', liveId: 'lv123', commentNo: '1', text: 'hi', userId: '100', nickname: 'A', capturedAt: base, vpos: 0, is184: false, selfPosted: false }
    ];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv123'), {
      commentsForAnalytics: comments,
      pastBroadcasts: [
        { liveId: 'lv121', comments: [{ userId: 'a:anonhash', nickname: '' }, { userId: '100', nickname: 'A' }] }
      ]
    });
    const section = html.match(/<section class="mkt-section mkt-section--cross-supporter-ranking"[\s\S]*?<\/section>/)?.[0] || '';
    expect(section).toContain('>A<');
    expect(section).not.toContain('>匿名<');
    expect(section).not.toContain('anonhash');
  });
});

describe('手が空いたときに章を描いておく(v0.1.1857)', () => {
  it('script は .mkt-section を1章ずつ visible にし、requestIdleCallback が無くても動く', () => {
    expect(MARKETING_RENDER_IDLE_SCRIPT_HTML).toContain(".mkt-section");
    expect(MARKETING_RENDER_IDLE_SCRIPT_HTML).toContain("contentVisibility='visible'");
    expect(MARKETING_RENDER_IDLE_SCRIPT_HTML).toContain('requestIdleCallback||');
  });
  it('script を実行すると全章が visible になる', () => {
    const secs = [{ style: {} }, { style: {} }];
    const fakeDoc = { readyState: 'complete', querySelectorAll: () => secs };
    /** @type {Function[]} */
    const pending = [];
    const fakeWin = { requestIdleCallback: (cb) => pending.push(cb) };
    const code = MARKETING_RENDER_IDLE_SCRIPT_HTML.replace(/^<script>/, '').replace(/<\/script>$/, '');
    new Function('document', 'window', code)(fakeDoc, fakeWin);
    while (pending.length) pending.shift()({ timeRemaining: () => 10 });
    expect(secs.every((el) => el.style.contentVisibility === 'visible')).toBe(true);
  });
});

describe('buildSupportCompareRows (v0.1.2207)', () => {
  it('今回と過去 4 配信まで、同じ式で応援の件数と推定を並べる。形の無い配信は「—」', async () => {
    const { buildSupportCompareRows } = await import('./marketingChartsHtml.js');
    const sub = { ytKind: 'membership', ytPlatform: 'twitch', subTier: '1000' };
    const text = { ytKind: 'text', ytPlatform: 'twitch' };
    const rows = buildSupportCompareRows('twitch', [sub, sub, text], [
      { liveId: 'a', comments: [text] },
      { liveId: 'b', comments: [{ text: 'ytKind の無い古い形' }] },
      { liveId: 'c', comments: [sub] },
      { liveId: 'd', comments: [sub] },
      { liveId: 'e', comments: [sub] },
    ]);
    expect(rows.map((r) => r.label)).toEqual(['今回', '前回', '2回前', '3回前', '4回前']);
    expect(rows[0].supportCount).toBe(2);
    expect(rows[0].estimateText).toMatch(/^約¥/);
    expect(rows[1]).toMatchObject({ supportCount: 0, estimateText: '—' });
    expect(rows[2]).toMatchObject({ supportCount: null, estimateText: '—' });
  });
});

describe('collectIdAttrValues(目次の章があるかを1回の走査で調べる)', () => {
  it('html.includes(`id="x"`) と同じ答えを返す', () => {
    const html = '<p id="a">x</p><i data-uid="12" id="mkt-b"></i><b id="">y</b> id="c-d" xid="e" id="unterminated';
    const ids = collectIdAttrValues(html);
    for (const x of ['a', 'mkt-b', '12', '', 'c-d', 'e', 'b', 'mkt', 'unterminated', 'zz']) {
      expect(ids.has(x)).toBe(html.includes(`id="${x}"`));
    }
  });
});

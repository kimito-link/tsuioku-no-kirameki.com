import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildMarketingDashboardHtml, buildMarketingDashboardHtmlAsync } from './marketingChartsHtml.js';
import { sectionAtmosphereBalanceHtml, sectionAtmosphereBalanceSteps } from './atmosphereBalanceRender.js';
import { aggregateMarketingReport } from './marketingAggregate.js';

// 遅い PC 向けに「章ごとに手を返す」版を足した。出来上がる HTML は同期版と1バイトも違ってはいけない。
const T0 = Date.UTC(2025, 11, 1, 1, 0, 0);

function comments(n = 400) {
  const words = ['わこつ', '888888', 'かわいい', 'すごい!', 'おつ', 'www', '楽しい', 'ありがとう', 'なんで?', 'つらい'];
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const u = i % 37;
    out.push({
      id: `c${i}`, liveId: 'lv123', commentNo: String(i + 1),
      text: `${words[i % words.length]} ${i % 7 === 0 ? 'ですね' : ''}`.trim(),
      userId: u % 5 === 0 ? `a:x${u}` : String(1000 + u), nickname: u % 5 === 0 ? '' : `応援${u}`,
      capturedAt: T0 + i * 20_000, vpos: i * 2000, selfPosted: i === 3,
    });
  }
  return out;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('buildMarketingDashboardHtmlAsync(章ごとに手を返す版)', () => {
  it('同期版と同じ HTML を返し、途中で何度も手を返す', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(T0 + 5 * 3_600_000));
    const cs = comments();
    const opts = {
      commentsForAnalytics: cs,
      pastBroadcasts: [{ liveId: 'lv100', comments: cs.slice(0, 120).map((c) => ({ ...c, liveId: 'lv100' })) }],
      giftEvents: [{ userId: '1001', nickname: '応援1', itemName: 'ハート', point: 100, capturedAt: T0 + 60_000 }],
      giftUsers: [{ userId: '1001', nickname: '応援1', throwCount: 1, capturedAt: T0 + 60_000 }],
      broadcasterUserId: '1002',
    };
    const sync = buildMarketingDashboardHtml(aggregateMarketingReport(cs, 'lv123'), opts);
    let yields = 0;
    const asyncHtml = await buildMarketingDashboardHtmlAsync(aggregateMarketingReport(cs, 'lv123'), opts, async () => {
      yields += 1;
    });
    expect(asyncHtml).toBe(sync);
    expect(yields).toBeGreaterThan(20);
  });

  it('YouTube 向けでも同期版と同じ', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(T0 + 5 * 3_600_000));
    const cs = comments(200).map((c, i) => ({ ...c, ytChannelId: `UC${String(i % 37).padStart(22, 'a')}` }));
    const opts = { commentsForAnalytics: cs, platform: 'youtube' };
    const sync = buildMarketingDashboardHtml(aggregateMarketingReport(cs, 'lv900000000001'), opts);
    const asyncHtml = await buildMarketingDashboardHtmlAsync(aggregateMarketingReport(cs, 'lv900000000001'), opts, async () => {});
    expect(asyncHtml).toBe(sync);
  });
});

describe('sectionAtmosphereBalanceSteps', () => {
  it('止まれる版を最後まで回すと、今までの章と同じ', () => {
    const cs = comments(120);
    const it = sectionAtmosphereBalanceSteps(cs, { maskShare: false });
    let step = it.next();
    let n = 0;
    while (!step.done) {
      n += 1;
      step = it.next();
    }
    expect(step.value).toBe(sectionAtmosphereBalanceHtml(cs, { maskShare: false }));
    expect(n).toBeGreaterThan(0);
  });
});

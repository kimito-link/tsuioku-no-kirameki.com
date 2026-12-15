import { describe, it, expect } from 'vitest';
import {
  toYtAnalyticsComments,
  buildYtMarketingReportHtml,
  buildYtCommentLogReportHtml,
  buildYtReportFilename,
} from './ytReportHtml.js';

const UC = (n) => `UC${String(n).padStart(22, 'a')}`;
const t0 = Date.UTC(2026, 10, 3, 12, 0, 0);

function sampleItems() {
  const items = [];
  for (let i = 0; i < 120; i += 1) {
    items.push({
      id: `c${i}`,
      channelId: UC(i % 9),
      name: `user${i % 9}`,
      iconUrl: 'https://yt3.ggpht.com/a=s64',
      text: i % 4 === 0 ? '草www' : 'こんにちは',
      kind: 'text',
      amount: 0,
      currency: '',
      badges: [],
      recordedAt: t0 + i * 20_000,
    });
  }
  items.push({ id: 'sc1', channelId: UC(1), name: 'user1', iconUrl: '', text: 'がんばれ', kind: 'superchat', amount: 500, currency: 'JPY', badges: [], recordedAt: t0 + 10_000 });
  items.push({ id: 'sc2', channelId: UC(2), name: 'user2', iconUrl: '', text: 'yay', kind: 'superchat', amount: 5, currency: 'USD', badges: [], recordedAt: t0 + 20_000 });
  items.push({ id: 'm1', channelId: UC(3), name: 'user3', iconUrl: '', text: '', kind: 'membership', amount: 0, currency: '', badges: [], recordedAt: t0 + 30_000 });
  items.push({ id: 'x', channelId: UC(4), name: '<script>alert(1)</script>', iconUrl: 'javascript:alert(1)', text: '<img src=x onerror=alert(1)>', kind: 'text', amount: 0, currency: '', badges: [], recordedAt: t0 + 40_000 });
  return items;
}

describe('toYtAnalyticsComments', () => {
  it('recordedAt を capturedAt にして時刻順に並べ、時刻の無い行は捨てる', () => {
    const out = toYtAnalyticsComments([{ recordedAt: 3, text: 'b' }, { recordedAt: 1, text: 'a' }, { text: 'x' }, null]);
    expect(out.map((c) => c.text)).toEqual(['a', 'b']);
  });
});

describe('buildYtMarketingReportHtml', () => {
  it('通貨を足し合わせずに章を出す・外から来た文字はエスケープ', () => {
    const html = buildYtMarketingReportHtml({
      summary: { videoId: 'abcdefghijk', title: 'テスト配信', broadcasterName: '配信者', concurrentViewers: 1234 },
      items: sampleItems(),
      nowMs: t0 + 3_600_000,
    });
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('テスト配信');
    expect(html).toContain('JPY');
    expect(html).toContain('USD');
    expect(html).toContain('コメントの勢い');
    expect(html).toContain('1,234人');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x onerror');
    expect(html).not.toContain('src="javascript:');
  });
  it('記録が空でも落ちない', () => {
    const html = buildYtMarketingReportHtml({ summary: null, items: [] });
    expect(html).toContain('まだコメントがありません');
  });
});

describe('buildYtCommentLogReportHtml', () => {
  it('全件を表にして検索欄を付ける', () => {
    const items = sampleItems();
    const html = buildYtCommentLogReportHtml({ summary: { title: 'T' }, items, nowMs: t0 });
    expect((html.match(/<tr data-s=/g) || []).length).toBe(items.length);
    expect(html).toContain('id="q"');
    expect(html).not.toContain('<img src=x onerror');
  });
});

describe('buildYtReportFilename', () => {
  it('使えない文字を除いた名前', () => {
    const name = buildYtReportFilename('marketing', { title: 'a/b:c*?' }, Date.UTC(2026, 0, 2, 3, 4));
    expect(name).toMatch(/^yt-marketing-\d{8}-\d{4}-abc\.html$/);
  });
  it('40字目で絵文字が半分に切れても、名前に壊れた字(�)が残らない', () => {
    // 39字のあとに絵文字。UTF-16 で40字に切ると絵文字の前半(上位サロゲート)だけが残っていた
    const title = 'あ'.repeat(39) + '🎤歌枠';
    const name = buildYtReportFilename('html', { title }, Date.UTC(2026, 0, 2, 3, 4));
    // 相手のいない上位サロゲートが残っていない(Chrome は保存名で � に化けさせる)
    expect(name).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(name).toMatch(new RegExp(`^yt-comments-[0-9]{8}-[0-9]{4}-${'あ'.repeat(39)}\\.html$`));
  });
  it('40字に収まる絵文字はそのまま残す', () => {
    const title = 'あ'.repeat(38) + '🎤歌枠';
    const name = buildYtReportFilename('html', { title }, Date.UTC(2026, 0, 2, 3, 4));
    expect(name).toContain(`${'あ'.repeat(38)}🎤.html`);
  });
});

describe('メンバー歴(subEvent=resub)の行', () => {
  it('まとめの「メンバー加入」に入れず別に書き、コメント一覧の種類は「メンバー歴 N か月」', () => {
    const items = [
      ...sampleItems(),
      { id: 'ms1', channelId: UC(5), name: 'user5', iconUrl: '', text: '1年！', kind: 'membership', subEvent: 'resub', subMonths: 12, amount: 0, currency: '', badges: ['member'], recordedAt: t0 + 50_000 },
    ];
    const report = buildYtMarketingReportHtml({ summary: { title: 'T' }, items, nowMs: t0 + 3_600_000 });
    expect(report).toContain('メンバー加入 1件・ギフト 0件・メンバー歴 1件（加入には数えていません）');
    const log = buildYtCommentLogReportHtml({ summary: { title: 'T' }, items, nowMs: t0 });
    expect(log).toContain('メンバー歴 12 か月');
  });
});

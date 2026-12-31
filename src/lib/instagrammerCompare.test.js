import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { INSTAGRAMMER_COMPARE_LIMIT, instagrammerCompareData, instagrammerCompareHtml, instagrammerCompareRows } from './instagrammerCompare.js';
import { instagrammerDateText } from './instagrammerProfile.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { sectionVideoPageChapterHtml } from './platform/marketingVideoChapter.js';

const card = (videoId, ownerId, ownerName, facts, at, extra = {}) => ({
  videoId,
  at,
  card: { platform: 'instagram', ownerId, ownerName, facts, ...extra },
});

describe('インスタグラマーの比較表', () => {
  it('保存済みの別アカウントを並べ、無い値は未取得にする', () => {
    const rows = instagrammerCompareRows([
      card('igpost:PostAAA', 'alpha', 'アルファ', { likes: 10, commentTotal: 2 }, 10),
      card('igpost:PostBBB', 'beta', 'ベータ', { likes: 4 }, 20),
      { videoId: 'yt1', at: 30, card: { platform: 'youtube', ownerId: 'other', facts: { likes: 9 } } },
    ]);
    expect(rows.map((r) => r.username)).toEqual(['beta', 'alpha']);
    expect(rows[1]).toMatchObject({ likes: 10, comments: 2, followers: null, engagement: null, savedPosts: 1 });
    expect(rows[0].comments).toBeNull();
    const html = instagrammerCompareHtml(rows);
    expect(html).toContain('インスタグラマーの比較');
    expect(html).toContain('アルファ');
    expect(html).toContain('未取得');
    expect(html).not.toContain('配信者');
  });

  it('概数のフォロワー数には「約」を付け、反応率は出さない', () => {
    const html = instagrammerCompareHtml(instagrammerCompareRows([
      card('igpost:PostAAA', 'alpha', 'アルファ', { likes: 10, commentTotal: 2, followers: 12000 }, 10, { broadcasterCount: { count: 12000, rounded: true } }),
      card('igpost:PostBBB', 'beta', 'ベータ', { likes: 4, commentTotal: 1, followers: 500 }, 20),
    ]));
    expect(html).toContain('<td>約12,000<br>');
    expect(html).toContain('<td>500<br>');
    expect(html).toContain('<td>未取得</td></tr>');
  });

  it('同じアカウントの投稿は1行にまとめ、最後に保存した投稿の数を使う', () => {
    const rows = instagrammerCompareRows([
      card('igpost:PostOLD', 'alpha', 'アルファ', { likes: 1, commentTotal: 1 }, 1),
      card('igpost:PostNEW', 'alpha', 'アルファ', { likes: 8, commentTotal: 2 }, 5),
      card('igpost:PostBBB', 'beta', 'ベータ', { likes: 3, commentTotal: 1 }, 4),
    ]);
    const alpha = rows.find((r) => r.username === 'alpha');
    expect(alpha).toMatchObject({ likes: 8, comments: 2, savedPosts: 2 });
    expect(rows).toHaveLength(2);
  });

  it('保存済みが1人なら比較表を作らず、人数だけ書く', () => {
    const html = instagrammerCompareHtml(instagrammerCompareRows([
      card('igpost:PostAAA', 'alpha', 'アルファ', { likes: 10, commentTotal: 2 }, 10),
    ]));
    expect(html).toContain('2つ以上');
    expect(html).not.toContain('<table');
  });

  it('比較表は Instagram の動画レポートにだけ出て、ほかのサービスは変わらない', () => {
    const rows = instagrammerCompareRows([
      card('igpost:PostAAA', 'alpha', 'アルファ', { likes: 10, commentTotal: 2 }, 10),
      card('igpost:PostBBB', 'beta', 'ベータ', { likes: 4, commentTotal: 1 }, 20),
    ]);
    const base = { contentKind: 'video', facts: { likes: 3, commentTotal: 1 }, comments: [], title: '題' };
    const ig = sectionVideoPageChapterHtml({ ...base, platformId: 'instagram', instagrammerCompare: rows });
    expect(ig).toContain('インスタグラマーの比較');
    for (const platformId of ['youtube', 'niconico', 'tiktok', 'twitch', 'kick']) {
      const before = sectionVideoPageChapterHtml({ ...base, platformId });
      const after = sectionVideoPageChapterHtml({ ...base, platformId, instagrammerCompare: rows });
      expect(after).toBe(before);
    }
  });
});


describe('インスタグラマー比較の並び・重複・伏せ字', () => {
  const T = Date.UTC(2026, 11, 29, 3, 0, 0);
  const c = (code, ownerId, facts, at, extra = {}) => card('igpost:' + code, ownerId, extra.ownerName ?? ownerId, facts, T + at, extra);

  it('並び順に関係なく、最後に分かったフォロワー数で反応率を計算する', () => {
    const input = [
      c('NewPost01', 'alpha', { likes: 8, commentTotal: 2 }, 30),
      c('OldPost01', 'alpha', { likes: 1, commentTotal: 1, followers: 500 }, 10),
      c('MidPost01', 'alpha', { likes: 1, commentTotal: 1, followers: 1000 }, 20),
      c('BetaPost1', 'beta', { likes: 1, commentTotal: 1 }, 5),
    ];
    const a = instagrammerCompareRows(input, { nowMs: T + 100 });
    const b = instagrammerCompareRows([...input].reverse(), { nowMs: T + 100 });
    expect(a).toEqual(b);
    expect(a.find((r) => r.username === 'alpha')).toMatchObject({ followers: 1000, followersAt: T + 20, likes: 8, comments: 2, engagement: 0.01, savedPosts: 3 });
  });

  it('カードより新しい端末の控えがあれば、そのフォロワー数を使う', () => {
    const rows = instagrammerCompareRows([
      c('NewPost01', 'alpha', { likes: 8, commentTotal: 2, followers: 500 }, 10),
    ], { nowMs: T + 100, influenceCache: { 'ig:alpha': { count: 2000, at: T + 50 } } });
    expect(rows[0]).toMatchObject({ followers: 2000, followersAt: T + 50, followersSource: 'cache', engagement: 0.005 });
  });

  it('アカウント名でまとめ、アカウントのない投稿はアカウント数に数えない', () => {
    const data = instagrammerCompareData([
      c('Post00001', 'old_name', { likes: 1 }, 10),
      c('Post00002', 'new_name', { likes: 2 }, 20),
      c('Post00003', '', { likes: 3 }, 30),
      c('Post00004', '', { likes: 4 }, 40),
    ], { nowMs: T + 100 });
    expect(data.rows.map((r) => r.username).sort()).toEqual(['new_name', 'old_name']);
    expect(data.unknownAccountPosts).toBe(2);
    const html = instagrammerCompareHtml(data);
    expect(html).toContain('アカウント名でまとめているため');
    expect(html).toContain('アカウントを読めなかった保存投稿が 2 件');
    const one = instagrammerCompareData([
      c('Post00001', 'alpha', {}, 10),
      c('Post00003', '', {}, 30),
    ]);
    expect(instagrammerCompareHtml(one)).toContain('いま保存されているのは 1 アカウントです。');
  });

  it('同じ投稿は鍵の書き方が違っても1件にし、大文字小文字の違う投稿は区別する', () => {
    const data = instagrammerCompareData([
      card('igpost:AbCdE123', 'alpha', 'アルファ', { likes: 1 }, T + 1),
      { at: T + 3, card: { platform: 'instagram', pageKey: 'igpost:AbCdE123', ownerId: 'alpha', facts: { likes: 3 } } },
      card('AbCdE123', 'alpha', 'アルファ', { likes: 2 }, T + 2),
      card('https://www.instagram.com/reel/AbCdE123/', 'alpha', 'アルファ', { likes: 0 }, T),
      card('igpost:abcde123', 'alpha', 'アルファ', { likes: 4 }, T + 1),
    ]);
    expect(data.rows).toHaveLength(1);
    expect(data.rows[0]).toMatchObject({ savedPosts: 2, likes: 3, postUrl: 'https://www.instagram.com/p/AbCdE123/' });
  });

  it('投稿の日時と読めなかった記録の数を出し、長い説明は表の後ろに置く', () => {
    const posted = Date.UTC(2026, 11, 20, 3);
    const html = instagrammerCompareHtml(instagrammerCompareData([
      card('igpost:PostAAA', 'alpha', 'アルファ', { likes: 10, publishDate: new Date(posted).toISOString() }, 10),
      card('igpost:PostBBB', 'beta', 'ベータ', { likes: 4 }, 20),
      card('igpost:PostCCC', 'gamma', 'ガンマ', { likes: 5, publishedText: '2017/04/12' }, 30),
    ], { unreadable: 3 }));
    expect(html).toContain('投稿: 2017/04/12');
    expect(html).toContain(`投稿: ${instagrammerDateText(posted)}`);
    expect(html).toContain('投稿: 未取得');
    expect(html).toContain('読めなかった記録が 3 件');
    expect(html.indexOf('反応率は、いいねとコメントの合計')).toBeGreaterThan(html.indexOf('</table>'));
  });

  it('最後に保存した日時・投稿へのリンク・フォロワーの日時を出す', () => {
    const rows = instagrammerCompareRows([
      c('NewPost01', 'alpha', { likes: 8, commentTotal: 2 }, 30),
      c('OldPost01', 'alpha', { likes: 1, commentTotal: 1, followers: 500 }, 10),
      c('BetaPost1', 'beta', { likes: 1, commentTotal: 1 }, 5),
    ], { nowMs: T + 100 });
    const html = instagrammerCompareHtml(rows);
    expect(html).toContain('<th>最後に保存した日時</th>');
    expect(html).toContain(instagrammerDateText(T + 30));
    expect(html).toContain(instagrammerDateText(T + 10));
    expect(html).toContain('https://www.instagram.com/p/NewPost01/');
    expect(html).toContain('フォロワーは最後に分かった値で、いいね等と日付が違うことがあります');
  });

  it('読み込めなかったときは0件と言わず未取得にする', () => {
    const html = instagrammerCompareHtml(instagrammerCompareData(null));
    expect(html).toContain('インスタグラマーの比較');
    expect(html).toContain('未取得');
    expect(html).not.toMatch(/0 (人|アカウント)/);
    expect(html).not.toContain('<table');
    expect(instagrammerCompareHtml(instagrammerCompareData([]))).toContain('0 アカウント');
  });

  it('新しい順に50アカウントまで出し、残りは「ほか」と書く', () => {
    const input = Array.from({ length: 200 }, (_, i) => c('Post' + String(i).padStart(5, '0'), 'user_' + i, { likes: i }, i, {
      ownerIconUrl: 'https://scontent.cdninstagram.com/' + i + '.jpg',
    }));
    const html = instagrammerCompareHtml(instagrammerCompareData(input));
    expect((html.match(/<tr><td>/g) || []).length).toBe(INSTAGRAMMER_COMPARE_LIMIT);
    expect(html).toContain('ほか 150 アカウント');
    expect(html).toContain('@user_199');
    expect(html).not.toContain('@user_0<');
    expect((html.match(/loading="lazy"/g) || []).length).toBe(INSTAGRAMMER_COMPARE_LIMIT);
  });

  it('最新のカードで名前やアイコンが欠けても、最後に分かった名前とアイコンを残す', () => {
    const rows = instagrammerCompareRows([
      c('NewPost01', 'alpha', {}, 30, { ownerName: '', ownerIconUrl: '' }),
      c('OldPost01', 'alpha', {}, 10, { ownerName: '古い名前', ownerIconUrl: 'https://scontent.cdninstagram.com/old.jpg' }),
      c('MidPost01', 'alpha', {}, 20, { ownerName: '中ほどの名前', ownerIconUrl: '' }),
    ]);
    expect(rows[0]).toMatchObject({ name: '中ほどの名前', iconUrl: 'https://scontent.cdninstagram.com/old.jpg' });
  });

  it('共有用に伏せるレポートでは比較表も、名前・アカウント・アイコン・リンクを出さない', () => {
    const data = instagrammerCompareData([
      c('SecretP01', 'secret_alpha', { likes: 8, commentTotal: 2, followers: 1000 }, 30, { ownerName: '秘密アルファ', ownerIconUrl: 'https://scontent.cdninstagram.com/secret-a.jpg' }),
      c('SecretP02', 'secret_beta', { likes: 1, commentTotal: 1 }, 5, { ownerName: '秘密ベータ', ownerIconUrl: 'https://scontent.cdninstagram.com/secret-b.jpg' }),
    ], { nowMs: T + 100 });
    const comments = [{ id: 'c1', liveId: 'lv1', commentNo: '1', text: 'テスト', userId: 'u1', nickname: 'n1', capturedAt: T, platform: 'instagram' }];
    const report = aggregateMarketingReport(comments, 'lv1', { contentKind: 'video' });
    const build = (maskShareLabels) => {
      const html = buildMarketingDashboardHtml(report, {
        platform: 'instagram', commentsForAnalytics: comments, contentKind: 'video', maskShareLabels,
        videoReport: { platformId: 'instagram', contentKind: 'video', facts: {}, instagrammerCompare: data },
      });
      const i = html.indexOf('<h3>インスタグラマーの比較</h3>');
      expect(i).toBeGreaterThanOrEqual(0);
      return html.slice(i, html.indexOf('</section>', i));
    };
    expect(build(false)).toContain('secret_alpha');
    const masked = build(true);
    for (const secret of ['secret_alpha', 'secret_beta', '秘密アルファ', '秘密ベータ', 'secret-a.jpg', 'secret-b.jpg', 'SecretP01', 'SecretP02']) {
      expect(masked).not.toContain(secret);
    }
    expect(masked).toContain('インスタグラマー 1');
    expect(masked).toContain('1%');
  });
});

it('比較の書き出しは記録の箱だけを読み、最後に見た投稿のスロットを足さない', () => {
  const src = readFileSync(new URL('../extension/marketing-export-entry.js', import.meta.url), 'utf8');
  const start = src.indexOf("if (videoReportForMkt && videoReportForMkt.platformId === 'instagram') {");
  const block = src.slice(start, src.indexOf("setWaitStageText('分析中… (2/3)", start));
  expect(block).toContain('await listSavedVideoCards()');
  expect(block).toContain('instagrammerCompareData(null)');
  expect(block).not.toContain('KEY_VOD_VIDEO_WATCH_CARD');
  const rows = instagrammerCompareRows([
    card('igpost:PostAAA', 'alpha', 'アルファ', {}, 1),
    card('igpost:PostBBB', 'beta', 'ベータ', {}, 2),
  ]);
  expect(instagrammerCompareHtml(rows)).toContain('記録を止めていた間に見ただけの投稿は入れていません');
});

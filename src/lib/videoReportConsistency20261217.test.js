// 2026-12-17 りんく「レポートがあってない」: YouTube 動画 iOU8o6HKQuE のマーケHTML が横の欄と合わなかった。
//   - 上の段(運営者向けの要点)が「コメントした 2人」「いちばん多いのは 05:53ごろ」: 7日の幅で切った新しい側のコメントだけで数えていた
//   - 配信者プロフィールが @ハンドル(表示名 hyu rhtgy ではない)・登録者 14.1万人(公式 326 人)・題に「(21) 」「 - YouTube」
import { describe, expect, it } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { alignVideoReportWithCard, cleanVideoPageTitle } from './videoWatch/videoCardMarketingSource.js';
import { computePseudoLvForVideoId } from './youtube/ytPseudoLv.js';

const DAY = 86_400_000;
const NEWEST = Date.parse('2026-08-18T05:53:27+09:00');
const LV = computePseudoLvForVideoId('iOU8o6HKQuE');

/** りんくさんの書き出しと同じ形: 19 件・16 人。新しい側の 7 日には 2 件(2 人)だけ。 */
function videoComments() {
  const people = ['尾形弥生-m5v', '尾形弥生-m5v', '尾形弥生-m5v', '尾形弥生-m5v', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11', 'a12', 'a13', 'nekko', 'hashimoto'];
  const daysAgo = [1460, 1400, 1200, 900, 5000, 4800, 4500, 4200, 3900, 3600, 3000, 2500, 2000, 1700, 1000, 700, 300];
  return people.map((name, i) => ({
    id: 'c' + i,
    liveId: LV,
    commentNo: String(i + 1),
    text: 'コメント ' + i,
    userId: 'UC' + name,
    nickname: name,
    capturedAt: i < 17 ? NEWEST - daysAgo[i] * DAY : NEWEST,
    ytPlatform: 'youtube',
    ytKind: 'text',
  }));
}

const cardWrap = {
  videoId: 'iOU8o6HKQuE',
  card: {
    kind: 'video',
    videoId: 'iOU8o6HKQuE',
    title: "T.M.Revolution Twinkle Million Rendezvous 「Live '06 UNDER:COVER」 HD",
    head: {
      title: "T.M.Revolution Twinkle Million Rendezvous 「Live '06 UNDER:COVER」 HD",
      channelName: 'hyu rhtgy',
      channelUrl: 'https://www.youtube.com/@adosetakanori',
      channelIconUrl: 'https://yt3.ggpht.com/owner=s176',
      subscribersText: 'チャンネル登録者数 326人',
      description: '',
    },
    facts: { followers: 326, likes: 402, commentTotal: 19 },
    viewCount: 71506,
    videoRows: [],
  },
};

/** 横の欄が保存した watch のスナップショット(実機の控えと同じ中身) */
const watchSnapshot = {
  platform: 'youtube',
  liveId: LV,
  title: "(21) T.M.Revolution Twinkle Million Rendezvous 「Live '06 UNDER:COVER」 HD - YouTube",
  broadcastTitle: "T.M.Revolution Twinkle Million Rendezvous 「Live '06 UNDER:COVER」 HD",
  broadcasterName: '@adosetakanori',
  broadcasterPageUrl: 'https://www.youtube.com/@adosetakanori',
  broadcasterUserId: '8451929766',
  followerSamples: [{ at: 1, count: 141000, rounded: true, raw: '14.1万' }],
  platformFacts: { platform: 'youtube', contentKind: 'video', videoId: 'iOU8o6HKQuE', viewCount: 71506, commentCount: 19, likeCount: 402, followerCount: 326 },
};

describe('動画のマーケHTML を横の欄と同じ数・同じ名前にする', () => {
  it('題から通知の数とサイト名を外す', () => {
    expect(cleanVideoPageTitle('(21) T.M.Revolution Twinkle - YouTube')).toBe('T.M.Revolution Twinkle');
    expect(cleanVideoPageTitle('列車版raft - Twitch')).toBe('列車版raft');
    expect(cleanVideoPageTitle('(3) なにか - ニコニコ動画')).toBe('なにか');
    expect(cleanVideoPageTitle('A - B の話')).toBe('A - B の話');
  });

  it('YouTube 動画: 配信者は表示名、登録者は動画のカードの公式の数、題は飾りなし', () => {
    const aligned = alignVideoReportWithCard(watchSnapshot, cardWrap);
    expect(aligned.isVideo).toBe(true);
    expect(aligned.snapshot.broadcasterName).toBe('hyu rhtgy');
    expect(aligned.snapshot.broadcasterPageUrl).toBe('https://www.youtube.com/@adosetakanori');
    expect(aligned.snapshot.title).toBe("T.M.Revolution Twinkle Million Rendezvous 「Live '06 UNDER:COVER」 HD");
    expect(aligned.followerCount).toBe(326);
    expect(aligned.snapshot.videoHead.channelName).toBe('hyu rhtgy');
  });

  it('カードが無くても、スナップショットの公式の登録者数と飾りのない題にする', () => {
    const aligned = alignVideoReportWithCard(watchSnapshot, null);
    expect(aligned.isVideo).toBe(true);
    expect(aligned.followerCount).toBe(326);
    expect(aligned.snapshot.title).not.toMatch(/\(21\)|YouTube$/);
  });

  it('ライブのスナップショットは変えない', () => {
    const live = { platform: 'youtube', title: '(2) ライブ - YouTube', broadcasterName: 'なにか', platformFacts: { contentKind: 'live' } };
    const aligned = alignVideoReportWithCard(live, cardWrap);
    expect(aligned.isVideo).toBe(false);
    expect(aligned.snapshot).toBe(live);
  });

  it('上の段の「コメントした人」は、7日の幅で切らずに全件(19件・16人)で数える', () => {
    const comments = videoComments();
    const report = aggregateMarketingReport(comments, LV, { contentKind: 'video' });
    expect(report.totalComments).toBe(19);
    expect(report.uniqueUsers).toBe(16);
    const aligned = alignVideoReportWithCard(watchSnapshot, cardWrap);
    const html = buildMarketingDashboardHtml(report, {
      platform: 'youtube',
      commentsForAnalytics: comments,
      pageCount: 71506,
      pageFacts: { ...aligned.snapshot.platformFacts, contentKind: 'video' },
      contentKind: 'video',
      broadcastTitle: aligned.snapshot.broadcastTitle,
      videoReport: { platformId: 'youtube', contentKind: 'video', facts: aligned.snapshot.platformFacts, title: aligned.snapshot.title, head: aligned.snapshot.videoHead, related: null },
      followerSamples: [{ at: 0, count: 326, rounded: false }],
    });
    const at = html.indexOf('id="mkt-op-lead"');
    const lead = html.slice(at, at + 1500);
    expect(lead).toContain('コメントした 16人');
    expect(lead).not.toContain('コメントした 2人');
    expect(lead).not.toMatch(/05:53ごろ/);
    expect(html).not.toContain('14.1万');
    expect(html).toContain('hyu rhtgy');
    expect(html).not.toContain('(21) ');
  });

  it('ライブ(幅が7日以内)は今までと同じ出力', () => {
    const t0 = Date.parse('2026-12-01T20:00:00+09:00');
    const comments = [0, 1, 2, 3, 4].map((i) => ({ id: 'l' + i, liveId: 'lv123456', commentNo: String(i + 1), text: 'やあ ' + i, userId: String(100 + (i % 3)), nickname: 'p' + (i % 3), capturedAt: t0 + i * 600_000 }));
    const report = aggregateMarketingReport(comments, 'lv123456', {});
    const html = buildMarketingDashboardHtml(report, { commentsForAnalytics: comments });
    expect(html).toContain('コメントした 3人');
  });
});

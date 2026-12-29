import { describe, it, expect } from 'vitest';
import { buildYtVideoWatchCardModel, ytVideoWatchCardInnerHtml, YT_VIDEO_WATCH_CARD_TITLE } from './ytVideoWatchCard.js';
import {
  estimateYoutubeSupportSpendJpy,
  estimateStreamerTakeHomeJpy,
  formatEstimatedViewerSpendDisplay,
  formatStreamerTakeHomeDisplay,
} from '../estimatedViewerSpend.js';

const A = 'UCabcdefghijklmnopqrstuv';

describe('buildYtVideoWatchCardModel', () => {
  it('再生・記録・交差の文言を、数字があるときと無いときで取り違えない', () => {
    const empty = buildYtVideoWatchCardModel({ videoId: 'abcdefghijk' });
    expect(empty.viewCountText).toBe('—');
    // v0.1.2263: 動画ページで「まだ記録していません」と否定から入らない(記録が無ければ何も出さない)
    expect(empty.recordedSummary).toBe('');
    expect(empty.matchSummary).not.toMatch(/まだ記録|記録していません|記録があると/);

    const full = buildYtVideoWatchCardModel({
      videoId: 'abcdefghijk',
      viewCount: 12345,
      recorded: { streamCount: 2, itemCount: 30 },
      videoAuthors: [
        { channelId: A, name: '花子', amount: 500, currency: 'JPY', handle: '' },
        { channelId: 'UCdddddddddddddddddddddd', name: '動画だけ', amount: null, currency: '', handle: '' },
      ],
      livePeople: { [A]: { n: '花子', c: 4, t: 1 } },
    });
    expect(full.viewCountText).toBe('12,345 回');
    expect(full.recordedSummary).toContain('2 本');
    expect(full.recordedSummary).toContain('30 件');
    expect(full.matchedCount).toBe(1);
    expect(full.matchedNames).toEqual(['花子']);
    expect(full.superThanksCount).toBe(1);
    expect(full.matchSummary).toContain('2 人のうち、1 人');
  });
});

describe('ytVideoWatchCardInnerHtml', () => {
  it('公式のチャンネル登録者数を共通ヘッダーに表示する', () => {
    const html = ytVideoWatchCardInnerHtml(buildYtVideoWatchCardModel({
      videoId: 'abcdefghijk',
      head: {
        channelName: 'Channel',
        channelUrl: 'https://www.youtube.com/@channel',
        subscribersText: 'チャンネル登録者数 13.9万人',
      },
    }));
    expect(html).toContain('class="nl-caster-banner__count">チャンネル登録者 13.9万人</span>');
  });

  it('見出しと再生と名前を出し、HTML は逃がす。禁止ワードは使わない', () => {
    const html = ytVideoWatchCardInnerHtml(
      buildYtVideoWatchCardModel({
        videoId: 'abcdefghijk',
        viewCount: 10,
        recorded: { streamCount: 1, itemCount: 2 },
        videoAuthors: [{ channelId: A, name: '<script>', amount: null, currency: '', handle: '' }],
        livePeople: { [A]: { n: '<script>', c: 1, t: 1 } },
      }),
    );
    expect(html).toContain(YT_VIDEO_WATCH_CARD_TITLE);
    expect(html).toContain('10 回');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toMatch(/有料|LINE|紹介/);
  });
  it('モデルが無ければ空', () => {
    expect(ytVideoWatchCardInnerHtml(null)).toBe('');
  });
});

describe('スーパーサンクスの推定', () => {
  it('金額があるとき、視聴者の購入額と配信者の受取（70%）を出す', () => {
    const amounts = { JPY: 500 };
    const html = ytVideoWatchCardInnerHtml(
      buildYtVideoWatchCardModel({
        videoId: 'abcdefghijk',
        viewCount: 10,
        recorded: { streamCount: 1, itemCount: 1 },
        videoAuthors: [{ channelId: A, name: '花子', amount: 500, currency: 'JPY', handle: '' }],
        livePeople: { [A]: { n: '花子', c: 1, t: 1 } },
        spend: formatEstimatedViewerSpendDisplay(estimateYoutubeSupportSpendJpy(amounts)),
        takeHome: formatStreamerTakeHomeDisplay('youtube', estimateStreamerTakeHomeJpy('youtube', { amounts })),
      }),
    );
    expect(html).toContain('約¥500');
    expect(html).toContain('約¥350');
    expect(html).not.toMatch(/推定（配信者の受取） —</);
  });
});

describe('視聴者の行動を最初に出す', () => {
  it('カードの先頭はコメントした人の列で、なじみと初めてはモデルに残る（要約板は常時出さない）', () => {
    const model = buildYtVideoWatchCardModel({
      videoId: 'abcdefghijk',
      viewCount: 10,
      recorded: { streamCount: 2, itemCount: 8 },
      videoAuthors: [
        { channelId: A, name: '花子', amount: null, currency: '', handle: '' },
        { channelId: 'UCdddddddddddddddddddddd', name: '新しい人', amount: null, currency: '', handle: '' },
      ],
      livePeople: { [A]: { n: '花子', c: 4, t: 1, f: 1, lv: 2, seenLive: true } },
    });
    const html = ytVideoWatchCardInnerHtml(model);
    expect(html).not.toContain('視聴者の行動');
    expect(html.indexOf('data-live-lane-host')).toBeLessThan(html.indexOf('nlsb-video-watch-card__title'));
    expect(model.behavior.rows.some((r) => r.name === '花子' && r.relationLabel === 'なじみ')).toBe(true);
    expect(model.behavior.rows.some((r) => r.name === '新しい人' && r.relationLabel === '初めて')).toBe(true);
  });
});

describe('コメント件数・投稿者数・読み込み状態とチャンネルサムネの整合', () => {
  it('同一人物の複数投稿は1人として数え、同名の別人は識別子で分け、ID不明は別に注記する', () => {
    const B = 'UCbbbbbbbbbbbbbbbbbbbbbb';
    const model = buildYtVideoWatchCardModel({
      videoId: 'abcdefghijk',
      viewCount: 500,
      videoAuthors: [
        { channelId: A, name: '同名さん', commentCount: 2 },
        { channelId: B, name: '同名さん', commentCount: 1 },
        { channelId: '', id: '', handle: '', name: 'ID不明', commentCount: 1 },
      ],
      videoComments: [
        { commentId: 'c1', channelId: A, name: '同名さん', text: '1件目' },
        { commentId: 'c2', channelId: A, name: '同名さん', text: '2件目' },
        { commentId: 'c3', channelId: B, name: '同名さん', text: '別人の1件目' },
        { commentId: 'c4', channelId: '', name: 'ID不明', text: 'ID無し' },
      ],
    });
    expect(model.videoAuthorCount).toBe(2);
    expect(model.readComments).toBe(4);
    expect(model.matchSummary).toContain('投稿者は 2 人です');
    expect(model.matchSummary).toContain('読み込み済み 4 件');
    expect(model.matchSummary).toContain('同じ人の複数投稿は1人として集計');
    expect(model.matchSummary).toContain('投稿者ID不明 1 件');
  });

  it('done:true でも未読返信や公開件数との差があるときは「続きはもうありません」と矛盾させない', () => {
    const withUnread = buildYtVideoWatchCardModel({
      videoId: 'abcdefghijk',
      viewCount: 500,
      videoAuthors: [{ channelId: A, name: '花子', commentCount: 1 }],
      videoComments: [{ commentId: 'c1', channelId: A, name: '花子', text: '親', replyCount: 13, loadedReplies: 0 }],
      facts: { commentTotal: 337 },
      commentFeed: { loaded: 313, total: 337, done: true },
    });
    const htmlUnread = ytVideoWatchCardInnerHtml(withUnread);
    expect(htmlUnread).not.toContain('続きはもうありません');
    expect(htmlUnread).toContain('返信があと 13 件残っています');

    const withGap = buildYtVideoWatchCardModel({
      videoId: 'abcdefghijk',
      viewCount: 500,
      videoAuthors: [{ channelId: A, name: '花子', commentCount: 1 }],
      facts: { commentTotal: 337 },
      commentFeed: { loaded: 313, total: 337, done: true },
    });
    const htmlGap = ytVideoWatchCardInnerHtml(withGap);
    expect(htmlGap).not.toContain('続きはもうありません');
    expect(htmlGap).toContain('一覧の最後まで読み込み済み');
  });

  it('この動画のデータにチャンネルアイコンのサムネイルを表示し、非 https URL は除外する', () => {
    const ok = buildYtVideoWatchCardModel({
      videoId: 'abcdefghijk',
      viewCount: 100437,
      head: {
        pageTitle: 'Reol - COCOON MV',
        channelName: 'Reol Official',
        channelIconUrl: 'https://yt3.ggpht.com/reol-avatar=s88-c-k-c0x00ffffff-no-rj',
        subscribersText: 'チャンネル登録者数 178万人',
      },
      channelId: A,
    });
    const html = ytVideoWatchCardInnerHtml(ok);
    expect(html).toContain('nl-caster-banner__icon');
    expect(html).toContain('https://yt3.ggpht.com/reol-avatar=s88-c-k-c0x00ffffff-no-rj');

    const bad = buildYtVideoWatchCardModel({
      videoId: 'abcdefghijk',
      head: { channelName: 'X', channelIconUrl: 'javascript:alert(1)' },
    });
    expect(ytVideoWatchCardInnerHtml(bad)).not.toContain('javascript:');
    expect(ytVideoWatchCardInnerHtml(bad)).toContain('src="data:image/svg+xml,'); // 顔の代わりはライブと同じ「未取得」の札
  });
});

import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import {
  instagrammerEngagementText,
  instagrammerProfileFromCard,
  instagrammerProfileHtml,
  instagrammerUnavailable,
} from './instagrammerProfile.js';
import { sectionVideoPageChapterHtml } from './platform/marketingVideoChapter.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { aggregateMarketingReport } from './marketingAggregate.js';

const NOW = Date.UTC(2026, 11, 29, 3, 0, 0);
const make = (extra = {}, opts = {}) => instagrammerProfileFromCard({
  videoId: 'igpost:SampleA01',
  at: NOW - 3600000,
  card: {
    platform: 'instagram',
    ownerId: 'private_gram',
    ownerName: '秘密の名前',
    ownerIconUrl: 'https://scontent.cdninstagram.com/private-icon.jpg',
    viewCount: 900,
    facts: { likes: 120, commentTotal: 30, followers: 1000 },
    ...extra,
  },
}, { nowMs: NOW, ...opts });

const profilePart = (html) => {
  const i = html.indexOf('<h3>インスタグラマーのプロフィール</h3>');
  if (i < 0) return '';
  const j = html.indexOf('<p class="mkt-note">', html.indexOf('</table>', i));
  return html.slice(i, j < 0 ? undefined : j);
};

const render = (facts, instagrammer = make(), extra = {}) =>
  sectionVideoPageChapterHtml({ platformId: 'instagram', contentKind: 'video', facts, comments: [], title: '題', instagrammer, ...extra });

function dashboard(platformId, videoReport, maskShareLabels = false) {
  const comments = [{ id: 'c1', liveId: 'lv1', commentNo: '1', text: 'テスト', userId: 'u1', nickname: 'n1', capturedAt: NOW, platform: platformId }];
  const report = aggregateMarketingReport(comments, 'lv1', { contentKind: 'video' });
  return buildMarketingDashboardHtml(report, {
    platform: platformId, commentsForAnalytics: comments, contentKind: 'video', maskShareLabels,
    videoReport: { platformId, contentKind: 'video', ...videoReport },
  });
}

describe('インスタグラマーのレポート', () => {
  it('保存がないときと読めなかったときは、見出しを出して別の文と未取得を書く', () => {
    const missing = render({}, instagrammerUnavailable('missing'));
    const error = render({}, instagrammerUnavailable('error'));
    for (const html of [missing, error]) {
      expect(profilePart(html)).toContain('インスタグラマーのプロフィール');
      expect(profilePart(html)).toContain('<th>名前</th><td>未取得</td>');
      expect(profilePart(html)).toContain('<th>反応率</th><td>未取得</td>');
    }
    expect(missing).toContain('この端末に保存されていません');
    expect(error).toContain('読み込めませんでした');
    expect(error).not.toContain('この端末に保存されていません');
  });

  it('数字はページの公式の数に1回だけ出し、反応率も同じ値で計算する', () => {
    const html = render({ viewCount: 777, likeCount: 40, commentCount: 10, followerCount: 2000 });
    const p = profilePart(html);
    expect(p).toContain('秘密の名前');
    expect(p).toContain('<th>反応率</th><td>2.5%</td>');
    for (const label of ['フォロワー', 'この投稿のいいね', 'この投稿のコメント', 'この投稿の再生']) {
      expect(p).not.toContain(`<th>${label}</th>`);
    }
    expect(html).toContain('<th>いいね</th><td>40</td>');
    expect(html).toContain('<th>コメント</th><td>10 件</td>');
    expect(html).toContain('<th>フォロワー</th><td>2,000 人</td>');
    expect(html).not.toContain('>120<');
    expect(html).not.toContain('1,000');
  });

  it('公式の数が読めず保存もない値を、0や別の値で埋めない', () => {
    const p0 = make({ viewCount: null, facts: { likes: null, commentTotal: null, followers: null } });
    const html = render({ likeCount: null, commentCount: null }, p0);
    expect(html).toContain('<th>いいね</th><td>未取得</td>');
    expect(html).toContain('<th>フォロワー</th><td>未取得</td>');
    expect(profilePart(html)).toContain('<th>反応率</th><td>未取得</td>');
  });

  it('ページに無い数を控えから補ったら、出所と日時を同じ表に書く', () => {
    const at = NOW - 1000;
    const p0 = make({ facts: { likes: 80, commentTotal: 20 } }, { influenceCache: { 'ig:private_gram': { count: 1000, at } } });
    const html = render({ commentCount: 20 });
    expect(html).toContain('保存した投稿の記録・');
    const filled = render({ likeCount: 80, commentCount: 20 }, p0);
    expect(filled).toMatch(/<th>フォロワー<\/th><td>1,000 人（この端末のフォロワー数の控え・\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}）<\/td>/);
    expect(profilePart(filled)).toContain('<th>反応率</th><td>10%</td>');
    expect(profilePart(filled)).toMatch(/<th>記録の日時<\/th><td>\d{4}/);
    const noFollowers = make({ facts: { commentTotal: null, followers: 1000, likes: null } });
    expect(render({ likeCount: '1.2万', commentCount: 2 }, noFollowers)).toContain('<th>いいね</th><td>未取得</td>');
  });

  it('概数のフォロワーでは正確な反応率を作らない', () => {
    const html = render({ likeCount: 40, commentCount: 10, followerCount: 12000, broadcasterCount: { count: 12000, rounded: true } });
    expect(profilePart(html)).toContain('<th>反応率</th><td>未取得</td>');
  });

  it('0ではない小さい反応率を0%と出さない', () => {
    expect(instagrammerEngagementText(0)).toBe('0%');
    expect(instagrammerEngagementText(0.0004)).toBe('0.1%未満');
    expect(instagrammerEngagementText(0.001)).toBe('0.1%');
    expect(instagrammerEngagementText(0.9996)).not.toBe('100%');
    expect(instagrammerEngagementText(1)).toBe('100%');
  });

  it('Instagram の配信元以外のアイコンと、形の違うアカウントのリンクは出さない', () => {
    const bad = instagrammerProfileHtml(make({ ownerId: 'bad/name?x=1', ownerIconUrl: 'https://example.com/a.jpg' }));
    expect(bad).not.toContain('<img');
    expect(bad).not.toContain('<a ');
    const lookalike = instagrammerProfileHtml(make({ ownerIconUrl: 'https://scontent.cdninstagram.com.example.com/a.jpg' }));
    expect(lookalike).not.toContain('<img');
    const good = instagrammerProfileHtml(make());
    expect(good).toContain('loading="lazy"');
    expect(good).toContain('https://www.instagram.com/private_gram/');
  });

  it('共有用に伏せるレポートには、名前・アカウント・アイコン・プロフィールの住所を出さない', () => {
    const videoReport = {
      facts: { likeCount: 40, commentCount: 10, followerCount: 2000 },
      head: { channelName: '秘密の名前' },
      instagrammer: make(),
    };
    const open = dashboard('instagram', videoReport, false);
    const masked = dashboard('instagram', videoReport, true);
    expect(open).toContain('private_gram');
    expect(open).toContain('private-icon.jpg');
    const chapter = (html) => {
      const i = html.indexOf('id="mkt-video-page"');
      return html.slice(i, html.indexOf('</section>', i));
    };
    for (const secret of ['private_gram', '秘密の名前', 'private-icon.jpg']) {
      expect(chapter(masked)).not.toContain(secret);
    }
    expect(chapter(masked)).toContain('インスタグラマーのプロフィール');
    expect(chapter(masked)).toContain('共有用に伏せています');
    expect(chapter(masked)).toContain('2.5%');
  });

  it('Instagram 以外のサービスと Instagram のライブは、元の出力から1文字も変えない', () => {
    /** @type {Record<string, string>} */
    const expected = {
  "youtube:video": "fe7a11f4afd0fb76b0a0a7764061f76a48a8f783bd0d5c368f2898e0b60ec945",
  "youtube:live_replay": "fe7a11f4afd0fb76b0a0a7764061f76a48a8f783bd0d5c368f2898e0b60ec945",
  "youtube:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "niconico:video": "275f373f7dd5d34e5d5f9f08708e4c8a1f5acd7d6c8d8a72021f7824c3cdeec4",
  "niconico:live_replay": "275f373f7dd5d34e5d5f9f08708e4c8a1f5acd7d6c8d8a72021f7824c3cdeec4",
  "niconico:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "twitch:video": "311a3754d5eba3a78c73658f41cf345662aaa812a2bbe1114a61f6949bbaf4a2",
  "twitch:live_replay": "311a3754d5eba3a78c73658f41cf345662aaa812a2bbe1114a61f6949bbaf4a2",
  "twitch:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "kick:video": "c88d33ef9073b4207f68db6269674e166b54a33b5eab21fcadd62908ee6a1158",
  "kick:live_replay": "c88d33ef9073b4207f68db6269674e166b54a33b5eab21fcadd62908ee6a1158",
  "kick:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "twitcasting:video": "589584df18d761797b4b291838a391af3d41b34e61d99cce2c2554bed45b1285",
  "twitcasting:live_replay": "589584df18d761797b4b291838a391af3d41b34e61d99cce2c2554bed45b1285",
  "twitcasting:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "abema:video": "21416473f055a190249ba41a21a36e145addfb96764f02190506bdeda70a0832",
  "abema:live_replay": "21416473f055a190249ba41a21a36e145addfb96764f02190506bdeda70a0832",
  "abema:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "tiktok:video": "f2cb5a7f7d104501de4df6382e87fa6af879f47ffa38db8cb97768abc26f12eb",
  "tiktok:live_replay": "f2cb5a7f7d104501de4df6382e87fa6af879f47ffa38db8cb97768abc26f12eb",
  "tiktok:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "showroom:video": "f94025e89c40fb5c77dbcd3ad56df0caea575896b05e1ed002fdffec6118fae7",
  "showroom:live_replay": "f94025e89c40fb5c77dbcd3ad56df0caea575896b05e1ed002fdffec6118fae7",
  "showroom:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "mixch:video": "1606cb2c70b2fca0fc99af97acd1c3084a02bbce74049ce926b8c3e1e6168825",
  "mixch:live_replay": "1606cb2c70b2fca0fc99af97acd1c3084a02bbce74049ce926b8c3e1e6168825",
  "mixch:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "whowatch:video": "a60a1b4362c13f50c70e93a25ca6609c85de6ef451a5886abc953570577a8bf6",
  "whowatch:live_replay": "a60a1b4362c13f50c70e93a25ca6609c85de6ef451a5886abc953570577a8bf6",
  "whowatch:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  ":video": "33563b155efc90d768219323fbc72ac91c861b414fcb9ddf87b923c108e3f82e",
  ":live_replay": "33563b155efc90d768219323fbc72ac91c861b414fcb9ddf87b923c108e3f82e",
  ":live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "instagram:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
};
    for (const [key, hash] of Object.entries(expected)) {
      const [platformId, contentKind] = key.split(':');
      const base = {
        platformId, contentKind,
        facts: { likes: 3, commentTotal: 1, viewCount: 10, followerCount: 100 },
        comments: [], title: '題', head: { channelName: '名前', subscribersText: '100人' },
      };
      const html = sectionVideoPageChapterHtml({ ...base, instagrammer: make(), instagrammerMask: true });
      expect(createHash('sha256').update(html).digest('hex'), key).toBe(hash);
    }
  });
});

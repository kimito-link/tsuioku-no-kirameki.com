import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import {
  instagrammerDateText,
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

function dashboard(platformId, videoReport, maskShareLabels = false, extra = {}) {
  const comments = [{ id: 'c1', liveId: 'lv1', commentNo: '1', text: 'テスト', userId: 'u1', nickname: 'n1', capturedAt: NOW, platform: platformId }];
  const report = aggregateMarketingReport(comments, 'lv1', { contentKind: 'video' });
  return buildMarketingDashboardHtml(report, {
    platform: platformId, commentsForAnalytics: comments, contentKind: 'video', maskShareLabels, ...extra,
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
    expect(html).toMatch(/<th>フォロワー<\/th><td>約1.2万人/);
  });

  it('投稿の日時を出し、投稿のページに出ない項目は確認できずと書く', () => {
    const p = profilePart(render({}, make({ facts: { publishDate: '2026-12-20T03:00:00.000Z' } })));
    expect(p).toContain(`<th>この投稿の日時</th><td>${instagrammerDateText(Date.UTC(2026, 11, 20, 3))}</td>`);
    expect(p).toContain('<th>自己紹介・連絡先・投稿の頻度</th><td>確認できず');
    expect(profilePart(render({}, make()))).toContain('<th>この投稿の日時</th><td>未取得</td>');
  });

  it('プロフィールは表を先に出し、計算の説明は表の後ろに置く', () => {
    const p = render({ likeCount: 40, commentCount: 10, followerCount: 2000 });
    expect(p.indexOf('同じ表のフォロワー数で割った')).toBeGreaterThan(p.indexOf('<th>反応率</th>'));
  });

  it('0ではない小さい反応率を0%と出さない', () => {
    expect(instagrammerEngagementText(0)).toBe('0%');
    expect(instagrammerEngagementText(0.0004)).toBe('0.1%未満');
    expect(instagrammerEngagementText(0.001)).toBe('0.1%');
    expect(instagrammerEngagementText(0.9996)).not.toBe('100%');
    expect(instagrammerEngagementText(1)).toBe('100%');
  });

  it('保存したカードに日付の文字だけが残っているときも、投稿の日を出す', () => {
    const p = profilePart(render({}, make({ facts: { publishedText: '2017/04/12' } })));
    expect(p).toMatch(/この投稿の日時[\s\S]{0,40}2017\/04\/12/);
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
      const i = html.indexOf('class="ig-report-profile"');
      return i < 0 ? '' : html.slice(i, html.indexOf('</section>', i));
    };
    for (const secret of ['private_gram', '秘密の名前', 'private-icon.jpg']) {
      expect(chapter(masked)).not.toContain(secret);
    }
    expect(chapter(masked)).toContain('インスタグラマーのプロフィール');
    expect(chapter(masked)).toContain('共有用に伏せています');
    expect(chapter(masked)).toContain('2.5%');
  });

  it('プロフィールと比較は本文の章に1回だけ出し、折りたたみの中で繰り返さない', () => {
    const html = dashboard('instagram', {
      title: 'きょうの一枚', facts: { likeCount: 40 }, instagrammer: make(), instagrammerCompare: { status: 'ok', rows: [] },
    }, false);
    const count = (/** @type {string} */ text) => html.split(text).length - 1;
    expect(count('<h3>インスタグラマーのプロフィール</h3>')).toBe(1);
    expect(count('<h3>インスタグラマーの比較</h3>')).toBe(1);
    const person = html.indexOf('投稿の中身と投稿者</h2>');
    const compare = html.indexOf('ほかの投稿と比べる</h2>');
    const old = html.indexOf('id="mkt-video-page"');
    expect(person).toBeGreaterThan(-1);
    expect(html.indexOf('<h3>インスタグラマーのプロフィール</h3>')).toBeGreaterThan(person);
    expect(compare).toBeGreaterThan(html.indexOf('<h3>インスタグラマーのプロフィール</h3>'));
    expect(html.indexOf('<h3>インスタグラマーの比較</h3>')).toBeGreaterThan(compare);
    expect(old).toBeGreaterThan(html.indexOf('<h3>インスタグラマーの比較</h3>'));
  });

  it('キャプションが無い投稿の題「◯◯の投稿」からも、共有用に伏せるときは名前を出さない', () => {
    const videoReport = { title: '秘密の名前の投稿', facts: { likeCount: 40 }, head: { channelName: '秘密の名前' }, instagrammer: make() };
    const extra = { broadcastTitle: '秘密の名前の投稿', broadcasterName: '秘密の名前' };
    expect(dashboard('instagram', videoReport, false, extra)).toContain('<title>秘密の名前の投稿');
    const masked = dashboard('instagram', videoReport, true, extra);
    expect(masked).not.toContain('秘密の名前');
    expect(masked).toContain('<title>インスタグラマーの投稿');
    // キャプションが無い投稿は head が付かず、名前は broadcasterName にだけある
    const noHead = dashboard('instagram', { ...videoReport, head: undefined }, true, extra);
    expect(noHead).not.toContain('秘密の名前');
    expect(noHead).toContain('<title>インスタグラマーの投稿');
  });

  it('いちばん上のプロフィールのカードも、共有用に伏せるときは出さない', () => {
    const extra = { broadcasterProfile: { name: '秘密の名前', userId: 'private_gram', avatarUrl: 'https://scontent.cdninstagram.com/private-icon.jpg' } };
    const videoReport = { title: 'きょうの一枚', facts: { likeCount: 40 }, instagrammer: make() };
    expect(dashboard('instagram', videoReport, false, extra)).toContain('秘密の名前');
    const masked = dashboard('instagram', videoReport, true, extra);
    for (const secret of ['秘密の名前', 'private_gram', 'private-icon.jpg']) expect(masked).not.toContain(secret);
  });

  it('Instagram 以外のサービスと Instagram のライブは、元の出力から1文字も変えない', () => {
    // この機能を入れる前の master（f47ac2f6e）の出力
    /** @type {Record<string, string>} */
    const expected = {
  "youtube:video": "8311307d5a1ee2d43f9ca2602e08d9397ffda166901a82019926423413596f6c",
  "youtube:live_replay": "8311307d5a1ee2d43f9ca2602e08d9397ffda166901a82019926423413596f6c",
  "youtube:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "niconico:video": "c494aae405bcaee053d7a64fc9deb39882baecc47e2b8c3eeb066a70858a23bc",
  "niconico:live_replay": "c494aae405bcaee053d7a64fc9deb39882baecc47e2b8c3eeb066a70858a23bc",
  "niconico:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "twitch:video": "48a3d562d93e527f44017f03e5f4e4b54dc42e99a43d72b871ad9c2f5fb65ff9",
  "twitch:live_replay": "48a3d562d93e527f44017f03e5f4e4b54dc42e99a43d72b871ad9c2f5fb65ff9",
  "twitch:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "kick:video": "892f03fd293ff9814930a8a118bf61298dfa1574eeac44300022bf9b9420b11b",
  "kick:live_replay": "892f03fd293ff9814930a8a118bf61298dfa1574eeac44300022bf9b9420b11b",
  "kick:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "twitcasting:video": "d623d32d95286056487cdfd4e7e3df74173388e7d6511905213762c7344d0a44",
  "twitcasting:live_replay": "d623d32d95286056487cdfd4e7e3df74173388e7d6511905213762c7344d0a44",
  "twitcasting:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "abema:video": "876b38b173a6020211928ffc5ea0ada58efaa7cb11195872109d1b88665d986c",
  "abema:live_replay": "876b38b173a6020211928ffc5ea0ada58efaa7cb11195872109d1b88665d986c",
  "abema:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "tiktok:video": "0d611e58f2d58bcf66ebe78ae60160450687f876d252e0fa41e6c24223cf7324",
  "tiktok:live_replay": "0d611e58f2d58bcf66ebe78ae60160450687f876d252e0fa41e6c24223cf7324",
  "tiktok:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "showroom:video": "80331d43ffe073db484946c1ec161938e9307ef5522d5331140ef8b909dd717f",
  "showroom:live_replay": "80331d43ffe073db484946c1ec161938e9307ef5522d5331140ef8b909dd717f",
  "showroom:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "mixch:video": "ff53d7fa69816aceb16a08270d4e2431dabd2398942646267846f89df7eadd3f",
  "mixch:live_replay": "ff53d7fa69816aceb16a08270d4e2431dabd2398942646267846f89df7eadd3f",
  "mixch:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "whowatch:video": "30522482230ebdae91242137ebfc0d16c5bfac4d7d95c95496550490eeedbfcb",
  "whowatch:live_replay": "30522482230ebdae91242137ebfc0d16c5bfac4d7d95c95496550490eeedbfcb",
  "whowatch:live": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  ":video": "7bf489aad6d001bd8b987bd34ac5c8cf44ee82e16b6d158877b326ad339b1145",
  ":live_replay": "7bf489aad6d001bd8b987bd34ac5c8cf44ee82e16b6d158877b326ad339b1145",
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

import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { failInlineImg } from '../../tests/helpers/failInlineImg.js';
import { avatarFallbackFaceForUrl } from './avatarFallbackFromUrl.js';
import { renderInfluenceMomentSection } from './influenceMomentSection.js';

const AT = Date.UTC(2026, 0, 2, 3, 4, 5);
// 章の注記にも「前後の変化」が出るので、カード内の行は div ごと見る
const DELTA_HEADING = '<div class="mkt-gm-delta">前後の変化</div>';

function moment(over = {}) {
  return {
    at: AT,
    userId: '12345678',
    serviceId: '',
    login: '',
    nickname: 'テストA',
    avatarUrl: '',
    followerCount: 12345,
    change: null,
    ...over,
  };
}

function change(over = {}) {
  return {
    commentsBefore: 10,
    commentsAfter: 25,
    peopleBefore: 3,
    peopleAfter: 9,
    streamerBefore: 10000,
    streamerAfter: 10500,
    ...over,
  };
}

function analysis(over = {}, momentOver = {}) {
  return { platformId: 'niconico', moments: [moment(momentOver)], ...over };
}

describe('影響力のある人のコメント章（境界値）', () => {
  it('analysis が無い・moments が空なら章ごと出さない', () => {
    expect(renderInfluenceMomentSection(null)).toBe('');
    expect(renderInfluenceMomentSection(undefined)).toBe('');
    expect(renderInfluenceMomentSection({})).toBe('');
    expect(renderInfluenceMomentSection({ platformId: 'niconico', moments: [] })).toBe('');
    expect(renderInfluenceMomentSection({ platformId: 'youtube', moments: null })).toBe('');
    expect(renderInfluenceMomentSection({ platformId: 'twitch', moments: 'x' })).toBe('');
    expect(renderInfluenceMomentSection(null, { maskShare: true })).toBe('');
  });

  it('名前・人数・時刻の形を出し、本文と「原因」は出さない', () => {
    const html = renderInfluenceMomentSection(
      analysis({}, { text: 'テスト本文です', body: 'テスト本文です' }),
      {},
    );
    expect(html).toContain('<h2>影響力のある人のコメント</h2>');
    expect(html).toContain('前5分と後5分が記録の範囲に揃ったコメントだけ');
    expect(html).toContain('テストA</a>さんがコメントした');
    expect(html).toContain('<div class="mkt-gm-delta">フォロワー 12,345</div>');
    const clock = html.match(/<div class="mkt-gm-time">([^<]+)<\/div>/)?.[1];
    expect(clock).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    expect(html).not.toContain('テスト本文です');
    expect(html).not.toContain('原因');
  });

  it('人数が 0 でも行を出し、0 を欠けた記録として消さない', () => {
    const html = renderInfluenceMomentSection(analysis({}, { followerCount: 0 }), {});
    expect(html).toContain('<div class="mkt-gm-delta">フォロワー 0</div>');
  });

  it('前後の変化が揃えば、件/分・人数・配信者の増減を出す', () => {
    const html = renderInfluenceMomentSection(analysis({}, { change: change() }), {});
    expect(html).toContain(DELTA_HEADING);
    expect(html).toContain('コメント 前5分 2件/分 → 後5分 5件/分');
    expect(html).toContain('コメントした人 前5分 3人 → 後5分 9人');
    expect(html).toContain('配信者のフォロワー 10,000 → 10,500 (+500)');
  });

  it('件数が 0・小数のペース・人数 0・増減 0 もそのまま出す', () => {
    const html = renderInfluenceMomentSection(
      analysis(
        {},
        {
          change: change({
            commentsBefore: 0,
            commentsAfter: 7,
            peopleBefore: 0,
            peopleAfter: 0,
            streamerBefore: 100,
            streamerAfter: 100,
          }),
        },
      ),
      {},
    );
    expect(html).toContain('コメント 前5分 0件/分 → 後5分 1.4件/分');
    expect(html).toContain('コメントした人 前5分 0人 → 後5分 0人');
    expect(html).toContain('配信者のフォロワー 100 → 100 (0)');
  });

  it('配信者の人数が減れば (-N)、増えれば (+N) と出す', () => {
    const down = renderInfluenceMomentSection(
      analysis({}, { change: change({ streamerBefore: 10000, streamerAfter: 9500 }) }),
      {},
    );
    expect(down).toContain('配信者のフォロワー 10,000 → 9,500 (-500)');
    expect(down).not.toContain('(+');
    const up = renderInfluenceMomentSection(
      analysis({}, { change: change({ streamerBefore: 9500, streamerAfter: 10000 }) }),
      {},
    );
    expect(up).toContain('配信者のフォロワー 9,500 → 10,000 (+500)');
  });

  it('change が無いときは前後の行を出さず、人数の行だけ出す', () => {
    for (const missing of [null, undefined, {}]) {
      const html = renderInfluenceMomentSection(analysis({}, { change: missing }), {});
      expect(html).toContain('フォロワー 12,345');
      expect(html).not.toContain(DELTA_HEADING);
      expect(html).not.toContain('件/分');
      expect(html).not.toContain('コメントした人');
      expect(html).not.toContain('配信者の');
    }
  });

  it('前後の件数が整数でなければ件/分の行だけ出さない', () => {
    const broken = [
      { commentsBefore: 2.5 },
      { commentsAfter: 2.5 },
      { commentsBefore: -1 },
      { commentsAfter: Number.NaN },
      { commentsBefore: Number.POSITIVE_INFINITY },
      { commentsBefore: '10' },
      { commentsAfter: undefined },
      { commentsBefore: null },
    ];
    for (const over of broken) {
      const html = renderInfluenceMomentSection(analysis({}, { change: change(over) }), {});
      expect(html).not.toContain(DELTA_HEADING);
      expect(html).not.toContain('件/分');
      // 人数・配信者の記録は別なので、そちらは消さない
      expect(html).toContain('コメントした人 前5分 3人 → 後5分 9人');
      expect(html).toContain('配信者のフォロワー 10,000 → 10,500 (+500)');
    }
  });

  it('peopleBefore/After のどちらかが null・未記録なら人数の行ごと出さない', () => {
    const broken = [
      { peopleBefore: null },
      { peopleAfter: null },
      { peopleBefore: undefined },
      { peopleAfter: undefined },
      { peopleBefore: null, peopleAfter: null },
    ];
    for (const over of broken) {
      const html = renderInfluenceMomentSection(analysis({}, { change: change(over) }), {});
      expect(html).not.toContain('コメントした人');
      expect(html).not.toContain('前5分 0人');
      expect(html).not.toContain('後5分 0人');
      expect(html).toContain('コメント 前5分 2件/分 → 後5分 5件/分');
      expect(html).toContain('配信者のフォロワー');
    }
  });

  it('streamerBefore/After のどちらかが null・未記録なら配信者の行ごと出さない', () => {
    const broken = [
      { streamerBefore: null },
      { streamerAfter: null },
      { streamerBefore: undefined },
      { streamerAfter: undefined },
      { streamerBefore: null, streamerAfter: null },
    ];
    for (const over of broken) {
      const html = renderInfluenceMomentSection(analysis({}, { change: change(over) }), {});
      expect(html).not.toContain('配信者の');
      expect(html).toContain('コメント 前5分 2件/分 → 後5分 5件/分');
      expect(html).toContain('コメントした人 前5分 3人 → 後5分 9人');
    }
  });

  it('YouTube は「チャンネル登録者」、ほかの代表的なサービスは「フォロワー」', () => {
    const yt = renderInfluenceMomentSection(
      analysis({ platformId: 'youtube' }, { change: change() }),
      {},
    );
    expect(yt).toContain('<div class="mkt-gm-delta">チャンネル登録者 12,345</div>');
    expect(yt).toContain('配信者のチャンネル登録者 10,000 → 10,500 (+500)');
    expect(yt).not.toContain('フォロワー 12,345');

    for (const platformId of ['niconico', 'twitch', 'kick', 'whowatch', '', 'sample-service']) {
      const html = renderInfluenceMomentSection(analysis({ platformId }), {});
      expect(html).toContain('<div class="mkt-gm-delta">フォロワー 12,345</div>');
      expect(html).not.toContain('チャンネル登録者');
    }
  });

  it('analysis.noun があればそれを使い、空ならサービスの呼び方に戻る', () => {
    const custom = renderInfluenceMomentSection(
      analysis({ platformId: 'youtube', noun: 'サポーター' }, { change: change() }),
      {},
    );
    expect(custom).toContain('<div class="mkt-gm-delta">サポーター 12,345</div>');
    expect(custom).toContain('配信者のサポーター 10,000 → 10,500 (+500)');
    expect(custom).not.toContain('チャンネル登録者');

    const empty = renderInfluenceMomentSection(
      analysis({ platformId: 'youtube', noun: '' }),
      {},
    );
    expect(empty).toContain('チャンネル登録者 12,345');
  });

  it('ニコニコ（と platformId 空）はニコニコのユーザーページへリンクする', () => {
    for (const platformId of ['niconico', '']) {
      const html = renderInfluenceMomentSection(analysis({ platformId }), {});
      expect(html).toContain('href="https://www.nicovideo.jp/user/12345678"');
      expect(html).toContain('>テストA</a>さんがコメントした');
    }
    const anon = renderInfluenceMomentSection(analysis({}, { userId: 'a:sample123' }), {});
    expect(anon).toContain('テストAさんがコメントした');
    expect(anon).not.toContain('<a ');
    expect(anon).not.toContain('nicovideo.jp/user/');
  });

  it('YouTube は serviceId のチャンネルへリンクし、仮の数字 ID ではリンクしない', () => {
    const channelId = 'UCabcdefghijklmnopqrstuv';
    const html = renderInfluenceMomentSection(
      analysis({ platformId: 'youtube' }, { serviceId: channelId }),
      {},
    );
    expect(html).toContain(`href="https://www.youtube.com/channel/${channelId}"`);
    expect(html).toContain('>テストA</a>さんがコメントした');
    expect(html).not.toContain('nicovideo.jp');

    for (const serviceId of ['', '12345678', 'sample']) {
      const noLink = renderInfluenceMomentSection(
        analysis({ platformId: 'youtube' }, { serviceId }),
        {},
      );
      expect(noLink).toContain('テストAさんがコメントした');
      expect(noLink).not.toContain('<a ');
      expect(noLink).not.toContain('nicovideo.jp');
      expect(noLink).not.toContain('youtube.com/channel/');
    }
  });

  it('Twitch は login のページへリンクし、不正な login ではリンクしない', () => {
    const html = renderInfluenceMomentSection(
      analysis({ platformId: 'twitch' }, { login: 'Sample_Login' }),
      {},
    );
    expect(html).toContain('href="https://www.twitch.tv/sample_login"');
    expect(html).toContain('>テストA</a>さんがコメントした');
    expect(html).not.toContain('nicovideo.jp');

    for (const login of ['', 'ab', 'bad-login', 'bad login!', 'a'.repeat(26)]) {
      const noLink = renderInfluenceMomentSection(
        analysis({ platformId: 'twitch' }, { login }),
        {},
      );
      expect(noLink).toContain('テストAさんがコメントした');
      expect(noLink).not.toContain('<a ');
      expect(noLink).not.toContain('twitch.tv/');
      expect(noLink).not.toContain('nicovideo.jp');
    }
  });

  it('Kick などほかのサービスでは仮の数字 ID をニコニコのページにしない', () => {
    for (const platformId of ['kick', 'showroom', 'whowatch', 'mixch', 'sample-service']) {
      const html = renderInfluenceMomentSection(
        analysis(
          { platformId },
          { userId: '87654321', serviceId: '87654321', login: 'sample_login' },
        ),
        {},
      );
      expect(html).toContain('テストAさんがコメントした');
      expect(html).not.toContain('<a ');
      expect(html).not.toContain('nicovideo.jp');
      expect(html).not.toContain('87654321');
      expect(html).toContain('mkt-gift-thumb--empty');
      expect(html).not.toContain('<img');
    }
  });

  it('maskShare: true のときは名前・リンク・顔を出さない', () => {
    const html = renderInfluenceMomentSection(analysis({}, {
      avatarUrl: 'https://example.test/a.png',
    }), {
      maskShare: true,
      identiconResolver: () => 'https://example.test/identicon.png',
    });
    expect(html).not.toContain('テストA');
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('example.test');
    expect(html).not.toContain('nicovideo.jp');
    expect(html).not.toContain('12345678');
    expect(html).toContain('さんがコメントした');
    expect(html).toContain('mkt-gift-thumb--empty');
    expect(html).toContain('フォロワー 12,345');
  });

  it('maskShare が true でなければ名前・リンク・顔を出す', () => {
    const input = analysis({}, { avatarUrl: 'https://example.test/a.png' });
    for (const opts of [{}, { maskShare: false }, { maskShare: 'true' }]) {
      const html = renderInfluenceMomentSection(input, opts);
      expect(html).toContain('テストA</a>さんがコメントした');
      expect(html).toContain('href="https://www.nicovideo.jp/user/12345678"');
      expect(html).toContain('<img class="mkt-gift-thumb" src="https://example.test/a.png"');
    }
    // opts 自体を省略しても同じ
    expect(renderInfluenceMomentSection(input)).toContain('テストA</a>さんがコメントした');
  });

  it('顔が無くても identiconResolver の顔を出し、maskShare では出さない', () => {
    const input = analysis(
      { platformId: 'kick' },
      { userId: 'sample-user', avatarUrl: '' },
    );
    const opts = { identiconResolver: () => 'https://example.test/identicon.png' };
    expect(renderInfluenceMomentSection(input, opts)).toContain(
      'src="https://example.test/identicon.png"',
    );
    expect(renderInfluenceMomentSection(input, { ...opts, maskShare: true })).not.toContain(
      'example.test',
    );
  });

  it('名前に < > & " \' が入っても HTML として逃げる', () => {
    const nickname = `<テスト&"'A'>`;
    const html = renderInfluenceMomentSection(
      analysis({ platformId: 'kick' }, { nickname }),
      {},
    );
    expect(html).toContain('&lt;テスト&amp;&quot;&#39;A&#39;&gt;さんがコメントした');
    expect(html).not.toContain(nickname);
    expect(html).not.toContain('<テスト');
  });

  it('リンク付きの名前・呼び方・顔の URL も逃げる', () => {
    const linked = renderInfluenceMomentSection(
      analysis({}, { nickname: '<b>テスト&</b>' }),
      {},
    );
    expect(linked).toContain('>&lt;b&gt;テスト&amp;&lt;/b&gt;</a>さんがコメントした');
    expect(linked).not.toContain('<b>テスト');

    const noun = renderInfluenceMomentSection(
      analysis({ noun: '<フォロワー&>' }),
      {},
    );
    expect(noun).toContain('&lt;フォロワー&amp;&gt; 12,345');
    expect(noun).not.toContain('<フォロワー');

    const avatar = renderInfluenceMomentSection(
      analysis({}, { avatarUrl: 'https://example.test/a.png?x=1&y=2' }),
      {},
    );
    expect(avatar).toContain('src="https://example.test/a.png?x=1&amp;y=2"');
    expect(avatar).not.toContain('?x=1&y=2');
  });

  it('読めない顔は、その画像の URL のゆっくり顔になる', async () => {
    const src = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/12/12345.jpg';
    const html = renderInfluenceMomentSection(analysis({}, { userId: '12345', avatarUrl: src }), {});
    const window = new Window();
    const holder = window.document.createElement('div');
    holder.innerHTML = html;
    window.document.body.appendChild(holder);
    const img = holder.querySelector('img.mkt-gift-thumb');
    expect(img).toBeTruthy();
    failInlineImg(img);
    expect(img.getAttribute('src')).toBe(avatarFallbackFaceForUrl(src));
    await window.happyDOM.close();
  });

  it('omitted が 1 以上なら載せていない件数を出し、0・無い・負・NaN では出さない', () => {
    expect(renderInfluenceMomentSection(analysis({ omitted: 1 }), {}))
      .toContain('ほか 1件は載せていません。');
    expect(renderInfluenceMomentSection(analysis({ omitted: 1234 }), {}))
      .toContain('ほか 1,234件は載せていません。');
    expect(renderInfluenceMomentSection(analysis({ omitted: 2.9 }), {}))
      .toContain('ほか 2件は載せていません。');
    for (const omitted of [0, undefined, -3, Number.NaN]) {
      const html = renderInfluenceMomentSection(analysis({ omitted }), {});
      expect(html).not.toContain('載せていません');
      expect(html).not.toContain('ほか ');
    }
  });

  it('複数のカードを渡された順に出す', () => {
    const html = renderInfluenceMomentSection({
      platformId: 'niconico',
      moments: [
        moment({ nickname: 'テストA', followerCount: 100 }),
        moment({ nickname: 'テストB', userId: '87654321', followerCount: 200 }),
      ],
    }, {});
    expect(html.match(/class="mkt-gm-card"/g)).toHaveLength(2);
    expect(html.indexOf('テストA')).toBeLessThan(html.indexOf('テストB'));
    expect(html).toContain('フォロワー 100');
    expect(html).toContain('フォロワー 200');
  });
});

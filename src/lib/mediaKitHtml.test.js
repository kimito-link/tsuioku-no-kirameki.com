/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { buildMediaKitHtml, dedupeSameWindows } from './mediaKitHtml.js';

const BASE_STATS = {
  broadcaster: {
    name: '君斗りんく',
    userId: '12345',
    iconUrl: 'https://example.test/external.png'
  },
  windows: [
    {
      days: 30,
      followers: 1200,
      followersGained: 25,
      avgConcurrent: 32.5,
      maxConcurrent: 80,
      visitors: { total: 4500, average: 1500 },
      comments: 900,
      chatRatePerMin: 5.25,
      uniqueSupporters: 120,
      giftPoints: 18000,
      giftCount: 44,
      broadcastsPerWeek: 1.4,
      liveCount: 6
    },
    {
      days: 60,
      followers: null,
      followersGained: null,
      avgConcurrent: null,
      maxConcurrent: null,
      visitors: null,
      comments: null,
      chatRatePerMin: null,
      uniqueSupporters: null,
      giftPoints: null,
      giftCount: null,
      broadcastsPerWeek: null,
      liveCount: 0
    },
    {
      days: 90,
      followers: 1000,
      followersGained: -10,
      avgConcurrent: 20,
      maxConcurrent: 50,
      visitors: { total: 8000, average: 1000 },
      comments: 1200,
      chatRatePerMin: 3,
      uniqueSupporters: 150,
      giftPoints: 20000,
      giftCount: 50,
      broadcastsPerWeek: 0.7,
      liveCount: 8
    }
  ]
};

function parse(html) {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('buildMediaKitHtml', () => {
  it('配信者ヘッダ・信頼バッジ・指標×期間テーブル・脚注を1ファイルに出す', () => {
    const html = buildMediaKitHtml(BASE_STATS, {
      generatedAtMs: Date.UTC(2026, 5, 10, 3, 0, 0),
      sourceLiveLimit: 60
    });
    const doc = parse(html);
    const headers = [...doc.querySelectorAll('thead th')].map((node) => node.textContent);
    const rowLabels = [...doc.querySelectorAll('tbody th')].map((node) => node.textContent);

    expect(doc.title).toContain('君斗りんく');
    expect(doc.body.textContent).toContain('追憶のきらめき 実測統計');
    expect(headers).toEqual(['指標', '過去30日', '過去60日', '過去90日']);
    expect(rowLabels).toContain('フォロワー数');
    expect(rowLabels).toContain('平均同時視聴者数');
    expect(rowLabels).toContain('来場者数');
    expect(rowLabels).toContain('ギフト（累計）');
    expect(doc.body.textContent).toContain('累計 4,500 / 配信平均 1,500');
    expect(doc.body.textContent).toContain('18,000 pt / 44 件');
    expect(doc.body.textContent).toContain('公開されているコメント・ギフト情報');
    expect(doc.body.textContent).toContain('最大60枠');
  });

  it('来場者数が無いサービスでは来場者数の行を出さない', () => {
    const html = buildMediaKitHtml(BASE_STATS, { omitVisitorTotal: true });
    const doc = parse(html);
    const rowLabels = [...doc.querySelectorAll('tbody th')].map((node) => node.textContent);
    expect(rowLabels).not.toContain('来場者数');
    expect(doc.body.textContent).not.toContain('来場者数とコメント数');
    expect(doc.body.textContent).toContain('コメント数は公式表示値を優先');
  });

  it('同時視聴者数の出所: ニコ生は推定値、ページに同接が出るサービスは分析レポートの最大の人数と同じ数え方と書く', () => {
    const nico = parse(buildMediaKitHtml(BASE_STATS, {})).body.textContent;
    expect(nico).toContain('同時視聴者数は配信中サンプルの推定値です。公式の同時接続数ではありません。');
    const yt = parse(buildMediaKitHtml(BASE_STATS, { omitVisitorTotal: true, platformId: 'youtube' })).body.textContent;
    expect(yt).toContain('同時視聴者数は、配信ページに出ている同時視聴者数を配信中に記録した値です（読めなかったときだけ推定値）。最大は、分析レポートに出る最大の人数と同じ数え方です。');
    expect(yt).not.toContain('公式の同時接続数ではありません');
  });

  it('欠損値はすべてハイフン表示にし、0と区別する', () => {
    const doc = parse(buildMediaKitHtml(BASE_STATS));
    const rows = [...doc.querySelectorAll('tbody tr')];
    const followersRow = rows.find(
      (row) => row.querySelector('th')?.textContent === 'フォロワー数'
    );
    const liveCountRow = rows.find(
      (row) => row.querySelector('th')?.textContent === '集計配信数'
    );

    expect(followersRow?.querySelectorAll('td')[1].textContent).toBe('-');
    expect(liveCountRow?.querySelectorAll('td')[1].textContent).toBe('0');
  });

  it('全動的テキストをescapeし、scriptや属性を注入させない', () => {
    const html = buildMediaKitHtml({
      ...BASE_STATS,
      broadcaster: {
        name: '</h1><script>window.pwned=1</script>',
        userId: '" onmouseover="alert(1)',
        iconUrl: 'javascript:alert(1)'
      }
    });
    const doc = parse(html);

    expect(doc.querySelector('script')).toBeNull();
    expect(doc.querySelector('[onmouseover]')).toBeNull();
    expect(doc.body.textContent).toContain('</h1><script>window.pwned=1</script>');
    expect(doc.body.textContent).toContain('" onmouseover="alert(1)');
  });

  it('画像は data URL か公式CDN(secure-dcdn.cdn.nimg.jp)のみ参照する(v0.1.682 方針)', () => {
    const externalHtml = buildMediaKitHtml(BASE_STATS);
    const externalDoc = parse(externalHtml);
    // 任意の外部URLは使わない(iconUrl が example.test でも uid 導出 or 頭文字に倒す)。
    expect(externalHtml).not.toContain('https://example.test/external.png');
    for (const img of externalDoc.querySelectorAll('img')) {
      expect(img.getAttribute('src')).toMatch(
        /^(data:image\/|https:\/\/secure-dcdn\.cdn\.nimg\.jp\/)/
      );
    }

    const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    const embeddedDoc = parse(
      buildMediaKitHtml(BASE_STATS, { broadcasterIconDataUrl: dataUrl })
    );
    expect(embeddedDoc.querySelector('img')?.getAttribute('src')).toBe(dataUrl);
  });

  it('chrome.*へ依存するコードを生成物にもモジュールにも含めない', () => {
    const html = buildMediaKitHtml(BASE_STATS);
    expect(html).not.toContain('chrome.');
    expect(html).not.toContain('<script');
    expect(html).toContain("default-src 'none'");
  });
});

describe('応援者セクション(PR4)', () => {
  const baseStats = { windows: [], broadcaster: { name: 'テスト配信者', userId: '1', iconUrl: '' } };
  it('supporters があれば表彰セクションを出す(名前/匿名NNN/サムネURL)', () => {
    const html = buildMediaKitHtml({
      ...baseStats,
      supporters: {
        giftTop: [{ userId: '4046119', name: 'たろう', points: 700, count: 2 }],
        commentTop: [{ userId: 'a:XYZ', name: '', count: 10, liveCount: 3 }],
        regulars: { sampledLives: 12, supporters: 40, regulars: 8, ratio: 0.2 }
      }
    });
    expect(html).toContain('この配信を支えた応援者たち');
    expect(html).toContain('たろう');
    expect(html).toContain('usericon/s/404/4046119.jpg');
    expect(html).toMatch(/匿名\d{1,3}/);
    expect(html).toContain('常連さん');
  });
  it('maskSupporters: 名前・サムネ・ユーザーリンクを出さず「応援者N」にする(件数は残す)', () => {
    const html = buildMediaKitHtml(
      {
        ...baseStats,
        supporters: {
          giftTop: [{ userId: '4046119', name: 'たろう', points: 700, count: 2 }],
          commentTop: [{ userId: '777', name: 'はなこ', count: 10, liveCount: 3 }],
          regulars: null
        }
      },
      { maskSupporters: true }
    );
    expect(html).toContain('応援者1');
    expect(html).toContain('700 pt');
    expect(html).not.toContain('たろう');
    expect(html).not.toContain('はなこ');
    expect(html).not.toContain('usericon/s/404/4046119.jpg');
    expect(html).not.toContain('https://www.nicovideo.jp/user/4046119');
    expect(html).not.toContain('https://www.nicovideo.jp/user/777');
  });
  it('maskSupporters 既定(未指定)は従来どおり名前を出す', () => {
    const html = buildMediaKitHtml({
      ...baseStats,
      supporters: { giftTop: [{ userId: '4046119', name: 'たろう', points: 1, count: 1 }], commentTop: [], regulars: null }
    });
    expect(html).toContain('たろう');
  });
  it('supporters が無ければセクションを出さない(後方互換)', () => {
    const html = buildMediaKitHtml(baseStats);
    expect(html).not.toContain('この配信を支えた応援者たち');
  });
});

describe('情報セットの原則(AGENTS.md §3.5)', () => {
  it('配信者ヘッダ: サムネはiconUrl無しでもuserIdから導出し、IDはユーザーページへのリンク', () => {
    const html = buildMediaKitHtml({
      windows: [],
      broadcaster: { name: 'みあ', userId: '96462559', iconUrl: '' }
    });
    expect(html).toContain('usericon/s/9646/96462559.jpg');
    expect(html).toContain('href="https://www.nicovideo.jp/user/96462559"');
  });
  it('応援者の記名uidにもユーザーページリンクが付く(匿名はリンク無し)', () => {
    const html = buildMediaKitHtml({
      windows: [],
      broadcaster: { name: 'x', userId: '1', iconUrl: '' },
      supporters: {
        giftTop: [
          { userId: '4046119', name: 'たろう', points: 100, count: 1 },
          { userId: 'a:XYZ', name: '', points: 50, count: 1 }
        ],
        commentTop: [],
        regulars: null
      }
    });
    expect(html).toContain('href="https://www.nicovideo.jp/user/4046119"');
    expect(html).not.toContain('https://www.nicovideo.jp/user/a:XYZ');
  });
});

describe('同じ数字が並ぶ期間の列を出さない(v0.1.1857)', () => {
  it('長い期間の配信数が短い期間と同じなら、その列は出さない', () => {
    const w30 = { ...BASE_STATS.windows[0] };
    const same = { ...BASE_STATS, windows: [w30, { ...w30, days: 60 }, { ...w30, days: 90 }] };
    const doc = parse(buildMediaKitHtml(same));
    const headers = [...doc.querySelectorAll('thead th')].map((node) => node.textContent);
    expect(headers).toEqual(['指標', '過去30日']);
    expect(doc.querySelector('.lead')?.textContent).toContain('過去30日の配信実績');
  });
  it('配信数が増える期間は残す', () => {
    const out = dedupeSameWindows([
      { days: 30, liveCount: 3 },
      { days: 60, liveCount: 3 },
      { days: 90, liveCount: 5 }
    ]);
    expect(out.map((w) => w.days)).toEqual([30, 90]);
  });
  it('応援者の見出しは濃い字色(暗いマーケの見出し色に負けない)', () => {
    expect(buildMediaKitHtml(BASE_STATS)).toContain('.supporters h2 { margin: 0 0 6px; font-size: 20px; color: var(--nl-ink); }');
  });
});

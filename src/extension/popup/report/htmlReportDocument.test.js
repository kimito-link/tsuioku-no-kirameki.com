import { describe, it, expect, beforeEach, vi } from 'vitest';
import { buildHtmlReportDocument } from './htmlReportDocument.js';
import { aggregateMarketingReport } from '../../../lib/marketingAggregate.js';

/**
 * characterization test(移設の物理移動が挙動を変えていないことの検証・Fable設計G2)。
 * buildHtmlReportDocument は多数の chrome.storage/fetch 依存を持つため、固定 fixture を
 * 与えて「例外を投げず HTML を返す」「主要セクションが出力に含まれる」ことを固定する。
 * ISO 日時など非決定な部分は正規表現で検知して個別に assert する(hash 完全一致はしない)。
 */
function installChromeStub() {
  globalThis.chrome = {
    runtime: {
      getURL: (p) => `chrome-extension://fake/${p}`,
      sendMessage: (_msg, cb) => {
        if (typeof cb === 'function') cb(null);
      },
      lastError: undefined
    },
    storage: {
      local: {
        get: vi.fn(async () => ({})),
        set: vi.fn(async () => {})
      }
    }
  };
  globalThis.fetch = vi.fn(async () => ({ ok: false }));
}

function makeDeps() {
  return {
    readOfficialEventDomBundleFromStorage: vi.fn(async () => null),
    resolveBroadcasterProfileModel: vi.fn(async () => null),
    withTimeout: (p) => p,
    readAllCommentsForLive: vi.fn(async () => []),
    yieldToBrowserPaint: vi.fn(async () => {}),
    getCachedAnonymousIdenticonDataUrl: vi.fn(() => ''),
    watchMetaSnapshot: null,
    inlinePassive: false
  };
}

function makeComments(n) {
  return Array.from({ length: n }, (_, i) => ({
    userId: String(1000 + (i % 3)),
    text: `コメント${i}`,
    capturedAt: Date.parse('2026-05-29T12:00:00.000Z') + i * 1000,
    commentNo: i + 1
  }));
}

// 視聴者のコメント 6 件(うち ID なし 1・自分 1)・配信者 1 件・来場のお知らせ 2 件・本文が空の行 1 件の記録。
function viewerParityRows() {
  const t0 = Date.parse('2026-05-29T12:00:00.000Z');
  return [
    { liveId: 'lv1', userId: '1001', text: 'こんばんは', capturedAt: t0 + 60_000 },
    { liveId: 'lv1', userId: '1002', text: 'わこつ', capturedAt: t0 + 120_000 },
    { liveId: 'lv1', userId: 'a:hash1', text: '初見です', capturedAt: t0 + 180_000 },
    { liveId: 'lv1', userId: 'a:hash2', text: 'きたよ', capturedAt: t0 + 200_000 },
    { liveId: 'lv1', userId: '1001', text: '888888', capturedAt: t0 + 240_000, selfPosted: true },
    { liveId: 'lv1', userId: null, text: 'IDなしのコメント', capturedAt: t0 + 250_000 },
    { liveId: 'lv1', userId: '999', text: 'ありがとう！', capturedAt: t0 + 260_000 }, // 配信者
    { liveId: 'lv1', userId: null, text: '「ゲーム」が好きな1人が来場しました', capturedAt: t0 },
    { liveId: 'lv1', userId: null, text: '「歌ってみた」が好きな2人が来場しました', capturedAt: t0 + 600_000 },
    { liveId: 'lv1', userId: '1003', text: '', capturedAt: t0 + 300_000 }
  ];
}

const snapshot = {
  url: 'https://live.nicovideo.jp/watch/lv1',
  title: 'テスト配信',
  broadcastTitle: 'テスト配信タイトル',
  broadcasterName: 'テスト配信者',
  broadcasterUserId: '999',
  startAtText: '2026年5月29日 12:00',
  thumbnailUrl: 'https://example.com/thumb.jpg',
  tags: ['タグ1', 'タグ2'],
  metas: [{ key: 'description', value: 'テスト説明' }],
  noopenerLinks: [],
  links: [],
  scripts: []
};

describe('buildHtmlReportDocument (characterization)', () => {
  beforeEach(() => {
    installChromeStub();
  });

  it('例外を投げずHTML文字列を返す', async () => {
    const html = await buildHtmlReportDocument(
      makeComments(5),
      snapshot,
      '',
      'lv1',
      'https://live.nicovideo.jp/watch/lv1',
      null,
      makeDeps()
    );
    expect(typeof html).toBe('string');
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html.endsWith('</html>')).toBe(true);
  });

  it('liveIdとタイトルが出力に含まれる', async () => {
    const html = await buildHtmlReportDocument(
      makeComments(3),
      snapshot,
      '',
      'lv1',
      'https://live.nicovideo.jp/watch/lv1',
      null,
      makeDeps()
    );
    expect(html).toContain('lv1');
    expect(html).toContain('テスト配信タイトル');
  });

  it('保存コメント数が実数と一致する', async () => {
    const html = await buildHtmlReportDocument(
      makeComments(7),
      snapshot,
      '',
      'lv1',
      'https://live.nicovideo.jp/watch/lv1',
      null,
      makeDeps()
    );
    expect(html).toMatch(/保存コメント数<\/th><td>7<\/td>/);
  });

  it('snapshotError があれば警告文言が出る', async () => {
    const html = await buildHtmlReportDocument(
      makeComments(1),
      snapshot,
      'スナップショット取得に失敗しました',
      'lv1',
      'https://live.nicovideo.jp/watch/lv1',
      null,
      makeDeps()
    );
    expect(html).toContain('スナップショット取得に失敗しました');
  });

  it('snapshotがnullでも記録コメントだけでレポートを組み立てる(degrade)', async () => {
    const html = await buildHtmlReportDocument(
      makeComments(2),
      null,
      'エラー',
      'lv1',
      'https://live.nicovideo.jp/watch/lv1',
      null,
      makeDeps()
    );
    expect(typeof html).toBe('string');
    expect(html).toContain('lv1');
  });

  it('マーケに埋め込むとき(embedForMarketing)はマーケ側にある章を出さず、コメント一覧・検索は残す', async () => {
    const html = await buildHtmlReportDocument(
      makeComments(4),
      snapshot,
      '',
      'lv1',
      'https://live.nicovideo.jp/watch/lv1',
      null,
      { ...makeDeps(), embedForMarketing: true }
    );
    expect(html).not.toContain('<header class="hero">');
    expect(html).not.toContain('id="sec-participation-lead"');
    expect(html).not.toContain('href="#sec-participation-lead"');
    expect(html).toContain('id="sec-all-comments"');
    expect(html).toContain('id="q"');
    expect(html).toContain('id="sec-user-summary"');
  });

  // チャンネル放送(watch/ch…)は ch の ID で保存される。レポートが lv だけを通していたため、
  // 保存済みのギフト参加・公式の来場/コメント数・来場推移を読まず、その章が空のまま出ていた。
  it('チャンネル放送(ch…)でもギフト参加と公式の来場・コメント数を読みにいく', async () => {
    const deps = makeDeps();
    await buildHtmlReportDocument(
      makeComments(3),
      { ...snapshot, url: 'https://live.nicovideo.jp/watch/ch2646485' },
      '',
      'ch2646485',
      'https://live.nicovideo.jp/watch/ch2646485',
      null,
      deps
    );
    expect(deps.readOfficialEventDomBundleFromStorage).toHaveBeenCalledWith('ch2646485');
    const getCalls = /** @type {any} */ (globalThis.chrome).storage.local.get.mock.calls.map((c) => c[0]);
    const askedKeys = getCalls.flatMap((k) => (Array.isArray(k) ? k : [k]));
    expect(askedKeys).toContain('nls_gift_users_ch2646485');
    expect(askedKeys).toContain('nls_giftusr_old_ch2646485'); // 2,000 人からあふれた古い人の置き場
    expect(askedKeys).toContain('nls_gift_events_ch2646485');
  });

  // マーケ分析に埋め込むと、内訳統計の「総コメント数」とマーケの「総コメント数」が同じ紙面に並ぶ。
  //   内訳統計だけ来場通知・空の行・配信者以外を全部数えていたので、同じ配信で 9 と 6 のように食い違っていた。
  it('内訳統計の総コメント数と本文の字数は、マーケ分析と同じく視聴者のコメントだけで数える', async () => {
    const rows = viewerParityRows();
    const html = await buildHtmlReportDocument(
      rows,
      snapshot,
      '',
      'lv1',
      'https://live.nicovideo.jp/watch/lv1',
      null,
      { ...makeDeps(), embedForMarketing: true }
    );
    const mkt = aggregateMarketingReport(rows, 'lv1', { broadcasterUserId: '999' });
    expect(mkt.totalComments).toBe(6);
    expect(html).toContain(`<tr><th>総コメント数</th><td colspan="2">${mkt.totalComments}</td></tr>`);
    expect(html).toContain('<tr><th>数値 ID（ログインユーザー）</th><td>3</td><td>50%</td></tr>');
    expect(html).toContain('<tr><th>匿名（184）</th><td>2</td><td>33.3%</td></tr>');
    expect(html).toContain('<tr><th>自分のコメント</th><td>1</td><td>16.7%</td></tr>');
    expect(html).toContain('<tr><th>その他（ID 未取得）</th><td>1</td><td>16.7%</td></tr>');
    expect(html).toContain(`<tr><th>本文の平均字数</th><td>${mkt.textStats.avgChars}</td></tr>`);
    expect(html).toContain('来場のお知らせと配信者のコメントは入れないのだ。');
    expect(html).toMatch(/保存コメント数<\/th><td>10<\/td>/); // 保存した行の数は今までどおり全部
  });

  // 本文の字数・累計字数は UTF-16 の .length で数えていて、「草🌱」が3字、「がんばれ👍🏻」が8字になっていた。
  it('本文の平均/中央値/最大字数と累計字数は、絵文字を見た目の1文字で数える', async () => {
    const t0 = Date.parse('2026-05-29T12:00:00.000Z');
    const rows = [
      { liveId: 'lv1', userId: '1001', text: '草🌱', capturedAt: t0 + 60_000 },
      { liveId: 'lv1', userId: '1001', text: 'がんばれ👍🏻', capturedAt: t0 + 120_000 },
      { liveId: 'lv1', userId: '1002', text: '🇯🇵応援してます', capturedAt: t0 + 180_000 },
      { liveId: 'lv1', userId: null, text: '👨‍👩‍👧', capturedAt: t0 + 240_000 }
    ];
    const html = await buildHtmlReportDocument(
      rows,
      snapshot,
      '',
      'lv1',
      'https://live.nicovideo.jp/watch/lv1',
      null,
      { ...makeDeps(), embedForMarketing: true }
    );
    // [2, 5, 7, 1] → 平均 3.75 / 中央 3.5 / 最大 7
    expect(html).toContain('<tr><th>本文の平均字数</th><td>3.75</td></tr>');
    expect(html).toContain('<tr><th>本文の中央値字数</th><td>3.5</td></tr>');
    expect(html).toContain('<tr><th>本文の最大字数</th><td>7</td></tr>');
    // ID の無い行の累計字数: 家族の絵文字 1 つは 1 字(.length だと 8)
    expect(html).toMatch(/<td>ID未取得（DOMに投稿者情報なし）<\/td>\s*<td>1<\/td>\s*<td>1（平均 1）<\/td>/);
  });

  // 「ユーザー別件数」は来場のお知らせと ID の無い行を「ID未取得」の1人にまとめて数えていた(上の記録で 5)。
  //   人の数は「コメントした人」・マーケの identifiedUsers と同じく ID のある人だけ(匿名 a: も1人ずつ)。
  //   ID の無い視聴者のコメントは表の「ID未取得」の1行に今までどおり残し、来場のお知らせは入れない。
  it('ユーザー別件数は ID のある人だけ数え、来場のお知らせを「ID未取得」の行に入れない', async () => {
    const rows = viewerParityRows();
    const html = await buildHtmlReportDocument(
      rows,
      snapshot,
      '',
      'lv1',
      'https://live.nicovideo.jp/watch/lv1',
      null,
      { ...makeDeps(), embedForMarketing: true }
    );
    const mkt = aggregateMarketingReport(rows, 'lv1', { broadcasterUserId: '999' });
    expect(mkt.identifiedUsers).toBe(4);
    expect(html).toContain(
      `<tr><th>ユーザー別件数</th><td>${mkt.identifiedUsers}（ID 未取得のコメント ${mkt.unattributedComments} 件は人数に入れない）</td></tr>`
    );
    // 「ID未取得」の行は ID の無い視聴者のコメント 1 件だけ(来場のお知らせ 2 件を足さない)
    expect(html).toMatch(/<td>ID未取得（DOMに投稿者情報なし）<\/td>\s*<td>1<\/td>\s*<td>9（平均 9）<\/td>/);
    // 匿名(a:)は今までどおり1人ずつの行
    expect(html.match(/<td>[^<]*（a:hash[12]）<\/td>/g) || []).toHaveLength(2);
  });

  // 「今回の放送のおさらい・漫画版」は番組統計(programStats)の値をそのまま出していた。読み込み前の 0 や古い値で、
  //   同じレポートの「来場者数」カード(500人)と食い違う「来場 0 人 / コメ 0 件」が出ていた。
  it('漫画版の来場・コメ・記録件数は、同じレポートの他の章と同じ決まりで出す', async () => {
    const rows = viewerParityRows();
    const build = (/** @type {any} */ programStats) =>
      buildHtmlReportDocument(
        rows,
        { ...snapshot, viewerCountFromDom: 500, officialCommentCount: 80 },
        '',
        'lv1',
        'https://live.nicovideo.jp/watch/lv1',
        null,
        { ...makeDeps(), readOfficialEventDomBundleFromStorage: vi.fn(async () => ({ programStats })) }
      );
    const leadVisitors = (/** @type {string} */ h) =>
      h.match(/mkt-participation-lead-card--visitors">[\s\S]*?__value">([^<]*)</)?.[1];

    const loading = await build({ watchCount: 0, commentCount: 0 });
    expect(leadVisitors(loading)).toBe('500人');
    expect(loading).toContain('来場 500 人 / コメ 80 件で着地タヌ');
    expect(loading).toContain('<div class="nl-manga-highlight__value">500 人</div><div class="nl-manga-highlight__label">来場者数</div>');
    expect(loading).not.toContain('来場 0 人');
    // 記録件数は「総コメント数」と同じ視聴者のコメント 6 件(来場のお知らせ・空の行・配信者を入れない。保存した行は 10)
    expect(loading).toContain('<tr><th>総コメント数</th><td colspan="2">6</td></tr>');
    expect(loading).toContain('こちらの記録は 6 件、捕捉率 8% です。');

    // watch ページの値が記録より小さい(古い)ときも、見えた一番大きい値
    const stale = await build({ watchCount: 300, commentCount: 60 });
    expect(leadVisitors(stale)).toBe('500人');
    expect(stale).toContain('来場 500 人 / コメ 80 件で着地タヌ');
  });
});

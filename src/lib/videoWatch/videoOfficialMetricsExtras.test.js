// videoOfficialMetricsExtras.test.js
// videoOfficialMetricsExtras.js の単体テスト（Muse 純関数 67 件を Vitest へ移植）。

import { describe, expect, it } from 'vitest';
import {
  MISSING_CONCEPT,
  createEmptyOfficialMetrics,
  extractHypePointsFromText,
  extractPlatformExtrasFromText,
  mergeOfficialMetrics,
  parseCompactMetricCount,
} from './videoOfficialMetricsExtras.js';

const test = it;
const assert = {
  equal: (a, b, msg) => (msg ? expect(a, msg).toBe(b) : expect(a).toBe(b)),
  deepEqual: (a, b, msg) => (msg ? expect(a, msg).toEqual(b) : expect(a).toEqual(b)),
  ok: (a, msg) => (msg ? expect(a, msg).toBeTruthy() : expect(a).toBeTruthy()),
  strictEqual: (a, b, msg) => (msg ? expect(a, msg).toBe(b) : expect(a).toBe(b)),
  notEqual: (a, b, msg) => (msg ? expect(a, msg).not.toBe(b) : expect(a).not.toBe(b)),
};

describe('videoOfficialMetricsExtras (Muse 純関数)', () => {

// ---- parseCompactMetricCount: 正常系（表形式で1件ずつテスト化する） ----
const parseOkCases = [
  ['プレーンな整数', '5650', 5650],
  ['カンマ区切り', '5,650', 5650],
  ['万単位（小数あり）', '4.6万', 46000],
  ['万単位（整数）', '12万', 120000],
  ['億単位', '1.2億', 120000000],
  ['兆単位', '1.5兆', 1500000000000],
  ['K単位', '12.3K', 12300],
  ['K単位（小文字）', '12.3k', 12300],
  ['M単位', '1.5M', 1500000],
  ['B単位', '2.1B', 2100000000],
  ['全角数字', '５６５０', 5650],
  ['全角数字＋全角カンマ', '５，６５０', 5650],
  ['全角の万表記', '４.６万', 46000],
  ['前後の空白を吸収', '  5,650  ', 5650],
  ['数値と単位の間の空白を吸収', '4.6 万', 46000],
  ['末尾の「件」を読み飛ばす', '5650件', 5650],
  ['末尾の「回」を読み飛ばす', '120回', 120],
  ['実測の0はnullと区別して0を返す', '0', 0],
  ['0件も0を返す', '0件', 0],
  ['0万も0を返す', '0万', 0],
  ['数値入力（整数）', 5650, 5650],
  ['数値入力（0）', 0, 0],
];
for (const [name, input, expected] of parseOkCases) {
  test(`parseCompactMetricCount 正常系: ${name}`, () => {
    assert.equal(parseCompactMetricCount(input), expected);
  });
}

// ---- parseCompactMetricCount: 異常系はすべて null ----
const parseNullCases = [
  ['空文字列', ''],
  ['空白のみ', '   '],
  ['null', null],
  ['undefined', undefined],
  ['負数（文字列）', '-100'],
  ['負数（万単位）', '-1.2万'],
  ['負数（数値）', -5],
  ['NaN', Number.NaN],
  ['Infinity', Number.POSITIVE_INFINITY],
  ['読めない文字列', 'abc'],
  ['単位のみ', '万'],
  ['単位なしの小数は曖昧なためnull', '1.5'],
  ['オブジェクト', {}],
  ['真偽値', true],
];
for (const [name, input] of parseNullCases) {
  test(`parseCompactMetricCount 異常系: ${name}`, () => {
    assert.equal(parseCompactMetricCount(input), null);
  });
}

// ---- extractHypePointsFromText ----
test('extractHypePointsFromText: 日本語表記から抽出する', () => {
  assert.equal(extractHypePointsFromText('5650 ハイプポイント'), 5650);
});

test('extractHypePointsFromText: カンマ区切りの英語表記から抽出する', () => {
  assert.equal(extractHypePointsFromText('5,650 hype points'), 5650);
});

test('extractHypePointsFromText: 万単位を展開して抽出する', () => {
  assert.equal(extractHypePointsFromText('1.2万 ハイプポイント'), 12000);
});

test('extractHypePointsFromText: K単位を展開して抽出する', () => {
  assert.equal(extractHypePointsFromText('12.3K hype points'), 12300);
});

test('extractHypePointsFromText: ラベル先行＋コロン形式から抽出する', () => {
  assert.equal(extractHypePointsFromText('ハイプポイント: 300'), 300);
});

test('extractHypePointsFromText: 0ポイントは0を返す', () => {
  assert.equal(extractHypePointsFromText('0 ハイプポイント'), 0);
});

test('extractHypePointsFromText: 順位だけの文言からは誤抽出しない（スペースあり）', () => {
  assert.equal(extractHypePointsFromText('ハイプ ランク 第 1 位'), null);
});

test('extractHypePointsFromText: 順位だけの文言からは誤抽出しない（スペースなし）', () => {
  assert.equal(extractHypePointsFromText('ハイプランク第1位'), null);
});

test('extractHypePointsFromText: 周囲に順位があってもポイント数は正しく抽出する', () => {
  assert.equal(extractHypePointsFromText('ハイプランク 第2位 / 4,200 ハイプポイント'), 4200);
});

test('extractHypePointsFromText: 空・null・数値なしはnull', () => {
  assert.equal(extractHypePointsFromText(''), null);
  assert.equal(extractHypePointsFromText(null), null);
  assert.equal(extractHypePointsFromText('ハイプポイント'), null);
});

// ---- extractPlatformExtrasFromText ----
test('extractPlatformExtrasFromText: ニコニコのいいね／マイリスト／ニコニ広告／ギフト', () => {
  const result = extractPlatformExtrasFromText(
    'niconico',
    'いいね 1,200 マイリスト 340 ニコニ広告 56 ギフト 7',
  );
  assert.deepEqual(result, {
    likes: 1200,
    bookmarks: 340,
    gifts: 7,
    ads: 56,
    shares: null,
    extras: {},
  });
});

test('extractPlatformExtrasFromText: ニコニコの数値先行形式と万単位', () => {
  const result = extractPlatformExtrasFromText('ニコニコ動画', '1.2万 いいね / 500 マイリスト');
  assert.equal(result.likes, 12000);
  assert.equal(result.bookmarks, 500);
});

test('extractPlatformExtrasFromText: ツイキャス録画のアイテム／お茶爆／サポーター', () => {
  const result = extractPlatformExtrasFromText(
    'ツイキャス録画',
    'アイテム 12 お茶爆 3 サポーター 45人',
  );
  assert.equal(result.gifts, 12);
  assert.deepEqual(result.extras, { ochabaku: 3, supporters: 45 });
});

test('extractPlatformExtrasFromText: TikTokのシェア／保存／いいね', () => {
  const result = extractPlatformExtrasFromText('tiktok', 'いいね 3.4万 シェア 890 保存 2.3万');
  assert.equal(result.likes, 34000);
  assert.equal(result.shares, 890);
  assert.equal(result.bookmarks, 23000);
});

test('extractPlatformExtrasFromText: TikTokの英語ラベル（shares / saved）', () => {
  const result = extractPlatformExtrasFromText('tiktok', '1,200 shares / 340 saved');
  assert.equal(result.shares, 1200);
  assert.equal(result.bookmarks, 340);
});

test('extractPlatformExtrasFromText: 0件はnullではなく0として拾う', () => {
  const result = extractPlatformExtrasFromText('niconico', 'いいね 0 マイリスト 0');
  assert.equal(result.likes, 0);
  assert.equal(result.bookmarks, 0);
});

test('extractPlatformExtrasFromText: 空テキストは全てnull＋空extras', () => {
  assert.deepEqual(extractPlatformExtrasFromText('youtube', ''), {
    likes: null,
    bookmarks: null,
    gifts: null,
    ads: null,
    shares: null,
    extras: {},
  });
  assert.deepEqual(extractPlatformExtrasFromText('youtube', null).extras, {});
});

test('extractPlatformExtrasFromText: 無関係な文章からは誤爆しない', () => {
  const result = extractPlatformExtrasFromText('abema', '来週の放送予定をお知らせします');
  assert.equal(result.likes, null);
  assert.equal(result.shares, null);
  assert.deepEqual(result.extras, {});
});

// ---- mergeOfficialMetrics ----
test('mergeOfficialMetrics: 新しい非負整数で更新する', () => {
  const merged = mergeOfficialMetrics({ views: 100, likes: null }, { views: 250, likes: 10 });
  assert.equal(merged.views, 250);
  assert.equal(merged.likes, 10);
});

test('mergeOfficialMetrics: 既存の数値をnullで潰さない', () => {
  const merged = mergeOfficialMetrics({ views: 100 }, { views: null });
  assert.equal(merged.views, 100);
});

test('mergeOfficialMetrics: incomingの0は実測として更新する', () => {
  const merged = mergeOfficialMetrics({ views: 100 }, { views: 0 });
  assert.equal(merged.views, 0);
});

test('mergeOfficialMetrics: missingConceptは数値で上書きしない', () => {
  const merged = mergeOfficialMetrics(
    { hype: MISSING_CONCEPT },
    { hype: 5650 },
  );
  assert.equal(merged.hype, MISSING_CONCEPT);
});

test('mergeOfficialMetrics: incomingのmissingConceptで既存の数値を潰さない', () => {
  const merged = mergeOfficialMetrics({ views: 100 }, { views: MISSING_CONCEPT });
  assert.equal(merged.views, 100);
});

test('mergeOfficialMetrics: baseに無いキーへはmissingConceptを取り込める', () => {
  const merged = mergeOfficialMetrics({}, { hype: MISSING_CONCEPT });
  assert.equal(merged.hype, MISSING_CONCEPT);
});

test('mergeOfficialMetrics: 負数・小数・文字列などの不正値は無視する', () => {
  const merged = mergeOfficialMetrics(
    { views: 100, likes: 5 },
    { views: -1, likes: 2.5, comments: '300' },
  );
  assert.equal(merged.views, 100);
  assert.equal(merged.likes, 5);
  assert.equal(merged.comments, null);
});

test('mergeOfficialMetrics: extrasはキー単位でマージしnullで潰さない', () => {
  const merged = mergeOfficialMetrics(
    { extras: { ochabaku: 3, supporters: 45 } },
    { extras: { ochabaku: null, supporters: 50, followers: 9 } },
  );
  assert.deepEqual(merged.extras, { ochabaku: 3, supporters: 50, followers: 9 });
});

test('mergeOfficialMetrics: extras内のmissingConceptも保護する', () => {
  const merged = mergeOfficialMetrics(
    { extras: { bits: MISSING_CONCEPT } },
    { extras: { bits: 100 } },
  );
  assert.equal(merged.extras.bits, MISSING_CONCEPT);
});

test('mergeOfficialMetrics: 元のオブジェクトを変更しない（非破壊）', () => {
  const base = { views: 100, extras: { ochabaku: 3 } };
  const incoming = { views: 200, extras: { ochabaku: 4 } };
  const merged = mergeOfficialMetrics(base, incoming);
  assert.equal(base.views, 100);
  assert.equal(base.extras.ochabaku, 3);
  assert.equal(merged.views, 200);
  assert.notEqual(merged, base);
  assert.notEqual(merged.extras, base.extras);
});

test('mergeOfficialMetrics: 不正な入力でも例外を投げず空スキーマを返す', () => {
  assert.deepEqual(mergeOfficialMetrics(null, undefined), createEmptyOfficialMetrics());
  assert.deepEqual(mergeOfficialMetrics('x', 42), createEmptyOfficialMetrics());
});

test('mergeOfficialMetrics: 未指定キーはnullで補完される', () => {
  const merged = mergeOfficialMetrics({ views: 1 }, {});
  assert.equal(merged.comments, null);
  assert.equal(merged.hype, null);
  assert.deepEqual(merged.extras, {});
});

// ---- 統合: パース結果をマージする流れ ----
test('統合: ハイプ抽出とextras抽出の結果を既存指標へ安全にマージできる', () => {
  const base = { views: 1000, hype: null, likes: 10, extras: {} };
  const incoming = {
    hype: extractHypePointsFromText('1.2万 ハイプポイント'),
    ...extractPlatformExtrasFromText('niconico', 'いいね 99 ギフト 2'),
  };
  const merged = mergeOfficialMetrics(base, incoming);
  assert.equal(merged.views, 1000); // incomingに無いキーは保持
  assert.equal(merged.hype, 12000);
  assert.equal(merged.likes, 99);
  assert.equal(merged.gifts, 2);
});
});

/**
 * v0.1.2263: YouTube 動画のマーケHTML「Invalid string length」の再現と予算。
 * 動画のコメントは投稿日が「1日前」〜「19年前」にわたる。時間の流れの列(速さ・笑い・気分)が
 * 30秒/1分ごとに何百万点にもなり、笑い密度の SVG が 15億文字を作って落ちていた。
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { buildCommentVelocityTimeline, buildLaughterDensityTimeline } from '../commentVelocityTimeline.js';
import { scoreSentimentTimeline } from '../commenterCulturalAnalytics.js';
import {
  marketingSpanDisplay,
  MARKETING_SERIES_MAX_BUCKETS,
  capSeriesPoints,
  maxOfList,
  seriesBucketMs
} from '../marketingTimeSpan.js';
import { ytVideoCommentsFromInnertube } from '../youtube/ytVideoWatchMeta.js';
import { videoCommentRowsForStore } from '../videoWatch/videoCommentRows.js';

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-26T10:37:00+09:00');
const TEXTS = ['草', 'www', 'すごい', 'かわいい', 'えっ', '8888', 'なんで？', '最高', 'こんにちは', 'ワロタ'];

/** @param {number} spanDays @param {number} count */
function spreadComments(spanDays, count) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const at = NOW - Math.round((spanDays * DAY * i) / Math.max(1, count - 1));
    out.push({
      id: `c${i}`,
      liveId: 'yt-video-long',
      text: TEXTS[i % TEXTS.length],
      userId: `UC${String(i % 37).padStart(22, 'x')}`,
      nickname: `viewer${i % 37}`,
      capturedAt: at,
      ytKind: 'text',
      ytPlatform: 'youtube',
    });
  }
  return out.sort((a, b) => a.capturedAt - b.capturedAt);
}

/** 書き出しと同じ順で: 集計 → HTML。落ちず、大きさと時間が上限の中 */
/** @param {any[]} comments */
function exportHtml(comments) {
  const started = performance.now();
  const report = aggregateMarketingReport(comments, 'yt-video-long');
  const html = buildMarketingDashboardHtml(report, { platform: 'youtube', commentsForAnalytics: comments });
  return { html, ms: performance.now() - started };
}

describe('時間の流れの列の点の数の上限 (marketingTimeSpan.js)', () => {
  it('配信の長さの見せ方: 7日以内は「N分」、それより長いと「コメントの期間 X年Y日」', () => {
    expect(marketingSpanDisplay(185)).toEqual({ long: false, text: '185分', value: '185', label: '分' });
    expect(marketingSpanDisplay(7 * 24 * 60).long).toBe(false);
    expect(marketingSpanDisplay(9_856_800)).toEqual({ long: true, text: 'コメントの期間 18年275日', value: '18年275日', label: 'コメントの期間' });
    expect(marketingSpanDisplay(30 * 24 * 60).value).toBe('30日');
  });
  it('ライブ(24時間まで・1分ごと / 12時間まで・30秒ごと)は今までと同じ細かさ', () => {
    expect(seriesBucketMs(6 * 3_600_000, 60_000)).toBe(60_000);
    expect(seriesBucketMs(23.9 * 3_600_000, 60_000)).toBe(60_000);
    expect(seriesBucketMs(11.9 * 3_600_000, 30_000)).toBe(30_000);
  });
  it('何年にもわたる幅は1点の幅を広げ、点の数はいつも上限まで', () => {
    for (const days of [2, 22, 400, 1460, 4014, 6570, 20_000]) {
      for (const base of [30_000, 60_000]) {
        const span = days * DAY;
        const b = seriesBucketMs(span, base);
        expect(Math.floor(span / b) + 1).toBeLessThanOrEqual(MARKETING_SERIES_MAX_BUCKETS);
      }
    }
  });
  it('maxOfList は百万点でも落ちない / capSeriesPoints は上限まで間引く', () => {
    const big = new Array(2_000_000).fill(0);
    big[1_234_567] = 42;
    expect(maxOfList(big)).toBe(42);
    expect(maxOfList([])).toBe(1);
    expect(capSeriesPoints(big).length).toBe(MARKETING_SERIES_MAX_BUCKETS);
    expect(capSeriesPoints([1, 2, 3])).toEqual([1, 2, 3]);
  });
  it('4つの時間の流れの関数は、どれも点の数が上限まで(18年分のコメント)', () => {
    const comments = spreadComments(18 * 365, 20);
    const v = buildCommentVelocityTimeline(comments, { bucketMs: 60_000 });
    const l = buildLaughterDensityTimeline(comments, { bucketMs: 30_000 });
    const s = scoreSentimentTimeline(comments, { bucketMs: 60_000 });
    const r = aggregateMarketingReport(comments, 'yt-video-long');
    expect(v.buckets.length).toBeLessThanOrEqual(MARKETING_SERIES_MAX_BUCKETS);
    expect(l.buckets.length).toBeLessThanOrEqual(MARKETING_SERIES_MAX_BUCKETS);
    expect(s.buckets.length).toBeLessThanOrEqual(MARKETING_SERIES_MAX_BUCKETS);
    expect(r.timeline.length).toBeLessThanOrEqual(7 * 24 * 60 + 1);
    expect(v.bucketMs).toBeGreaterThan(60_000);
    expect(v.buckets.reduce((a, b) => a + b.count, 0)).toBe(20);
    expect(l.buckets.reduce((a, b) => a + b.total, 0)).toBe(20);
    expect(s.buckets.reduce((a, b) => a + b.total, 0)).toBe(20);
  });
  it('7日以内(ライブ)は見出しに幅の説明を出さない(今までと同じ)', () => {
    const t0 = NOW - 3 * 3_600_000;
    const comments = Array.from({ length: 300 }, (_, i) => ({ id: `l${i}`, liveId: 'lv1', capturedAt: t0 + i * 30_000, text: i % 4 ? 'www' : 'こんばんは', userId: `u${i % 11}`, nickname: 'n' }));
    const { html } = exportHtml(comments);
    expect(html).not.toContain('新しい側7日分');
    expect(html).toContain('水色＝1分ごとのコメント件数 / オレンジ点線＝5分移動平均');
    expect(html).toContain('30 秒粒度で');
  });
  it('ライブの長さなら、列は今までと同じ(1分ごと・30秒ごと)', () => {
    const t0 = NOW - 3 * 3_600_000;
    const comments = Array.from({ length: 500 }, (_, i) => ({ capturedAt: t0 + i * 20_000, text: i % 3 ? 'w' : 'a', userId: `u${i % 9}` }));
    const v = buildCommentVelocityTimeline(comments, { bucketMs: 60_000 });
    const l = buildLaughterDensityTimeline(comments, { bucketMs: 30_000 });
    expect(v.bucketMs).toBe(60_000);
    expect(l.bucketMs).toBe(30_000);
    expect(v.buckets.length).toBe(Math.floor((499 * 20_000) / 60_000) + 1);
    expect(v.buckets[10].minute).toBe(10);
  });
});

describe('YouTube 動画のマーケHTML: 長い幅のコメントでも落ちない (Invalid string length)', () => {
  for (const [label, days, count] of /** @type {const} */ ([
    ['22日', 22, 20],
    ['4年', 4 * 365, 20],
    ['11年(実データの 1日前〜11年前)', 4014, 20],
    ['18年', 18 * 365, 200],
  ])) {
    it(`${label}・${count}件: 例外なし・HTML は 8MB 未満・5秒未満`, () => {
      const comments = spreadComments(days, count);
      const { html, ms } = exportHtml(comments);
      expect(html.length).toBeLessThan(8_000_000);
      expect(ms).toBeLessThan(5000);
      expect(html).toContain('</html>');
      if (days > 7) expect(html).toContain('id="mkt-velocity"');
    });
  }

  it('公開キャプチャ mlfY1WYFpEc (1年前〜19年前) の行で、書き出しが落ちない', () => {
    const page = JSON.parse(
      readFileSync(join(import.meta.dirname, '../youtube/fixtures/real-dom/mlfY1WYFpEc.comments-page1.json'), 'utf8')
    );
    // 本文は ytVideoCommentsFromInnertube が同じ記録(commentEntityPayload)から返す
    const parsed = ytVideoCommentsFromInnertube(page, { nowMs: NOW });
    expect(parsed.every((c) => typeof c.text === 'string' && c.text.length > 0)).toBe(true);
    const rows = videoCommentRowsForStore(parsed, { videoId: 'mlfY1WYFpEc', platform: 'youtube', nowMs: NOW });
    expect(rows.length).toBeGreaterThanOrEqual(10);
    const ats = rows.map((r) => r.recordedAt);
    expect(Math.max(...ats) - Math.min(...ats)).toBeGreaterThan(15 * 365 * DAY);
    const comments = rows.map((r) => ({
      id: r.id,
      liveId: 'mlfY1WYFpEc',
      text: r.text,
      userId: r.channelId,
      nickname: r.name,
      capturedAt: r.recordedAt,
      ytKind: 'text',
      ytPlatform: 'youtube',
    }));
    const { html, ms } = exportHtml(comments);
    expect(html.length).toBeLessThan(8_000_000);
    expect(ms).toBeLessThan(5000);
    // 速さ・笑い・気分はコメント全部で描く(7日の窓で消えない)・見出しの下に1点の幅を書く
    expect(html).toContain('id="mkt-velocity"');
    expect(html).toContain('id="mkt-sentiment"');
    expect(html).toMatch(/速さ・笑い・気分はコメント全部を\d+(日|時間)ごとに、沈黙・疲れは新しい側7日分/);
  });
});

/** v0.1.2263 (りんく「すべてのサービスに」): 同じ1本の道(buildMarketingDashboardHtml)を、動画・録画のあるサービス全部で確かめる */
const VIDEO_PLATFORMS = /** @type {const} */ ([
  ['youtube', 'youtube'],
  ['niconico', ''],
  ['twitch', 'twitch'],
  ['kick', 'kick'],
  ['twitcasting', 'twitcasting'],
  ['abema', 'abema'],
  ['tiktok', 'tiktok'],
]);

describe.each(VIDEO_PLATFORMS)('%s: 動画・録画のマーケHTML(長い幅)とライブ(今までと同じ)', (platform, ytPlatform) => {
  /** @param {any[]} list */
  const tag = (list) => list.map((c) => ({ ...c, liveId: `${platform}-v`, ...(ytPlatform ? { ytPlatform } : { ytPlatform: undefined }) }));
  /** @param {any[]} comments */
  const build = (comments) => {
    const t = performance.now();
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, `${platform}-v`), { platform, commentsForAnalytics: comments });
    return { html, ms: performance.now() - t };
  };

  it('4年・11年・18年にわたるコメントでも落ちず、速さ・気分のグラフはコメント全部で出る', () => {
    for (const days of [4 * 365, 4014, 18 * 365]) {
      const { html, ms } = build(tag(spreadComments(days, 60)));
      expect(html.length).toBeLessThan(8_000_000);
      expect(ms).toBeLessThan(5000);
      expect(html).toContain('id="mkt-velocity"');
      expect(html).toContain('id="mkt-sentiment"');
      expect(html).toMatch(/速さ・笑い・気分はコメント全部を\d+(日|時間)ごとに、沈黙・疲れは新しい側7日分/);
    }
  });

  it('古い動画(11年)の見出し・カードに、何百万分・何万時間のような数を出さない(コメントの期間は年・日)', () => {
    const { html } = build(tag(spreadComments(4014, 60)));
    const text = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
    const absurd = [...text.matchAll(/([\d,]+)\s*(分|時間)/g)].filter((m) => {
      const n = Number(m[1].replace(/,/g, ''));
      return m[2] === '分' ? n > 7 * 24 * 60 : n > 7 * 24;
    });
    expect(absurd.map((m) => m[0])).toEqual([]);
    expect(html).toMatch(/<span class="mkt-hero-stat__val">10年\d+日<\/span><span class="mkt-hero-stat__label">コメントの期間<\/span>/);
  });

  it('ライブの長さ(3時間)は、1分・30秒ごとのまま・見出しに幅の説明なし', () => {
    const t0 = NOW - 3 * 3_600_000;
    const live = tag(Array.from({ length: 400 }, (_, i) => ({ id: `l${i}`, capturedAt: t0 + i * 27_000, text: i % 3 ? 'www' : 'すごい', userId: `u${i % 13}`, nickname: 'n' })));
    const { html } = build(live);
    expect(html).not.toContain('新しい側7日分');
    expect(html).toContain('水色＝1分ごとのコメント件数 / オレンジ点線＝5分移動平均');
    expect(html).toContain('30 秒粒度で');
    expect(html).toContain('を 1 分粒度で時系列表示');
    // 見出しの長さは今まで通り「N分」
    expect(html).toMatch(/<span class="mkt-hero-stat__val">\d+<\/span><span class="mkt-hero-stat__label">分<\/span>/);
    expect(html).not.toContain('コメントの期間');
  });
});

describe('7日以内のライブは master(58ca7e488 と同じ列の作り)と同じ出力 (v0.1.2265)', () => {
  const minute = 60_000;
  // 期待値は marketingLiveMaster2265.snapshot.json。速さ・笑い・気分の点(v/l/s)は master(v0.1.2265)のまま。
  //   プラットフォーム HTML の大きさ・ハッシュは v0.1.2295 で「時間帯ごとの空気の変化」を足した出力に更新した。
  //   v0.1.2315 で、暖色の地で読める文字の濃さ・KPI の但し書きの分け方にした出力へ更新した(点の v/l/s は変えていない)。
  //   v0.1.2323 で、話題を先に出し気持ち・キーワードの棒を足した出力へ更新した(点の v/l/s は変えていない)。
  //   v0.1.2345 で、サマリーに全体の割合を戻し視聴維持率の記録窓を直した出力へ更新した(点の v/l/s は変えていない)。
  //   感情色の統一で HTML の色と曲線の縁だけ更新した。点の v/l/s と各種予算は変えていない。
  //   感情色を温度の順(青→水色→緑→黄→橙→赤)に並べ替え、HTML の色だけ更新した。点の v/l/s と各種予算は変えていない。
  //   場の空気の帯の中を中身の気持ちの色で塗り分け、凡例に内訳を足した出力へ更新した。点の v/l/s と各種予算は変えていない。
  //   2026-12-08 気持ちの色を赤(ポジティブ)・灰・青(ネガティブ)の3色にした出力へ更新した。点の v/l/s と各種予算は変えていない。
  //   2026-12-08 応援者の章に人ごとの赤・青のゲージ(CSS)を足した出力へ更新した。点の v/l/s は変えていない。
  //   2026-12-08 場の空気の温度計に3人の顔と今の言葉の位置を足した出力へ更新した。点の v/l/s は変えていない。
  //   2026-12-09 気持ちの曲線を吹き出しと同じ判定にしたので、曲線(s)と HTML だけ更新した。速さ(v)と笑い(l)は変えていない。
  //   2026-12-11 応援ちくらんの来た日数を日本時間で数えるようにしたので、7日の HTML の応援者の並びだけ更新した。点の v/l/s は変えていない。
  //   2026-12-13 場の空気の言葉を温度計の外へ出し針1本にした(言葉が針を隠していた)出力へ更新した。点の v/l/s は変えていない。
  //   2026-12-13 一言まとめのコピーが失敗したときに別の方法で写すようにしたので、HTML のコピー用の短いスクリプトだけ更新した。点の v/l/s は変えていない。
  //   2026-12-15 マーケの 184 の母数を「userId のある行」にしたので、埋め込み JSON の is184.knownCount だけ変わった HTML へ更新した。点の v/l/s は変えていない。
  //   2026-12-15 アカウント種別を公式の定義(0=一般・1=プレミアム)で読むようにし、種別の分からない人に accountStatus 0 を付けなくしたので、埋め込み JSON の人ごとの "accountStatus":0 だけ消えた HTML へ更新した(付け直すと24出力すべて旧ハッシュと一致)。点の v/l/s は変えていない。
  //   2026-12-16 KPI の「配信時間」を HTML レポートと同じ「記録できた区間の長さ」にしたので、その見出しだけ変わった HTML へ更新した(見出しを戻すと24出力すべて旧ハッシュと一致)。点の v/l/s は変えていない。
  //   2026-12-23 「前向きなコメント」の章を足した出力へ更新した(章と CSS 1行を抜き、章の番号を戻すと24出力すべて旧ハッシュと一致)。点の v/l/s は変えていない。
  //   2026-12-23 レポートの計器で見つけた言葉と単位の直し(開発者向けの言葉・有料の印・サービスごとの単位・書き出した時刻)を入れた HTML へ更新した。点の v/l/s は変えていない。
  //   2026-12-24 暖色の地に溶けていたフォローの章の見出しと凡例の色を足した出力へ更新した(CSS の2つの指定を抜くと24出力すべて旧ハッシュと一致)。点の v/l/s は変えていない。
  //   2026-12-24 顔の画像が読めないときの代わりの絵を1か所(faceOnError.js)にまとめた出力へ更新した(顔の onerror を除くと24出力すべて master と一致)。点の v/l/s は変えていない。
  //   2026-12-24 読めない顔の絵を head のスクリプト1つで描くようにした出力へ更新した(24出力とも同じ7,763字だけ増えた=スクリプトの分)。点の v/l/s は変えていない。
  //   2026-12-24 読めない顔を利用者 ID で決めるスクリプトにした出力へ更新した(24出力とも同じ3914字だけ減った=スクリプトが286字増え、山の一覧の顔40個が行ごとに持っていた絵とスクリプトをやめた分)。点の v/l/s は変えていない。
  //   2026-12-28 「コメントが集まった時間」の説明を、書かれた時刻だと分かる文にし、スマホで重なっていた棒の時刻を1つおきにした出力へ更新した(文と CSS 1行を戻すと24出力すべて旧ハッシュと一致)。点の v/l/s は変えていない。
  //   2026-12-28 24時間を超える配信の「コメントが集まった時間」の山に日付を付けた(「11/26 10:37」・柱は日付と時刻の2段)ので、7日(10080分)の6出力だけ更新した(山の名前と文の日付を外すと6出力すべて旧ハッシュと一致。24時間以内の120/720/1440分は1文字も変わらない)。点の v/l/s は変えていない。
  //   2026-12-29 受取（推定）の注記を、そのサービスの単位で書くようにした(TikTok は「件数と pt だけ」→「件数とコインだけ」)ので、TikTok の4出力だけ更新した(その1文を戻すと4出力すべて旧ハッシュと一致。ほかのサービスの20出力は1文字も変わらない)。点の v/l/s は変えていない。
  //   2026-12-29 「コメント本文・属性の傾向」のカードの開発用の名前をやめた(「自分投稿（selfPosted）」→「自分のコメント」、「平均文字数（trim）」→「平均文字数」)ので、24出力すべて更新した(その2つの見出しを戻すと24出力すべて旧ハッシュと一致)。点の v/l/s は変えていない。
  //   2026-12-29 ギフトの履歴の棒グラフを、スマホの幅で「合計」まで収まる表にしたので、24出力すべて更新した(CSS の6行を戻すと24出力すべて旧ハッシュと一致)。点の v/l/s は変えていない。
  //   2026-12-29 詳しい分析の注記・見出しから開発用の名前と社内の番号をやめた(「（ラテラル分析 L2）」などを外し、「初コメント → 2 コメント目 latency」→「…までの間隔」、「「base 40 名」」→「40 名」、「（schemaVersion・report 形式）」を外した)ので、24出力すべて更新した(その字を戻すと24出力すべて旧ハッシュと一致)。点の v/l/s は変えていない。
  //   2026-12-31 狭い幅で表を520pxに広げる指定をやめ、曜日×時間帯の表だけを横に動かせるようにした出力へ更新した(CSS 3行と表の囲みの名前を戻すと24出力すべて旧ハッシュと一致)。点の v/l/s は変えていない。
  //   ライブ同士を比べると、どちらも同じように変わったときに気づけない(Codex 指摘)ので、master の実出力と比べる。
  //   「ローカル勢い」などは書き出した時刻で変わるので、master で作ったときと同じ時刻に止めて比べる。
  //   時間帯の見出しは PC の時間帯でも変わる(CI は UTC)ので、master で作ったときと同じ日本時間で比べる。
  const prevTz = process.env.TZ;
  beforeAll(() => { process.env.TZ = 'Asia/Tokyo'; vi.useFakeTimers({ now: Date.parse('2026-12-04T12:00:00+09:00'), toFake: ['Date'] }); });
  afterAll(() => { vi.useRealTimers(); if (prevTz === undefined) delete process.env.TZ; else process.env.TZ = prevTz; });
  const snapshot = JSON.parse(readFileSync(join(process.cwd(), 'src/lib/platform/marketingLiveMaster2265.snapshot.json'), 'utf8'));
  expect(snapshot._meta?.commit).toBeTruthy();
  expect(snapshot._meta?.tz).toBe('Asia/Tokyo');
  const hash = (/** @type {string} */ s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
  const rows = (/** @type {number} */ minutes, n = 400) => Array.from({ length: n }, (_, i) => ({
    id: `c${i}`, liveId: 'lv1', text: i % 3 ? 'w草' : 'すごい', userId: `u${i % 40}`, nickname: `n${i % 40}`,
    capturedAt: NOW + Math.floor((i / (n - 1)) * minutes * minute),
  }));
  it.each([120, 720, 1440, 10080])('%s分: 速さ・笑い・気分の1点の幅と点の数が master と同じ', (minutes) => {
    const c = rows(minutes);
    const v = buildCommentVelocityTimeline(c, { bucketMs: 60_000, rollingWindowMin: 5, contentKind: 'live' });
    const l = buildLaughterDensityTimeline(c, { bucketMs: 30_000, contentKind: 'live' });
    const s = scoreSentimentTimeline(c, { bucketMs: 60_000, contentKind: 'live' });
    const want = snapshot[String(minutes)];
    expect([v.bucketMs, v.buckets.length, hash(JSON.stringify(v))]).toEqual(want.v);
    expect([l.bucketMs, l.buckets.length, hash(JSON.stringify(l))]).toEqual(want.l);
    expect([s.bucketMs, s.buckets.length, hash(JSON.stringify(s))]).toEqual(want.s);
  });
  // v0.1.2265: Kick / ツイキャスは応援の呼び方(KICKs・アイテム)だけ master と違う。系列の点は同じ。
  it.each(['nicolive', 'youtube', 'twitch', 'tiktok', 'abema', 'showroom'].flatMap(
    (p) => [120, 720, 1440, 10080].map((m) => /** @type {[string, number]} */ ([p, m])),
  ))('%s %s分: マーケHTML が master と1文字も変わらない(大きさ・ラベルも)', (platform, minutes) => {
    const c = rows(minutes);
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(c, 'lv1', { contentKind: 'live' }), {
      platform, commentsForAnalytics: c, contentKind: 'live',
    }).replace(/\d{4}\/\d{1,2}\/\d{1,2} \d{1,2}:\d{2}:\d{2}/g, 'T').replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, 'Z');
    expect([html.length, hash(html)]).toEqual(snapshot[String(minutes)][platform]);
  });
  it('7日ちょうどのライブの HTML は master と同じ大きさ(5MB を超えない)', () => {
    expect(snapshot['10080'].nicolive[0]).toBeLessThan(3_000_000);
  });

  it('keeps the established video window when one far-future row is present', async () => {
    const { boundCommentsToTimeWindow } = await import('../marketingTimeSpan.js');
    const rows = [0, 1, 2, 90 * 1440].map((min) => ({ capturedAt: NOW + min * minute }));
    expect(boundCommentsToTimeWindow(rows).comments).toEqual(rows.slice(0, 3));
  });

  // v0.1.2265: 7日を超えるライブ記録(同じ鍵に何週間もたまったとき)は、動画と同じく点の数を上限に収める
  it.each([10081, 11520, 30 * 1440, 400 * 1440])('caps live series beyond 7 days (%s minutes)', (minutes) => {
    const comments = [0, minutes * minute].map((offsetMs, i) => ({
      liveId: 'lv123456789', capturedAt: NOW + offsetMs, text: 'www', userId: String(i + 1),
    }));
    const opts = { contentKind: 'live' };
    expect(aggregateMarketingReport(comments, 'lv123456789', opts).timeline.length).toBe(0);
    expect(buildCommentVelocityTimeline(comments, opts).buckets.length).toBeLessThanOrEqual(1440);
    expect(buildLaughterDensityTimeline(comments, opts).buckets.length).toBeLessThanOrEqual(1440);
    expect(scoreSentimentTimeline(comments, opts).buckets.length).toBeLessThanOrEqual(1440);
  });
});

const LIVE_PLATFORMS = ['nicolive', 'youtube', 'twitch', 'kick', 'twitcasting', 'tiktok', 'abema', 'showroom'];
/** @param {number} days @param {number} n */
const liveRows = (days, n = 300) => Array.from({ length: n }, (_, i) => ({
  id: `c${i}`, liveId: 'lv1', text: i % 3 ? 'w草' : 'すごい', userId: `u${i % 40}`, nickname: `n${i % 40}`,
  capturedAt: NOW + Math.floor((i / (n - 1)) * days * 86_400_000),
}));
/** @param {any[]} comments @param {string} platform @param {string} [contentKind] */
const liveHtml = (comments, platform, contentKind = 'live') => buildMarketingDashboardHtml(
  aggregateMarketingReport(comments, 'lv1', { contentKind }), { platform, commentsForAnalytics: comments, contentKind },
).replace(/\d{4}\/\d{1,2}\/\d{1,2} \d{1,2}:\d{2}:\d{2}/g, 'T').replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, 'Z');

describe.each(LIVE_PLATFORMS)('%s: 長いライブ記録のマーケHTML(v0.1.2265)', (platform) => {
  it.each([30, 400])('%s日分のライブ記録でも小さく・NNNNN分を出さない', (days) => {
    const html = liveHtml(liveRows(days), platform);
    expect(html.length).toBeLessThan(2_000_000);
    expect(html).not.toMatch(/\d{5,}\s*分/);
    expect(html).toContain('コメントの期間');
  });
});

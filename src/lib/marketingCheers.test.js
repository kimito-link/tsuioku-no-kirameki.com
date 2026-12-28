import { describe, expect, it } from 'vitest';
import { marketingCheersSteps } from './marketingCheers.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { STREAM_PLATFORMS } from './platform/streamPlatform.js';

const START = Date.parse('2026-12-20T12:00:00Z');
const MIN = 60_000;

/** @param {any} input */
function run(input) {
  const it = marketingCheersSteps(input);
  let step = it.next();
  while (!step.done) step = it.next();
  return step.value;
}

let seq = 0;
/** ニコ生の行。vpos は 1/100 秒。 @param {string} userId @param {string} text @param {number} min @param {any} [extra] */
const row = (userId, text, min, extra = {}) => ({
  id: `r${(seq += 1)}`, liveId: 'lv10', userId, nickname: `名前${userId}`, text, vpos: min * 6000, capturedAt: START + min * MIN, ...extra,
});
/** 前向き pos 件・ふつう rest 件の配信 @param {number} pos @param {number} rest @param {number} [dayAgo] */
const cast = (pos, rest, dayAgo = 0) => Array.from({ length: pos + rest }, (_, i) => row(
  String(1000 + (i % 7)), i < pos ? 'ありがとう' : 'こんにちは', i % 40, { capturedAt: START - dayAgo * 1440 * MIN + (i % 40) * MIN },
));

describe('前向きなコメントの集計', () => {
  it('前向き・気になる声・どちらでもないの合計が、数えた件数と合う', () => {
    const c = run({ comments: [...cast(10, 20), row('1', 'つまらん', 3)] });
    expect(c.share).toEqual({ total: 31, pos: 10, neg: 1, other: 20 });
  });

  it('20件に足りない配信では出さない', () => {
    expect(run({ comments: cast(10, 9) })).toBeNull();
  });

  it('配信者本人・ギフトの行・来場のお知らせは数えない', () => {
    const base = cast(5, 20);
    const c = run({
      broadcasterUserId: '9',
      comments: [
        ...base,
        row('9', 'ありがとう', 1),
        row('8', 'ありがとう', 1, { isCreator: true }),
        row('7', 'ありがとう', 1, { ytKind: 'superchat', ytAmount: 500, ytCurrency: 'JPY' }),
        row('', '「ゲーム」が好きな1人が来場しました', 1),
      ],
    });
    expect(c.share.total).toBe(base.length);
  });

  it('1人の連投は場面にせず、3人以上が喜んだ時間を場面にする', () => {
    const spam = Array.from({ length: 30 }, () => row('1', 'すごい', 2));
    const real = ['2', '3', '4'].map((u) => row(u, '歌がとても上手で感動しました', 21));
    const c = run({ comments: [...spam, ...real, row('5', 'こんにちは', 38)], programBeginAtMs: START });
    expect(c.scenes).toHaveLength(1);
    expect(c.scenes[0]).toMatchObject({ label: '開始から 20分〜25分', people: 3, pos: 3, total: 3 });
    expect(c.scenes[0].quotes).toEqual([{ text: '歌がとても上手で感動しました', name: '名前2' }]);
  });

  it('声に出すのははっきりしたほめ言葉だけ。からかい・心配・逆接の文は出さない', () => {
    const said = ['お前やばいなあ本当に', '体調が心配です応援してます', '面白いけど音が小さい', 'すごい顔してて草', 'かわいそうすぎるよね', '上手に煽るなよ', 'どこがかっこいいの', '話せてちょっと嬉しそう', '嬉しそうなのがイヤ', '上手くいってたからいい感じ', '馴れ合い嬉しいね', '髪まとめた方がかわいい', '最高の歌をありがとう'];
    const c = run({ comments: [...cast(0, 25), ...said.map((t, i) => row(String(i + 2), t, 90))] });
    expect(c.scenes[0].quotes.map((/** @type {any} */ q) => q.text)).toEqual(['最高の歌をありがとう']);
  });

  it('多かった言葉は、切れ端・助詞付き・呼びかけ・自傷の言葉を出さない', () => {
    const c = run({ comments: [...cast(0, 25), ...['2', '3', '4', '5'].map((u) => row(u, 'お前のギターすごい、リスカの話はやめて', 90))] });
    expect(c.scenes[0].topics).toEqual(['ギター']);
    const heavy = run({ comments: [...cast(0, 25), ...['2', '3', '4'].flatMap((u) => ['最高のギター', '借金の話', 'ストーカーの話'].map((t) => row(u, t, 90)))] });
    expect(heavy.scenes[0].topics).toEqual(['ギター']);
    const mixed = run({ comments: [...cast(0, 25), ...['2', '3', '4'].flatMap((u) => [row(u, '最高のギター', 90), row(u, '普通の話', 90)])] });
    expect(mixed.scenes[0].topics).toEqual(['ギター']);
  });

  it('再生位置の無いサービスは、書かれた時刻を配信開始から数える(受け取った時刻では並べない)', () => {
    const rows = [...cast(0, 25), ...['2', '3', '4'].map((u) => row(u, 'すごい', 0))]
      .map((r, i) => ({ ...r, vpos: undefined, capturedAt: START + 90 * MIN, ytPostedAt: START + (i < 25 ? i : 31) * MIN }));
    expect(run({ comments: rows, programBeginAtMs: START }).scenes[0].label).toBe('開始から 30分〜35分');
    expect(run({ comments: rows }).scenes[0].label).toBe('21:30〜21:35');
  });

  it('動画は再生位置で場面を出し、日時しか無いコメントでは場面を作らない', () => {
    const rows = [...cast(0, 25), ...['2', '3', '4'].map((u) => row(u, 'すごい', 31))];
    expect(run({ comments: rows, isVideo: true }).scenes[0].label).toBe('再生位置 30分〜35分');
    const dated = run({ comments: rows.map((r) => ({ ...r, vpos: undefined })), isVideo: true });
    expect(dated.sceneMinutes).toBe(0);
    expect(dated.share.pos).toBe(3);
  });

  it('同じ配信者の過去でも前向きだった人だけを常連さんにする', () => {
    const mine = [row('2', 'ありがとう', 1), row('3', 'ありがとう', 1), row('a:x', 'ありがとう', 1), ...cast(0, 25)];
    const input = {
      comments: mine,
      earlierBroadcasts: [{ comments: [row('2', 'すごい', 1), row('2', '楽しい', 2), row('a:x', 'すごい', 2)] }],
    };
    expect(run(input).regulars).toEqual([{ uid: '2', pos: 1, count: 1, pastPos: 2, pastBroadcasts: 1 }]);
    expect(run({ comments: mine }).regulars).toEqual([]);
  });

  it('前回との差は、件数による揺れを超えたときだけ増えた・減ったと言う', () => {
    /** @param {any[]} comments @param {any[]} prev */
    const verdict = (comments, prev) => run({
      comments, earlierBroadcasts: [{ comments: prev }],
    }).compare?.verdict;
    expect(verdict(cast(150, 150), cast(60, 240, 1))).toBe('up');
    expect(verdict(cast(60, 240), cast(150, 150, 1))).toBe('down');
    expect(verdict(cast(12, 40), cast(9, 43, 1))).toBe('same');
    expect(verdict(cast(12, 40), cast(5, 5, 1))).toBeUndefined();
  });
});

describe('これまでの配信との比べの、配信の名前', () => {
  /** 前向き pos 件・ふつう rest 件の配信を、始まりの時刻 at から @param {number} pos @param {number} rest @param {number} at */
  const castAt = (pos, rest, at) => cast(pos, rest).map((r, i) => ({ ...r, capturedAt: at + (i % 40) * MIN }));
  const HOUR = 60 * MIN;
  /** @param {number[]} pastStarts */
  const compare = (pastStarts) => run({
    comments: castAt(150, 150, START),
    programBeginAtMs: START,
    earlierBroadcasts: pastStarts.map((at) => ({ comments: castAt(60, 240, at) })),
  }).compare;

  it('日付の違う配信は、今までどおり月日だけ', () => {
    const c = compare([START - 24 * HOUR, START - 48 * HOUR]);
    expect(c.rows.map((r) => r.label)).toEqual(['今回（12月20日）', '12月19日', '12月18日']);
    expect(c.prevLabel).toBe('12月19日');
  });

  it('同じ日の配信がいくつもあると、始まった時刻も付けて見分けられる', () => {
    // ニコ生は 1 日に枠を取り直して何度も配信することがある。月日だけだと「12月20日」が並んで、どれがどれか分からない
    const c = compare([START - 3 * HOUR, START - 6 * HOUR, START - 24 * HOUR]);
    expect(c.rows.map((r) => r.label)).toEqual(['今回（12月20日 21:00）', '12月20日 18:00', '12月20日 15:00', '12月19日']);
    expect(c.prevLabel).toBe('12月20日 18:00');
    expect(new Set(c.rows.map((r) => r.label)).size).toBe(c.rows.length);
  });

  it('年の違う配信は年も付ける(去年の 12月27日 が、今回の 12月20日 より後に見えない)', () => {
    const lastYear = Date.parse('2025-12-27T12:00:00Z');
    const c = compare([lastYear]);
    expect(c.rows.map((r) => r.label)).toEqual(['今回（12月20日）', '2025年12月27日']);
    expect(c.prevLabel).toBe('2025年12月27日');
  });

  it('年をまたいだ直後でも、去年の配信には年が付く', () => {
    const newYear = Date.parse('2027-01-02T12:00:00Z');
    const c = run({
      comments: castAt(150, 150, newYear),
      programBeginAtMs: newYear,
      earlierBroadcasts: [{ comments: castAt(60, 240, newYear - 3 * 24 * HOUR) }],
    }).compare;
    expect(c.rows.map((r) => r.label)).toEqual(['今回（1月2日）', '2026年12月30日']);
  });
});

describe('レポートの「前向きなコメント」の章', () => {
  const comments = [...cast(20, 60), ...['2', '3', '4'].map((u) => row(u, '<b>最高の歌でした</b>', 21))];
  const html = (/** @type {any} */ opts = {}) => buildMarketingDashboardHtml(aggregateMarketingReport(/** @type {any} */ (comments), 'lv10'), {
    platform: 'niconico', contentKind: 'live', commentsForAnalytics: comments, programStartAtMs: START, ...opts,
  });

  it('章が1つだけ出て、本文はそのままの文字で出る', () => {
    const out = html();
    expect(out.match(/id="mkt-op-cheers"/g)).toHaveLength(1);
    expect(out).toContain('「&lt;b&gt;最高の歌でした&lt;/b&gt;」');
    expect(out).toContain('data-cheers-total="83"');
  });

  for (const platform of ['niconico', 'youtube', ...Object.values(STREAM_PLATFORMS).map((p) => p.id)]) {
    for (const contentKind of ['live', 'video']) {
      it(`${platform} の${contentKind === 'live' ? 'ライブ' : '動画'}でも、内訳の合計が件数と合う`, () => {
        const m = html({ platform, contentKind }).match(/data-cheers-total="(\d+)" data-cheers-pos="(\d+)" data-cheers-neg="(\d+)" data-cheers-other="(\d+)"/);
        const [total, pos, neg, other] = (m || []).slice(1).map(Number);
        expect(total).toBe(83);
        expect(pos + neg + other).toBe(total);
      });
    }
  }

  it('共有用の書き出しでは、本文・話題・名前を出さない', () => {
    const out = html({ maskShareLabels: true });
    const chapter = out.slice(out.indexOf('id="mkt-op-cheers"'), out.indexOf('</section>', out.indexOf('id="mkt-op-cheers"')));
    expect(chapter).toContain('data-cheers-scene');
    expect(chapter).not.toMatch(/最高の歌|多かった言葉|名前2/);
  });
});

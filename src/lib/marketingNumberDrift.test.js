// レポートの中で、同じ意味の数字が章ごとに違わないことを、できあがった HTML の文字で確かめる。
//   誰の発言か分からない行(ID なし)と配信者本人の行を混ぜる。ここの数え方が章ごとに違うと、同じ「コメントした人」が別の数になる。
//   数え方の正本は commentPerson.js(誰か・配信者か)と viewerCommentPace.js(コメントとして数える行か)。
import { describe, expect, it } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { computePseudoLvForVideoId } from './youtube/ytPseudoLv.js';

const START = Date.parse('2026-12-01T21:00:00+09:00');
/** 1人ずつの件数。重い・中くらい・軽い・1回だけ が1人以上いる */
const COUNTS = [12, 5, 3, 1];
const PEOPLE = COUNTS.length;
const UNKNOWN = 7;
const COMMENTS = COUNTS.reduce((a, b) => a + b, 0) + UNKNOWN;

const SERVICES = [
  ['niconico', 'lv350000001', (n) => `9100${n}`],
  ['youtube', 'abcdEFGH123', (n) => `UCtestperson00000000000${n}`],
  ['twitch', 'tw.testchan.41234567890', (n) => `tw:100${n}`],
  ['kick', 'kk.testkick.9001', (n) => `kk:200${n}`],
  ['tiktok', 'tt.some.user.7571234567890123456', (n) => `tt:300${n}`],
  ['whowatch', 'ww.24680.42', (n) => `ww:400${n}`],
  ['showroom', 'sr.test_room.98765', (n) => `sr:500${n}`],
  ['mixch', 'mx.1234567.888001', (n) => `mx:600${n}`],
  ['twitcasting', 'tc.c:hostuser.842841215', (n) => `tc:c:fan${n}`],
  ['abema', 'ab.n-abema-news.slot1', (n) => `ab:700${n}`],
  ['instagram', 'igpost:DAbcDEfgh12', (n) => `ig:800${n}`],
];

function build(platform, key, person, contentKind) {
  const nico = platform === 'niconico' && contentKind === 'live';
  const liveId = nico ? key : computePseudoLvForVideoId(key);
  const rows = [];
  const add = (userId, nickname, extra = {}) => rows.push({
    id: `c${rows.length}`, liveId, commentNo: String(rows.length + 1), text: `こんばんは${rows.length}`, userId, nickname,
    capturedAt: START + rows.length * 20_000, ...(nico ? {} : { ytPlatform: platform, ytKind: 'text' }), ...extra,
  });
  COUNTS.forEach((n, i) => { for (let k = 0; k < n; k += 1) add(person(i + 1), `応援${i + 1}`); });
  for (let k = 0; k < UNKNOWN; k += 1) add('', '');
  for (let k = 0; k < 4; k += 1) add(person(9), '配信者', contentKind === 'live' ? {} : { isCreator: true });
  const report = aggregateMarketingReport(rows, liveId, { broadcasterUserId: person(9), contentKind });
  const html = buildMarketingDashboardHtml(report, {
    ...(nico ? {} : { platform }), contentKind, commentsForAnalytics: rows, broadcasterUserId: person(9), broadcasterName: '配信者',
  });
  return html.replace(/<(script|style|title)\b[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

/** 人数の書き方と、件数の書き方。新しい章で別の書き方をしたら足す */
const PEOPLE_FORMS = [
  /コメントした ([\d,]+) ?人/g, /([\d,]+) ?人 コメントした人/g, /コメントした人 ([\d,]+) ?人/g, /([\d,]+) ?人がコメント/g,
  /· ([\d,]+) 参加者/g, /([\d,]+) 名を 5 つの型/g,
];
const COMMENT_FORMS = [
  /このPCの記録 ([\d,]+)件から/g, /この(?:配信|動画)のコメント ([\d,]+)件のうち/g, /本文のあるコメント ([\d,]+) 件/g,
  /([\d,]+) コメント · [\d,]+ 参加者/g, /([\d,]+)件 \/ [\d,]+人 \//g,
];
const read = (text, forms) => forms.flatMap((re) => [...text.matchAll(re)].map((m) => ({ n: Number(m[1].replace(/,/g, '')), at: text.slice(Math.max(0, m.index - 20), m.index + m[0].length + 10) })));

describe('同じ意味の数字は、どの章でも同じ', () => {
  const cases = SERVICES.flatMap(([p, k, person]) => (p === 'instagram' ? ['video'] : ['live', 'video']).map((kind) => /** @type {const} */ ([p, kind, k, person])));
  it.each(cases)('%s %s', (platform, kind, key, person) => {
    const text = build(platform, key, person, kind);
    const people = read(text, PEOPLE_FORMS);
    const comments = read(text, COMMENT_FORMS);
    expect(people.length, '人数を出す所').toBeGreaterThan(2);
    expect(comments.length, '件数を出す所').toBeGreaterThan(2);
    expect(people.filter((x) => x.n !== PEOPLE), `コメントした人は ${PEOPLE}人`).toEqual([]);
    expect(comments.filter((x) => x.n !== COMMENTS), `コメントは ${COMMENTS}件`).toEqual([]);
    // 4つの層に分けた人数の合計も、コメントした人と同じ
    const seg = /ヘビー（10\+） (\d+)人 ミドル（4-9） (\d+)人 ライト（2-3） (\d+)人 一見（1） (\d+)人/.exec(text);
    expect(seg?.slice(1).map(Number), '層ごとの人数').toEqual([1, 1, 1, 1]);
  });
});

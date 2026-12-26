/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { accumulatedVideoCard, videoRecordedCommentId } from './videoRecordedCard.js';
import { videoCardExportComments, videoCardMarketingId } from './videoCardMarketingSource.js';
import { computeAtmosphereBalance } from '../atmosphereBalance.js';

// 動画・録画: 横の欄(保存した動画のカード)とマーケ分析レポートが、同じ人数・同じ件数を数える。
//   旧: 「場の空気」がコメントの番号を人の ID と読み、全サービスの動画で「上位3人 7.9% ・ 1人あたり 1件」になっていた(2026-12-26)。

/** 1人ずつのコメントの数。いちばん多い人は、カードに保存する本文の上限(8件)より多い */
const COUNTS = [10, 8, 7, 5, 4, 3, 2, 1];
const TOTAL = COUNTS.reduce((a, b) => a + b, 0);

/** @type {Array<[string, string, (n: number) => string]>} */
const PAGES = [
  ['niconico', 'sm12345678', (n) => `9100${n}`],
  ['niconico', 'sm12345679', (n) => `nvc:abc${n}`],
  ['youtube', 'vidEFGH1234', (n) => `UCtestperson00000000000${n}`],
  ['twitch', 'twvod:2345678901', (n) => `tw:100${n}`],
  ['kick', 'kkvod:testkick/abcd', (n) => `kk:200${n}`],
  ['twitcasting', 'tcmov:hostuser/842841215', (n) => `tc:c:fan${n}`],
  ['tiktok', 'ttvid:someuser/7571234567890123456', (n) => `tt:300${n}`],
  ['instagram', 'igpost:DAbcDEfgh12', (n) => `ig:300${n}`],
  ['whowatch', 'wwarc:77835643', (n) => `ww:400${n}`],
  ['showroom', 'srarc:test_room/1', (n) => `sr:500${n}`],
  ['mixch', 'mxarc:17526391/987654321', (n) => `mx:600${n}`],
  ['abema', 'abep:90-979_s1_p1', (n) => `ab:700${n}`],
];

describe('動画・録画の横の欄とレポートの数', () => {
  it.each(PAGES)('%s %s', (platform, videoId, person) => {
    const at = Date.UTC(2026, 11, 26);
    const rows = COUNTS.flatMap((count, p) => Array.from({ length: count }, (_, k) => {
      const no = `${p}-${k}`;
      return {
        id: videoRecordedCommentId({ officialId: no }), channelId: person(p + 1), name: `応援${p + 1}`, text: `こんばんは${no}`,
        kind: 'text', platform, postedAtMs: at + p * 100_000 + k * 1000, recordedAt: at, writtenAtKnown: true,
      };
    }));
    const card = accumulatedVideoCard(null, { platform, kind: 'video', contentKind: 'video', videoId, behavior: { rows: [] }, facts: {} }, rows, 'k');
    const wrap = { identityKey: videoId, videoId, card };

    const report = new Map();
    for (const c of videoCardExportComments(wrap, videoCardMarketingId(wrap))) report.set(c.nickname, (report.get(c.nickname) || 0) + 1);
    const panel = new Map(card.behavior.rows.map((/** @type {any} */ r) => [r.name, r.commentCount]));
    expect(Object.fromEntries(panel)).toEqual(Object.fromEntries(report));

    const air = computeAtmosphereBalance(card.behavior);
    expect(air.uniquePeople).toBe(report.size);
    expect(air.perPersonAvg).toBe(TOTAL / COUNTS.length);
    expect(air.top3Share).toBeCloseTo((10 + 8 + 7) / TOTAL, 5);
  });
});

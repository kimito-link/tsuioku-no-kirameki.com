import { afterAll, describe, expect, it } from 'vitest';
import { buildOperatorReportModel, findMissedRegulars } from './marketingOperatorReport.js';
import { renderOperatorReportHtml } from './marketingOperatorReportHtml.js';

/**
 * 運営向けレポート(マーケ分析)で、日付に年や日が無くて読み違える2か所。
 * 1. 「いつも来てくれるのに、今回は見かけなかった人」の「最後は 1月10日」。1年以上前でも年が無く、最近来た人に見えた。
 *    今回の配信と年が違うときだけ年を付ける(「最後は 2025年1月10日」)。同じ年は今までどおり。
 * 2. 途中から開いた配信の「HH:MM〜HH:MM のコメントは記録にありません」。24時間を超える記録では、
 *    どの日の何時か読めなかった。山の名前と同じく、24時間を超えるときだけ日付を付ける(「12/27 18:19〜12/28 20:36」)。
 */
const PREV_TZ = process.env.TZ;
afterAll(() => {
  if (PREV_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = PREV_TZ;
});

const jst = (/** @type {string} */ s) => Date.parse(`${s}+09:00`);
/** @param {string} uid @param {string} name @param {number} at @param {string} lid */
const c = (uid, name, at, lid, over = {}) => ({ userId: uid, nickname: name, text: 'こんばんは', capturedAt: at, liveId: lid, ...over });

/** 常連の「あおい」が最後に来たのは lastAt。今回の配信は nowAt。 */
function missedInput(/** @type {number} */ lastAt, /** @type {number} */ nowAt) {
  const past = [
    { liveId: 'lv2', comments: [c('100', 'あおい', lastAt, 'lv2'), c('200', 'みどり', lastAt, 'lv2')] },
    { liveId: 'lv1', comments: [c('100', 'あおい', lastAt - 7 * 86_400_000, 'lv1'), c('200', 'みどり', lastAt - 7 * 86_400_000, 'lv1')] },
  ];
  const current = [c('200', 'みどり', nowAt, 'lv9'), c('500', 'はじめて', nowAt + 60_000, 'lv9')];
  return { past, current };
}

describe.each(['UTC', 'Asia/Tokyo'])('見かけなかった人の「最後は」 (TZ=%s)', (tz) => {
  it('今回と年が違えば年を付ける', () => {
    process.env.TZ = tz;
    const { past, current } = missedInput(jst('2025-01-10T21:00:00'), jst('2026-12-28T21:00:00'));
    const r = findMissedRegulars({ pastBroadcasts: past, currentLiveId: 'lv9', currentComments: current });
    expect(r.rows[0].lastSeenText).toBe('2025年1月10日');
  });

  it('年をまたいだ直後(12/31 → 1/2)も年を付ける。日本時間の年で数える', () => {
    process.env.TZ = tz;
    const { past, current } = missedInput(jst('2025-12-31T23:30:00'), jst('2026-01-02T21:00:00'));
    const r = findMissedRegulars({ pastBroadcasts: past, currentLiveId: 'lv9', currentComments: current });
    expect(r.rows[0].lastSeenText).toBe('2025年12月31日');
  });

  it('同じ年なら今までどおり月日だけ', () => {
    process.env.TZ = tz;
    const { past, current } = missedInput(jst('2026-01-10T21:00:00'), jst('2026-12-28T21:00:00'));
    const r = findMissedRegulars({ pastBroadcasts: past, currentLiveId: 'lv9', currentComments: current });
    expect(r.rows[0].lastSeenText).toBe('1月10日');
  });

  it('レポートの HTML に「最後は 2025年1月10日」と出る', () => {
    process.env.TZ = tz;
    const { past, current } = missedInput(jst('2025-01-10T21:00:00'), jst('2026-12-28T21:00:00'));
    const m = buildOperatorReportModel({
      liveId: 'lv9', platformId: 'niconico', contentKind: 'live', comments: current, pastBroadcasts: past,
      pastSameBroadcasterLiveIds: ['lv2', 'lv1'],
    });
    const html = renderOperatorReportHtml(m, {});
    expect(html).toContain('最後は 2025年1月10日');
  });
});

/** 途中から開いた配信。開く前の分(skipVoice)を読み足している途中のレポート。 */
const row = (/** @type {number} */ capturedAt, /** @type {number} */ i, over = {}) => ({
  id: `c${capturedAt}_${i}`, liveId: 'tw:x', text: 'こんにちは', userId: `u${i}`, nickname: `ひと${i}`, capturedAt, ...over,
});
const before = (/** @type {string} */ s, /** @type {number} */ n) => Array.from({ length: n }, (_, i) => row(jst(s), i, { skipVoice: true }));
const after = (/** @type {string} */ s, /** @type {number} */ n) => Array.from({ length: n }, (_, i) => row(jst(s), i));
const peakNote = (/** @type {any[]} */ comments) => {
  const model = buildOperatorReportModel({ liveId: 'tw:x', platformId: 'twitch', comments });
  return String(model.sections.find((/** @type {any} */ s) => s.key === 'peaks')?.data?.note);
};

describe.each(['UTC', 'Asia/Tokyo'])('途中から開いた配信の「記録にありません」 (TZ=%s)', (tz) => {
  it('24時間を超える記録では、空いた時間に日付を付ける', () => {
    process.env.TZ = tz;
    const note = peakNote([...before('2026-12-27T18:06:00', 9), ...before('2026-12-27T18:19:00', 5), ...after('2026-12-28T20:36:00', 3)]);
    expect(note).toContain('12/27 18:19〜12/28 20:36 のコメントは記録にありません');
    expect(note).toContain('次は 12/28 20:36ごろ（3件）');
  });

  it('24時間以内の記録は今までどおり時刻だけ', () => {
    process.env.TZ = tz;
    const note = peakNote([...before('2026-12-27T18:06:00', 9), ...before('2026-12-27T18:19:00', 5), ...after('2026-12-28T00:36:00', 3)]);
    expect(note).toContain('18:19〜00:36 のコメントは記録にありません');
    expect(note).not.toContain('12/2');
  });
});

// 途中から開いた配信のレポート。開く前の分を配信の最初から読み足している途中で作ると、真ん中の時間が空く。
//   会社PC 実測 2026-12-28(Twitch): 18:06〜18:20 ごろの過去分と 0:36 から届いた分だけで「いちばん多いのは 18:06ごろ」と言い切っていた。
import { describe, expect, it } from 'vitest';
import { exportCommentsFromStoredRows } from './youtube/exportStoredComments.js';
import { buildOperatorReportModel, silentSpanBeforeOpen } from './marketingOperatorReport.js';

const at = (/** @type {string} */ hm, day = 27) => Date.parse(`2026-12-${day}T${hm}:00+09:00`);
const row = (/** @type {number} */ capturedAt, /** @type {number} */ i, over = {}) => ({
  id: `c${capturedAt}_${i}`, liveId: 'tw:x', text: 'こんにちは', userId: `u${i}`, nickname: `ひと${i}`, capturedAt, ...over,
});
const past = (/** @type {string} */ hm, /** @type {number} */ n) => Array.from({ length: n }, (_, i) => row(at(hm), i, { skipVoice: true }));
const live = (/** @type {string} */ hm, /** @type {number} */ n) => Array.from({ length: n }, (_, i) => row(at(hm, 28), i));
const peaks = (/** @type {any[]} */ comments) => {
  const model = buildOperatorReportModel({ liveId: 'tw:x', platformId: 'twitch', comments });
  return model.sections.find((/** @type {any} */ s) => s.key === 'peaks');
};

it('保存した行をレポート用に写しても、開く前の分だと分かる(0.1.2669 で印が落ちていた)', async () => {
  const stored = [
    ...Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, text: 'a', kind: 'text', channelId: `tw:${i}`, name: `ひと${i}`, platform: 'twitch', skipVoice: true, postedAtMs: at('18:06') + i, recordedAt: at('00:49', 28) })),
    ...Array.from({ length: 3 }, (_, i) => ({ id: `l${i}`, text: 'b', kind: 'text', channelId: `tw:${i}`, name: `ひと${i}`, platform: 'twitch', postedAtMs: at('00:50', 28) + i, recordedAt: at('00:50', 28) + i })),
  ];
  const note = String(peaks(/** @type {any[]} */ (await exportCommentsFromStoredRows(stored, 'tw:x')))?.data?.note);
  expect(note).toContain('記録にある中でいちばん多いのは 18:06ごろ（9件）');
  expect(note).toContain('18:06〜00:50 のコメントは記録にありません');
});

describe('途中から開いた配信の「コメントが集まった時間」', () => {
  it('読み足しの終わりと開いた時刻のあいだが空いていれば、その時間を書き、いちばん多いと言い切らない', () => {
    const sec = peaks([...past('18:06', 9), ...past('18:19', 5), ...live('00:36', 3)]);
    const note = String(sec?.data?.note);
    expect(note).toContain('記録にある中でいちばん多いのは 18:06ごろ');
    expect(note).toContain('次は 00:36ごろ（3件）');
    expect(note).toContain('18:19〜00:36 のコメントは記録にありません');
  });
  it('読み足しが開いた時刻まで届いていれば、何も足さない', () => {
    const rows = [...past('23:50', 9), ...live('00:01', 3), ...live('00:20', 3)];
    expect(silentSpanBeforeOpen(rows)).toBeNull();
    const note = String(peaks(rows)?.data?.note);
    expect(note.startsWith('いちばん多いのは')).toBe(true);
    expect(note).not.toContain('記録にありません');
  });
  it('過去分が無い配信・届いた分が無い記録では出さない', () => {
    expect(silentSpanBeforeOpen(live('00:36', 3))).toBeNull();
    expect(silentSpanBeforeOpen(past('18:06', 3))).toBeNull();
    expect(silentSpanBeforeOpen([])).toBeNull();
  });
});

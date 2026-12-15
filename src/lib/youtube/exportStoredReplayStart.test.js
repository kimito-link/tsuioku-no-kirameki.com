import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  exportCommentFromStoredRow,
  exportCommentsFromStoredRows,
  makeYtStoredExportReader,
} from './exportStoredComments.js';
import { ytReplayStreamStartedAt, ytTrustedStreamStartedAt } from './ytPostedAt.js';

// アーカイブのチャットのリプレイ: 書き出しの時刻は「配信の開始 + 動画の中の経過時間」。見た時刻ではない。
const S = Date.UTC(2026, 11, 1, 10, 0, 0); // 配信の開始
const T = Date.UTC(2026, 11, 15, 12, 0, 0); // 後日アーカイブを見て受け取った時刻
const LV = 'lv900000001';
const pause = async () => {};

describe('書き出しのリプレイ行の時刻(開始時刻を明示で渡す)', () => {
  it('開始時刻を渡すと、書かれた時刻 = 開始 + 経過になる', async () => {
    const out = await exportCommentsFromStoredRows(
      [{ replay: true, ts: '1:00:00', recordedAt: T, text: 'a' }],
      LV,
      pause,
      { streamStartedAt: S },
    );
    expect(out[0].capturedAt).toBe(S + 3_600_000);
  });

  it('開始時刻が分からなければ、今までどおり受け取った時刻', async () => {
    const out = await exportCommentsFromStoredRows([{ replay: true, ts: '1:00:00', recordedAt: T, text: 'a' }], LV, pause);
    expect(out[0].capturedAt).toBe(T);
  });

  it('生配信の行(replay でない)は開始時刻を渡しても変わらない', () => {
    const e = exportCommentFromStoredRow({ ts: '', recordedAt: T, text: 'a' }, 0, LV, { streamStartedAt: S });
    expect(e.capturedAt).toBe(T);
  });

  it('行の postedAtMs があればそちらを使う', () => {
    const e = exportCommentFromStoredRow({ replay: true, ts: '1:00:00', postedAtMs: S + 5, recordedAt: T, text: 'a' }, 0, LV, { streamStartedAt: S });
    expect(e.capturedAt).toBe(S + 5);
  });
});

describe('登録する読み口(makeYtStoredExportReader)', () => {
  const vid = 'abcDEF12345';
  const summaries = { [vid]: { startedAt: S, createdAt: T - 1000 } };

  it('リプレイの行には、配信のまとめの開始時刻を通す', async () => {
    const read = makeYtStoredExportReader({
      ready: async () => {},
      videoIdOf: (lv) => (lv === LV ? vid : ''),
      readRows: async () => [
        { replay: true, ts: '0:30', recordedAt: T, text: 'a' },
        { replay: true, ts: '1:00:00', recordedAt: T + 500, text: 'b' },
      ],
      readSummaries: async () => summaries,
    });
    const out = await read(LV);
    expect(out?.map((c) => c.capturedAt)).toEqual([S + 30_000, S + 3_600_000]);
  });

  it('リプレイの行が無ければ、まとめを読まず受け取った時刻のまま', async () => {
    let summaryReads = 0;
    const read = makeYtStoredExportReader({
      ready: async () => {},
      videoIdOf: () => vid,
      readRows: async () => [{ ts: '', recordedAt: T, text: 'a' }],
      readSummaries: async () => {
        summaryReads += 1;
        return summaries;
      },
    });
    const out = await read(LV);
    expect(out?.[0].capturedAt).toBe(T);
    expect(summaryReads).toBe(0);
  });

  it('開始時刻が無い・読めないときは受け取った時刻(今までどおり)', async () => {
    const rows = async () => [{ replay: true, ts: '1:00:00', recordedAt: T, text: 'a' }];
    const noStart = makeYtStoredExportReader({ ready: async () => {}, videoIdOf: () => vid, readRows: rows, readSummaries: async () => ({}) });
    const broken = makeYtStoredExportReader({
      ready: async () => {},
      videoIdOf: () => vid,
      readRows: rows,
      readSummaries: async () => {
        throw new Error('x');
      },
    });
    expect((await noStart(LV))?.[0].capturedAt).toBe(T);
    expect((await broken(LV))?.[0].capturedAt).toBe(T);
  });

  it('疑似 lv でなければ null(従来の読みに戻す)', async () => {
    const read = makeYtStoredExportReader({ ready: async () => {}, videoIdOf: () => '', readRows: async () => [], readSummaries: async () => summaries });
    expect(await read('lv1')).toBeNull();
  });
});

describe('開始時刻の決め方(画面と書き出しで同じ)', () => {
  it('前の動画の開始時刻が移った記録は信じない', () => {
    const all = { old: { startedAt: S, createdAt: 1 }, cur: { startedAt: S, createdAt: 2 } };
    expect(ytTrustedStreamStartedAt(all.cur, 'cur', all)).toBe(0);
    expect(ytTrustedStreamStartedAt(all.old, 'old', all)).toBe(S);
  });

  it('リプレイの行があるときだけ開始時刻を引く', async () => {
    const all = { v: { startedAt: S } };
    expect(await ytReplayStreamStartedAt([{ replay: true }], 'v', async () => all)).toBe(S);
    expect(await ytReplayStreamStartedAt([{}], 'v', async () => all)).toBe(0);
  });

  it('配線: 画面の組み立てと書き出しの読み口が同じ部品で開始時刻を決める', () => {
    const shim = readFileSync(new URL('../../../extension-youtube/src/ytNicoShim.js', import.meta.url), 'utf8');
    const build = shim.slice(shim.indexOf('let streamStartedAt = 0;'), shim.indexOf('let streamStartedAt = 0;') + 600);
    expect(build).toContain('ytReplayStreamStartedAt(list, vid, ytSummariesForStart)');
    const reg = shim.indexOf('setStoredExportCommentReader(');
    const slice = shim.slice(reg, reg + 600);
    expect(slice).toContain('makeYtStoredExportReader');
    expect(slice).toContain('readSummaries: ytSummariesForStart');
  });
});

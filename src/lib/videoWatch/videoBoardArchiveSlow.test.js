// 2026-12-22: 記録の箱の返事が遅いと、動画の席が数秒出ず、応援者トップだけ別の集計の順で並んでいた(箱を8秒止めた試験で再現)。
import { describe, expect, it, vi } from 'vitest';
import { createVideoBoardArchiveHydrator, VIDEO_BOARD_ARCHIVE_WAIT_MS } from './videoBoardArchiveHydrate.js';

const comment = (i) => ({ commentId: `UgComment${i}`, channelId: `UC${String(i).padStart(22, '0')}`, name: `人${i}`, text: `コメント${i}`, postedAtMs: 1000 + i });
const card = (n) => ({
  platform: 'youtube', videoId: 'kKl0E22tU78', rosterInArchive: true, rosterCount: 3,
  behavior: { contentKind: 'video', rows: Array.from({ length: n }, (_, i) => ({ id: comment(i).channelId, comments: [comment(i)] })) },
});
const toBoard = (c) => c.behavior;

describe('記録の箱の返事が遅いとき', () => {
  it('カードの人を先に出し、同じ動画では重ねて読まず、返事が来たら次の読み取りで全員を出す', async () => {
    vi.useFakeTimers();
    try {
      let reply;
      const readArchive = vi.fn(() => new Promise((r) => { reply = r; }));
      const hydrate = createVideoBoardArchiveHydrator({ readArchive });
      const read = async (c) => {
        const p = hydrate({ videoId: c.videoId, card: c }, toBoard);
        await vi.advanceTimersByTimeAsync(VIDEO_BOARD_ARCHIVE_WAIT_MS);
        return (await p).rows.length;
      };
      expect(await read(card(1))).toBe(1);
      expect(await read(card(2))).toBe(2); // 待つ間にカードが増えた
      expect(readArchive).toHaveBeenCalledTimes(1);
      reply([comment(0), comment(1), comment(2)]);
      await vi.advanceTimersByTimeAsync(0);
      expect(await read(card(1))).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });
});

it('人数が同じでも、アイコンの届いた人が増えたら箱を読み直す', async () => {
  let rows = [comment(0), comment(1), comment(2)];
  const readArchive = vi.fn(async () => rows);
  const hydrate = createVideoBoardArchiveHydrator({ readArchive });
  const read = async (faces) => {
    const c = { ...card(1), rosterFaceCount: faces };
    return (await hydrate({ videoId: c.videoId, card: c }, toBoard)).rows.filter((r) => r.avatarUrl.startsWith('https:')).length;
  };
  expect(await read(0)).toBe(0);
  rows = rows.map((r) => ({ ...r, iconUrl: 'https://yt3.ggpht.com/a' }));
  expect(await read(0)).toBe(0);
  expect(readArchive).toHaveBeenCalledTimes(1);
  expect(await read(3)).toBe(3);
});

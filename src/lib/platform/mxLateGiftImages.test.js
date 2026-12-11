import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const code = readFileSync(join(here, '../../../extension-youtube/src/mx-content-entry.js'), 'utf8');

/** mx-content-entry.js の askImages を取り出し、偽の拡張の裏側で動かす */
function setup() {
  const start = code.indexOf('const askImages = () => {');
  expect(start).toBeGreaterThan(-1);
  const end = code.indexOf('\n  };\n', start) + 5;
  const src = code.slice(start, end);
  /** @type {((r: any) => void) | null} */
  let answer = null;
  const chrome = {
    runtime: {
      id: 'x',
      lastError: undefined,
      sendMessage: (/** @type {any} */ _m, /** @type {(r: any) => void} */ cb) => {
        answer = cb;
      },
    },
  };
  const items = new Map([['g1', { resourceId: 'r1', imageTried: false, imageUrl: '' }]]);
  const askIds = new Set(['r1']);
  const diag = { giftImages: 0, giftImageFail: 0 };
  const releaseHeld = vi.fn();
  const ctx = { askTimer: 0 };
  const askImages = new Function(
    'chrome', 'items', 'askIds', 'diag', 'releaseHeld', 'ctx',
    `let askTimer = ctx.askTimer; ${src} return askImages;`
  )(chrome, items, askIds, diag, releaseHeld, ctx);
  return { askImages, items, releaseHeld, reply: (/** @type {any} */ r) => answer?.(r) };
}

describe('ミクチャ: 2秒を過ぎて届いたギフトの絵も覚える', () => {
  it('返事が2秒より遅れても、次からのギフトのために絵を覚える', () => {
    vi.useFakeTimers();
    try {
      const s = setup();
      s.askImages();
      vi.advanceTimersByTime(2000);
      expect(s.releaseHeld).toHaveBeenCalledTimes(1);
      s.reply({ ok: true, images: { r1: 'https://img.mixch.tv/gift/r1.png' } });
      expect(s.items.get('g1')?.imageUrl).toBe('https://img.mixch.tv/gift/r1.png');
      // 待たせたコメントはもう出したので、2回は出さない
      expect(s.releaseHeld).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('2秒以内に返事が来たときは、これまでどおり絵を付けてから1回だけ出す', () => {
    vi.useFakeTimers();
    try {
      const s = setup();
      s.askImages();
      s.reply({ ok: true, images: { r1: 'https://img.mixch.tv/gift/r1.png' } });
      expect(s.items.get('g1')?.imageUrl).toBe('https://img.mixch.tv/gift/r1.png');
      vi.advanceTimersByTime(3000);
      expect(s.releaseHeld).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

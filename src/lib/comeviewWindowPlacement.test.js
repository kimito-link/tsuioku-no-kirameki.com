import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { comeviewWindowPlacement } from './comeviewWindowPlacement.js';
const read = (p) => readFileSync(path.resolve(p), 'utf8');

describe('コメビュの別窓は会場の下の操作に重ねない', () => {
  it('元の窓の右上に寄せ、下の操作の段を空ける', () => {
    const p = comeviewWindowPlacement({ left: 0, top: 0, width: 1280, height: 760 });
    expect(p.width).toBe(400);
    expect(p.left).toBe(880);
    expect(p.top).toBe(0);
    expect(p.height).toBeLessThanOrEqual(760 - 190);
  });

  it('元の窓が取れなければ今までの大きさ', () => {
    expect(comeviewWindowPlacement(null)).toEqual({ width: 400, height: 640 });
  });

  it('ニコ生版と YouTube 版の受け口が同じ置き方を使う', () => {
    expect(read('extension/background.js')).toContain('comeviewWindowPlacement(pw, { width: 400, height: 640 })');
    expect(read('extension-youtube/src/background-nico-relay.js')).toContain('comeviewWindowPlacement(pw, { width: 400, height: 640 })');
  });
});

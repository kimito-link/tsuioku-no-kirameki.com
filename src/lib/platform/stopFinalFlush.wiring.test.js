// 配信の読み取りを止めるとき(配信終了・タブを閉じる・Twitch/Kick のレイド先へ移る)に、
// 送る前の最後の束(コメント・ギフト)を捨てない。
// flush は `if (stopped || !pending.length) return;` で始まるので、stop の中で
// `stopped = true` より後に flush を呼ぶと最後の束は送られない(2026-12-11 まで mx/sr/tc/tw/kick がそうだった)。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = dirname(fileURLToPath(import.meta.url));
const read = (/** @type {string} */ name) =>
  readFileSync(join(root, `../../../extension-youtube/src/${name}-content-entry.js`), 'utf8');

/** 止める関数の本体(ファイルの最後の `return () => {` か `stop: () => {` から先) */
const stopBody = (/** @type {string} */ src) => {
  const at = Math.max(src.lastIndexOf('return () => {'), src.lastIndexOf('stop: () => {'));
  expect(at).toBeGreaterThan(0);
  return src.slice(at);
};

describe.each(['mx', 'sr', 'tc', 'tw', 'kick', 'tt'])('%s: 止めるときに最後の束を送る', (name) => {
  it('flush は stopped が立つ前に呼ばれる', () => {
    const src = read(name);
    expect(src).toMatch(/if \(stopped \|\| !pending\.length\) return;/);
    const body = stopBody(src);
    const flushAt = body.search(/\bflush\(\)/);
    const stoppedAt = body.indexOf('stopped = true');
    expect(flushAt).toBeGreaterThanOrEqual(0);
    expect(stoppedAt).toBeGreaterThan(0);
    expect(flushAt).toBeLessThan(stoppedAt);
  });
});

describe('mx: 止めるときに待たせていたコメントも残す', () => {
  const src = read('mx');
  const body = stopBody(src);
  it('絵を待っていたギフトとプロフィール待ちのコメントを、flush より前に放す', () => {
    const flushAt = body.search(/\bflush\(\)/);
    expect(body.indexOf('releaseHeld()')).toBeLessThan(flushAt);
    expect(body.indexOf('releaseProfile(')).toBeGreaterThan(0);
    expect(body.indexOf('releaseProfile(')).toBeLessThan(flushAt);
  });
  it('止めている途中はプロフィール待ちにしない', () => {
    expect(body.indexOf('closing = true')).toBeLessThan(body.indexOf('releaseHeld()'));
    expect(src).toMatch(/!iconAsked && !closing && kind === 0/);
  });
});

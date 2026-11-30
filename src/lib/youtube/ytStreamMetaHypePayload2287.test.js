/**
 * v0.1.2287: YouTube の動画のハイプポイントが、裏方(background-entry.js)まで届く形で送られているか(形の契約)。
 *   裏方は message.payload.slotHypeCount を読む。content-chat-entry.js が slotHypeCount を payload の外(message の直下)に
 *   置いていたため、ハイプポイントが要約にも動画のカードにも入らず、マーケHTML にも出なかった。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (/** @type {string} */ p) => readFileSync(join(ROOT, p), 'utf8');

/**
 * `{` から対応する `}` までを返す(文字列・テンプレートの中の括弧は数えない簡易版)。
 * @param {string} src
 * @param {number} open `{` の位置
 */
function braceBlock(src, open) {
  let depth = 0;
  /** @type {string | null} */
  let quote = null;
  for (let i = open; i < src.length; i += 1) {
    const ch = src[i];
    if (quote) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  return '';
}

describe('YT_STREAM_META の slotHypeCount は payload の中(v0.1.2287)', () => {
  const src = read('extension-youtube/src/content-chat-entry.js');
  const start = src.indexOf("type: 'YT_STREAM_META',\n      payload: {");
  const message = braceBlock(src, src.lastIndexOf('{', start));
  const payloadOpen = message.indexOf('payload: {') + 'payload: '.length;
  const payload = braceBlock(message, payloadOpen);

  it('送る側の payload に slotHypeCount がある', () => {
    expect(start).toBeGreaterThan(0);
    expect(payload).toContain('slotHypeCount');
    expect(payload).toContain('data-nl-yt-hype-points');
  });

  it('payload の外(message の直下)には slotHypeCount を置かない', () => {
    const outside = message.replace(payload, '');
    expect(outside).not.toContain('slotHypeCount');
  });

  it('受ける側は payload.slotHypeCount を読む', () => {
    const bg = read('extension-youtube/src/background-entry.js');
    expect(bg).toContain('payload.slotHypeCount');
  });
});

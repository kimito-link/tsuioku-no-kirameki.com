import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// 2026-12-17: 公式の欄へ文字を入れるのは、どのサービスも同じ口(insertTextIntoChatEditableAsync)。
//   サービスごとに execCommand を直接打ったり、入ったか確かめずに送信を押したりしない。
const dir = dirname(fileURLToPath(import.meta.url));
const readYt = (rel) => readFileSync(join(dir, '../../../extension-youtube/src', rel), 'utf8');

describe('送信の文字入れは共通の口を通る(全サービス)', () => {
  const files = ['kick-content-entry.js', 'tw-content-entry.js', 'tt-content-entry.js', 'ab-content-entry.js', 'tc-content-entry.js', 'ww-content-entry.js', 'mx-content-entry.js', 'sr-content-entry.js', 'content-chat-entry.js'];
  it.each(files)('%s は insertTextIntoChatEditableAsync で入れ、失敗なら送信を押さずに理由を返す', (file) => {
    const src = readYt(file);
    expect(src).toContain("from '../../src/lib/chat/slateEditableInsert.js'");
    expect(src).toContain('await insertTextIntoChatEditableAsync(input, text, { sleep');
    expect(src).toMatch(file === 'tw-content-entry.js'
      ? /if \(!inserted\.ok\)[\s\S]{0,220}twInputBlockReason\(inserted\.reason\)/
      : /if \(!inserted\.ok\)[\s\S]{0,220}reason: inserted\.reason/);
    expect(src).not.toMatch(/document\.execCommand\('insertText'/);
    expect(src).not.toContain('insertTextIntoSlateEditable(');
  });
  it.each(files.filter((f) => f !== 'mx-content-entry.js' && f !== 'ab-content-entry.js' && f !== 'sr-content-entry.js'))('%s は触れる欄が出るまで待って拾う', (file) => {
    expect(readYt(file)).toContain('waitForUsableChatInput(() => findUsableChatInput(document, ');
  });
  it('ニコ生(content-entry.js)も同じ insertTextIntoChatEditableAsync を通る', () => {
    const src = readFileSync(join(dir, '../../extension/content-entry.js'), 'utf8');
    expect(src).toContain("from '../lib/chat/slateEditableInsert.js'");
    expect(src).toContain('await insertTextIntoChatEditableAsync(editor, text');
  });
});

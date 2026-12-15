// 配線: チャット欄で消されたコメントを、記録に入れず・記録済みなら印を付ける(ytChatDeleted.js)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');

describe('消されたコメント: 配線', () => {
  it('チャット欄: 顔の補完済みで飛ばす前に is-deleted を見て、送る束から外し、印の依頼を1回だけ送る', () => {
    const src = read('extension-youtube/src/content-chat-entry.js');
    const at = src.indexOf('ytChatElementIsDeleted(el)');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(src.indexOf('if (rawId && seenWithIconIds.has(rawId)) return;'));
    expect(src).toContain("type: 'YT_CHAT_DELETED'");
    expect(src).toMatch(/pendingBatch = pendingBatch\.filter\(\(r\) => r\.id !== delId\)/);
    expect(src).toMatch(/deletedSentIds\.has\(delId\)/);
  });

  it('裏方: 保存と同じ列(runSerialized)で印を付ける', () => {
    const src = read('extension-youtube/src/background-entry.js');
    expect(src).toMatch(/message\.type === 'YT_CHAT_DELETED'[\s\S]{0,600}runSerialized\([\s\S]{0,400}markYtStreamCommentsDeletedIdb\(/);
  });
});

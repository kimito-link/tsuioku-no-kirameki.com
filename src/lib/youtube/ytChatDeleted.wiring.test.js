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
    expect(src).toMatch(/message\.type === 'YT_CHAT_DELETED'[\s\S]{0,600}chatSaveLanes\.remove\([\s\S]{0,400}markYtStreamCommentsDeletedIdb\(/);
    expect(src).toContain('const chatSaveLanes = createChatSaveLanes(runSerialized);');
  });
});

describe('消されたコメント: 速い数と横の欄の配線', () => {
  it('裏方: 印を付けて外した行の pk を控えに足し、画面(横の欄・会場)へ知らせる', () => {
    const src = read('extension-youtube/src/background-entry.js');
    const at = src.indexOf("message.type === 'YT_CHAT_DELETED'");
    const block = src.slice(at, at + 2500);
    expect(block).toMatch(/markYtStreamCommentsDeletedIdb\(vid, ids, now, hidden\)/);
    expect(block).toMatch(/ytMergeChatDeletedHint\(/);
    expect(block).toMatch(/chrome\.runtime\.sendMessage\(notice\)/);
    expect(block).toMatch(/chrome\.tabs\.sendMessage\(tabId, notice, \{ frameId: 0 \}\)/);
    expect(block).toContain('YT_CHAT_DELETED_ROWS');
  });

  it('入口(横の欄・会場): 速い数は控えの pk を渡して数え、知らせが来たら控えから外して描き直す', () => {
    const src = read('extension-youtube/src/ytNicoShim.js');
    expect(src).not.toMatch(/await countYtStreamComments\(vid\)/);
    expect((src.match(/await countRecordedRows\(vid\)/g) || []).length).toBe(2);
    expect(src).toMatch(/countYtStreamComments\(vid, ytChatDeletedHintPks\(/);
    expect(src).toMatch(/msg\.type !== YT_CHAT_DELETED_ROWS[\s\S]{0,600}ytDropRowsFromLiveCache\(inPageCommentCache\.get\(vid\), msg\.pks\)[\s\S]{0,400}notifyLv\(/);
  });
});

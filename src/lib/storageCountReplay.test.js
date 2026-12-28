import { describe, it, expect, vi } from 'vitest';
import { appendGiftEvents, summarizeGiftEvents } from './giftEventStore.js';
import { appendGiftEventsArchive, readFullStoredGiftEvents } from './giftEventsArchive.js';
import { createVideoRecordedCardStore, videoRecordedCommentId } from './videoWatch/videoRecordedCard.js';
import { mergeArchivedExportComments } from './videoWatch/videoCommentArchive.js';

describe('再読み込み・後追い・書き込み失敗をまたぐ記録件数', () => {
  it('古いギフトの通知とアイテム無しの番号が再送されても合計を増やさない', () => {
    const notice = { nickname: 'N1', itemName: 'ハート', point: 10, noticeKey: 'heart#1' };
    const first = { nickname: 'N2', userId: '2', point: 10, messageId: 'first' };
    const fullGift = { ...first, messageId: 'second', itemId: 'heart', itemName: 'ハート' };
    const archive = appendGiftEvents([], [notice, first, fullGift], 1000).next;
    expect(archive).toHaveLength(2);
    const hot = appendGiftEvents([], [notice, first, { ...notice, noticeKey: 'heart#2' }], 9000).next;
    const full = readFullStoredGiftEvents(hot, archive);
    expect(summarizeGiftEvents(full)).toMatchObject({ totalEvents: 3, totalPoints: 30 });
    expect(appendGiftEventsArchive(archive, hot)).toEqual(full);
    expect(readFullStoredGiftEvents([], archive.concat(hot))).toEqual(full);
  });

  it('同じ人の同文でも別番号は残し、番号のない控えは1件だけに重ねる', () => {
    const row = (id) => ({ id, commentId: id, userId: 'u', text: '草', capturedAt: 1 });
    const base = [row('a'), row('b'), row('c')];
    expect(mergeArchivedExportComments(base, [row('a')])).toEqual(base);
    const mixed = mergeArchivedExportComments(base, [row('h:1'), row('a')]);
    expect(mixed).toHaveLength(3);
    expect(mixed.map((c) => c.id)).toEqual(expect.arrayContaining(['a', 'b', 'c']));
  });

  it('長い数字の投稿番号は、控えと本文の写り方が違っても同じ1件として重ねる', () => {
    const id = 'vid:tt1:7412345678901234567';
    const row = (text) => ({ id, commentId: id, userId: 'u', text, capturedAt: 1 });
    expect(mergeArchivedExportComments([row('草…')], [row('草がはえる')])).toHaveLength(1);
  });

  it('保存失敗後に画面から流れた行も同じ動画の次の保存で回収する', async () => {
    const wrap = (videoId) => ({ videoId, card: { kind: 'video', platform: 'twitch', videoId } });
    const row = (id) => ({ id: videoRecordedCommentId({ officialId: id }), text: '草', channelId: 'tw:u' });
    const publish = vi.fn();
    const save = vi.fn().mockRejectedValueOnce(new Error('quota')).mockResolvedValue(undefined);
    const store = createVideoRecordedCardStore({ load: async () => ({ rows: [] }), save, publish });
    const w = wrap('twvod:2946030684');
    await expect(store(w, [row('a'), row('b')])).rejects.toThrow('quota');
    expect(publish).not.toHaveBeenCalled();
    expect((await store(wrap('twvod:2946030685'), [row('x')])).count).toBe(1);
    expect((await store(w, [row('b'), row('c')])).count).toBe(3);
    expect(save.mock.calls[2][1].rows).toEqual([row('a'), row('b'), row('c')]);
  });

});

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  YT_RECORD_WRITE_ERROR_SOURCE,
  buildYtRecordWriteError,
  isYtRecordWriteError,
  ytRecordWriteErrorMessage,
  ytStorageWriteErrorKey,
} from './ytRecordWriteError.js';
import { KEY_STORAGE_WRITE_ERROR } from '../storageKeys.js';
import { storageErrorRelevantToLiveId } from '../storageErrorState.js';

describe('ytStorageWriteErrorKey: 横の欄(ニコ生版の写し)が読む「保存に失敗しました」のキー', () => {
  it('本体に同梱した版は ytm: 付き(画面の仕切りの向こう側)・単体の版は素のキー', () => {
    expect(ytStorageWriteErrorKey(true)).toBe(`ytm:${KEY_STORAGE_WRITE_ERROR}`);
    expect(ytStorageWriteErrorKey(false)).toBe(KEY_STORAGE_WRITE_ERROR);
  });
});

describe('buildYtRecordWriteError', () => {
  it('容量の上限は何が起きたかを言葉で出す', () => {
    const err = Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });
    expect(ytRecordWriteErrorMessage(err)).toBe('コメントを記録できませんでした: 保存できる容量が足りません');
    const v = buildYtRecordWriteError(err);
    expect(v.message).toBe('コメントを記録できませんでした: 保存できる容量が足りません');
    expect(typeof v.at).toBe('number');
    expect(v.source).toBe(YT_RECORD_WRITE_ERROR_SOURCE);
  });

  it('書き込みが返ってこないときは、内部の名前ではなく言葉で出す', () => {
    expect(ytRecordWriteErrorMessage(new Error('job_timeout'))).toBe('コメントを記録できませんでした: 書き込みに時間がかかりすぎています');
  });

  it('ほかの失敗は名前を短く添える', () => {
    expect(ytRecordWriteErrorMessage(Object.assign(new Error(''), { name: 'AbortError' }))).toBe('コメントを記録できませんでした: AbortError');
    expect(ytRecordWriteErrorMessage(new Error('idb_append_aborted'))).toBe('コメントを記録できませんでした: idb_append_aborted');
    expect(ytRecordWriteErrorMessage(null)).toBe('コメントを記録できませんでした');
  });

  it('疑似の配信番号は付けない=どの配信を見ていても帯が出る', () => {
    const v = buildYtRecordWriteError(new Error('x'));
    expect('liveId' in v).toBe(false);
    expect(storageErrorRelevantToLiveId(v, 'lv123')).toBe(true);
  });

  it('次に書けたとき消すのは記録係が書いた印だけ', () => {
    expect(isYtRecordWriteError(buildYtRecordWriteError(new Error('x')))).toBe(true);
    expect(isYtRecordWriteError({ at: 1, message: '画面の保存に失敗' })).toBe(false);
    expect(isYtRecordWriteError(undefined)).toBe(false);
  });
});

describe('配線: 記録係が書けなかったら帯を出し、書けたら自分の印を消す', () => {
  const bg = readFileSync(new URL('../../../extension-youtube/src/background-entry.js', import.meta.url), 'utf8');
  it('やり直しも失敗したとき帯の印を書く', () => {
    const at = bg.indexOf('idbResult = await appendYtStreamCommentsIdb(videoId, enrichedIncoming, { rejectOwnedElsewhere: true });');
    expect(at).toBeGreaterThan(0);
    const block = bg.slice(at, at + 1500);
    expect(block).toMatch(/noteYtRecordWriteFailed\(err2 \|\| err\)/);
    expect(block).toMatch(/noteYtRecordWriteOk\(\)/);
    expect(bg).toMatch(/\[ytStorageWriteErrorKey\(YT_MERGED\)\]: buildYtRecordWriteError\(err\)/);
    expect(bg).toMatch(/isYtRecordWriteError\(/);
  });
});

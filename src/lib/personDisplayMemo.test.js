import { describe, expect, it } from 'vitest';
import { resolvePersonDisplay } from './personDisplayResolver.js';
import { numericUidForYtKey, ytRecordToNicoEntry } from '../../extension-youtube/src/ytNicoShim.js';

describe('ニコ生以外の人の表示の控え(2026-12-05 遅い PC)', () => {
  it('同じ人・同じ文字なら同じ答えを使い回し、ログイン名が分かったら作り直す', () => {
    const key = 'tw:12345';
    const uid = numericUidForYtKey(key);
    const a = resolvePersonDisplay(uid, { title: '名前', idLine: '', nameLine: '' });
    const b = resolvePersonDisplay(uid, { title: '名前', idLine: '', nameLine: '' });
    expect(a).not.toBeNull();
    expect(b).toBe(a);
    ytRecordToNicoEntry({ name: '名前', login: 'someone', text: 'x' }, 0, 'lv1', key, 1);
    const c = resolvePersonDisplay(uid, { title: '名前', idLine: '', nameLine: '' });
    expect(c).not.toBe(a);
    expect(c).toEqual({ ...a, href: c?.href });
  });

  it('新しい人が増えても、前の人の控えは捨てない', () => {
    const uid = numericUidForYtKey('UCaaaaaaaaaaaaaaaaaaaaa1');
    const a = resolvePersonDisplay(uid, { title: 'A', idLine: '', nameLine: '' });
    numericUidForYtKey('UCaaaaaaaaaaaaaaaaaaaaa2');
    expect(resolvePersonDisplay(uid, { title: 'A', idLine: '', nameLine: '' })).toBe(a);
  });
});

import { describe, expect, it } from 'vitest';
import { numericUidForYtKey } from '../../extension-youtube/src/ytNicoShim.js';
import { panelNumberForPerson, personFaceKey } from './personFaceKey.js';

describe('personFaceKey', () => {
  it('サービスの ID は、横の欄・会場・コメビュが使う番号と同じ鍵になる', () => {
    for (const id of ['UCabcdefghijklmnopqrstuv', 'tw:3000', 'kk:@slug', 'login:abc', 'name:あおい']) {
      expect(personFaceKey(id)).toBe(numericUidForYtKey(id));
      expect(personFaceKey(id)).toMatch(/^8\d{9}$/);
    }
  });

  it('ニコ生の ID・匿名の ID・もう番号になっている ID はそのまま', () => {
    for (const id of ['12345678', 'a:abcDEF', 'UCxyz012345678901234567890a', panelNumberForPerson('tw:3000')]) expect(personFaceKey(id)).toBe(id);
    expect(personFaceKey(undefined)).toBe('');
  });
});

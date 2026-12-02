import { describe, expect, it } from 'vitest';
import { lpChangelogAnchorId } from './lpChangelogLink.js';

describe('lpChangelogAnchorId: 版形式の境界と長い数字', () => {
  it.each([{}, [], 0, 'V1.2.3', 'v v1.2.3', '1.2.3-beta', '1.2.3+meta', '-1.2.3', '１.２.３', 'v 1.2.3'])('版として受け付けない入力からアンカーを作らない (%#)', input => {
    expect(lpChangelogAnchorId(input)).toBe('');
  });
  it.each([['0.0.0', 'v0.0.0'], ['001.002.003', 'v001.002.003']])('数字の版 %s は表記を保つ', (input, expected) => {
    expect(lpChangelogAnchorId(input)).toBe(expected);
  });
  it('長い数字も数値へ変換せず、桁を欠落させない', () => {
    const version = '9'.repeat(1000) + '.1.2';
    expect(lpChangelogAnchorId(version)).toBe('v' + version);
  });
});

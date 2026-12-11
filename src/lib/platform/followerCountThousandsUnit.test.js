import { describe, expect, it } from 'vitest';
import { parseFollowerCountText } from './followerCountSample.js';

describe('桁区切りのコンマと「万」「K」が両方ある人数', () => {
  it('「1,234万」は 1234 万人(1,234 を 1.234 と読まない)', () => {
    expect(parseFollowerCountText('フォロワー 1,234万')).toMatchObject({ count: 12_340_000, rounded: true });
  });

  it('「1,500K」は 150 万人', () => {
    expect(parseFollowerCountText('1,500K followers')).toMatchObject({ count: 1_500_000, rounded: true });
  });

  it('「1,234.5万」も読める', () => {
    expect(parseFollowerCountText('登録者 1,234.5万人')).toMatchObject({ count: 12_345_000, rounded: true });
  });

  it('小数のコンマ(1,2K のような書き方)は前と同じく小数として読む', () => {
    expect(parseFollowerCountText('1,2K followers')).toMatchObject({ count: 1200, rounded: true });
  });
});

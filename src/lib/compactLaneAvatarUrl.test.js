import { describe, it, expect } from 'vitest';
import { compactLaneAvatarUrl, LANE_AVATAR_DISPLAY_PX } from './compactLaneAvatarUrl.js';

describe('compactLaneAvatarUrl', () => {
  it('YouTube の大きい顔を s40 にする', () => {
    const a = 'https://yt3.ggpht.com/abc=s88-c-k-c0x00ffffff-no-rj';
    expect(compactLaneAvatarUrl(a)).toBe('https://yt3.ggpht.com/abc=s40-c-k-c0x00ffffff-no-rj');
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/abc=s176')).toBe('https://yt3.ggpht.com/abc=s40');
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/abc=s32-c-k')).toBe('https://yt3.ggpht.com/abc=s32-c-k');
  });

  it('data URL と未知のホストは触らない', () => {
    const data = 'data:image/png;base64,abc';
    expect(compactLaneAvatarUrl(data)).toBe(data);
    const nico = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/0/1.jpg';
    expect(compactLaneAvatarUrl(nico)).toBe(nico);
    expect(compactLaneAvatarUrl('')).toBe('');
    expect(compactLaneAvatarUrl(null)).toBe('');
  });

  it('既定サイズは表示の 40px', () => {
    expect(LANE_AVATAR_DISPLAY_PX).toBe(40);
  });
});

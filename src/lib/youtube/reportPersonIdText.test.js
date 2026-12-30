// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import * as shim from '../../../extension-youtube/src/ytNicoShim.js';
import * as rooms from '../userRooms.js';

const { numericUidForYtKey, __fixTextNodeForTest } = shim;
/** @param {string} text */
const shown = (text) => {
  const p = document.createElement('p');
  p.textContent = text;
  __fixTextNodeForTest(/** @type {Text} */ (p.firstChild));
  return p.textContent;
};

// 2026-12-30 本物のページで、YouTube と Twitch のレポートに「https://www.nicovideo.jp/user/@名前」が出ていた。
describe('レポートに文字で出る、人の住所と ID', () => {
  it('ニコニコの住所の形で出ていた配信者は、そのサービスのページの住所になる', () => {
    const tw = numericUidForYtKey('tw:@rtainjapan');
    const yt = numericUidForYtKey('handle:@keep-handle');
    expect(shown(`https://www.nicovideo.jp/user/${tw}`)).toBe('https://www.twitch.tv/rtainjapan');
    expect(shown(`https://www.nicovideo.jp/user/${yt}`)).toBe('https://www.youtube.com/@keep-handle');
  });

  it('ニコ生の本物の住所はそのまま', () => {
    expect(shown('https://www.nicovideo.jp/user/84839881')).toBe('https://www.nicovideo.jp/user/84839881');
  });

  it('ほかのサービスの人は、内部の印を外した ID で出る。ID の無い匿名は名前だけ', () => {
    expect(rooms.displayUserLabel('mx:16943429', 'ファン')).toBe('ファン（16943429）');
    expect(rooms.displayUserLabel('mx:n:匿名', '匿名')).toBe('匿名');
    expect(rooms.displayUserLabel('tw:1001', '')).toBe('1001');
    expect(rooms.displayUserLabel('login:keep', 'ファン')).toBe('ファン（@keep）');
  });

  it('ニコ生の人の ID は変わらない', () => {
    expect(rooms.displayUserLabel('84839881', 'ファン')).toBe('ファン（84839881）');
    expect(rooms.displayUserLabel('a:AbCdEfGh', 'ファン')).toBe('ファン（a:AbCdEfGh）');
  });
});

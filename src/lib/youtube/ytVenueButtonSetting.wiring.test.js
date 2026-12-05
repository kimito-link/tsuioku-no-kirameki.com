import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// 横の欄の「視聴ページに『会場モード』ボタンを出す」を、YouTube 系の視聴ページの会場(venue-inline-entry.js)が読む。
//   2026-12-05 まで読んでいなかった=OFF にしても YouTube・Twitch 等では会場のボタンが出続けていた。
describe('YouTube 系の会場ボタンの表示設定(配線)', () => {
  const src = readFileSync(resolve(__dirname, '../../../extension-youtube/src/venue-inline-entry.js'), 'utf8');
  it('設定を読んでから会場を始め、OFF なら会場を作らない', () => {
    expect(src).toMatch(/KEY_VENUE_BUTTON_VISIBLE/);
    expect(src).toMatch(/Promise\.all\(\[ytPrefetchLocalAssets\(PREFETCH\), readVenueButtonAllowed\(\)\]\)/);
    const sync = src.slice(src.indexOf('function sync()'));
    const gate = sync.indexOf('if (!venueButtonAllowed) return;');
    expect(gate).toBeGreaterThan(0);
    // 横の欄の材料(カード・行動ボード)は会場を出さなくても描く
    expect(sync.indexOf('paintViewerBehaviorBoard(vid);')).toBeLessThan(gate);
    expect(sync.indexOf('mountVenueBarButton(')).toBeGreaterThan(gate);
  });
});

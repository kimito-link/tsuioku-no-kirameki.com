// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { createVenueOfficialBoard, VENUE_OFFICIAL_BOARD_READ_MS } from './venueOfficialBoard.js';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('createVenueOfficialBoard', () => {
  it('公式の上位を出し、15秒以内は読み直さない・知らせが来たら読み直す・配信が変わったら消す', async () => {
    let live = 'lv351952736';
    let reads = 0;
    /** @type {Record<string, any>} */
    const store = {
      nls_koken_api_contrib_lv351952736: { liveId: 'lv351952736', rows: [{ rank: 1, name: 'ゲスト', contribution: 100 }] },
    };
    const b = createVenueOfficialBoard({
      liveKey: () => live,
      read: async (k) => {
        reads += 1;
        return { [k]: store[k] };
      },
    });
    b.tick(1000);
    await flush();
    expect(b.el.hidden).toBe(false);
    expect(b.el.textContent).toContain('ニコ生 公式のギフト貢献度');
    expect(b.el.textContent).toContain('ゲスト');
    b.tick(1000 + VENUE_OFFICIAL_BOARD_READ_MS - 1);
    await flush();
    expect(reads).toBe(1);
    b.onStorageChanged({ nls_koken_api_contrib_lv351952736: { newValue: null } });
    b.tick(1000 + 10);
    await flush();
    expect(reads).toBe(2);
    live = 'lv1';
    b.tick(50000);
    await flush();
    expect(b.el.hidden).toBe(true);
  });

  it('順位表を出したあとで人数が届いたら、読み直しを待たずに札を付ける。行と顔は作り直さない', async () => {
    /** @type {Record<string, { label: string, gold: boolean }>} */
    const marks = {};
    let changed = () => {};
    const b = createVenueOfficialBoard({
      liveKey: () => 'lv1',
      read: async (k) => ({ [k]: { liveId: 'lv1', rows: [{ rank: 1, name: 'たろう', userPageUrl: 'https://www.nicovideo.jp/user/40', contribution: 100 }] } }),
      markFor: ({ userId }) => marks[userId] || null,
      onMarksChange: (fn) => { changed = fn; },
    });
    b.tick(1000);
    await flush();
    const row = b.el.querySelector('.nlsb-topbar-official-row');
    expect(row?.textContent).toContain('たろう');
    expect(row?.querySelector('.nlsb-speech-count')).toBeNull();
    marks['40'] = { label: '2.5万', gold: false };
    changed();
    const tag = row?.querySelector('.nlsb-topbar-official-name + .nlsb-speech-count');
    expect(tag?.textContent).toBe('2.5万');
    expect(tag?.getAttribute('title')).toBe('フォロワー数');
    expect(b.el.querySelector('.nlsb-topbar-official-row')).toBe(row);
    changed();
    expect(row?.querySelectorAll('.nlsb-speech-count')).toHaveLength(1);
    b.reset();
    changed(); // 消したあとに届いても何も出さない
    expect(b.el.hidden).toBe(true);
  });

  it('会場に配線されている(応援者トップの中・見回り・知らせ・配信切替)', () => {
    const src = fs.readFileSync('src/extension/venueBar.js', 'utf8');
    expect(src).toContain('topBar.appendChild(officialBoard.el)');
    expect(src).toContain('officialBoard.tick()');
    expect(src).toContain('officialBoard.onStorageChanged(changes)');
    expect(src).toContain('onMarksChange: onVenueInfluenceChange');
    expect(src).toContain('officialBoard.reset()');
    expect(src).toContain('${VENUE_OFFICIAL_BOARD_CSS}');
  });

  it('YouTube 版の入口が公式の順位表のときだけ会場の印を付ける', () => {
    const src = fs.readFileSync('extension-youtube/src/ytNicoShim.js', 'utf8');
    expect(src).toMatch(/v = \{ \.\.\.fromBoard, venueBoard: venueOfficialBoardWords\(platformOfStreamKey\(vid\)/);
  });
});

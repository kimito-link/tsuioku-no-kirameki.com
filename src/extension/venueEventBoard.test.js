// @vitest-environment happy-dom
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { createVenueEventBoard, VENUE_EVENT_BOARD_READ_MS, VENUE_EVENT_BOARD_RETRY_MS } from './venueEventBoard.js';

const LV = 'lv900000000001';
/** @param {number} rank @param {string} [scope] @returns {any} */
const board = (rank, scope = '') => ({ service: 'ふわっち', eventName: 'テスト', scope, unit: 'pt', fetchedAt: 1000, selfId: '1', self: { rank, point: 10, toNext: 5, toNextKind: 'pass' }, rows: [{ id: '1', name: 'わたし', rank, point: 10 }] });

describe('createVenueEventBoard', () => {
  it('見えている間だけ60秒に1回読み、配信が変わったら消す', async () => {
    let live = LV;
    let shown = false;
    let reads = 0;
    const b = createVenueEventBoard({ liveKey: () => live, isShown: () => shown, read: async () => [board((reads += 1))] });
    await b.tick(1000);
    expect(reads).toBe(0);
    shown = true;
    await b.tick(1000);
    expect(b.el.hidden).toBe(false);
    expect(b.el.textContent).toContain('この配信 1位');
    await b.tick(1000 + VENUE_EVENT_BOARD_READ_MS - 1);
    expect(reads).toBe(1);
    await b.tick(1000 + VENUE_EVENT_BOARD_READ_MS);
    expect(b.el.textContent).toContain('2位');
    live = 'lv900000000002';
    shown = false;
    await b.tick(1000 + VENUE_EVENT_BOARD_READ_MS + 1);
    expect(b.el.hidden).toBe(true);
  });

  it('読めないときは前の表示のまま、間隔を倍にする', async () => {
    let reads = 0;
    const b = createVenueEventBoard({ liveKey: () => LV, isShown: () => true, read: async () => { if ((reads += 1) > 1) throw new Error('HTTP 500'); return [board(3)]; } });
    await b.tick(0);
    await b.tick(60_000);
    expect(b.el.textContent).toContain('3位');
    await b.tick(120_000);
    expect(reads).toBe(2);
    await b.tick(180_000);
    expect(reads).toBe(3);
  });

  it('最初の読み取りに失敗したら、2分待たずに読み直す', async () => {
    let reads = 0;
    const b = createVenueEventBoard({ liveKey: () => LV, isShown: () => true, read: async () => { if ((reads += 1) === 1) throw new Error('HTTP 500'); return [board(3)]; } });
    await b.tick(0);
    expect(b.el.hidden).toBe(true);
    await b.tick(VENUE_EVENT_BOARD_RETRY_MS);
    expect(b.el.textContent).toContain('3位');
  });

  it('いくつも出ていればボタンで切り替える・無ければ何も出さない', async () => {
    const b = createVenueEventBoard({ liveKey: () => LV, isShown: () => true, read: async () => [board(1, '総合'), board(9, '新人')] });
    await b.tick(0);
    const button = /** @type {HTMLButtonElement} */ (b.el.querySelector('button'));
    expect(button.textContent).toBe('1/2');
    button.click();
    expect(b.el.textContent).toContain('新人');
    expect(b.el.textContent).toContain('9位');
    const none = createVenueEventBoard({ liveKey: () => LV, isShown: () => true, read: async () => [] });
    await none.tick(0);
    expect(none.el.hidden).toBe(true);
  });
});

describe('どの会場も同じ部品を通る', () => {
  const read = (/** @type {string} */ p) => fs.readFileSync(p, 'utf8');
  it('会場を作る所は、必ずイベント順位の材料を渡す', () => {
    const inline = read('extension-youtube/src/venue-inline-entry.js');
    expect(inline.match(/readEventBoards: readPlatformEventBoards/g)).toHaveLength((inline.match(/^\s+mountVenueBarButton\(\{/gm) || []).length);
    expect(read('extension-youtube/src/ytVenueStandaloneSources.js')).toContain('readEventBoards: readPlatformEventBoards');
    expect(read('extension-youtube/src/venue-nico-entry.js')).toContain('...ytVenueStandaloneOptions(liveId)');
    expect(read('src/extension/venueBar.js')).toContain('read: options.readEventBoards');
  });
  it('公式の順位を読む通信は eventStandingReader.js の1か所', () => {
    for (const f of ['ytEventStanding.js', 'ytVenueEventBoards.js']) {
      const s = read(`extension-youtube/src/${f}`);
      expect(s).toContain('readStandings(');
      expect(s).not.toMatch(/\bfetch\(/);
    }
  });
});

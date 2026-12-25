import { describe, expect, it } from 'vitest';
import { videoPersonName } from './videoPersonName.js';
import { buildViewerBehaviorBoard } from '../viewerBehavior.js';
import { tileUserIdOf } from '../videoVenueGrid.js';
import { STREAM_PLATFORMS } from '../platform/streamPlatform.js';

describe('videoPersonName', () => {
  it('先頭の @ を1つ外し、空白をそろえる', () => {
    expect(videoPersonName(' @Liam_1538 ')).toBe('Liam_1538');
    expect(videoPersonName('あ  い')).toBe('あ い');
    expect(videoPersonName('a@b')).toBe('a@b');
  });
  it('名前が無ければハンドルを使い、@ だけの名前は消さない', () => {
    expect(videoPersonName('', '@foo')).toBe('foo');
    expect(videoPersonName('@')).toBe('@');
    expect(videoPersonName(null)).toBe('');
  });
});

describe('人の一覧の名前(全サービス)', () => {
  it.each(['youtube', 'niconico', ...Object.keys(STREAM_PLATFORMS)])('%s: 「@名前」と「名前」のどちらで届いても同じ名前になる', (platform) => {
    const nameOf = (/** @type {string} */ name) => buildViewerBehaviorBoard({
      platform, visiblePeople: [{ id: 'person-1', name, handle: '@hith2re' }]
    }).rows[0].name;
    expect(nameOf('@hith2re')).toBe('hith2re');
    expect(nameOf('hith2re')).toBe('hith2re');
  });
  it('前に見たときの記録から名前を取る人も @ を付けない', () => {
    const board = buildViewerBehaviorBoard({
      platform: 'youtube', visiblePeople: [{ id: 'p' }], historyById: { p: { name: '@hith2re' } }
    });
    expect(board.rows[0].name).toBe('hith2re');
  });
  it('名前の欄にしかハンドルが無い人も、席の ID と行き先を失わない', () => {
    const [row] = buildViewerBehaviorBoard({ platform: 'youtube', visiblePeople: [{ id: 'name:@hith2re', name: '@hith2re' }] }).rows;
    expect(tileUserIdOf(row)).toBe('hith2re');
    expect(row.channelUrl).toBe('https://www.youtube.com/@hith2re');
  });
});

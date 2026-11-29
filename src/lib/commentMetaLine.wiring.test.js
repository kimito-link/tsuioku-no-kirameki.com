// v0.1.2272(TNKC-49): 小さな 1 行が、発言パネルとコメビュにだけ・中身があるときだけ出る
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { speechFallbackListHtml } from './venueSpeechStats.js';
import { buildTimelineRowHtml } from './supportTimelineHtml.js';
import { buildSupportActivityTimeline } from './supportActivityTimeline.js';
import { buildVideoVenueGridModel } from './videoVenueGrid.js';

const esc = (/** @type {string} */ s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

describe('発言パネル(手元の発言の一覧)', () => {
  it('並びのそろった 1 行だけを本文の下に出す。空の行は作らない', () => {
    const html = speechFallbackListHtml(['a', 'b'], {}, esc, 10, ['👍5', '']);
    expect(html.match(/nlsb-speech-meta/g)?.length).toBe(1);
    expect(html).toContain('a<span class="nlsb-speech-meta">👍5</span>');
  });
  it('metas が無い・並びが合わないときは今まで通り', () => {
    expect(speechFallbackListHtml(['a'], {}, esc, 10)).not.toContain('nlsb-speech-meta');
    expect(speechFallbackListHtml(['a', 'b'], {}, esc, 10, ['x'])).not.toContain('nlsb-speech-meta');
  });
});

describe('コメビュの行', () => {
  const comments = [
    { id: 'c1', userId: 'u1', nickname: 'A', text: 'がんばれ', capturedAt: 1000, ytKind: 'superchat', ytAmount: 500, ytCurrency: 'JPY' },
    { id: 'c2', userId: 'u2', nickname: 'B', text: 'こんにちは', capturedAt: 2000, ytKind: 'text' },
  ];
  const items = buildSupportActivityTimeline(comments, [], { order: 'asc', limit: 10 });
  it('一言つきのスーパーチャットにだけ meta が付く', () => {
    expect(items.map((x) => /** @type {any} */ (x).meta || '')).toEqual(['🎁 スーパーチャット ￥500', '']);
  });
  it('showMeta のとき(コメビュ)だけ描く。普通のコメントの行は今と同じ', () => {
    const withMeta = buildTimelineRowHtml(items[0], { showMeta: true, now: 3000 });
    expect(withMeta).toContain('nl-tl-row--meta');
    expect(withMeta).toContain('<span class="nl-tl-row__meta">🎁 スーパーチャット ￥500</span>');
    expect(buildTimelineRowHtml(items[0], { now: 3000 })).not.toContain('meta');
    expect(buildTimelineRowHtml(items[1], { showMeta: true, now: 3000 })).toBe(buildTimelineRowHtml(items[1], { now: 3000 }));
  });
});

describe('動画の席', () => {
  it('recentMetas は recentTexts と同じ並び(返信先・👍)', () => {
    const board = { contentKind: 'video', rows: [{ id: 'UC1', name: '@a', comments: [{ text: 'x', likeCount: 3, replyTo: '@taro' }, { text: '' }, { text: 'y' }] }] };
    const seat = buildVideoVenueGridModel(board, { nowMs: 0 })?.bands[0].seats[0];
    expect(seat?.recentTexts).toEqual(['x', 'y']);
    expect(seat?.recentMetas).toEqual(['↩ taro ・ 👍3', '']);
  });
});

describe('出さない場所', () => {
  it('吹き出し・横の欄の流れる帯には、この 1 行の口が無い', () => {
    const venue = fs.readFileSync(new URL('../extension/venueBar.js', import.meta.url), 'utf8');
    const bubbleFn = venue.slice(venue.indexOf('nlsb-bubble-text'), venue.indexOf('nlsb-bubble-text') + 400);
    expect(bubbleFn).not.toContain('commentMeta');
    const ticker = fs.readFileSync(new URL('../extension/comeview-entry.js', import.meta.url), 'utf8');
    expect(ticker.match(/showMeta: true/g)?.length).toBe(1);
  });
});

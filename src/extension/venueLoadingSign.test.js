// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { isVideoCommentsNeverRead } from '../lib/videoVenueGrid.js';
import { VENUE_FEED_LOADING_MAX_MS, VENUE_LOADING_LINGER_MS, VENUE_LOADING_MAX_MS, createVenueLoadingSign, venueLoadingState } from './venueLoadingSign.js';

const live = { video: false, seats: false, elapsedMs: 0, readDone: false, recordedCount: null, paused: false };
const video = { video: true, seats: false, elapsedMs: 0, feed: null };

describe('ライブの会場: 読み込み中を出す・消す', () => {
  it('開いた直後は出し、誰か座ったら消す', () => {
    expect(venueLoadingState(live).mode).toBe('empty');
    expect(venueLoadingState({ ...live, seats: true }).mode).toBe('');
  });

  it('読み終わって記録が0件なら、空の案内に戻す', () => {
    expect(venueLoadingState({ ...live, elapsedMs: 10_000, readDone: true, recordedCount: 0 }).mode).toBe('');
  });

  it('記録があるのに席がまだなら待つ。ただし回り続けない', () => {
    const s = { ...live, readDone: true, recordedCount: 120 };
    expect(venueLoadingState({ ...s, elapsedMs: 10_000 }).mode).toBe('empty');
    expect(venueLoadingState({ ...s, elapsedMs: VENUE_LOADING_MAX_MS }).mode).toBe('');
  });

  it('記録を止めているときは、読み込み中と言わない', () => {
    expect(venueLoadingState({ ...live, paused: true }).mode).toBe('');
  });
});

describe('動画・録画の会場', () => {
  it('まだ並んでいなければ真ん中に、並んでいれば小さく出す', () => {
    const feed = { loading: true, loaded: 34, total: 100 };
    expect(venueLoadingState({ ...video, feed })).toEqual({ mode: 'empty', percent: '34%' });
    expect(venueLoadingState({ ...video, seats: true, feed })).toEqual({ mode: 'more', percent: '34%' });
  });

  it('読んでいる最中は15秒を過ぎても出し、1分で止める', () => {
    const feed = { loading: true };
    expect(venueLoadingState({ ...video, feed, elapsedMs: 22_000 }).mode).toBe('empty');
    expect(venueLoadingState({ ...video, feed, elapsedMs: VENUE_FEED_LOADING_MAX_MS }).mode).toBe('');
    expect(venueLoadingState({ ...video, seats: true, feed, elapsedMs: VENUE_FEED_LOADING_MAX_MS }).mode).toBe('more');
  });

  it('コメントを読む仕組みが無いサービスの動画では、読み込み中と言わない', () => {
    expect(venueLoadingState({ ...video, unread: true }).mode).toBe('');
    expect(['mixch', 'showroom', 'abema'].every(isVideoCommentsNeverRead)).toBe(true);
    expect(['youtube', 'twitch', 'kick', 'twitcasting', 'tiktok', 'whowatch', 'instagram', 'niconico', ''].some(isVideoCommentsNeverRead)).toBe(false);
  });

  it('ページのコメント欄を開いても届かなかったときは、読み込み中と言わない(Instagram のリール)', () => {
    expect(venueLoadingState({ ...video, feed: { loading: false, needsOpen: true } }).mode).toBe('');
  });

  it('全部読んだ・失敗した・長く待ったときは消す', () => {
    expect(venueLoadingState({ ...video, feed: { done: true } }).mode).toBe('');
    expect(venueLoadingState({ ...video, feed: { error: 'x' } }).mode).toBe('');
    expect(venueLoadingState({ ...video, elapsedMs: VENUE_LOADING_MAX_MS }).mode).toBe('');
  });
});

it('置いた表示: 空の案内と入れ替わり、読む合間には点滅しない', () => {
  document.body.innerHTML = '<div><b id="t"></b></div><div id="s"></div>';
  const seatsHost = /** @type {HTMLElement} */ (document.getElementById('s'));
  let at = 1_000;
  let now = { ...video, feed: { loading: true } };
  const sign = createVenueLoadingSign({
    title: /** @type {HTMLElement} */ (document.getElementById('t')), seatsHost, read: () => now, now: () => at,
  });
  const center = /** @type {HTMLElement} */ (seatsHost.querySelector('.nlsb-loading-center'));
  const more = /** @type {HTMLElement} */ (document.querySelector('.nlsb-loading-more'));
  sign.paint();
  expect([center.hidden, more.hidden, seatsHost.classList.contains('nlsb-is-loading')]).toEqual([false, true, true]);
  now = { ...now, seats: true };
  sign.paint();
  expect([center.hidden, more.hidden, seatsHost.classList.contains('nlsb-is-loading')]).toEqual([true, false, false]);
  now = { ...now, feed: { done: true } };
  sign.paint();
  expect(more.hidden).toBe(false);
  at += VENUE_LOADING_LINGER_MS;
  sign.paint();
  expect(more.hidden).toBe(true);
});

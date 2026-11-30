/**
 * チャットリプレイ付きアーカイブ(live_replay)でも、通常の動画コメント欄を席の正本にする。
 * ライブ配信(isLive === true / contentKind === 'live')の会場は変えない。
 * @vitest-environment happy-dom
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ytShouldCollectWatchPageComments } from './ytVideoWatchMeta.js';
import { isVideoVenueContentKind } from '../videoWatch/videoVenueKind.js';
import { recordedRowsOrAnyVideoCardRows } from '../videoWatch/videoCommentRows.js';
import { venueItemsForPlatform } from '../platform/platformMetrics.js';
import { VIDEO_GRID_EMPTY_HINT } from '../videoVenueGrid.js';
import { createVenueVideoGrid } from '../../extension/venueVideoGrid.js';

const ROOT = process.cwd();
const readRepo = (/** @type {string} */ rel) => readFileSync(`${ROOT}/${rel}`, 'utf8');

describe('ytShouldCollectWatchPageComments / isVideoVenueContentKind', () => {
  it('通常動画とアーカイブは集め、いま配信中は集めない', () => {
    expect(ytShouldCollectWatchPageComments('video', false)).toBe(true);
    expect(ytShouldCollectWatchPageComments('video', null)).toBe(true);
    expect(ytShouldCollectWatchPageComments('live_replay', false)).toBe(true);
    expect(ytShouldCollectWatchPageComments('live_replay', null)).toBe(true);
    expect(ytShouldCollectWatchPageComments('live_replay', true)).toBe(false);
    expect(ytShouldCollectWatchPageComments('video', true)).toBe(false);
    expect(ytShouldCollectWatchPageComments('live', false)).toBe(false);
    expect(ytShouldCollectWatchPageComments('live', true)).toBe(false);
    expect(ytShouldCollectWatchPageComments('unknown', false)).toBe(false);
    expect(ytShouldCollectWatchPageComments('', false)).toBe(false);
  });

  it('会場グリッドと帯は video と live_replay だけ動画側', () => {
    expect(isVideoVenueContentKind('video')).toBe(true);
    expect(isVideoVenueContentKind('live_replay')).toBe(true);
    expect(isVideoVenueContentKind('live')).toBe(false);
    expect(isVideoVenueContentKind('')).toBe(false);
    expect(isVideoVenueContentKind(undefined)).toBe(false);
  });
});

describe('recordedRowsOrAnyVideoCardRows: live_replay の空記録はカードへ', () => {
  const id = 'Abcdefghijk';
  const live = [{ text: 'replay row', recordedAt: 1 }];
  const video = [{ text: 'video comment', recordedAt: 2, skipVoice: true }];
  const card = { videoId: id, card: { videoRows: video } };

  it('記録が空のアーカイブは動画カードの行を使う', () => {
    expect(recordedRowsOrAnyVideoCardRows([], [card], id, 'live_replay')).toEqual(video);
  });

  it('手動リプレイで貯まった記録はそのまま使う', () => {
    expect(recordedRowsOrAnyVideoCardRows(live, [card], id, 'live_replay')).toEqual(live);
  });

  it('ライブは空でもカードへ落とさない', () => {
    expect(recordedRowsOrAnyVideoCardRows([], [card], id, 'live')).toEqual([]);
    expect(recordedRowsOrAnyVideoCardRows(live, [card], id, 'live')).toEqual(live);
  });

  it('通常動画はこれまでどおりカードの行', () => {
    expect(recordedRowsOrAnyVideoCardRows([], [card], id, 'video')).toEqual(video);
    expect(recordedRowsOrAnyVideoCardRows(live, [card], id, 'video')).toEqual(video);
  });
});

describe('会場の帯: live_replay は動画用(再生・コメント)で、ライブ空会場の記録・経過・推定は出さない', () => {
  it('YouTube のアーカイブは再生とコメントだけ', () => {
    const items = venueItemsForPlatform('youtube', {
      records: { text: '0', isPlaceholder: false },
      concurrent: { text: '—', isPlaceholder: true },
      streamAge: { text: '—', isPlaceholder: true },
      facts: { contentKind: 'live_replay', viewCount: 1340000, commentCount: 405 },
    }) || [];
    expect(items.find((i) => i.key === 'concurrent')).toMatchObject({ label: '再生', text: '1,340,000', unit: '回' });
    expect(items.find((i) => i.key === 'comments')).toMatchObject({ label: 'コメント', text: '405', unit: '件' });
    expect(items.some((i) => i.key === 'records' || i.label === '記録')).toBe(false);
    expect(items.some((i) => i.key === 'streamAge' || i.label === '経過')).toBe(false);
    expect(items.some((i) => /推定/.test(i.label))).toBe(false);
  });

  it('ライブの帯は記録・経過を残す', () => {
    const items = venueItemsForPlatform('youtube', {
      records: { text: '12', isPlaceholder: false },
      concurrent: { text: '80', isPlaceholder: false },
      streamAge: { text: '15分', isPlaceholder: false },
      facts: { contentKind: 'live', viewers: 80, streamAgeProvenance: 'official' },
    }) || [];
    expect(items.find((i) => i.key === 'records')).toMatchObject({ label: '記録', text: '12' });
    expect(items.find((i) => i.key === 'streamAge')).toMatchObject({ label: '経過', text: '15分' });
    expect(items.find((i) => i.key === 'concurrent')?.label).not.toBe('再生');
  });
});

function board(people) {
  return {
    contentKind: 'video',
    rows: people.map((p, i) => ({
      id: p.id, name: p.name, avatarUrl: '', pageAgeMs: 1000 * i, pageOrder: i, commentCount: p.comments.length,
      comments: p.comments.map((t) => ({ text: t, timeText: '1日前' })),
    })),
  };
}

function setupGrid({ getVideoBoard, open = true, liveKey = 'lv1' } = {}) {
  const root = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'nlsb-title';
  title.textContent = '会場参加者 0人';
  const seatsHost = document.createElement('div');
  seatsHost.className = 'nlsb-seats';
  const empty = document.createElement('div');
  empty.className = 'nlsb-empty-message';
  empty.textContent = 'まだ名前付きの参加者がいません';
  seatsHost.appendChild(empty);
  const topBarList = document.createElement('div');
  root.append(title, seatsHost, topBarList);
  document.body.appendChild(root);
  const hoverDataByEl = new WeakMap();
  const state = { open, liveKey };
  const grid = createVenueVideoGrid({
    seatsHost, topBarList, getRoot: () => root, isOpen: () => state.open, liveKey: () => state.liveKey,
    getVideoBoard, hoverDataByEl, closeHoverCard: () => {},
    buildTile: (p) => {
      const el = document.createElement('span');
      el.className = 'nl-story-userlane-cell';
      el.innerHTML = '<span class="nl-story-userlane-meta"><span class="nl-story-userlane-meta__name"></span></span>';
      el.querySelector('.nl-story-userlane-meta__name').textContent = p.name;
      return el;
    },
    displayName: (n) => n, platformId: 'youtube',
  });
  return { root, title, seatsHost, grid, state };
}

const flush = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };

describe('画面内会場グリッド: live_replay でも動画の席を出し、0席ではライブ空会場に戻さない', () => {
  it('live_replay でコメントが読めたら席を出す', async () => {
    const t = setupGrid({
      getVideoBoard: async () => board([
        { id: 'UC1', name: '@a', comments: ['hi'] },
        { id: 'UC2', name: '@b', comments: ['yo'] },
      ]),
    });
    t.grid.sync('live_replay');
    await flush();
    expect(t.grid.isOn()).toBe(true);
    expect(t.grid.seatCount()).toBe(2);
    expect(t.title.textContent).toBe('会場参加者 2人');
    expect(t.root.classList.contains('nlsb-vgrid-on')).toBe(true);
  });

  it('0席のアーカイブは案内を出し、ライブ空会場の文言へ戻さない', async () => {
    const t = setupGrid({ getVideoBoard: async () => board([]) });
    t.grid.sync('live_replay');
    await flush();
    expect(t.grid.isOn()).toBe(true);
    expect(t.grid.seatCount()).toBe(0);
    expect(t.root.classList.contains('nlsb-vgrid-on')).toBe(true);
    expect(t.seatsHost.textContent).toContain(VIDEO_GRID_EMPTY_HINT);
    const empty = t.seatsHost.querySelector('.nlsb-empty-message');
    expect(getComputedStyle(empty).display === 'none' || t.root.classList.contains('nlsb-vgrid-on')).toBe(true);
  });

  it('いま配信中(live)へ戻したらグリッドを閉じる', async () => {
    const t = setupGrid({ getVideoBoard: async () => board([{ id: 'UC1', name: '@a', comments: ['hi'] }]) });
    t.grid.sync('live_replay');
    await flush();
    expect(t.grid.isOn()).toBe(true);
    t.grid.sync('live');
    expect(t.grid.isOn()).toBe(false);
    expect(t.root.classList.contains('nlsb-vgrid-on')).toBe(false);
  });

  it('手動リプレイでライブ席が既にあるときは、空の動画グリッドで隠さない', async () => {
    const t = setupGrid({ getVideoBoard: async () => board([]) });
    const stack = document.createElement('div');
    stack.className = 'nlsb-venue-lane-stack';
    const cell = document.createElement('span');
    cell.className = 'nl-story-userlane-cell';
    cell.textContent = '@replay-user';
    stack.appendChild(cell);
    t.seatsHost.appendChild(stack);
    t.grid.sync('live_replay');
    await flush();
    expect(t.grid.isOn()).toBe(false);
    expect(t.seatsHost.textContent).toContain('@replay-user');
    expect(t.seatsHost.textContent).not.toContain(VIDEO_GRID_EMPTY_HINT);
  });
});

describe('配線: 裏方はアーカイブのカードを消さず、スーパーチャットはライブだけ', () => {
  it('background-entry は live_replay でカードを書き、live のときだけ消す', () => {
    const bg = readRepo('extension-youtube/src/background-entry.js');
    expect(bg).toMatch(/if \(kind === 'video' \|\| kind === 'live_replay'\) \{/);
    expect(bg).toContain('publishVideoWatchCard({');
    expect(bg).toMatch(/\} else if \(kind === 'live'\) \{\s*clearVideoWatchCardIfSame\(videoId\);/);
    expect(bg).not.toMatch(/kind === 'live' \|\| kind === 'live_replay'/);
  });

  it('content-chat-entry はアーカイブでもコメント欄を sendMeta の中で読む(新しいタイマーなし)', () => {
    const src = readRepo('extension-youtube/src/content-chat-entry.js');
    expect(src).toContain("ytShouldCollectWatchPageComments(contentKind, attrBool('data-nl-yt-is-live'))");
    expect(src).toContain('const collectVideoComments');
    expect(src).toContain('ytCommentScanGate.read(document, videoId');
    expect((src.match(/setInterval\(/g) || []).length).toBe(4);
  });

  it('venue-inline-entry はスーパーチャットボタンをライブ中以外 hidden にする', () => {
    const src = readRepo('extension-youtube/src/venue-inline-entry.js');
    expect(src).toContain('function isCurrentWatchLiveNow()');
    expect(src).toContain('function syncVenueGiftButton()');
    expect(src).toContain("const hide = !isCurrentWatchLiveNow();");
    expect(src).toContain('syncVenueGiftButton()');
    expect(src).toContain("giftLabel: '💲 スーパーチャット'");
  });
});

// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
afterEach(() => { document.body.replaceChildren(); delete globalThis.chrome; });
it.each(['@example', '@12345'])('会場の表示ハンドル%sと本人の人数キーを分離する', async (handle) => {
  vi.resetModules();
  const id = 'UCaaaaaaaaaaaaaaaaaaaaaa';
  const key = 'nls_influence_v1';
  globalThis.chrome = { storage: { local: { get: async () => ({ [key]: { [`yt:${id}`]: { count: 2468, at: Date.now() }, 'nico:12345': { count: 9999, at: Date.now() } } }) }, onChanged: { removeListener() {}, addListener() {} } } };
  const { wireVenueInfluence, noteVenueSpeechUid, venueSpeechCountHtml } = await import('./venueInfluenceMark.js');
  const { createVenueVideoGrid } = await import('./venueVideoGrid.js');
  wireVenueInfluence({ bubbleLayer: document.createElement('div'), getLiveId: () => '' });
  for (let i = 0; i < 6; i++) await Promise.resolve();
  const seatsHost = document.createElement('div'); document.body.append(seatsHost);
  const hoverDataByEl = new WeakMap();
  const grid = createVenueVideoGrid({ seatsHost, topBarList: document.createElement('div'), getRoot: () => seatsHost, isOpen: () => true, liveKey: () => '', hoverDataByEl, closeHoverCard() {}, displayName: (n) => n, platformId: 'youtube',
    getVideoBoard: async () => ({ contentKind: 'video', platform: 'youtube', rows: [{ id, name: handle, handle, avatarUrl: '', commentCount: 1, comments: [{ text: 'synthetic', timeText: '1日前' }] }] }),
    buildTile: () => { const el = document.createElement('span'); el.className = 'nl-story-userlane-cell'; el.innerHTML = '<img class="nl-story-userlane-avatar"><span class="nl-story-userlane-meta"></span>'; return el; },
  });
  grid.sync('video'); for (let i = 0; i < 8; i++) await Promise.resolve();
  expect(seatsHost.querySelector('.nl-influence-tag')?.textContent).toBe('2468');
  noteVenueSpeechUid(handle.slice(1));
  expect(venueSpeechCountHtml(handle.slice(1))).toContain('2468');
  expect(venueSpeechCountHtml(handle.slice(1))).not.toContain('9999');
  const tile = seatsHost.querySelector('.nl-story-userlane-cell');
  expect(hoverDataByEl.get(tile)).toMatchObject({ uid: handle.slice(1), channelId: id });
  grid.sync('live');
});

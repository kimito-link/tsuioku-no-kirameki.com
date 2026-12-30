// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { document.body.replaceChildren(); delete globalThis.chrome; });

// 2026-12-30: 会場は返信した人の札の人数を引く関数を登録していなかった。会場を始めただけで、返信した人の行に札が付く。
it('会場を始めると、動画の返信した人の行にも影響力の札が付く', async () => {
  vi.resetModules();
  const key = 'nls_influence_v1';
  const id = 'UCcccccccccccccccccccccc';
  globalThis.chrome = { storage: { local: { get: async () => ({ [key]: { [`yt:${id}`]: { count: 3400, at: Date.now() } } }) }, onChanged: { addListener() {}, removeListener() {} } } };
  const { wireVenueInfluence } = await import('./venueInfluenceMark.js');
  const { videoAuthorLineHtml } = await import('../lib/videoWatch/videoReplyAuthor.js');
  wireVenueInfluence({ bubbleLayer: document.createElement('div'), getLiveId: () => '' });
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 5));
  const line = document.createElement('div');
  line.innerHTML = videoAuthorLineHtml({ id, channelId: id, name: '返信した人' });
  document.body.append(line);
  expect(line.querySelector('.nl-tl-influence')?.textContent).toBe('3400');
});

// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { document.body.replaceChildren(); delete globalThis.chrome; });

// 2026-12-25 りんく「影響力の数字が今まで出ていなかったけど急に付いた」: 動画の会場の返信した人の札は、
//   行を描いたときにしか付かなかった。人数が後から届いたら、行を作り直さずに付く。
it('返信した人の人数が後から届くと、行を作り直さずに札が付き、重ならない', async () => {
  vi.resetModules();
  const key = 'nls_influence_v1';
  /** @type {Array<(changes: any, area: string) => void>} */
  const listeners = [];
  globalThis.chrome = { storage: { local: { get: async () => ({ [key]: {} }) }, onChanged: { addListener: (fn) => listeners.push(fn), removeListener() {} } } };
  const { setVideoInfluenceOf, videoAuthorLineHtml } = await import('../lib/videoWatch/videoReplyAuthor.js');
  const { influenceMarks } = await import('./influenceMarks.js');
  const { wireVenueInfluence } = await import('./venueInfluenceMark.js');
  setVideoInfluenceOf((person) => influenceMarks().markFor(person));
  wireVenueInfluence({ bubbleLayer: document.createElement('div'), getLiveId: () => '' });
  for (let i = 0; i < 6; i++) await Promise.resolve();
  const id = 'UCbbbbbbbbbbbbbbbbbbbbbb';
  const line = document.createElement('div');
  line.innerHTML = videoAuthorLineHtml({ id, channelId: id, name: '返信した人', handle: '@reply-person' });
  document.body.append(line);
  expect(line.querySelector('.nl-tl-influence')).toBeNull();
  const fire = (value) => { for (const fn of listeners) fn({ [key]: { newValue: value } }, 'local'); };
  fire({ [`yt:${id}`]: { count: 52000, at: Date.now() } });
  await vi.waitFor(() => expect(line.querySelector('.nl-tl-influence')?.textContent).toBe('5.2万'));
  // 名前のすぐ後ろに1つだけ
  expect(line.querySelector('.nl-reply-author__name')?.nextElementSibling?.classList.contains('nl-tl-influence')).toBe(true);
  fire({ [`yt:${id}`]: { count: 52000, at: Date.now() } });
  expect(line.querySelectorAll('.nl-tl-influence')).toHaveLength(1);
});

import { expect, it } from 'vitest';
import { deriveAvatarUrlFromUid } from './deriveAvatarUrlFromUid.js';
import { createTopSupporterFaces } from './topSupporterFaces.js';

const row = (/** @type {string} */ avatar, rank = 1) => ({ rank, participant: { key: 'u:8000000001', userId: '8000000001', name: 'yeshyt', avatar, count: 1 } });
const GUESS = deriveAvatarUrlFromUid('8000000001'); // 番号から組み立てた URL。Kick などの人では絵が無い
const ICON = 'https://files.kick.com/a.webp';

it('あとからアイコンが届いたら描き直し、同じ内容なら描き直さない', () => {
  const faces = createTopSupporterFaces();
  const first = faces.resolve([row('')]).sig;
  expect(faces.resolve([row('')]).sig).toBe(first);
  const got = faces.resolve([row(ICON)]);
  expect(got.sig).not.toBe(first);
  expect(faces.resolve([row('https://files.kick.com/a-small.webp')]).sig).toBe(got.sig);
});

it('番号から組み立てただけの URL のあとに本人のアイコンが届いても描き直す', () => {
  const faces = createTopSupporterFaces();
  const first = faces.resolve([row(GUESS)]);
  expect(first.list[0].participant.avatar).toBe(GUESS);
  expect(faces.resolve([row(ICON)]).sig).not.toBe(first.sig);
  expect(faces.resolve([row(GUESS)]).list[0].participant.avatar).toBe(ICON);
});

it('アイコンが一瞬取れなくなっても丸に戻さない。配信が変わったら忘れる', () => {
  const faces = createTopSupporterFaces();
  const got = faces.resolve([row(ICON)]);
  const lost = faces.resolve([row('')]);
  expect(lost.sig).toBe(got.sig);
  expect(lost.list[0].participant.avatar).toBe(ICON);
  faces.reset();
  expect(faces.resolve([row('')]).list[0].participant.avatar).toBe('');
});

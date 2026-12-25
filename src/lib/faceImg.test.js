// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { faceSrcFor, laneThumbFlag, noteFaceFailed, noteFaceLoaded, resetFaceImgMemoryForTests } from './faceImg.js';
import { avatarUrlKey, sharedAvatarLoadMemory } from './supportGrowthAvatarLoad.js';

const REAL = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1234/12345678.jpg';
const FAKE = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>';

/** @returns {{ failedKeys: Map<string, any>, succeededKeys: Set<string> }} */
const freshMemory = () => ({ failedKeys: new Map(), succeededKeys: new Set() });

afterEach(() => resetFaceImgMemoryForTests());

describe('faceSrcFor', () => {
  it('まだ確かめていない本物の URL はそのまま出す', () => {
    expect(faceSrcFor({ uid: '1', avatar: REAL, fallbackAvatar: FAKE }, freshMemory())).toBe(REAL);
  });
  it('失敗が覚えられている URL は読みに行かず最初から仮の絵', () => {
    const mem = freshMemory();
    noteFaceFailed(REAL, mem);
    expect(mem.failedKeys.get(avatarUrlKey(REAL))).toMatchObject({ kind: 'error', failCount: 1 });
    expect(faceSrcFor({ uid: '1', avatar: REAL, fallbackAvatar: FAKE }, mem)).toBe(FAKE);
  });
  it('本物の顔を一度出せた人は、avatar が仮の絵になっても本物のまま', () => {
    const mem = freshMemory();
    noteFaceLoaded('1', REAL, mem);
    expect(mem.succeededKeys.has(avatarUrlKey(REAL))).toBe(true);
    expect(faceSrcFor({ uid: '1', avatar: FAKE, fallbackAvatar: FAKE }, mem)).toBe(REAL);
    expect(faceSrcFor({ uid: '2', avatar: FAKE, fallbackAvatar: FAKE }, mem)).toBe(FAKE);
  });
  it('出す顔が無ければ空', () => {
    expect(faceSrcFor(null, freshMemory())).toBe('');
  });
  it('既定はページ共有の覚えを使う', () => {
    noteFaceFailed(REAL);
    expect(faceSrcFor({ uid: '1', avatar: REAL, fallbackAvatar: FAKE })).toBe(FAKE);
    sharedAvatarLoadMemory().failedKeys.delete(avatarUrlKey(REAL));
  });
});

describe('laneThumbFlag', () => {
  it('本物 → 仮 → 本物 と揺れても同じ人は 1 のまま', () => {
    expect([REAL, FAKE, REAL].map((s) => laneThumbFlag('u:1', s))).toEqual(['1', '1', '1']);
  });
  it('本物を出したことのない人・鍵の無い人は仮の絵で 0', () => {
    expect(laneThumbFlag('u:2', FAKE)).toBe('0');
    expect(laneThumbFlag('', REAL)).toBe('1');
    expect(laneThumbFlag('', FAKE)).toBe('0');
  });
});

it('大勢が来ても、最近の人の顔は忘れない(上限を超えたら古い人から忘れる)', () => {
  const mem = freshMemory();
  const urlOf = (/** @type {number} */ i) => `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1/${i}.jpg`;
  for (let i = 1; i <= 5001; i += 1) noteFaceLoaded(String(i), urlOf(i), mem);
  const shown = (/** @type {number} */ i) => faceSrcFor({ uid: String(i), avatar: FAKE, fallbackAvatar: FAKE }, mem);
  expect(shown(1)).toBe(FAKE);
  expect(shown(2)).toBe(urlOf(2));
  expect(shown(5001)).toBe(urlOf(5001));
});

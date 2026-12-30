/**
 * 同じコメント番号に別の人の情報が届いたとき、記録する側(content-entry.js)でも名前と顔が混ざらない。
 * content-entry.js は読み込むと動き出すので、その部分だけ切り出して動かす。
 */
import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { interceptNameForUid, mergeInterceptPersonFields } from './niconicoInterceptLearn.js';
import { isDifferentPersonId, mergeUserIdForEnrichment } from './userIdPreference.js';
import { contribRankingMirrorChanged, nextContribRankingMirror } from './contribRankingMirror.js';
import { createKeyedStorageQueue } from './storageOpTimeout.js';
const src = readFileSync(new URL('../extension/content-entry.js', import.meta.url), 'utf8');
const isHttp = (u) => /^https?:/.test(String(u || ''));
const A = { no: '10', uid: '11111111', name: '太郎', av: 'https://x/a.jpg' };
const B = { no: '10', uid: '22222222' };
it('数値IDの名前が、あとから来た184の「匿名」で消えない', () => {
  expect(mergeInterceptPersonFields({ uid: '11111111', name: '太郎', av: '' }, { uid: 'a:abcdefgh', name: '匿名', av: '' }))
    .toEqual({ uid: '11111111', name: '太郎', av: '' });
});
it('受け側(150ms をまたぐ)で別人の名前が残らない', () => {
  const s = src.indexOf("  if (Array.isArray(entries)) {\n    for (const { no, uid, name, av } of entries)");
  const e = src.indexOf('  trimMapToMax(activeUserTimestamps, ACTIVE_USER_MAP_MAX);', s);
  expect(s > 0 && e > s).toBe(true);
  const map = new Map();
  const f = new Function('entries', 'interceptedUsers', 'interceptedNicknames', 'interceptedAvatars', 'activeUserTimestamps', 'reconcileEntries', 'isHttpAvatarUrl', 'isAvatarSafeToAssociate', 'seenNow', 'mergeInterceptPersonFields', src.slice(s, e));
  for (const batch of [[A], [B]]) f(batch, map, new Map(), new Map(), new Map(), [], isHttp, () => true, 1, mergeInterceptPersonFields);
  expect(map.get('10')).toEqual({ uid: '22222222' });
});
it('人の控えへ送る前のまとめで別人の名前が残らない', () => {
  const s = src.indexOf('  const mergedByNo = new Map();', src.indexOf('async function runInterceptReconcile'));
  const e = src.indexOf('  const mergedUsersByUid', s);
  const f = new Function('entries', 'isHttpAvatarUrl', 'mergeInterceptPersonFields', src.slice(s, e) + '\nreturn mergedByNo;');
  expect(f([A, { ...B, name: '', av: '' }], isHttp, mergeInterceptPersonFields).get('10')).toEqual({ no: '10', uid: '22222222', name: '', av: '' });
});
it('行のIDを残したのに、別人の名前と顔が付かない', () => {
  const s = src.indexOf('function enrichRowsWithInterceptedUserIds');
  const e = src.indexOf('\n}\n', s) + 2;
  const f = new Function('interceptedUsers', 'interceptedNicknames', 'interceptedAvatars', 'detectBroadcasterUserIdFromDom', 'mergeUserIdForEnrichment', 'isHttpAvatarUrl', 'anonymousNicknameFallback', 'resolveUserEntryAvatarSignals', 'broadcasterUidCache', 'broadcasterIconUrlCache', 'isDifferentPersonId', 'interceptNameForUid',
    src.slice(s, e) + '\nreturn enrichRowsWithInterceptedUserIds;')(
    new Map([['10', { uid: '22222222', name: '花子' }]]), new Map(), new Map(), () => '', mergeUserIdForEnrichment, (u) => /^http/.test(u || ''), () => '', () => ({}), '', '', isDifferentPersonId, interceptNameForUid);
  const [r] = f([{ commentNo: '10', text: 'a', userId: '11111111', nickname: '太郎' }]);
  expect([r.userId, r.nickname]).toEqual(['11111111', '太郎']);
});
it('前の順位を読めなかったとき、空の返事で消さない', async () => {
  const at = src.indexOf('function maybeFetchKokenContribRankingMirrorOnce');
  const s = src.indexOf('const writeMirror = ', at);
  const e = src.indexOf('const alignToken', s);
  const writes = [];
  const chrome = { storage: { local: { get: async () => { throw new Error('IO error'); }, set: async (v) => { writes.push(v); } } } };
  let done;
  const q = createKeyedStorageQueue(1000);
  const w = new Function('enqueueContribRankingMirror', 'key', 'liveId', 'lid', 'chrome', 'isContextInvalidatedError', 'nextContribRankingMirror', 'resolveApiProgramLvForLiveId', 'contribRankingMirrorChanged', 'kokenContribStorageKey',
    src.slice(s, e) + '\nreturn writeMirror;')((k, j) => { done = q(k, j); }, 'k', 'lv1', 'lv1', chrome, () => false, nextContribRankingMirror, (x) => x, contribRankingMirrorChanged, () => 'k');
  w({ requestedProgramLv: 'lv1', rows: null, lastOk: true, lastStatus: 200, capturedAt: 1 });
  await done;
  expect(writes).toEqual([]);
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachCommenterFollowToReport } from './htmlReportDocument.js';
import { NICO_USER_FOLLOWING_FETCH_MESSAGE_TYPE } from '../../../lib/nicoUserFollowingApi.js';
import { KEY_COMMENTER_FOLLOWING_LIST_CACHE, KEY_COMMENTER_FOLLOWING_LIST_CONSENT } from '../../../lib/storageKeys.js';

/** @type {Record<string, unknown>} */
let store;
/** @type {string[]} */
let asked;
/** 一覧のほかの問い合わせ(名前とアイコン) @type {string[]} */
let others;

/** @param {(count: number) => object} answer 何人目かを受けて、service worker の返事を返す */
function fakeChrome(answer) {
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (keys) => Object.fromEntries([keys].flat().filter((k) => k in store).map((k) => [k, store[k]])),
        set: async (bag) => void Object.assign(store, structuredClone(bag)),
        getKeys: async () => Object.keys(store)
      }
    },
    runtime: {
      sendMessage: async (msg) => {
        if (msg.type !== NICO_USER_FOLLOWING_FETCH_MESSAGE_TYPE) {
          others.push(msg.uid);
          return { ok: false };
        }
        asked.push(msg.uid);
        return answer(asked.length);
      }
    }
  });
}

async function makeReport() {
  const report = {
    liveId: 'lv123456789',
    broadcasterUserId: '900',
    topUsers: [],
    allNumericCommenters: [1, 2, 3, 4, 5].map((n) => ({ userId: `9100${n}`, count: 10 - n }))
  };
  const done = attachCommenterFollowToReport(report, report.liveId, { cacheOnly: true, fetchFollowingList: true }, { inlinePassive: true, watchMetaSnapshot: null });
  await vi.runAllTimersAsync();
  await done;
  return report;
}

const listOk = { ok: true, status: 200, followingStatus: 'ok', userIds: ['424242'], totalCount: 1, truncated: false, pageCount: 1 };

describe('フォロー一覧の読み取りを止める', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    store = { [KEY_COMMENTER_FOLLOWING_LIST_CONSENT]: '1' };
    asked = [];
    others = [];
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('途中でやめなければ、全員を読んでレポートに入れる', async () => {
    fakeChrome(() => listOk);
    const report = await makeReport();
    expect(asked).toHaveLength(5);
    expect(report.followingListCoverage.readable).toBe(5);
  });

  it('2人目の途中でやめたら、3人目を読まず、レポートにも控えにも入れない', async () => {
    fakeChrome((count) => {
      if (count === 2) delete store[KEY_COMMENTER_FOLLOWING_LIST_CONSENT];
      return listOk;
    });
    const report = await makeReport();
    expect(asked).toHaveLength(2);
    expect(report.followingListCoverage.readable).toBe(0);
    expect(JSON.stringify(report)).not.toContain('424242');
    expect(store).not.toHaveProperty(KEY_COMMENTER_FOLLOWING_LIST_CACHE);
  });

  it('やめたあと・429 で断られたあとは、名前とアイコンも引きに行かない', async () => {
    const two = { ...listOk, userIds: ['424242', '424243'], totalCount: 2 };
    fakeChrome(() => two);
    await makeReport();
    expect(others).toHaveLength(2);

    others = [];
    store = { [KEY_COMMENTER_FOLLOWING_LIST_CONSENT]: '1' };
    asked = [];
    fakeChrome((count) => {
      if (count === 3) delete store[KEY_COMMENTER_FOLLOWING_LIST_CONSENT];
      return two;
    });
    await makeReport();
    expect(others).toEqual([]);

    store = { [KEY_COMMENTER_FOLLOWING_LIST_CONSENT]: '1' };
    asked = [];
    fakeChrome((count) => (count < 3 ? two : { ok: false, status: 429, followingStatus: 'error' }));
    await makeReport();
    expect(others).toEqual([]);
  });

  it('429 は1人目で止める。403 は一覧を見せない人でも返るので、3人続いたら止める', async () => {
    fakeChrome(() => ({ ok: false, status: 429, followingStatus: 'error' }));
    await makeReport();
    expect(asked).toHaveLength(1);

    asked = [];
    store = { [KEY_COMMENTER_FOLLOWING_LIST_CONSENT]: '1' };
    fakeChrome(() => ({ ok: false, status: 403, followingStatus: 'forbidden' }));
    await makeReport();
    expect(asked).toHaveLength(3);
  });
});

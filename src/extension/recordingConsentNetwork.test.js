// @vitest-environment happy-dom
// 同意待ちの間は、イベント番号を当プロジェクトのサーバーへ送らず、更新の一言も読まない。
// 同意したら同じ画面のまま読み直す。背景の実際の処理を切り出して、会場・横の欄につなぐ。
import fs from 'node:fs';
import vm from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventScoreRankingStorageKey } from '../lib/eventScoreRankingRelay.js';
import { KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';
import { KEY_UPDATE_READY } from '../lib/updateReadyKeys.js';
import { installTestLocks, removeTestLocks } from '../../tests/setup/recordingLocks.js';

const LV = 'lv350000001';
const settle = async () => { for (let i = 0; i < 15; i++) await new Promise((r) => setTimeout(r, 0)); };

async function setup(/** @type {any} */ consent) {
  vi.resetModules();
  // 裏方と拡張の画面は chrome-extension: のページで、Web Locks がある
  vi.stubGlobal('location', { protocol: 'chrome-extension:' });
  installTestLocks();
  /** @type {any} */
  const bag = {
    [eventScoreRankingStorageKey(LV)]: {
      liveId: LV,
      events: [{
        key: '202612-test', title: 'テスト大会', gotAt: Date.now(),
        self: { id: '555', name: 'じぶん', rank: 3, score: 700 },
        rows: [{ id: '555', name: 'じぶん', rank: 3, score: 700 }]
      }]
    }
  };
  if (consent !== undefined) bag[KEY_RECORDING_CONSENT] = consent;
  /** @type {any[]} */
  const listeners = [];
  /** @type {any[]} */
  const messages = [];
  const held = { on: false, /** @type {any[]} */ queue: [] };
  const local = {
    get: vi.fn(async (/** @type {any} */ keys) => {
      const list = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(list.filter((k) => k in bag).map((k) => [k, bag[k]]));
    }),
    set: vi.fn(async (/** @type {any} */ o) => {
      /** @type {any} */
      const changes = {};
      for (const k of Object.keys(o)) { changes[k] = { oldValue: bag[k], newValue: o[k] }; bag[k] = o[k]; }
      for (const f of [...listeners]) f(changes, 'local');
    })
  };
  const fetchMock = vi.fn(async (/** @type {any} */ url) => ({
    ok: true,
    json: async () => String(url).includes('update-notes')
      ? { extension: [{ version: '0.1.10', note: '一言' }] }
      : { ok: true, separateEventRanking: true, official: { note: '公式', rows: [{ id: '555', name: 'じぶん', rank: 1, score: 700 }] } }
  }));
  vi.stubGlobal('fetch', fetchMock);
  const chromeMock = {
    storage: { local, onChanged: { addListener: (/** @type {any} */ f) => listeners.push(f) } },
    runtime: {
      id: 'self',
      getManifest: () => ({ name: 'アプリ名', version: '0.1.9' }),
      onMessage: { addListener: (/** @type {any} */ f) => messages.push(f) },
      /** @param {any} msg @param {any} [cb] */
      sendMessage(msg, cb) {
        return new Promise((resolve) => {
          // Chrome と同じく、受け手の全員に渡す(同意の受け手は、自分宛てでないメッセージに答えない)
          for (const f of messages) f(msg, { id: 'self' }, (/** @type {any} */ v) => {
            const deliver = () => { if (cb) cb(v); resolve(v); };
            if (held.on) held.queue.push(deliver); else deliver();
          });
        });
      }
    }
  };
  vi.stubGlobal('chrome', chromeMock);
  await import('./recording-consent-sw-entry.js');
  const src = fs.readFileSync('extension/background.js', 'utf8');
  const start = src.indexOf('const AUDITION_EVENT_FULL_LIST_MESSAGE_TYPE =');
  const end = src.indexOf('/* ニコニコ ユーザープロフィール 無認証 API', start);
  /** @type {any} */
  const ctx = { chrome: chromeMock, fetch: fetchMock, AbortSignal, Date, Map, Set, Promise, String, encodeURIComponent, console, AUDITION_EVENT_KEY_RE: /^[a-z0-9][a-z0-9_-]{1,80}$/i };
  ctx.globalThis = ctx;
  ctx.__nlsIsRecordingConsentPending = /** @type {any} */ (globalThis).__nlsIsRecordingConsentPending;
  vm.createContext(ctx);
  vm.runInContext(src.slice(start, end), ctx);

  document.body.innerHTML = '<div id="consent"></div><div id="nlEventLiveBoard" hidden><div data-evb-role="cards"></div><details data-evb-role="full"><summary data-evb-role="summary"></summary><div data-evb-role="fullhead"></div><ol data-evb-role="list"></ol><div data-evb-role="fullfoot"></div></details></div>';
  const venueMod = await import('./venueEventBoard.js');
  const popup = await import('./popup/eventLiveBoardPopup.js');
  const consentUi = await import('./recordingConsentUi.js');
  const venue = venueMod.createVenueEventBoard({ liveKey: () => LV, isShown: () => true });
  document.body.appendChild(venue.el);
  // venueBar.js と同じく、保存の変更を会場のイベント順位へ渡す
  listeners.push((/** @type {any} */ changes, /** @type {string} */ area) => { if (area === 'local') venue.onStorageChanged(changes); });
  const box = /** @type {HTMLElement} */ (document.getElementById('consent'));
  await consentUi.mountRecordingConsent(box);
  const eventCalls = () => fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/event-ranking'));
  return { bag, local, fetchMock, eventCalls, venue, popup, consentUi, box, held, chromeMock, src };
}

afterEach(() => {
  removeTestLocks();
  vi.unstubAllGlobals();
  delete (/** @type {any} */ (globalThis).__nlsIsRecordingConsentPending);
  delete (/** @type {any} */ (globalThis).__nlsRecordingConsent);
  for (const k of ['__nlsBeginInitialConsentWrite', '__nlsEndInitialConsentWrite', '__nlsWaitForInitialConsentWrite']) delete (/** @type {any} */ (globalThis))[k];
});

describe('同意前のイベント番号と更新の案内', () => {
  it('同意待ちの間は送らず、同意ボタンを押すと同じ会場・横の欄に読み直して出す', async () => {
    const t = await setup('pending');
    await t.venue.tick();
    await t.popup.refreshEventLiveBoardAsync(LV);
    await settle();
    expect(t.eventCalls()).toHaveLength(0);
    expect(t.box.textContent).toContain('画面を出すために、見ている配信サービスから公開の情報を読みます。');

    /** @type {HTMLButtonElement} */ (t.box.querySelector('button')).click();
    await settle();
    expect(t.eventCalls()).toHaveLength(1);
    expect(t.venue.el.textContent).toContain('年間');
    expect(document.querySelector('[data-evb-role="cards"]')?.textContent).toContain('公式表');
  });

  it('返事を待つ間に同意されても、同じ画面で読み直す', async () => {
    const t = await setup('pending');
    t.held.on = true;
    const reading = t.venue.tick();
    await t.popup.refreshEventLiveBoardAsync(LV);
    await settle();
    expect(t.eventCalls()).toHaveLength(0);
    await t.local.set({ [KEY_RECORDING_CONSENT]: 'agreed' });
    t.held.on = false;
    for (const f of t.held.queue.splice(0)) f();
    await reading;
    await settle();
    expect(t.eventCalls()).toHaveLength(1);
    expect(t.venue.el.textContent).toContain('年間');
    expect(document.querySelector('[data-evb-role="cards"]')?.textContent).toContain('公式表');
  });

  it.each(['agreed', 'notice', undefined])('同意済み・案内のみ・未設定（%s）は今までどおり送り、更新の一言も読む', async (state) => {
    const t = await setup(state);
    await t.venue.tick();
    await t.popup.refreshEventLiveBoardAsync(LV);
    await settle();
    expect(t.eventCalls()).toHaveLength(1);
    const upd = await import('./storeUpdateReady.js');
    await upd.rememberUpdateReady({ version: '0.1.10' }, /** @type {any} */ (t.fetchMock));
    expect(t.bag[KEY_UPDATE_READY]).toEqual({ version: '0.1.10', note: '一言' });
  });

  it('同意待ちの間は更新の一言を読まず、版だけ案内する', async () => {
    const t = await setup('pending');
    const upd = await import('./storeUpdateReady.js');
    await upd.rememberUpdateReady({ version: '0.1.10' }, /** @type {any} */ (t.fetchMock));
    expect(t.fetchMock).not.toHaveBeenCalled();
    expect(t.bag[KEY_UPDATE_READY]).toEqual({ version: '0.1.10', note: '' });
  });


  it.each(['pending', 'agreed', 'read-failed'])('全員一覧は配信サービスから直接読み、自社サーバーへ送らない（%s）', async (state) => {
    const t = await setup(state === 'read-failed' ? 'agreed' : state);
    if (state === 'read-failed') t.local.get.mockImplementation(async () => { throw new Error('read failed'); });

    const src = t.src.replace(/\r\n/g, '\n');
    const a = src.indexOf('async function fetchAuditionJsonOnce(url) {');
    const b = src.indexOf('const AUDITION_EVENT_FULL_LIST_MESSAGE_TYPE =');
    const cacheA = src.indexOf('const AUDITION_EVENT_FULL_LIST_MESSAGE_TYPE =');
    const helperEnd = src.indexOf('\n}', a) + 2;
    expect(helperEnd).toBeLessThan(b);
    /** @type {any} */
    let listener = null;
    const runtime = {
      id: 'self',
      onMessage: { addListener: (/** @type {any} */ f) => { listener = f; } }
    };
    const f = vi.fn(async (/** @type {any} */ _url, /** @type {any} */ _init) => ({
      ok: true,
      status: 200,
      json: async () => ({ data: { entry_items: [], total_count: 0 } })
    }));
    /** @type {any} */
    const ctx = {
      chrome: { runtime },
      fetch: f,
      AbortController, AbortSignal, setTimeout, clearTimeout, Date, Map, Set, Promise, String, encodeURIComponent, console,
      AUDITION_EVENT_KEY_RE: /^[a-z0-9][a-z0-9_-]{1,80}$/i,
      AUDITION_EVENT_FETCH_TIMEOUT_MS: 8000
    };
    ctx.globalThis = ctx;
    ctx.__nlsIsRecordingConsentPending = /** @type {any} */ (globalThis).__nlsIsRecordingConsentPending;
    vm.createContext(ctx);
    const end = src.indexOf('/* ニコニコ ユーザープロフィール 無認証 API', cacheA);
    vm.runInContext(src.slice(a, helperEnd) + '\n' + src.slice(cacheA, end), ctx);
    /** @type {any} */
    const direct = await new Promise((resolve) => listener({ type: 'NLS_AUDITION_EVENT_FULL_LIST_FETCH', key: '202612-test' }, { id: 'self' }, resolve));
    expect(direct.ok).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
    const url = new URL(String(f.mock.calls[0][0]));
    expect(url.origin).toBe('https://audition.nicovideo.jp');
    expect(url.pathname).toBe('/capi/v1/auditions/202612-test/rankings');
    expect(f.mock.calls[0][1]).toMatchObject({ credentials: 'omit', redirect: 'error' });
    expect(f.mock.calls.some(([u]) => new URL(String(u)).hostname.endsWith('tsuioku-no-kirameki.com'))).toBe(false);
    f.mockClear();
    await vm.runInContext("fetchAuditionFullListPages('202612-test')", ctx);
    expect(f.mock.calls.map(([u]) => new URL(String(u)).hostname)).toEqual(['audition.nicovideo.jp']);
  });

  it('同意文は、同意後に読む更新の案内と通信で渡る情報も伝える', async () => {
    const t = await setup('pending');
    expect(t.box.textContent).not.toContain('このPCの外へ送るのは');
    expect(t.box.textContent).toContain('同意したあとは、公式イベントの順位を調べるために公開のイベント番号を送り、新しい版があるときは紹介ページから更新の案内を読みます。');
    expect(t.box.textContent).toContain('IP アドレスとブラウザの種類');
    const privacy = fs.readFileSync('tsuioku-no-kirameki/privacy.html', 'utf8');
    expect(privacy).toContain('同意したあとは、公式イベントの順位を調べるために公開のイベント番号を当プロジェクトのサーバーへ送り、拡張の新しい版を受け取ったときに紹介ページから更新の案内を読みます。');
  });

  it.each([false, true])('同意直後の横の欄の読み直しでも配信者名を保つ（返事待ち中の同意=%s）', async (during) => {
    const t = await setup('pending');
    const getName = vi.fn(() => '配信者テスト名');
    t.held.on = during;
    await t.popup.refreshEventLiveBoardAsync(LV, getName);
    await settle();
    expect(document.querySelector('[data-evb-role="cards"]')?.textContent).toContain('配信者テスト名');
    getName.mockClear();
    await t.local.set({ [KEY_RECORDING_CONSENT]: 'agreed' });
    await settle();
    t.held.on = false;
    for (const fn of t.held.queue.splice(0)) fn();
    await settle();
    expect(getName).toHaveBeenCalled();
    expect(document.querySelector('[data-evb-role="cards"]')?.textContent).toContain('配信者テスト名');
    expect(document.querySelector('[data-evb-role="cards"]')?.textContent).toContain('公式表');
  });

  it.each(['normal', 'development', 'write-failed', 'write-late'])('新しく入れたときは同意待ちを書き終えるまで自動で通信しない（%s）', async (mode) => {
    const t = await setup(undefined);
    /** @type {() => void} */
    let release = () => {};
    const gate = new Promise((resolve) => { release = resolve; });
    /** @type {any} */
    let installed = null;
    const chromeMock = t.chromeMock;
    chromeMock.management = {
      getSelf: async () => {
        await gate;
        return { installType: mode === 'development' ? 'development' : 'normal' };
      }
    };
    chromeMock.runtime.getURL = (/** @type {string} */ p) => 'chrome-extension://self/' + p;
    chromeMock.runtime.onInstalled = { addListener: (/** @type {any} */ f) => { installed = f; } };
    chromeMock.runtime.onStartup = { addListener: () => {} };
    chromeMock.tabs = { create: vi.fn(async () => {}) };
    if (mode === 'write-failed' || mode === 'write-late') {
      const originalSet = t.local.set.getMockImplementation();
      t.local.set.mockImplementation(async (/** @type {any} */ o) => {
        if (!originalSet) throw new Error('missing storage implementation');
        if (o[KEY_RECORDING_CONSENT] === 'pending') {
          if (mode === 'write-late') await originalSet(o); // 時間切れと言われたが、保存には書けている
          throw new Error('write failed');
        }
        return originalSet(o);
      });
    }

    const src = t.src.replace(/\r\n/g, '\n');
    const events = src.slice(src.indexOf('const AUDITION_EVENT_FULL_LIST_MESSAGE_TYPE ='), src.indexOf('/* ニコニコ ユーザープロフィール 無認証 API'));
    const installStart = src.indexOf('async function openWelcomeOnFirstInstall(details) {');
    const installEndMarker = '  const welcomed = openWelcomeOnFirstInstall(details);';
    const installEnd = src.indexOf(installEndMarker, installStart) + installEndMarker.length;
    expect(installStart).toBeGreaterThan(0);
    expect(installEnd).toBeGreaterThan(installStart);
    /** @type {any} */
    let eventListener = null;
    const eventChrome = {
      ...chromeMock,
      runtime: { ...chromeMock.runtime, onMessage: { addListener: (/** @type {any} */ f) => { eventListener = f; } } }
    };
    const bg = { chrome: eventChrome };
    // 背景の実際の処理と同じ大域の値を使う。
    for (const k of ['__nlsRecordingConsent', '__nlsIsRecordingConsentPending', '__nlsBeginInitialConsentWrite', '__nlsEndInitialConsentWrite', '__nlsWaitForInitialConsentWrite']) {
      Object.defineProperty(bg, k, { get: () => /** @type {any} */ (globalThis)[k] });
    }
    Object.assign(bg, {
      fetch: t.fetchMock, AbortSignal, Date, Map, Set, Promise, String, encodeURIComponent, console,
      AUDITION_EVENT_KEY_RE: /^[a-z0-9][a-z0-9_-]{1,80}$/i
    });
    bg.globalThis = bg;
    vm.createContext(bg);
    vm.runInContext(events, bg);
    vm.runInContext(src.slice(installStart, installEnd) + '\n  return welcomed;\n});\n', bg);

    const welcomed = installed({ reason: 'install' });
    const annotation = new Promise((resolve) => eventListener({ type: 'NLS_AUDITION_EVENT_ANNOTATION_FETCH', key: '202612-test' }, { id: 'self' }, resolve));
    const upd = await import('./storeUpdateReady.js');
    const update = upd.rememberUpdateReady({ version: '0.1.10' }, /** @type {any} */ (t.fetchMock));
    await settle();
    expect(t.fetchMock).not.toHaveBeenCalled();
    release();
    await welcomed;
    await annotation;
    await update;
    await settle();
    // 書き込みに失敗しても「はじめに」のページは開く(開かないと同意の画面に気づけない)
    expect(chromeMock.tabs.create).toHaveBeenCalledTimes(mode === 'development' ? 0 : 1);
    if (mode === 'normal' || mode === 'write-late') {
      expect(t.bag[KEY_RECORDING_CONSENT]).toBe('pending');
      expect(t.fetchMock).not.toHaveBeenCalled();
      await t.local.set({ [KEY_RECORDING_CONSENT]: 'agreed' });
      await new Promise((resolve) => eventListener({ type: 'NLS_AUDITION_EVENT_ANNOTATION_FETCH', key: '202612-test' }, { id: 'self' }, resolve));
      expect(t.eventCalls()).toHaveLength(1);
    } else if (mode === 'development') {
      expect(t.bag[KEY_RECORDING_CONSENT]).toBeUndefined();
      expect(t.eventCalls()).toHaveLength(1);
      expect(t.fetchMock).toHaveBeenCalledTimes(2);
    } else {
      expect(t.fetchMock).not.toHaveBeenCalled();
    }
  });

  it('同意の状態を読めないときは送らない', async () => {
    const t = await setup('agreed');
    t.local.get.mockImplementation(async () => { throw new Error('read failed'); });
    const res = await /** @type {any} */ (globalThis).chrome.runtime.sendMessage({ type: 'NLS_AUDITION_EVENT_ANNOTATION_FETCH', key: '202612-test' });
    expect(res.ok).toBe(false);
    expect(t.eventCalls()).toHaveLength(0);
  });
});

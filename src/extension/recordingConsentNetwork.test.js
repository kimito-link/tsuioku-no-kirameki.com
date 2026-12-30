// @vitest-environment happy-dom
// 同意待ちの間は、イベント番号を当プロジェクトのサーバーへ送らず、更新の一言も読まない。
// 同意したら同じ画面のまま読み直す。背景の実際の処理を切り出して、会場・横の欄につなぐ。
import fs from 'node:fs';
import vm from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventScoreRankingStorageKey } from '../lib/eventScoreRankingRelay.js';
import { KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';
import { KEY_UPDATE_READY } from '../lib/updateReadyKeys.js';

const LV = 'lv350000001';
const settle = async () => { for (let i = 0; i < 15; i++) await new Promise((r) => setTimeout(r, 0)); };

async function setup(/** @type {any} */ consent) {
  vi.resetModules();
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
          messages[0](msg, { id: 'self' }, (/** @type {any} */ v) => {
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
  return { bag, local, fetchMock, eventCalls, venue, popup, consentUi, box, held };
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (/** @type {any} */ (globalThis).__nlsIsRecordingConsentPending);
  delete (/** @type {any} */ (globalThis).__nlsRecordingConsent);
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

  it('同意の状態を読めないときは送らない', async () => {
    const t = await setup('agreed');
    t.local.get.mockImplementation(async () => { throw new Error('read failed'); });
    const res = await /** @type {any} */ (globalThis).chrome.runtime.sendMessage({ type: 'NLS_AUDITION_EVENT_ANNOTATION_FETCH', key: '202612-test' });
    expect(res.ok).toBe(false);
    expect(t.eventCalls()).toHaveLength(0);
  });
});

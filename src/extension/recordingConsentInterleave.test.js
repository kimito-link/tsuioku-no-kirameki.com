import fs from 'node:fs';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as consent from '../lib/recordingConsent.js';
import { agreeToRecording } from './recordingConsentUi.js';
import { installYtMergedIsolation, ytMergedOutgoingMessage } from '../lib/youtube/ytMergedIsolation.js';
import { KEY_RECORDING, KEY_RECORDING_CONSENT as K, isRecordingEnabled } from '../lib/storageKeys.js';
import { installTestLocks, removeTestLocks } from '../../tests/setup/recordingLocks.js';

const [A, B] = consent.RECORDING_KEYS;
const tick = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

const bindRecordingToggle = fs.existsSync(new URL('./recordingToggle.js', import.meta.url))
  ? (await import('./recordingToggle.js')).bindRecordingToggle
  : null;

/** v8 より前の popup-entry.js から、スイッチの処理を取り出す */
function oldHandlerSource() {
  const popup = fs.readFileSync(new URL('./popup-entry.js', import.meta.url), 'utf8');
  const at = popup.indexOf('op_toggle_on');
  const start = popup.lastIndexOf("toggle?.addEventListener('change'", at);
  const end = popup.indexOf("\n  });", at);
  return popup.slice(start, end + "\n  });".length);
}

function setup(initial = { [K]: 'pending', [A]: false, [B]: false }) {
  const bag = { ...initial };
  const writes = [];
  let pauseNext = false;
  let release = () => {};
  let hangGet = false;
  let hangSet = false;
  let lateWrite = null;
  const listeners = { addListener() {} };
  const raw = {
    async get(keys) {
      if (hangGet) return new Promise(() => {});
      const list = Array.isArray(keys) ? keys : [keys];
      const snap = Object.fromEntries(list.filter((k) => k in bag).map((k) => [k, bag[k]]));
      if (pauseNext) {
        pauseNext = false;
        await new Promise((r) => { release = r; });
      }
      return snap;
    },
    async set(items) {
      if (hangSet) {
        hangSet = false;
        await new Promise((r) => { lateWrite = r; });
      }
      writes.push({ ...items });
      Object.assign(bag, items);
    }
  };
  const local = { ...raw, onChanged: listeners };
  const chrome = { runtime: { id: 'self' }, storage: { local, onChanged: listeners } };
  vi.stubGlobal('chrome', chrome);
  function panel() {
    let handler;
    const tasks = [];
    const toggle = {
      checked: isRecordingEnabled(bag[KEY_RECORDING]),
      addEventListener(_type, fn) { handler = () => { const t = fn(); tasks.push(t); }; }
    };
    if (bindRecordingToggle) {
      bindRecordingToggle(toggle, { hasExtensionContext: () => true, onSaved() {} });
    } else {
      // 直す前の popup-entry.js でも同じ試験を動かせるようにする
      let oldHandler;
      vm.runInNewContext(oldHandlerSource(), {
        ...consent, chrome,
        toggle: { get checked() { return toggle.checked; }, set checked(v) { toggle.checked = v; }, addEventListener(_t, fn) { oldHandler = fn; } },
        KEY_RECORDING, isRecordingEnabled,
        storageSetSafe: async (items) => { await chrome.storage.local.set(items); return true; },
        triggerOpSound() {}, safeRefresh() {}
      });
      toggle.addEventListener('change', () => oldHandler());
    }
    return {
      toggle,
      tasks,
      flip(value) {
        toggle.checked = value;
        const t = handler();
        tasks.push(t);
        return t;
      }
    };
  }
  return {
    bag, writes, raw, local, chrome, storage: chrome.storage, panel,
    pause() { pauseNext = true; },
    release() { release(); },
    hangRead() { hangGet = true; },
    hangWrite() { hangSet = true; },
    finishLateWrite() { lateWrite(); }
  };
}

beforeEach(() => { installTestLocks(); });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  removeTestLocks();
});

describe('読み出しの間に割り込む操作', () => {
  it('横の欄の実際のスイッチ処理を取り出せる', () => {
    expect(bindRecordingToggle).toBeTypeOf('function');
    expect(fs.readFileSync(new URL('./popup-entry.js', import.meta.url), 'utf8')).toContain('bindRecordingToggle(toggle');
  });

  it('同じスイッチを ON → 読み出し中に OFF としたら、OFF で終わり表示も一致する', async () => {
    const s = setup();
    const p = s.panel();
    s.pause();
    p.flip(true);
    await tick();
    p.flip(false);
    await tick();
    s.release();
    await Promise.all(p.tasks);
    expect(s.bag[A]).toBe(false);
    expect(s.bag[B]).toBe(false);
    expect(p.toggle.checked).toBe(false);
  });

  it('窓1の同意ボタンの読み出し中に窓2で ON → OFF としたら、押した順に行い、最後の OFF が残る', async () => {
    const s = setup();
    const p = s.panel();
    s.pause();
    const button = agreeToRecording(s.storage);
    await tick();
    p.flip(true);
    p.flip(false);
    await tick();
    s.release();
    await button;
    await Promise.all(p.tasks);
    expect(s.bag[A]).toBe(false);
    expect(p.toggle.checked).toBe(false);
  });

  it('ほかのサービスの横の欄でも、読み出し中の OFF が最後に残る', async () => {
    const s = setup();
    installYtMergedIsolation({ chrome: s.chrome });
    const b = s.panel();
    s.pause();
    b.flip(true);
    await tick();
    b.flip(false);
    await tick();
    s.release();
    await Promise.all(b.tasks);
    expect([s.bag[A], s.bag[B]]).toEqual([false, false]);
  });

  it('ON → OFF → ON なら最後の ON が残る', async () => {
    const s = setup();
    const p = s.panel();
    s.pause();
    p.flip(true);
    p.flip(false);
    p.flip(true);
    await tick();
    s.release();
    await Promise.all(p.tasks);
    expect(s.writes).toEqual([
      { [K]: 'agreed', [A]: true },
      { [A]: false },
      { [A]: true }
    ]);
    expect(p.toggle.checked).toBe(true);
  });

  it('裏方の更新時の知らせも、同じ列を待つ', async () => {
    const s = setup({});
    const owner = consent.createRecordingConsentOwner(s.local);
    s.pause();
    const notice = owner.noticeOnUpdate();
    await tick();
    const flip = consent.commitRecordingSwitch(s.local, A, false);
    await tick();
    expect(s.writes).toEqual([]);
    s.release();
    await Promise.all([notice, flip]);
    expect(s.writes).toEqual([{ [K]: 'notice' }, { [A]: false }]);
  });
});

describe('時間切れ', () => {
  it('読み出しが返らなければ鍵を放し、次の OFF を保存する。遅れて読み出しが返っても ON を書かない', async () => {
    vi.useFakeTimers();
    const locks = installTestLocks();
    const s = setup();
    s.pause();
    const first = agreeToRecording(s.storage).catch((e) => e);
    await tick();
    const off = consent.commitRecordingSwitch(s.local, A, false);
    await vi.advanceTimersByTimeAsync(consent.RECORDING_CONSENT_TIMEOUT_MS);
    expect((await first).message).toBe('recording_consent_timeout');
    await off;
    s.release();
    await tick();
    expect(s.writes).toEqual([{ [A]: false }]);
    expect(locks.held.size).toBe(0);
  });

  it('スイッチ ON の読み出しが返らなくても、表示を戻し、遅れて書かない', async () => {
    vi.useFakeTimers();
    const s = setup();
    s.pause();
    const p = s.panel();
    p.flip(true);
    await tick();
    await vi.advanceTimersByTimeAsync(consent.RECORDING_CONSENT_TIMEOUT_MS);
    await Promise.all(p.tasks);
    expect(p.toggle.checked).toBe(false);
    s.release();
    await tick();
    expect(s.writes).toEqual([]);
    expect(s.bag[K]).toBe('pending');
  });

  it('OFF の読み出しが返らなくても OFF を保存する', async () => {
    vi.useFakeTimers();
    const s = setup({ [K]: 'agreed', [A]: true, [B]: true });
    s.hangRead();
    const off = consent.commitRecordingSwitch(s.local, A, false);
    await vi.advanceTimersByTimeAsync(1500);
    await off;
    expect(s.bag[A]).toBe(false);
  });

  it('書き込みが返らなければ鍵を放し、あとから届いた ON は OFF に戻す', async () => {
    vi.useFakeTimers();
    const locks = installTestLocks();
    const s = setup();
    s.hangWrite();
    const first = agreeToRecording(s.storage).catch((e) => e);
    await tick();
    const off = consent.commitRecordingSwitch(s.local, A, false);
    await vi.advanceTimersByTimeAsync(consent.RECORDING_CONSENT_TIMEOUT_MS);
    expect((await first).message).toBe('recording_consent_timeout');
    await off;
    expect(locks.held.size).toBe(0);
    s.finishLateWrite();
    await vi.advanceTimersByTimeAsync(0);
    expect([s.bag[A], s.bag[B]]).toEqual([false, false]);
  });

  it('ほかのサービスの画面でも、遅れて届いた同意ボタンの ON を両方 OFF に戻す', async () => {
    vi.useFakeTimers();
    const s = setup();
    installYtMergedIsolation({ chrome: s.chrome });
    s.hangWrite();
    const first = agreeToRecording(s.storage).catch((e) => e);
    await tick();
    await vi.advanceTimersByTimeAsync(consent.RECORDING_CONSENT_TIMEOUT_MS);
    await first;
    s.finishLateWrite();
    await vi.advanceTimersByTimeAsync(0);
    expect([s.bag[A], s.bag[B]]).toEqual([false, false]);
  });

  it('鍵を待つ時間が上限を超えた操作は、あとで鍵が空いても実行しない', async () => {
    vi.useFakeTimers();
    const locks = installTestLocks();
    const s = setup();
    let release;
    const blocker = locks.request(consent.RECORDING_CONSENT_LOCK, () => new Promise((r) => { release = r; }));
    await tick();
    const waiting = agreeToRecording(s.storage).catch((e) => e);
    await vi.advanceTimersByTimeAsync(15000);
    expect((await waiting).message).toBe('recording_consent_timeout');
    release();
    await blocker;
    await tick();
    expect(s.writes).toEqual([]);
  });
});

describe('Web Locks が無いとき・配信ページの中', () => {
  it('Web Locks が無ければ記録を始める書き込みはせず、止める書き込みだけ行う', async () => {
    const s = setup({ [K]: 'pending', [A]: true, [B]: false });
    removeTestLocks();
    await expect(agreeToRecording(s.storage)).rejects.toThrow('recording_consent_locks_unavailable');
    await expect(consent.commitRecordingSwitch(s.local, B, true)).rejects.toThrow('recording_consent_locks_unavailable');
    expect(s.writes).toEqual([]);
    await consent.commitRecordingSwitch(s.local, A, false);
    expect(s.bag[A]).toBe(false);
    await consent.createRecordingConsentOwner(s.local).begin();
    expect(s.bag).toEqual({ [K]: 'pending', [A]: false, [B]: false });
  });

  for (const isolated of [false, true]) {
    it('配信ページからは直接書かず、裏方が共有の鍵で書く（他サービスの仕切り: ' + isolated + '）', async () => {
      const s = setup();
      const bg = consent.createRecordingConsentOwner(s.raw);
      const sent = [];
      s.chrome.runtime.sendMessage = async (msg) => {
        const forwarded = isolated ? ytMergedOutgoingMessage(msg) : msg;
        sent.push(forwarded);
        vi.stubGlobal('location', { protocol: 'chrome-extension:' });
        return bg.handleMessage(forwarded);
      };
      if (isolated) installYtMergedIsolation({ chrome: s.chrome });
      vi.stubGlobal('location', { protocol: 'https:' });
      await agreeToRecording(s.storage);
      expect(sent.map((m) => m?.action)).toEqual(['agree']);
      expect([s.bag[K], s.bag[A], s.bag[B]]).toEqual(['agreed', true, true]);

      vi.stubGlobal('location', { protocol: 'https:' });
      await consent.commitRecordingSwitch({ get: (k) => s.local.get(k), set: (v) => s.local.set(v), raw: s.local }, A, false);
      expect(s.bag[isolated ? B : A]).toBe(false);

      vi.stubGlobal('location', { protocol: 'https:' });
      s.chrome.runtime.sendMessage = undefined;
      const before = s.writes.length;
      await expect(agreeToRecording(s.storage)).rejects.toThrow();
      expect(s.writes.length).toBe(before);
    });
  }

  it('期限切れの頼みは裏方でも書かない', async () => {
    const s = setup();
    const owner = consent.createRecordingConsentOwner(s.local);
    const res = await owner.handleMessage({ action: 'agree', expiresAt: Date.now() - 1 });
    expect(res.ok).toBe(false);
    expect(s.writes).toEqual([]);
  });
});

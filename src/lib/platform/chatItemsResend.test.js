import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  CHAT_RESEND_DELAYS_MS,
  CHAT_RESEND_PIGGYBACK_MAX,
  CHAT_RESEND_MAX_ROWS,
  createChatItemsResend,
  isChatSaveConfirmed,
  mergeChatResendRows,
} from './chatItemsResend.js';

// 画面の読み取り役がコメントの束を裏方へ送ったあと、ok:true が返るまで持って送り直す控え(chatItemsResend.js)。

const row = (/** @type {string} */ id, extra = {}) => ({ id, name: '@fan', text: `t-${id}`, ...extra });

/** 返事を手で返せる送り口 */
function manualTransport() {
  /** @type {Array<{ payload: any, done: (res: unknown) => void }>} */
  const calls = [];
  const transport = (/** @type {any} */ payload, /** @type {(res: unknown) => void} */ done) => {
    calls.push({ payload, done });
  };
  const ids = (/** @type {number} */ i) => calls[i].payload.items.map((/** @type {any} */ r) => r.id);
  return { calls, transport, ids };
}

describe('isChatSaveConfirmed', () => {
  it('ok:true だけを書けたとみなす', () => {
    expect(isChatSaveConfirmed({ ok: true })).toBe(true);
    expect(isChatSaveConfirmed({ ok: true, recording: false })).toBe(true);
    expect(isChatSaveConfirmed({ ok: false })).toBe(false);
    expect(isChatSaveConfirmed(undefined)).toBe(false);
    expect(isChatSaveConfirmed(null)).toBe(false);
    expect(isChatSaveConfirmed({ ok: 'true' })).toBe(false);
  });
});

describe('mergeChatResendRows', () => {
  it('同じ id は最初の位置に1つ(中身は新しい方)。id の無い行は残す。上限を超えたら古い方から外す', () => {
    const merged = mergeChatResendRows([row('a'), row('b'), row('a', { iconUrl: 'https://example.invalid/a.png' }), { text: 'no id' }], 10);
    expect(merged.map((r) => r.id)).toEqual(['a', 'b', undefined]);
    expect(merged[0].iconUrl).toBe('https://example.invalid/a.png');
    expect(mergeChatResendRows([row('a'), row('b'), row('c')], 2).map((r) => r.id)).toEqual(['b', 'c']);
    expect(mergeChatResendRows([row('a'), row('b')], 10, new Set(['a'])).map((r) => r.id)).toEqual(['b']);
  });
});

describe('createChatItemsResend', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('ok:true が返った束はもう持たない', () => {
    const t = manualTransport();
    const r = createChatItemsResend(t.transport);
    r.send({ videoId: 'v', chatFilterLabel: '', items: [row('a')] });
    t.calls[0].done({ ok: true });
    expect(r.size('v')).toBe(0);
    vi.advanceTimersByTime(600_000);
    expect(t.calls.length).toBe(1);
  });

  it('届かなかった束は次の束の先頭に足す(同じ配信だけ)', () => {
    const t = manualTransport();
    const r = createChatItemsResend(t.transport);
    r.send({ videoId: 'v', items: [row('a')] });
    t.calls[0].done(undefined);
    r.send({ videoId: 'other', items: [row('x')] });
    r.send({ videoId: 'v', items: [row('b')] });
    expect(t.ids(1)).toEqual(['x']);
    expect(t.ids(2)).toEqual(['a', 'b']);
    t.calls[2].done({ ok: true });
    expect(r.size('v')).toBe(0);
  });

  it('次の束が来なくても間を空けて送り直し、失敗が続くと間隔を伸ばす。送り直しは見ている配信を名乗らない', () => {
    const t = manualTransport();
    const r = createChatItemsResend(t.transport);
    r.send({ videoId: 'v', chatFilterLabel: 'すべてのチャット', items: [row('a')] });
    t.calls[0].done({ ok: false, error: 'QuotaExceededError' });
    vi.advanceTimersByTime(CHAT_RESEND_DELAYS_MS[0] - 1);
    expect(t.calls.length).toBe(1);
    vi.advanceTimersByTime(1);
    expect(t.calls.length).toBe(2);
    expect(t.calls[1].payload).toMatchObject({ videoId: 'v', chatFilterLabel: 'すべてのチャット', claimActive: false });
    expect(t.ids(1)).toEqual(['a']);
    t.calls[1].done(undefined);
    vi.advanceTimersByTime(CHAT_RESEND_DELAYS_MS[1] - 1);
    expect(t.calls.length).toBe(2);
    vi.advanceTimersByTime(1);
    expect(t.calls.length).toBe(3);
    t.calls[2].done({ ok: true });
    vi.advanceTimersByTime(600_000);
    expect(t.calls.length).toBe(3);
  });

  it('送り口が投げても束は持ち、返事を待つ側には届かなかったと返す', () => {
    const r = createChatItemsResend(() => {
      throw new Error('Extension context invalidated.');
    });
    const onDone = vi.fn();
    r.send({ videoId: 'v', items: [row('a')] }, onDone);
    expect(onDone).toHaveBeenCalledWith(undefined);
    expect(r.size('v')).toBe(1);
  });

  it('返事を待つ側(過去の分のさかのぼり)は、書けても書けなくても1回だけ呼ばれる', () => {
    const t = manualTransport();
    const r = createChatItemsResend(t.transport);
    const onDone = vi.fn();
    r.send({ videoId: 'v', items: [row('a')] }, onDone);
    t.calls[0].done(undefined);
    t.calls[0].done({ ok: true }); // 2回目の返事は無視
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(r.size('v')).toBe(1);
  });

  it('1つの配信で持つ行には上限があり、古い方から外す', () => {
    const t = manualTransport();
    const r = createChatItemsResend(t.transport, { maxRows: 3 });
    r.send({ videoId: 'v', items: [row('a'), row('b')] });
    t.calls[0].done(undefined);
    r.send({ videoId: 'v', items: [row('c'), row('d')] });
    expect(t.ids(1)).toEqual(['b', 'c', 'd']);
    t.calls[1].done(undefined);
    expect(r.size('v')).toBe(3);
    expect(CHAT_RESEND_MAX_ROWS).toBe(20_000);
    expect(CHAT_RESEND_PIGGYBACK_MAX).toBe(1000);
  });

  it('持っている行が多いときは新しい行だけを送り、それが書けたら持っている行をすぐ送り直す', () => {
    const t = manualTransport();
    const r = createChatItemsResend(t.transport, { piggybackMax: 2 });
    r.send({ videoId: 'v', items: [row('a'), row('b'), row('c')] });
    t.calls[0].done(undefined);
    r.send({ videoId: 'v', items: [row('d')] });
    expect(t.ids(1)).toEqual(['d']);
    // 新しい行も届かない → 持っている行の後ろに足す
    t.calls[1].done(undefined);
    expect(r.size('v')).toBe(4);
    r.send({ videoId: 'v', items: [row('e')] });
    expect(t.ids(2)).toEqual(['e']);
    t.calls[2].done({ ok: true });
    vi.advanceTimersByTime(0);
    expect(t.calls.length).toBe(4);
    expect(t.ids(3)).toEqual(['a', 'b', 'c', 'd']);
    expect(t.calls[3].payload.claimActive).toBe(false);
    t.calls[3].done({ ok: true });
    expect(r.size('v')).toBe(0);
  });

  it('持つ配信の数にも上限があり、一番前に持ち始めた配信から外す', () => {
    const t = manualTransport();
    const r = createChatItemsResend(t.transport, { maxStreams: 2 });
    for (const v of ['v1', 'v2', 'v3']) {
      r.send({ videoId: v, items: [row(`${v}-a`)] });
      t.calls[t.calls.length - 1].done(undefined);
    }
    expect(r.size('v1')).toBe(0);
    expect(r.size('v2')).toBe(1);
    expect(r.size('v3')).toBe(1);
  });

  it('消されたコメントは、持っている行からも返事待ちの行からも外す', () => {
    const t = manualTransport();
    const r = createChatItemsResend(t.transport);
    r.send({ videoId: 'v', items: [row('a'), row('b')] });
    t.calls[0].done(undefined);
    r.send({ videoId: 'v', items: [row('c')] });
    r.forget(['a']);
    t.calls[1].done(undefined);
    expect(r.size('v')).toBe(2);
    r.send({ videoId: 'v', items: [] });
    expect(t.ids(2)).toEqual(['b', 'c']);
  });

  it('同じ行を2回送り直しても束の中では1行(途中まで書けた束の送り直し)', () => {
    const t = manualTransport();
    const r = createChatItemsResend(t.transport);
    r.send({ videoId: 'v', items: [row('a'), row('b')] });
    r.send({ videoId: 'v', items: [row('b'), row('c')] });
    t.calls[0].done(undefined);
    t.calls[1].done(undefined);
    r.send({ videoId: 'v', items: [] });
    expect(t.ids(2).sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('配線: 9つの読み取り役は、コメントの束をこの控えを通して送る', () => {
  const read = (/** @type {string} */ p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');
  const entries = [
    'content-chat-entry.js',
    'tw-content-entry.js',
    'kick-content-entry.js',
    'tt-content-entry.js',
    'sr-content-entry.js',
    'tc-content-entry.js',
    'ww-content-entry.js',
    'mx-content-entry.js',
    'ab-content-entry.js',
  ];
  for (const name of entries) {
    it(name, () => {
      const src = read(`extension-youtube/src/${name}`).replace(/^\s*\/\/.*$/gm, '');
      expect(src).toMatch(/import \{ createChatItemsSender \} from '\.\/chatItemsSender\.js';/);
      expect(src).toMatch(/chatSender\.send\(\{ videoId: /);
      // 束を直接送る(届かなくても手放す)書き方が残っていない
      expect(src).not.toMatch(/['"]YT_CHAT_ITEMS['"]/);
    });
  }
  it('送り口は YT_CHAT_ITEMS を chrome.runtime.sendMessage で送り、lastError・拒否・投げを届かなかったとして扱う', () => {
    const src = read('extension-youtube/src/chatItemsSender.js');
    expect(src).toMatch(/type: 'YT_CHAT_ITEMS'/);
    expect(src).toMatch(/chrome\.runtime\.lastError/);
    expect(src).toMatch(/p\.then\(done, \(\) => done\(undefined\)\)/);
  });
});

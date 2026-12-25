import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_ITEMS_RETRY_MS, sendChatItems } from '../../../extension-youtube/src/sendChatItems.js';

const PAYLOAD = { videoId: 'v', chatFilterLabel: '', items: [{ id: 'a' }] };

describe('コメントの束を保存できるまで送り直す', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** 返事を順に返す裏方。undefined = 返事なし(起き直し) */
  function background(replies) {
    const sent = [];
    vi.stubGlobal('chrome', { runtime: { id: 'x', sendMessage: (m, cb) => { sent.push(m); cb(replies[sent.length - 1]); } } });
    return sent;
  }

  it('保存できたら1回だけ', () => {
    const sent = background([{ ok: true }]);
    const onDone = vi.fn();
    sendChatItems(PAYLOAD, { onDone });
    vi.runAllTimers();
    expect(sent).toEqual([{ type: 'YT_CHAT_ITEMS', payload: PAYLOAD }]);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('★返事が無い・保存に失敗したときは同じ束を送り直し、保存できてから済みにする', () => {
    const sent = background([undefined, { ok: false, error: 'job_timeout' }, { ok: true }]);
    const onDone = vi.fn();
    sendChatItems(PAYLOAD, { onDone });
    expect(onDone).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(sent.map((m) => m.payload.items)).toEqual([PAYLOAD.items, PAYLOAD.items, PAYLOAD.items]);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('ずっと失敗しても決めた回数でやめ、続きの読み取りを止めない', () => {
    const sent = background([]);
    const onDone = vi.fn();
    sendChatItems(PAYLOAD, { onDone });
    vi.runAllTimers();
    expect(sent).toHaveLength(CHAT_ITEMS_RETRY_MS.length + 1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('全サービスの入口がこの口から送る', () => {
    const dir = new URL('../../../extension-youtube/src/', import.meta.url);
    const entries = readdirSync(dir).filter((f) => /content.*-entry\.js$/.test(f));
    const src = entries.map((f) => [f, readFileSync(new URL(f, dir), 'utf8')]);
    expect(src.filter(([, s]) => s.includes("type: 'YT_CHAT_ITEMS'")).map(([f]) => f)).toEqual([]);
    expect(src.filter(([, s]) => s.includes('sendChatItems(')).length).toBeGreaterThanOrEqual(9);
  });
});

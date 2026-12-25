import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { postMessageNeverArrived } from '../lib/commentPostRetriable.js';
import { tabsSendMessageWithRetry as send } from './tabsSendMessageWithRetry.js';

const failing = (message) => {
  const sendMessage = vi.fn(async () => { throw new Error(message); });
  vi.stubGlobal('chrome', { tabs: { sendMessage } });
  return sendMessage;
};
afterEach(() => vi.unstubAllGlobals());

describe('横の欄からページへの送り直し', () => {
  it('★コメントの送信は、受け手が押したかもしれない失敗では送り直さない', async () => {
    const calls = failing('The message port closed before a response was received.');
    await expect(send(1, {}, { maxAttempts: 3, delayMs: 0, retryIf: postMessageNeverArrived })).rejects.toThrow(/port closed/);
    expect(calls).toHaveBeenCalledTimes(1);
  });
  it('受け手がまだいない失敗では送り直す', async () => {
    const calls = failing('Could not establish connection. Receiving end does not exist.');
    await expect(send(1, {}, { maxAttempts: 3, delayMs: 0, retryIf: postMessageNeverArrived })).rejects.toThrow();
    expect(calls).toHaveBeenCalledTimes(3);
  });
  it('コメントの送信の口がこの条件を渡している', () => {
    expect(readFileSync(new URL('./popup-entry.js', import.meta.url), 'utf8')).toContain('retryIf: postMessageNeverArrived');
  });
});

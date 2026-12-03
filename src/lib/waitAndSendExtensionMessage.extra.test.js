import { describe, it, expect, vi } from 'vitest';
import { waitAndSendExtensionMessage } from './waitAndSendExtensionMessage.js';

const receivingEndError = () =>
  new Error('Could not establish connection. Receiving end does not exist.');

function setup(overrides = {}) {
  return {
    sender: vi.fn(async () => 'ok'),
    waitUntilReady: vi.fn(async () => {}),
    sleep: vi.fn(async () => {}),
    ...overrides,
  };
}

describe('waitAndSendExtensionMessage', () => {
  it('waits for ready first, then returns sender result and forwards args', async () => {
    const order = [];
    const deps = setup({
      waitUntilReady: vi.fn(async () => { order.push('ready'); }),
      sender: vi.fn(async (...args) => { order.push('send'); return { args }; }),
    });

    const result = await waitAndSendExtensionMessage({
      ...deps,
      args: [123, { type: 'PING' }, { frameId: 0 }],
    });

    expect(result).toEqual({ args: [123, { type: 'PING' }, { frameId: 0 }] });
    expect(order).toEqual(['ready', 'send']);
    expect(deps.waitUntilReady).toHaveBeenCalledTimes(1);
    expect(deps.sender).toHaveBeenCalledTimes(1);
    expect(deps.sleep).not.toHaveBeenCalled();
  });

  it('retries once on Receiving end and then succeeds', async () => {
    const sender = vi.fn()
      .mockRejectedValueOnce(receivingEndError())
      .mockResolvedValueOnce('done');
    const deps = setup({ sender });

    await expect(waitAndSendExtensionMessage(deps)).resolves.toBe('done');
    expect(sender).toHaveBeenCalledTimes(2);
    expect(deps.sleep).toHaveBeenCalledTimes(1);
    expect(deps.sleep).toHaveBeenCalledWith(75);
  });

  it('matches Receiving end case-insensitively with surrounding words', async () => {
    const sender = vi.fn()
      .mockRejectedValueOnce(new Error('prefix RECEIVING END DOES NOT EXIST. suffix'))
      .mockResolvedValueOnce(42);
    const deps = setup({ sender });

    await expect(waitAndSendExtensionMessage(deps)).resolves.toBe(42);
    expect(sender).toHaveBeenCalledTimes(2);
    expect(deps.sleep).toHaveBeenCalledTimes(1);
  });

  it('throws the last error after exhausting the default maxAttempts', async () => {
    const errors = Array.from({ length: 8 }, (_, i) =>
      new Error(`Receiving end does not exist. (${i})`));
    const sender = vi.fn(async () => { throw errors[sender.mock.calls.length - 1]; });
    const deps = setup({ sender });

    await expect(waitAndSendExtensionMessage(deps)).rejects.toBe(errors[7]);
    expect(sender).toHaveBeenCalledTimes(8);
    // No sleep after the last failure.
    expect(deps.sleep).toHaveBeenCalledTimes(7);
    expect(deps.sleep.mock.calls).toEqual(Array.from({ length: 7 }, () => [75]));
  });

  it('honours overridden maxAttempts and delayMs', async () => {
    const sender = vi.fn(async () => { throw receivingEndError(); });
    const deps = setup({ sender });

    await expect(
      waitAndSendExtensionMessage({ ...deps, maxAttempts: 3, delayMs: 10 }),
    ).rejects.toThrow('Receiving end does not exist.');
    expect(sender).toHaveBeenCalledTimes(3);
    expect(deps.sleep).toHaveBeenCalledTimes(2);
    expect(deps.sleep.mock.calls).toEqual([[10], [10]]);
  });

  it('throws a different error immediately without retry or sleep', async () => {
    const other = new Error('No tab with id: 1');
    const sender = vi.fn(async () => { throw other; });
    const deps = setup({ sender });

    await expect(waitAndSendExtensionMessage(deps)).rejects.toBe(other);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(deps.sleep).not.toHaveBeenCalled();
  });

  it('does not call sender when waitUntilReady rejects', async () => {
    const readyError = new Error('not ready');
    const deps = setup({
      waitUntilReady: vi.fn(async () => { throw readyError; }),
    });

    await expect(waitAndSendExtensionMessage(deps)).rejects.toBe(readyError);
    expect(deps.sender).not.toHaveBeenCalled();
    expect(deps.sleep).not.toHaveBeenCalled();
  });

  it('maxAttempts=1 tries once and does not sleep', async () => {
    const err = receivingEndError();
    const sender = vi.fn(async () => { throw err; });
    const deps = setup({ sender });

    await expect(
      waitAndSendExtensionMessage({ ...deps, maxAttempts: 1 }),
    ).rejects.toBe(err);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(deps.sleep).not.toHaveBeenCalled();
  });

  it('empty error is not retried', async () => {
    const empty = new Error('');
    const sender = vi.fn(async () => { throw empty; });
    const deps = setup({ sender });

    await expect(waitAndSendExtensionMessage(deps)).rejects.toBe(empty);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(deps.sleep).not.toHaveBeenCalled();
  });

  it('value without a message is not retried', async () => {
    const noMessage = { code: 'UNKNOWN' };
    const sender = vi.fn(async () => { throw noMessage; });
    const deps = setup({ sender });

    await expect(waitAndSendExtensionMessage(deps)).rejects.toBe(noMessage);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(deps.sleep).not.toHaveBeenCalled();
  });

  it('null rejection value is not retried', async () => {
    const sender = vi.fn(async () => { throw null; });
    const deps = setup({ sender });

    await expect(waitAndSendExtensionMessage(deps)).rejects.toBeNull();
    expect(sender).toHaveBeenCalledTimes(1);
    expect(deps.sleep).not.toHaveBeenCalled();
  });
});

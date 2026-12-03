/**
 * Wait for the extension messaging endpoint to become ready, then send
 * a message with bounded retries for "Receiving end does not exist."
 *
 * Pure helper: sender / waitUntilReady / sleep are injected.
 * No direct dependency on chrome.*, Date, or setTimeout.
 *
 * @param {{
 *   sender: (...args: unknown[]) => Promise<unknown>,
 *   waitUntilReady: () => Promise<unknown>,
 *   sleep: (ms: number) => Promise<unknown>,
 *   args?: unknown[],
 *   maxAttempts?: number,
 *   delayMs?: number
 * }} options
 * @returns {Promise<unknown>}
 */
export async function waitAndSendExtensionMessage({
  sender,
  waitUntilReady,
  sleep,
  args = [],
  maxAttempts = 8,
  delayMs = 75,
}) {
  if (typeof sender !== 'function') {
    throw new TypeError('sender must be a function');
  }
  if (typeof waitUntilReady !== 'function') {
    throw new TypeError('waitUntilReady must be a function');
  }
  if (typeof sleep !== 'function') {
    throw new TypeError('sleep must be a function');
  }

  const max = Number.isFinite(maxAttempts) && maxAttempts > 0
    ? Math.floor(maxAttempts)
    : 8;
  const delay = Number.isFinite(delayMs) && delayMs >= 0 ? delayMs : 75;

  await waitUntilReady();

  /** @type {unknown} */
  let lastErr = null;

  for (let attempt = 1; attempt <= max; attempt += 1) {
    try {
      return await sender(...args);
    } catch (err) {
      lastErr = err;
      if (!isReceivingEndDoesNotExistError(err)) {
        throw err;
      }
      if (attempt === max) {
        break;
      }
      await sleep(delay);
    }
  }

  throw lastErr;
}

/**
 * @param {unknown} err
 * @returns {boolean}
 */
export function isReceivingEndDoesNotExistError(err) {
  let message = '';
  if (typeof err === 'string') {
    message = err;
  } else if (err && typeof err === 'object' && 'message' in err) {
    const value = /** @type {{ message?: unknown }} */ (err).message;
    message = typeof value === 'string' ? value : value == null ? '' : String(value);
  } else {
    message = '';
  }
  return message.toLowerCase().includes('receiving end does not exist');
}

export default waitAndSendExtensionMessage;
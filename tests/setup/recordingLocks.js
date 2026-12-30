/** navigator.locks の代わり。名前ごとに届いた順で1つずつ実行する。 */
export function createTestLocks() {
  const tails = new Map();
  const held = new Set();
  const locks = {
    held,
    request(name, options, callback) {
      if (typeof options === 'function') {
        callback = options;
        options = {};
      }
      const prev = tails.get(name) || Promise.resolve();
      return new Promise((resolve, reject) => {
        let aborted = false;
        const signal = options?.signal;
        const onAbort = () => {
          aborted = true;
          reject(signal.reason || new Error('abort'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        const run = prev.then(async () => {
          signal?.removeEventListener('abort', onAbort);
          if (aborted) return;
          held.add(name);
          try {
            const value = await callback({ name, mode: 'exclusive' });
            resolve(value);
          } catch (e) {
            reject(e);
          } finally {
            held.delete(name);
          }
        });
        tails.set(name, run.catch(() => {}));
      });
    }
  };
  return locks;
}

/** @param {any} [locks] */
export function installTestLocks(locks = createTestLocks()) {
  Object.defineProperty(globalThis.navigator, 'locks', { configurable: true, value: locks });
  return locks;
}

export function removeTestLocks() {
  Object.defineProperty(globalThis.navigator, 'locks', { configurable: true, value: undefined });
}

/**
 * popup のコメント送信で、別 frameId を試す価値があるか（8s 走査を避ける判定）。
 * 確認失敗・送信ボタン不明は正しいフレームでも起きうるため、全フレーム走査はしない。
 *
 * @param {string} detail content / messaging のエラー文言
 * @returns {boolean}
 */
export function commentPostErrorWarrantsFrameDiscovery(detail) {
  const d = String(detail || '').trim();
  if (!d) return true;

  if (/このフレームにはコメント欄がありません/.test(d)) return true;
  if (/コメント欄のあるwatchフレームが見つかりません/.test(d)) return true;
  if (/コメント入力欄が見つかりません/.test(d)) return true;
  if (/Receiving end does not exist|Could not establish connection/i.test(d)) {
    return true;
  }

  if (/コメント送信を確認できませんでした/.test(d)) return false;
  if (/公式の送信ボタンを見つけられませんでした/.test(d)) return false;
  if (/コメントが空です/.test(d)) return false;

  return true;
}

/**
 * 受け手に届く前の失敗か。それ以外(返事の前に通路が閉じた等)は、受け手が送信ボタンを押したあとかもしれないので送り直さない。
 * @param {unknown} message chrome.tabs.sendMessage の失敗の文言
 * @returns {boolean}
 */
export function postMessageNeverArrived(message) {
  return /Receiving end does not exist|Could not establish connection|No tab with id|No frame with id|Extension context invalidated/i.test(String(message || ''));
}

/**
 * 公式の送信ボタンをもう押した(またはこれから押しうる)失敗か。別のフレームやタブで送り直すと、同じ文が2回流れる。
 * @param {{ ok?: boolean, error?: string, pressed?: boolean, pending?: boolean } | null | undefined} res
 *   pressed は他サービスの口(ytNicoShim.js)が付ける。pending はスマホの送信係(phonePostRelay.js)が付ける
 *   =コメント欄のあるフレームが受け取ったまま、時間切れか通路切れになった(あとで押されうる)
 * @returns {boolean}
 */
export function commentPostMayHaveLanded(res) {
  return !!res && !res.ok && (res.pressed === true || res.pending === true || /コメント送信を確認できませんでした/.test(String(res.error || '')));
}

/**
 * content script 注入直後はReceiving end does not existになりやすいので再試行
 * @param {number} tabId
 * @param {object} message
 * @param {{ maxAttempts?: number, delayMs?: number, frameId?: number, retryIf?: (message: string) => boolean }} [retryOpts] retryIf: 送り直してよい失敗か(無ければ全部)
 */
export async function tabsSendMessageWithRetry(tabId, message, retryOpts = {}) {
  const max = retryOpts.maxAttempts ?? 8;
  const delayMs = retryOpts.delayMs ?? 75;
  const frameId = retryOpts.frameId !== undefined ? retryOpts.frameId : 0;
  const opts = { frameId };
  /** @type {unknown} */
  let lastErr = null;
  for (let i = 0; i < max; i++) {
    try {
      return await chrome.tabs.sendMessage(tabId, message, opts);
    } catch (e) {
      lastErr = e;
      if (retryOpts.retryIf && !retryOpts.retryIf(String(/** @type {any} */ (e)?.message || e || ''))) break;
      if (i < max - 1) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

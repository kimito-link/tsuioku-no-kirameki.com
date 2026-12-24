/**
 * 横の欄から、配信ページの中で音声入力を動かす。
 * 横の欄は拡張の画面なのでマイクの許可を出せない。押したときだけ配信タブに dist/voice-input.js を入れ、文字だけ受け取る。
 * つなぎ(Port)が切れたら向こうも止まるので、横の欄を閉じたあとに聞き続けることはない。
 */
export const VOICE_INPUT_PORT = 'nls-voice-input';

/**
 * @param {() => Promise<number | null>} findTabId
 * @param {{ onText: (text: string) => void, onEnd: (error: string) => void }} on
 * @returns {{ stop: () => void }}
 */
export function startVoiceInputInTab(findTabId, on) {
  let ended = false;
  /** @type {chrome.runtime.Port | null} */
  let port = null;
  const end = (error = '') => {
    if (ended) return;
    ended = true;
    port?.disconnect();
    on.onEnd(error);
  };
  const run = async () => {
    const tabId = await findTabId();
    if (ended) return;
    if (tabId == null) {
      end('配信のタブが見つかりません。配信のページを開いてから押してください。');
      return;
    }
    await chrome.scripting.executeScript({ target: { tabId }, files: ['dist/voice-input.js'] });
    if (ended) return;
    port = chrome.tabs.connect(tabId, { name: VOICE_INPUT_PORT, frameId: 0 });
    port.onMessage.addListener((/** @type {{ text?: string, end?: string }} */ m) => {
      if (ended) return;
      if (typeof m.text === 'string') on.onText(m.text);
      else end(m.end);
    });
    port.onDisconnect.addListener(() => end());
  };
  run().catch(() => end('このページでは音声入力を始められませんでした。ページを読み込み直してから押してください。'));
  return { stop: () => end() };
}

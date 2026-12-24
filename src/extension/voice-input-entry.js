/**
 * 横の欄のマイクボタンを押したときだけ配信ページに入る(manifest には載せない)。
 * 横の欄とのつなぎが来たら聞き取りを始め、切れたら止める。
 */
import { VOICE_INPUT_PORT } from './voiceInputRemote.js';
import { startVoiceInputSession } from './voiceInputSession.js';

const host = /** @type {{ __NLS_VOICE_INPUT__?: boolean }} */ (globalThis);
if (!host.__NLS_VOICE_INPUT__) {
  host.__NLS_VOICE_INPUT__ = true;
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== VOICE_INPUT_PORT) return;
    let open = true;
    const post = (/** @type {{ text?: string, end?: string }} */ m) => { if (open) port.postMessage(m); };
    const session = startVoiceInputSession({
      onText: (text) => post({ text }),
      onEnd: (error) => post({ end: error })
    });
    port.onDisconnect.addListener(() => {
      open = false;
      session.stop();
    });
  });
}

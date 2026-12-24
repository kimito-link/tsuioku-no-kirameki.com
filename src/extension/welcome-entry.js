// はじめにページ(extension/welcome.html)。記録の説明と同意のボタンを出す。
import '../lib/extDocBusyCensusBoot.js';
import { mountRecordingConsent } from './recordingConsentUi.js';
import { wireMoodPrefsControls } from './popup/wireMoodPrefsControls.js';

wireMoodPrefsControls(document);

void mountRecordingConsent(document.getElementById('recordingConsent'), {
  onAgreed: () => { /** @type {HTMLElement} */ (document.getElementById('recordingStarted')).hidden = false; }
});

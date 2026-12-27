// はじめにページ(extension/welcome.html)。記録の説明と同意のボタンを出す。
import '../lib/extDocBusyCensusBoot.js';
import { mountRecordingConsent } from './recordingConsentUi.js';
import { wireWatchOverRadios } from './watchOverUi.js';

wireWatchOverRadios(/** @type {HTMLFormElement} */ (document.getElementById('watchOverForm')));

void mountRecordingConsent(document.getElementById('recordingConsent'), {
  onAgreed: () => { /** @type {HTMLElement} */ (document.getElementById('recordingStarted')).hidden = false; }
});

/**
 * パネルの「読み上げ」を会場と同じ ON/OFF にする。
 * popup-entry の行数を増やさないため、ボタンの見た目と保存だけをここへ出す。
 */
import { KEY_VOICE_READING_ENABLED } from '../../lib/voiceKeys.js';
import { mountMuteButton } from '../muteButton.js';
import { setSoundMuted } from '../soundHush.js';
import { voiceButtonLabelFor, syncVoiceButtonLabel } from '../../lib/voiceButtonLabel.js';

/**
 * @param {(id: string) => HTMLElement|null} $
 */
export function wirePanelVoiceReadingButton($) {
  const voiceButton = $('openComeviewVoiceBtn');
  const mute = voiceButton && mountMuteButton(voiceButton);
  /** @param {boolean} on */
  const paint = (on) => {
    const btn = $('openComeviewVoiceBtn');
    if (!btn) return;
    mute?.setReading(on);
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    // v0.1.2317: 押せない(動画・アーカイブ)あいだは、押せない理由を出す(voiceButtonLabel.js)
    btn.setAttribute('data-nl-voice-label', voiceButtonLabelFor(on));
    syncVoiceButtonLabel(btn);
  };
  /** @param {(on: boolean) => void} cb */
  const read = (cb) => {
    try {
      chrome.storage.local.get(KEY_VOICE_READING_ENABLED, (bag) => {
        try { void chrome.runtime.lastError; } catch { /* no-op */ }
        cb(bag && bag[KEY_VOICE_READING_ENABLED] === true);
      });
    } catch { /* 拡張の外では何もしない */ }
  };
  const button = $('openComeviewVoiceBtn');
  const canToggle = () => button && button.ownerDocument?.documentElement.getAttribute('data-nl-video-watch') !== '1'
    && button.getAttribute('aria-disabled') !== 'true' && !button.hasAttribute('disabled');
  button?.addEventListener('click', () => {
    if (!canToggle()) return;
    read((/** @type {boolean} */ on) => {
      if (!canToggle()) return;
      const next = !on;
      if (next) setSoundMuted(false);
      try {
        chrome.storage.local.set({ [KEY_VOICE_READING_ENABLED]: next }, () => {
          try { void chrome.runtime.lastError; } catch { /* no-op */ }
          paint(next);
        });
      } catch { /* no-op */ }
    });
  });
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area && area !== 'local') return;
      const c = changes && changes[KEY_VOICE_READING_ENABLED];
      if (c) paint(c.newValue === true);
    });
  } catch { /* no-op */ }
  read(paint);
}

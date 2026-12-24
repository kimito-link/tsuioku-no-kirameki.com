/**
 * 読み上げのミュートボタン(会場・横の欄・コメント一覧で同じ部品)。
 * 読み上げが ON のときと、ミュート中だけ出す。
 */
import { installStyleOnce } from './installStyleOnce.js';
import { setSoundMuted, watchSoundHush } from './soundHush.js';

const SPEAKER = '<path d="M3 9v6h4l5 4V5L7 9z"/>';
const ICON_ON = `${SPEAKER}<path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`;
const ICON_MUTED = `${SPEAKER}<path d="m16 9 6 6m0-6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`;

/**
 * @param {HTMLElement} voiceButton 読み上げボタン。この右に置く
 * @returns {{ button: HTMLButtonElement, setReading: (on: boolean) => void }}
 */
export function mountMuteButton(voiceButton) {
  installStyleOnce(voiceButton.ownerDocument, 'nl-mute-style', MUTE_BUTTON_CSS);
  const button = voiceButton.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = 'nl-mute-btn';
  button.setAttribute('translate', 'no');
  let reading = false;
  let muted = false;
  const paint = () => {
    button.hidden = !reading && !muted;
    button.classList.toggle('is-muted', muted);
    button.setAttribute('aria-pressed', String(muted));
    button.title = muted
      ? 'ミュート中です。押すと、このあと届くコメントから読み上げます'
      : '読み上げと効果音をすぐ止めます。もう一度押すと戻ります';
    button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">${muted ? ICON_MUTED : ICON_ON}</svg><span>${muted ? 'ミュート中' : 'ミュート'}</span>`;
  };
  button.addEventListener('click', () => setSoundMuted(!muted));
  watchSoundHush((hush) => {
    muted = hush.muted;
    paint();
  });
  voiceButton.after(button);
  return {
    button,
    setReading(on) {
      if (reading === on) return;
      reading = on;
      paint();
    }
  };
}

const MUTE_BUTTON_CSS = `
  .nl-mute-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    white-space: nowrap;
    /* 動画・アーカイブでは読み上げが無いので、ミュートも出さない */
    &[hidden], :disabled + & { display: none; }
    & svg { flex: none; }
    &.is-muted {
      border-color: #b42318;
      background: #b42318;
      color: #fff;
    }
  }
`;

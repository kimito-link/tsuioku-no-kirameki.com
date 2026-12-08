/**
 * Web Speech API（Chrome は webkit 接頭辞のことがある）
 * @see https://wicg.github.io/speech-api/
 */
export {};

declare global {
  interface Window {
    SpeechRecognition?: { new (): SpeechRecognition };
    webkitSpeechRecognition?: { new (): SpeechRecognition };
  }
  interface HTMLMediaElement {
    captureStream(): MediaStream;
  }
  /** 話した内容を文字にする(dist/speech-capture.js が配信タブに置く口) */
  var __NLS_SPEECH__:
    | {
        start: (opts: { lid: string; src: 'page' | 'mic' }) => void;
        stop: () => boolean;
        status: () => object | null;
      }
    | undefined;
}

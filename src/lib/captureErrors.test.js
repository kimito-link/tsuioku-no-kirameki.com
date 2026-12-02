import { describe, it, expect } from 'vitest';
import { normalizeCaptureErrorCode, screenshotErrorMessage, CAPTURE_ERROR_CODES } from './captureErrors.js';

describe('normalizeCaptureErrorCode: 入口ごとの書き方の違いを1つにする', () => {
  it('no-video(ハイフン)も no_video(アンダースコア)も同じコード', () => {
    expect(normalizeCaptureErrorCode('no-video')).toBe('no_video');
    expect(normalizeCaptureErrorCode('no_video')).toBe('no_video');
    expect(normalizeCaptureErrorCode('No Video')).toBe('no_video');
  });
  it('no-tab・拡張のページとつながらない例外は no_tab', () => {
    expect(normalizeCaptureErrorCode('no-tab')).toBe('no_tab');
    expect(normalizeCaptureErrorCode(new Error('Could not establish connection. Receiving end does not exist.'))).toBe('no_tab');
  });
  it('映像が出ていない・ブラウザの制限・それ以外', () => {
    expect(normalizeCaptureErrorCode('not-ready')).toBe('not_ready');
    expect(normalizeCaptureErrorCode({ name: 'SecurityError', message: 'x' })).toBe('tainted_canvas');
    expect(normalizeCaptureErrorCode('no-canvas')).toBe('capture_failed');
    expect(normalizeCaptureErrorCode('')).toBe('capture_failed');
    expect(normalizeCaptureErrorCode(undefined)).toBe('capture_failed');
    expect(normalizeCaptureErrorCode('Error: boom')).toBe('capture_failed');
  });
  it('決まったコードはそのまま', () => {
    for (const c of CAPTURE_ERROR_CODES) expect(normalizeCaptureErrorCode(c)).toBe(c);
  });
});

describe('screenshotErrorMessage: どのコードにも理由と次の一手を日本語で出す', () => {
  it('書き方が違っても同じ文になる', () => {
    expect(screenshotErrorMessage('no-video')).toBe(screenshotErrorMessage('no_video'));
    expect(screenshotErrorMessage('no-video')).toContain('動画プレイヤーが見つかりません');
  });
  it('映像がまだ出ていないときは待つ案内', () => {
    expect(screenshotErrorMessage('not_ready')).toContain('映像がまだ出ていません');
  });
  it('決まったコードごとに別々の文で、汎用の失敗文だけにならない', () => {
    const msgs = new Set(CAPTURE_ERROR_CODES.map((c) => screenshotErrorMessage(c)));
    expect(msgs.size).toBe(CAPTURE_ERROR_CODES.length);
    expect(screenshotErrorMessage('no-tab')).not.toBe(screenshotErrorMessage('???'));
  });
});

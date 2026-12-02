import { describe, expect, it } from 'vitest';
import { shouldRunNicoFiberScan } from './nicoFiberScanGate.js';

describe('shouldRunNicoFiberScan', () => {
  it('ニコ生の視聴ページでは回す（コメント拾いを落とさない）', () => {
    expect(shouldRunNicoFiberScan('https://live.nicovideo.jp/watch/lv351876534')).toBe(true);
    expect(shouldRunNicoFiberScan('https://live.nicovideo.jp/watch/co1234567')).toBe(true);
    expect(shouldRunNicoFiberScan('https://live.nicovideo.jp/watch/lv351876534?ref=top')).toBe(true);
    expect(shouldRunNicoFiberScan('https://sp.live.nicovideo.jp/watch/lv351876534')).toBe(true);
  });
  it('ニコニコ動画の動画ページでは回さない', () => {
    expect(shouldRunNicoFiberScan('https://www.nicovideo.jp/watch/sm47106702')).toBe(false);
    expect(shouldRunNicoFiberScan('https://www.nicovideo.jp/watch/so12345?from=1')).toBe(false);
  });
  it('分からない URL は今までどおり回す', () => {
    expect(shouldRunNicoFiberScan('')).toBe(true);
    expect(shouldRunNicoFiberScan('not a url')).toBe(true);
    expect(shouldRunNicoFiberScan('http://127.0.0.1:3456/watch/lv1')).toBe(true);
  });
});

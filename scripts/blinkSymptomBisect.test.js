/** @vitest-environment happy-dom */
// bisect 用。横の欄は更新のたびにマーケのボタンを押せるに戻し、ゲートが押せなくする。
// その往復が 1 回(最初の確定)を超えたら点滅。ガード関数がまだ無い版は、当時の横の欄と同じく毎回押せるに戻す。
import { it, expect } from 'vitest';

it('マーケHTMLのボタンが更新のたびに点滅しない', async () => {
  let gate;
  try { gate = await import('../src/lib/marketingExportGate.js'); } catch { return; }
  if (typeof gate.applyMarketingExportGate !== 'function') return;
  document.body.innerHTML = '<button id="exportMarketingQuickBtn"></button><button id="devMonitorExportMarketingBtn"></button><p class="nlsb-video-watch-card__facts">コメント 450 件</p>';
  document.documentElement.setAttribute('data-nl-video-watch', '1');
  const btn = /** @type {HTMLButtonElement} */ (document.getElementById('exportMarketingQuickBtn'));
  const liveId = 'AbCdefghijk';
  let flips = 0;
  for (let i = 0; i < 8; i += 1) {
    const before = btn.disabled;
    const enable = typeof gate.shouldEarlyEnableMarketingButton === 'function'
      ? gate.shouldEarlyEnableMarketingButton(btn, liveId)
      : true;
    if (enable) btn.disabled = false;
    if (btn.disabled !== before) flips += 1;
    const mid = btn.disabled;
    gate.applyMarketingExportGate(document, { liveId, displayCount: 0, storageCount: 0, commentReadState: 'storage_ok' });
    if (btn.disabled !== mid) flips += 1;
  }
  expect(flips).toBeLessThanOrEqual(1);
});

/**
 * 録画のページ(YouTube 以外)で、カードにコメントの行が無いとき、マーケのボタンが更新のたびに一瞬押せるようになっていた。
 *   ゲートは対象の ID を ''(まだ開けない)として押せなくするが、更新の冒頭の早期有効化は
 *   「ゲートの対象 ID === 横の欄の liveId」のときしか止めなかった。'' や動画の ID は横の欄の liveId と一致しないので、
 *   毎回いったん押せるに戻していた(押すと liveId なしで何も開かない)。
 *   いまはゲートが「どの横の欄の liveId で判断したか」も覚え、同じ liveId のあいだは早期有効化で戻さない。
 */
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { applyMarketingExportGate, shouldEarlyEnableMarketingButton } from './marketingExportGate.js';

function panelDoc() {
  const win = new Window({ url: 'chrome-extension://x/popup.html?inline=1&dock=sidepanel' });
  win.document.body.innerHTML = `
    <button id="exportMarketingQuickBtn" disabled></button>
    <button id="devMonitorExportMarketingBtn" disabled></button>`;
  return /** @type {Document} */ (/** @type {unknown} */ (win.document));
}

/** popup-entry の更新と同じ順番: 冒頭の早期有効化 → 描画の最後のゲート */
function refresh(doc, lv, pageIdentity) {
  for (const id of ['exportMarketingQuickBtn', 'devMonitorExportMarketingBtn']) {
    const b = /** @type {HTMLButtonElement} */ (doc.getElementById(id));
    if (shouldEarlyEnableMarketingButton(b, lv)) b.disabled = false;
  }
  applyMarketingExportGate(doc, { liveId: lv, displayCount: 0, storageCount: 0, commentReadState: 'storage_ok', pageIdentity });
}

describe('録画のページでマーケのボタンが点滅しない', () => {
  it('Kick の録画でカードが無いあいだ、早期有効化はボタンを戻さない', () => {
    const doc = panelDoc();
    const lv = 'kkvod:someone/abc123';
    const identity = { service: 'kick', key: 'someone/abc123', card: null };
    const btn = /** @type {HTMLButtonElement} */ (doc.getElementById('exportMarketingQuickBtn'));
    refresh(doc, lv, identity);
    expect(btn.disabled).toBe(true);
    expect(btn.dataset.nlMktGateLv).toBe('');
    for (let i = 0; i < 5; i += 1) {
      expect(shouldEarlyEnableMarketingButton(btn, lv)).toBe(false);
      refresh(doc, lv, identity);
      expect(btn.disabled).toBe(true);
    }
  });

  it('Kick の録画でコメントが0件のあいだ、横の欄の liveId が切り替わっても押せるに戻さない(#1079)', () => {
    const doc = panelDoc();
    const identity = { service: 'kick', key: 'someone/abc123', card: null };
    const btn = /** @type {HTMLButtonElement} */ (doc.getElementById('exportMarketingQuickBtn'));
    applyMarketingExportGate(doc, { liveId: 'kkvod:other/zzz', displayCount: 229, storageCount: 229, commentReadState: 'storage_ok', pageIdentity: identity });
    expect(btn.disabled).toBe(true);
    expect(shouldEarlyEnableMarketingButton(btn, 'kkvod:someone/abc123', identity)).toBe(false);
  });

  it('横の欄が別の liveId に変わったら、早期有効化でまた押せる(読み込み中に消さない)', () => {
    const doc = panelDoc();
    const btn = /** @type {HTMLButtonElement} */ (doc.getElementById('exportMarketingQuickBtn'));
    refresh(doc, 'kkvod:someone/abc123', { service: 'kick', key: 'someone/abc123', card: null });
    expect(btn.disabled).toBe(true);
    expect(shouldEarlyEnableMarketingButton(btn, 'lv123456789')).toBe(true);
  });

  it('ゲートが押せると判断したあとは、今までどおり早期有効化してよい', () => {
    const doc = panelDoc();
    const btn = /** @type {HTMLButtonElement} */ (doc.getElementById('exportMarketingQuickBtn'));
    applyMarketingExportGate(doc, { liveId: 'lv1', displayCount: 3, storageCount: 3, commentReadState: 'storage_ok' });
    expect(btn.disabled).toBe(false);
    expect(shouldEarlyEnableMarketingButton(btn, 'lv1')).toBe(true);
  });
});

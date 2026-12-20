/** @vitest-environment happy-dom */
// ニコ生の横欄にも「推定（配信者の受取）」の欄を、ほかのサービスと同じ並び(推定の後ろ)で出す(v0.1.2227・2026-11-25 りんくさん決定)
import { describe, it, expect } from 'vitest';
import { syncNicoEstimatedViewerSpendChip } from './nicoEstimatedSpendChip.js';

function row() {
  document.body.innerHTML = '<div class="nl-official-nico-stats__row"><div class="nl-official-nico-stats__chip"><span class="nl-official-nico-stats__label">ギフトpt</span><span id="officialStatNicoGiftPts" class="nl-official-nico-stats__val">1,200</span></div></div>';
  return /** @type {HTMLElement} */ (document.getElementById('officialStatNicoGiftPts'));
}
const keys = () => [...document.querySelectorAll('.nl-official-nico-stats__chip')].map((el) => el.getAttribute('data-nl-metric') || 'giftPts');

describe('ニコ生の横欄の受取（推定）', () => {
  it('ギフトptがあるとき: 購入額は出し、数が取れない受取の欄は出さない', () => {
    const g = row();
    syncNicoEstimatedViewerSpendChip(g, { text: '1,200', isPlaceholder: false });
    expect(keys()).toEqual(['giftPts', 'nicoEstimatedViewerSpend']);
    expect(document.querySelector('[data-nl-metric="nicoEstimatedStreamerTakeHome"]')).toBeNull();
    expect(document.body.textContent).not.toContain('公式の率が非公開');
    syncNicoEstimatedViewerSpendChip(g, { text: '1,300', isPlaceholder: false });
    expect(keys()).toEqual(['giftPts', 'nicoEstimatedViewerSpend']);
  });
  it('ギフトptがまだ無いとき: 数の無い受取の欄も出さない', () => {
    const g = row();
    syncNicoEstimatedViewerSpendChip(g, { text: '—', isPlaceholder: true });
    expect(keys()).toEqual(['giftPts']);
  });
  it('ほかのサービスへ切り替えたら(giftChip なし)ニコ生の受取の欄を外す(二重にしない)', () => {
    const g = row();
    syncNicoEstimatedViewerSpendChip(g, { text: '1,200', isPlaceholder: false });
    syncNicoEstimatedViewerSpendChip(g, null);
    expect(keys()).toEqual(['giftPts']);
  });
});

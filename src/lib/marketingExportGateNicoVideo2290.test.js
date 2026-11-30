/**
 * v0.1.2290: ニコ動の動画ページでマーケHTML のボタンが押せなかった(実ページ sm9 で 100 回とも disabled)。
 *   横の欄の動画の印(applyVideoWatchRootMark)が付いたあとに、描画のたびにゲートが liveId='' で押せないに戻していた。
 *   いまは「押せるか」を決めるのはゲートだけ。実際の順番(印 → ゲート → もう一度ゲート)で通して確かめる。
 */
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { applyMarketingExportGate, NICO_VIDEO_MARKETING_TITLE } from './marketingExportGate.js';
import { applyVideoWatchRootMark } from '../extension/viewerBehaviorBoardPaint.js';
import { videoIdentityFromUrl } from './videoWatch/videoIdentity.js';

const ORIGINAL_TITLE = 'マーケ分析・視聴維持率・メディアキット・コメント記録を全部1つのHTMLで保存';

/** popup.html と同じ2つのボタン(どちらも最初は押せない) */
function panelDoc(cardFacts = 'コメント 6,789 件') {
  const win = new Window({ url: 'chrome-extension://x/popup.html?inline=1&dock=sidepanel' });
  win.document.body.innerHTML = `
    <button id="exportJson" data-live-id=""></button>
    <button id="exportMarketingQuickBtn" disabled title="${ORIGINAL_TITLE}"></button>
    <button id="devMonitorExportMarketingBtn" disabled title="${ORIGINAL_TITLE}"></button>
    <section class="nlsb-video-watch-card" data-video-id="sm9" data-platform="niconico">
      ${cardFacts ? `<p class="nlsb-video-watch-card__facts">${cardFacts}</p>` : ''}
    </section>`;
  return /** @type {Document} */ (/** @type {unknown} */ (win.document));
}
/** @param {Document} doc */
const buttons = (doc) => ['exportMarketingQuickBtn', 'devMonitorExportMarketingBtn'].map((id) => /** @type {HTMLButtonElement} */ (doc.getElementById(id)));

describe('ゲートと動画の入口を同じ順番で通す', () => {
  it('ライブの lv なし＋ニコ動の動画が前面 → 押せて、説明も動画向け(何度描き直しても戻らない)', () => {
    const doc = panelDoc();
    const pageIdentity = videoIdentityFromUrl('https://www.nicovideo.jp/watch/sm9');
    applyVideoWatchRootMark(doc, true, 'niconico-video');
    for (let i = 0; i < 3; i += 1) {
      expect(applyMarketingExportGate(doc, { liveId: '', displayCount: 0, storageCount: 0, commentReadState: 'storage_ok', pageIdentity })).toBe('sm9');
      for (const b of buttons(doc)) {
        expect(b.disabled).toBe(false);
        expect(b.title).toBe(NICO_VIDEO_MARKETING_TITLE);
      }
    }
  });
  it('前のライブの lv が残っていても、ニコ動の動画が前面ならその動画を対象にする', () => {
    const doc = panelDoc();
    expect(applyMarketingExportGate(doc, { liveId: 'lv1', pageIdentity: { service: 'niconico', key: 'sm9' } })).toBe('sm9');
  });
  it('ニコ動の動画でも、ページのコメント総数が0件なら押せない(今までの決まり)', () => {
    const doc = panelDoc('コメント 0 件');
    applyVideoWatchRootMark(doc, true, 'niconico-video');
    applyMarketingExportGate(doc, { liveId: '', pageIdentity: { service: 'niconico', key: 'sm9' } });
    for (const b of buttons(doc)) {
      expect(b.disabled).toBe(true);
      expect(b.title).toBe('コメントが0件です。');
    }
  });
  it('ライブの lv あり(動画ではない) → 今までどおり押せて、説明は元のまま', () => {
    const doc = panelDoc(null);
    expect(applyMarketingExportGate(doc, { liveId: 'lv123', pageIdentity: null })).toBe('lv123');
    for (const b of buttons(doc)) {
      expect(b.disabled).toBe(false);
      expect(b.title).toBe(ORIGINAL_TITLE);
    }
  });
  it('どちらも無い → 今までどおり「配信が決まっていません」で押せない', () => {
    const doc = panelDoc(null);
    expect(applyMarketingExportGate(doc, { liveId: '', pageIdentity: null })).toBe('');
    for (const b of buttons(doc)) {
      expect(b.disabled).toBe(true);
      expect(b.title).toBe('配信が決まっていません');
    }
  });
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['https://www.twitch.tv/videos/1234567890'],
    ['https://twitcasting.tv/c:yuucho311/movie/843232645'],
  ])('ほかのサービスの動画(%s) → 今までどおり(ページの身元では押せるようにしない)', (url) => {
    const doc = panelDoc(null);
    const pageIdentity = videoIdentityFromUrl(url);
    expect(applyMarketingExportGate(doc, { liveId: '', pageIdentity })).toBe('');
    for (const b of buttons(doc)) expect(b.disabled).toBe(true);
    // YouTube は仮の lv を持つので、それがあれば今までどおり押せる
    expect(applyMarketingExportGate(doc, { liveId: 'lv9000000001', pageIdentity })).toBe('lv9000000001');
    for (const b of buttons(doc)) expect(b.disabled).toBe(false);
  });
  it('動画の印の付け外しはボタンを触らない(決めるのはゲートだけ)', () => {
    const doc = panelDoc();
    applyVideoWatchRootMark(doc, true, 'niconico-video');
    for (const b of buttons(doc)) expect(b.disabled).toBe(true);
    applyVideoWatchRootMark(doc, false, '');
    for (const b of buttons(doc)) expect(b.disabled).toBe(true);
  });
});

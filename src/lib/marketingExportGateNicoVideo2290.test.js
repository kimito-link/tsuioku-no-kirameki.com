/**
 * v0.1.2290: ニコ動の動画ページでマーケHTML のボタンが押せなかった(実ページ sm9 で 100 回とも disabled)。
 *   横の欄の動画の印(applyVideoWatchRootMark)が付いたあとに、描画のたびにゲートが liveId='' で押せないに戻していた。
 *   いまは「押せるか」を決めるのはゲートだけ。実際の順番(印 → ゲート → もう一度ゲート)で通して確かめる。
 * v0.1.2291: ツイキャスなどの録画も同じ1つの条件(「いまのページの動画のカードがあり、コメントの行が1件以上」)。
 *   押せない見た目は disabled だけで決め、録画の印の CSS で別に押せなくしない(ゲートと CSS の食い違いをなくす)。
 */
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { applyMarketingExportGate, NICO_VIDEO_MARKETING_TITLE, videoMarketingTitle, videoMarketingNotReadyReason } from './marketingExportGate.js';
import { applyVideoWatchRootMark, VIDEO_WATCH_HIDE_LIVE_STATS_CSS } from '../extension/viewerBehaviorBoardPaint.js';
import { videoIdentityFromUrl } from './videoWatch/videoIdentity.js';
import { computePseudoLvForVideoId } from './youtube/ytPseudoLv.js';

const ORIGINAL_TITLE = 'マーケ分析・視聴維持率・メディアキット・コメント記録を全部1つのHTMLで保存';
const NICO_URL = 'https://www.nicovideo.jp/watch/sm9';
const TC_URL = 'https://twitcasting.tv/revol_ution00/movie/843527866';

/** popup.html と同じ2つのボタン(どちらも最初は押せない) */
function panelDoc(cardFacts = 'コメント 6,789 件') {
  const win = new Window({ url: 'chrome-extension://x/popup.html?inline=1&dock=sidepanel' });
  win.document.body.innerHTML = `
    <button id="exportJson" data-live-id=""></button>
    <button id="exportMarketingQuickBtn" disabled title="${ORIGINAL_TITLE}"></button>
    <button id="devMonitorExportMarketingBtn" disabled title="${ORIGINAL_TITLE}"></button>
    <section class="nlsb-video-watch-card">
      ${cardFacts ? `<p class="nlsb-video-watch-card__facts">${cardFacts}</p>` : ''}
    </section>`;
  return /** @type {Document} */ (/** @type {unknown} */ (win.document));
}
/** @param {Document} doc */
const buttons = (doc) => ['exportMarketingQuickBtn', 'devMonitorExportMarketingBtn'].map((id) => /** @type {HTMLButtonElement} */ (doc.getElementById(id)));

/** 横の欄が塗ったニコ動のカード(人ごとの本文) @param {number} n */
const nicoCard = (n) => ({ videoId: 'sm9', card: { videoId: 'sm9', platform: 'niconico', behavior: { rows: n ? [{ id: '123', name: 'a', comments: Array.from({ length: n }, (_, i) => ({ id: `c${i}`, text: `本文${i}`, at: 1 + i })) }] : [] } } });
/** 横の欄が塗った録画のカード(videoRows) @param {number} n */
const tcCard = (n) => {
  const key = /** @type {any} */ (videoIdentityFromUrl(TC_URL)).key;
  return { videoId: key, card: { platform: 'twitcasting', pageKey: key, videoRows: Array.from({ length: n }, (_, i) => ({ pk: `p${i}`, text: `本文${i}`, channelId: `tc:u${i}`, recordedAt: 1 + i })) } };
};
/** @param {string} url @param {any} card */
const identityWith = (url, card) => ({ .../** @type {any} */ (videoIdentityFromUrl(url)), card });

describe('ゲートと動画の入口を同じ順番で通す', () => {
  it('ライブの lv なし＋ニコ動の動画(本文あり)が前面 → 押せて、説明も動画向け(何度描き直しても戻らない)', () => {
    const doc = panelDoc();
    const pageIdentity = identityWith(NICO_URL, nicoCard(3));
    applyVideoWatchRootMark(doc, true, 'niconico-video');
    for (let i = 0; i < 3; i += 1) {
      expect(applyMarketingExportGate(doc, { liveId: '', displayCount: 0, storageCount: 0, commentReadState: 'storage_ok', pageIdentity })).toBe('sm9');
      for (const b of buttons(doc)) {
        expect(b.disabled).toBe(false);
        expect(b.title).toBe(NICO_VIDEO_MARKETING_TITLE);
      }
    }
  });
  it('前のライブの lv が残っていても、動画のページならその動画を対象にする', () => {
    const doc = panelDoc();
    expect(applyMarketingExportGate(doc, { liveId: 'lv1', pageIdentity: identityWith(NICO_URL, nicoCard(1)) })).toBe('sm9');
  });
  it('ニコ動の動画でも、ページのコメント総数が0件なら押せない(今までの決まり)', () => {
    const doc = panelDoc('コメント 0 件');
    applyVideoWatchRootMark(doc, true, 'niconico-video');
    applyMarketingExportGate(doc, { liveId: '', pageIdentity: identityWith(NICO_URL, nicoCard(2)) });
    for (const b of buttons(doc)) {
      expect(b.disabled).toBe(true);
      expect(b.title).toBe('コメントが0件です。');
    }
  });
  it('ツイキャスの録画(カードの行あり) → 押せて、開くのは録画の仮の lv、説明は「録画」', () => {
    const doc = panelDoc('ギフト 2 ・ コメント 192 件');
    applyVideoWatchRootMark(doc, true, 'vod-video');
    const wrap = tcCard(3);
    const id = applyMarketingExportGate(doc, { liveId: 'lv914801643075', pageIdentity: identityWith(TC_URL, wrap) });
    expect(id).toBe(computePseudoLvForVideoId(wrap.videoId));
    for (const b of buttons(doc)) {
      expect(b.disabled).toBe(false);
      expect(b.title).toBe(videoMarketingTitle('録画'));
    }
  });
  it.each([['カードが無い', null], ['カードの行が0件', 'zero']])('ツイキャスの録画で%s → 押せない(理由つき・前のライブの lv は開かない)', (_label, kind) => {
    const doc = panelDoc('コメント 192 件');
    applyVideoWatchRootMark(doc, true, 'vod-video');
    const card = kind === 'zero' ? tcCard(0) : null;
    expect(applyMarketingExportGate(doc, { liveId: 'lv914801643075', pageIdentity: identityWith(TC_URL, card) })).toBe('');
    for (const b of buttons(doc)) {
      expect(b.disabled).toBe(true);
      expect(b.title).toBe(videoMarketingNotReadyReason('録画'));
    }
  });
  it('別の動画のカードが残っていても、いまのページのカードでなければ開かない', () => {
    const doc = panelDoc();
    const other = { ...tcCard(3), videoId: 'tcmov:someone/1' };
    expect(applyMarketingExportGate(doc, { liveId: '', pageIdentity: identityWith(TC_URL, other) })).toBe('');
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
  it('YouTube の動画 → 今までどおり(記録の仮の lv で押せる・無ければ押せない)', () => {
    const doc = panelDoc(null);
    const pageIdentity = videoIdentityFromUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(applyMarketingExportGate(doc, { liveId: '', pageIdentity })).toBe('');
    for (const b of buttons(doc)) expect(b.disabled).toBe(true);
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

describe('ゲートと CSS が食い違わない', () => {
  it.each(['niconico-video', 'vod-video', 'youtube-video'])('%s: 押せなくする CSS がマーケHTML のボタンに当たらない(押せる/押せないは disabled だけ)', (src) => {
    for (const id of ['exportMarketingQuickBtn', 'devMonitorExportMarketingBtn']) {
      expect(VIDEO_WATCH_HIDE_LIVE_STATS_CSS).not.toContain(`="${src}"] #${id}`);
      expect(VIDEO_WATCH_HIDE_LIVE_STATS_CSS).not.toMatch(new RegExp(`#${id}[,{]`));
    }
  });
});

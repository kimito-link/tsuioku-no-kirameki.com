/** @vitest-environment happy-dom */
// 2026-12-13(りんく「追憶でふきだしがついていないゆーざーがいる」): YouTube 動画の横の欄の会場で、
//   気持ちの色が灰(ふつう)のコメントだけ、顔・名前・時刻が消えて吹き出しの無い文字の行になっていた。
//   本物の /youtubei/v1/next 応答の形(fixtures)から席を作り、灰の席も顔・名前・時刻つきの吹き出しになることを確かめる。
import { describe, expect, it } from 'vitest';
import { parseYtCommentNextPage } from './ytCommentNextPage.js';
import { ytAuthorsFromCommentRows } from './ytCommentFeedStore.js';
import { buildYtVideoWatchCardModel } from './ytVideoWatchCard.js';
import { buildNicoVideoVenue, nicoVideoVenueInnerHtml, NICO_VIDEO_VENUE_CSS } from '../niconico/nicoVideoVenueHtml.js';
import { classifyCommentEmotion, isGrayEmotionDisplay } from '../commentEmotionHeatmap.js';
import { YT_NEXT_APPEND } from './fixtures/ytNextComments2026-11-30.js';

const NOW = Date.parse('2026-12-13T00:00:00Z');
// スクリーンショットで吹き出しが無かった2件と、吹き出しがあった色つきの1件
const GRAY_TEXTS = ['萩尾望都の世界みたいな', '初めて視い。'];
const COLOR_TEXT = 'ありがとう！最高！';

function pageWithScreenshotTexts() {
  const page = structuredClone(YT_NEXT_APPEND);
  const texts = [...GRAY_TEXTS, COLOR_TEXT];
  const mutations = page.frameworkUpdates.entityBatchUpdate.mutations;
  mutations.forEach((/** @type {any} */ m, /** @type {number} */ i) => {
    m.payload.commentEntityPayload.properties.content.content = texts[i];
  });
  return page;
}

function renderVenue() {
  const parsed = parseYtCommentNextPage(pageWithScreenshotTexts(), { nowMs: NOW });
  const rows = parsed.comments;
  const model = buildYtVideoWatchCardModel({
    videoId: 'qDrbNNuRuHI',
    viewCount: 1000,
    videoAuthors: ytAuthorsFromCommentRows(rows),
    videoComments: rows,
  });
  const html = nicoVideoVenueInnerHtml(buildNicoVideoVenue(model.behavior), 'youtube');
  document.head.innerHTML = `<style>${NICO_VIDEO_VENUE_CSS}</style>`;
  document.body.innerHTML = html;
  return [...document.querySelectorAll('.nlsb-nvv__seat')];
}

/** @param {Element | null} el */
function isVisuallyHidden(el) {
  if (!el) return true;
  const cs = getComputedStyle(el);
  return cs.display === 'none' || /inset\(50%\)/.test(cs.clipPath || '') || cs.width === '1px';
}

describe('YouTube 動画の横の欄: 灰(ふつう)のコメントも吹き出しで出す', () => {
  it('本物の応答の形から、3人とも席になり、灰は2人', () => {
    const seats = renderVenue();
    expect(seats).toHaveLength(3);
    for (const t of GRAY_TEXTS) expect(isGrayEmotionDisplay(classifyCommentEmotion(t)), t).toBe(true);
    expect(isGrayEmotionDisplay(classifyCommentEmotion(COLOR_TEXT))).toBe(false);
  });

  it('灰の席も顔・名前・時刻を隠さず、枠と地のある吹き出しにする(色つきの席と同じ部品)', () => {
    const seats = renderVenue();
    for (const text of [...GRAY_TEXTS, COLOR_TEXT]) {
      const seat = seats.find((s) => s.querySelector('.nlsb-nvv__text')?.textContent === text);
      expect(seat, text).toBeTruthy();
      const face = seat?.querySelector('.nlsb-nvv__face') || null;
      const name = seat?.querySelector('.nlsb-nvv__name') || null;
      const meta = seat?.querySelector('.nlsb-nvv__meta') || null;
      expect(isVisuallyHidden(face), `${text} の顔`).toBe(false);
      expect(isVisuallyHidden(name), `${text} の名前`).toBe(false);
      expect(name?.textContent?.trim(), `${text} の名前`).toBeTruthy();
      expect(meta?.textContent, `${text} の時刻`).toMatch(/前/);
      expect(isVisuallyHidden(meta), `${text} の時刻`).toBe(false);
      const bubble = /** @type {Element} */ (seat?.querySelector('.nlsb-nvv__bubble'));
      const cs = getComputedStyle(bubble);
      expect(parseFloat(cs.borderTopWidth || '0'), `${text} の枠`).toBeGreaterThan(0);
      expect(cs.backgroundColor, `${text} の地`).not.toBe('transparent');
      // 顔の上に席全体を覆う透明なリンクを重ねない(名前や時刻が押せなくなる)
      expect(getComputedStyle(/** @type {Element} */ (seat?.querySelector('.nlsb-nvv__face-link'))).position, `${text} のリンク`).not.toBe('absolute');
    }
  });
});

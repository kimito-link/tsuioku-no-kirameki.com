/** @vitest-environment happy-dom */
// v0.1.2303: 横の欄の動画の顔は、最初 VIDEO_LANE_PAGE 人だけ描き「続きの顔を見る」で足す(コメントを全部読むと数千人になる)
import { describe, expect, it } from 'vitest';
import { buildViewerBehaviorBoard, viewerBehaviorBoardInnerHtml } from '../lib/viewerBehavior.js';
import { hydrateViewerBehaviorLiveLayout, VIDEO_LANE_PAGE } from './viewerBehaviorLiveLayout.js';

/** @param {number} n @param {string} kind */
function boardOf(n, kind) {
  return buildViewerBehaviorBoard({
    nowMs: Date.parse('2026-11-30T12:00:00+09:00'),
    platform: 'youtube',
    contentKind: kind,
    cap: n,
    visiblePeople: Array.from({ length: n }, (_, i) => ({
      id: `UC${String(i).padStart(22, '0')}`, name: `人${i}`, commentCount: 1, avatarUrl: `https://yt3.ggpht.com/${i}.jpg`, pageOrder: i,
    })),
  });
}

describe('横の欄の顔の遅延ロード', () => {
  it('動画: 最初は 120 人・ボタンで 120 人ずつ足す・残りが無ければボタンは出ない', () => {
    const board = boardOf(300, 'video');
    document.body.innerHTML = viewerBehaviorBoardInnerHtml(board);
    const host = /** @type {HTMLElement} */ (document.body.firstElementChild);
    hydrateViewerBehaviorLiveLayout(host, board, { document });
    expect(document.querySelectorAll('.nl-story-userlane-cell').length).toBe(VIDEO_LANE_PAGE);
    const btn = () => /** @type {HTMLButtonElement | null} */ (document.querySelector('.nlsb-viewer-behavior__more-faces'));
    expect(btn()?.textContent).toBe('続きの顔を見る（あと 180 人）');
    btn()?.click();
    expect(document.querySelectorAll('.nl-story-userlane-cell').length).toBe(240);
    btn()?.click();
    expect(document.querySelectorAll('.nl-story-userlane-cell').length).toBe(300);
    expect(btn()).toBeNull();
  });

  it('ライブは今までどおり全部描く(ボタンなし)', () => {
    const board = boardOf(150, 'live');
    document.body.innerHTML = viewerBehaviorBoardInnerHtml(board);
    const host = /** @type {HTMLElement} */ (document.body.firstElementChild);
    hydrateViewerBehaviorLiveLayout(host, board, { document });
    expect(document.querySelector('.nlsb-viewer-behavior__more-faces')).toBeNull();
  });
});

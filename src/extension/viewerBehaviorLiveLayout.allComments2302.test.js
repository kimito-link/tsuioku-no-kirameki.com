/** @vitest-environment happy-dom */
// v0.1.2323: 横の欄の顔は全員描く（#788 の窓付き一覧と重ねるため「続きの顔を見る」は出さない）。コメントの「続きを見る」は残す。
import { describe, expect, it } from 'vitest';
import { buildViewerBehaviorBoard, viewerBehaviorBoardInnerHtml } from '../lib/viewerBehavior.js';
import { hydrateViewerBehaviorLiveLayout } from './viewerBehaviorLiveLayout.js';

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

describe('横の欄の顔', () => {
  it('動画でも顔は全員描き、「続きの顔を見る」は出さない', () => {
    const board = boardOf(300, 'video');
    document.body.innerHTML = viewerBehaviorBoardInnerHtml(board);
    const host = /** @type {HTMLElement} */ (document.body.firstElementChild);
    hydrateViewerBehaviorLiveLayout(host, board, { document });
    expect(document.querySelectorAll('.nl-story-userlane-cell').length).toBe(300);
    expect(document.querySelector('.nlsb-viewer-behavior__more-faces')).toBeNull();
  });

  it('ライブも全員描く(ボタンなし)', () => {
    const board = boardOf(150, 'live');
    document.body.innerHTML = viewerBehaviorBoardInnerHtml(board);
    const host = /** @type {HTMLElement} */ (document.body.firstElementChild);
    hydrateViewerBehaviorLiveLayout(host, board, { document });
    expect(document.querySelectorAll('.nl-story-userlane-cell').length).toBe(150);
    expect(document.querySelector('.nlsb-viewer-behavior__more-faces')).toBeNull();
  });
});

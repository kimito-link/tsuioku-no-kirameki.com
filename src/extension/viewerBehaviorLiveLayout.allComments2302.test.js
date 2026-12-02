/** @vitest-environment happy-dom */
// @ts-check
// v0.1.2320: 横の欄の動画の顔は、ボタンで切らず全員を名簿に残し、スクロールで届く（見える行だけ DOM）
import { describe, it, expect, afterEach } from 'vitest';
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

afterEach(() => {
  document.body.innerHTML = '';
});

describe('横の欄の顔（全員がスクロールで届く）', () => {
  it('動画: 「続きの顔を見る」は出さず、名簿の全員が段に渡る', () => {
    const board = boardOf(300, 'video');
    document.body.innerHTML = viewerBehaviorBoardInnerHtml(board);
    const host = /** @type {HTMLElement} */ (document.body.firstElementChild);
    hydrateViewerBehaviorLiveLayout(host, board, { document });
    expect(document.querySelector('.nlsb-viewer-behavior__more-faces')).toBeNull();
    expect(document.querySelector('[data-lane-count="300"]')).not.toBeNull();
    expect(document.querySelectorAll('.nl-story-userlane-cell').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.nl-story-userlane-cell').length).toBeLessThan(300);
  });

  it('ライブもボタンなし。顔は名簿から消さない', () => {
    const board = boardOf(150, 'live');
    document.body.innerHTML = viewerBehaviorBoardInnerHtml(board);
    const host = /** @type {HTMLElement} */ (document.body.firstElementChild);
    hydrateViewerBehaviorLiveLayout(host, board, { document });
    expect(document.querySelector('.nlsb-viewer-behavior__more-faces')).toBeNull();
    expect(document.querySelector('[data-lane-count="150"]')).not.toBeNull();
    expect(document.querySelectorAll('.nl-story-userlane-cell').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.nl-story-userlane-cell').length).toBeLessThan(150);
  });
});

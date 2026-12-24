/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { withVideoBoardScrollAnchor } from './videoBoardScrollAnchor.js';

describe('videoBoardScrollAnchor (動画コメント追記時に下の閲覧位置を固定)', () => {
  it('最下部付近を見ているとき、上のコメント欄が伸びた分だけ scrollTop を進めて下端を維持する', () => {
    document.body.innerHTML = '<main id="nlPopupPrimary"><div id="nlsb-viewer-behavior-board"><div class="nlsb-nvv__more"></div></div><details id="devDetails"></details></main>';
    const main = /** @type {HTMLElement} */ (document.getElementById('nlPopupPrimary'));
    const host = /** @type {HTMLElement} */ (document.getElementById('nlsb-viewer-behavior-board'));
    let scrollH = 1200;
    Object.defineProperty(main, 'clientHeight', { configurable: true, get: () => 500 });
    Object.defineProperty(main, 'scrollHeight', { configurable: true, get: () => scrollH });
    main.scrollTop = 700; // 最下部 (1200 - 500 = 700)

    withVideoBoardScrollAnchor(host, () => {
      scrollH = 2000; // 上のコメント欄が +800px 伸びた
    });

    expect(main.scrollTop).toBe(1500); // 2000 - 500 = 1500（最下部維持）
  });

  it('「▼ 続きを見る」が画面下半分にあり最下部でもないときは、scrollTop を動かさず新着コメントを見せる', () => {
    document.body.innerHTML = '<main id="nlPopupPrimary"><div id="nlsb-viewer-behavior-board"><div class="nlsb-nvv__more"></div></div><details id="devDetails"></details></main>';
    const main = /** @type {HTMLElement} */ (document.getElementById('nlPopupPrimary'));
    const host = /** @type {HTMLElement} */ (document.getElementById('nlsb-viewer-behavior-board'));
    const more = /** @type {HTMLElement} */ (host.querySelector('.nlsb-nvv__more'));
    let scrollH = 2000;
    Object.defineProperty(main, 'clientHeight', { configurable: true, get: () => 500 });
    Object.defineProperty(main, 'scrollHeight', { configurable: true, get: () => scrollH });
    main.scrollTop = 400; // 最下部ではない
    main.getBoundingClientRect = () => /** @type {DOMRect} */ ({ top: 0, bottom: 500, height: 500, left: 0, right: 400, width: 400, x: 0, y: 0, toJSON: () => ({}) });
    more.getBoundingClientRect = () => /** @type {DOMRect} */ ({ top: 420, bottom: 450, height: 30, left: 0, right: 400, width: 400, x: 0, y: 420, toJSON: () => ({}) });

    withVideoBoardScrollAnchor(host, () => {
      scrollH = 2800;
    });

    expect(main.scrollTop).toBe(400);
  });

  it('いちばん上にいるときは、中身が少なくて最下部でもあっても動かさない', () => {
    document.body.innerHTML = '<main id="nlPopupPrimary"><div id="nlsb-viewer-behavior-board"></div></main>';
    const main = /** @type {HTMLElement} */ (document.getElementById('nlPopupPrimary'));
    let scrollH = 515;
    Object.defineProperty(main, 'clientHeight', { configurable: true, get: () => 500 });
    Object.defineProperty(main, 'scrollHeight', { configurable: true, get: () => scrollH });
    main.scrollTop = 0;
    withVideoBoardScrollAnchor(document.getElementById('nlsb-viewer-behavior-board'), () => { scrollH = 3000; });
    expect(main.scrollTop).toBe(0);
  });
});

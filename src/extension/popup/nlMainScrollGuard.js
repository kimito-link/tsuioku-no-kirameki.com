import { isNlMainNearBottom, decideNlMainScrollAfterRefresh } from '../../lib/nlMainScrollReveal.js';

/**
 * `.nl-main` のユーザー操作・最下部貼り付き状態を管理し、refresh で閲覧位置を奪わないようにする。
 */
export function createNlMainScrollGuard() {
  const state = {
    wired: false,
    userMoved: false,
    pinnedToBottom: false,
    lastScrollHeight: 0,
    programmaticTop: /** @type {number|null} */ (null),
    programmaticUntilMs: 0
  };

  /** @param {HTMLElement} main @param {number} nextTop */
  const setProgrammaticTop = (main, nextTop) => {
    const clamped = Math.max(0, Math.min(Math.max(0, main.scrollHeight - main.clientHeight), nextTop));
    state.programmaticTop = clamped;
    state.programmaticUntilMs = Date.now() + 80;
    main.scrollTop = clamped;
  };

  /** @param {HTMLElement|null} main */
  const attach = (main) => {
    if (!main || state.wired) return;
    state.wired = true;
    state.lastScrollHeight = main.scrollHeight;
    const markMoved = () => {
      state.userMoved = true;
    };
    main.addEventListener('wheel', markMoved, { passive: true });
    main.addEventListener('touchstart', markMoved, { passive: true });
    main.addEventListener('pointerdown', markMoved, { passive: true });
    main.addEventListener('keydown', markMoved, { passive: true });
    main.addEventListener(
      'scroll',
      () => {
        const now = Date.now();
        if (
          state.programmaticTop != null &&
          now <= state.programmaticUntilMs &&
          Math.abs(main.scrollTop - state.programmaticTop) <= 2
        ) {
          state.programmaticTop = null;
          return;
        }
        state.programmaticTop = null;
        if (main.scrollTop > 0) state.userMoved = true;
        state.pinnedToBottom = isNlMainNearBottom({
          scrollTop: main.scrollTop,
          scrollHeight: main.scrollHeight,
          clientHeight: main.clientHeight
        });
      },
      { passive: true }
    );
  };

  /** @param {HTMLElement|null} main @param {{ inlineMode: boolean, wasInitialRefresh: boolean }} opts */
  const applyAfterRefresh = (main, { inlineMode, wasInitialRefresh }) => {
    if (!main) return;
    attach(main);
    const decision = decideNlMainScrollAfterRefresh({
      inlineMode,
      wasInitialRefresh,
      userMoved: state.userMoved,
      pinnedToBottom: state.pinnedToBottom,
      scrollTop: main.scrollTop,
      scrollHeight: main.scrollHeight,
      clientHeight: main.clientHeight,
      prevScrollHeight: state.lastScrollHeight
    });
    if (decision.action !== 'none') {
      setProgrammaticTop(main, decision.scrollTop);
    }
    state.lastScrollHeight = main.scrollHeight;
  };

  return { attach, setProgrammaticTop, applyAfterRefresh };
}

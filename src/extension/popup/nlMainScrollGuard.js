import { NL_MAIN_BOTTOM_STICK_PX, isNlMainNearBottom, decideNlMainScrollAfterRefresh, nextPinnedToBottom } from '../../lib/nlMainScrollReveal.js';

/** @param {HTMLElement} main */
const distanceFromBottom = (main) => main.scrollHeight - main.clientHeight - main.scrollTop;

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
    programmaticUntilMs: 0,
    gestureUntilMs: 0,
    lastSeenScrollHeight: 0,
    lastSeenTop: 0
  };

  /** @param {HTMLElement} main @param {number} nextTop */
  const setProgrammaticTop = (main, nextTop) => {
    const clamped = Math.max(0, Math.min(Math.max(0, main.scrollHeight - main.clientHeight), nextTop));
    state.programmaticTop = clamped;
    state.programmaticUntilMs = Date.now() + 80;
    main.scrollTop = clamped;
    state.lastSeenTop = clamped;
  };

  /**
   * 中身が縮んだ分より大きく上へ動いたなら、読み手が動かしている。
   * つまみのドラッグが長引いたときなど、操作の知らせが古くても分かる。
   * @param {HTMLElement} main
   */
  const readerMovedUp = (main) =>
    state.lastSeenTop - main.scrollTop >
    Math.max(0, state.lastSeenScrollHeight - main.scrollHeight) + NL_MAIN_BOTTOM_STICK_PX;

  /** @param {HTMLElement|null} main */
  const attach = (main) => {
    if (!main || state.wired) return;
    state.wired = true;
    state.lastScrollHeight = main.scrollHeight;
    state.lastSeenScrollHeight = main.scrollHeight;
    state.lastSeenTop = main.scrollTop;
    const markGesture = () => {
      state.userMoved = true;
      state.gestureUntilMs = Date.now() + 700;
    };
    main.addEventListener('wheel', markGesture, { passive: true });
    main.addEventListener('touchstart', markGesture, { passive: true });
    main.addEventListener('pointerdown', markGesture, { passive: true });
    main.addEventListener('keydown', markGesture, { passive: true });
    main.addEventListener(
      'scroll',
      () => {
        const now = Date.now();
        const seenScrollHeight = state.lastSeenScrollHeight;
        const layoutShift = main.scrollHeight !== seenScrollHeight;
        const movedUp = readerMovedUp(main);
        const goingUp = main.scrollTop < state.lastSeenTop;
        state.lastSeenScrollHeight = main.scrollHeight;
        state.lastSeenTop = main.scrollTop;
        if (
          state.programmaticTop != null &&
          now <= state.programmaticUntilMs &&
          Math.abs(main.scrollTop - state.programmaticTop) <= 2
        ) {
          state.programmaticTop = null;
          return;
        }
        state.programmaticTop = null;
        // 列を描き直す間、中身が画面より短くなることがある。動かせる幅が無い間は、底にいたかを決め直さない
        if (main.scrollHeight - main.clientHeight <= 8) return;
        // 底へ動かした瞬間に列が伸びると、今の高さでは底に見えない。読み手が見ていた高さでも比べる
        const nearBottom = isNlMainNearBottom({
          scrollTop: main.scrollTop,
          scrollHeight: Math.min(main.scrollHeight, seenScrollHeight),
          clientHeight: main.clientHeight
        });
        const userGesture = now <= state.gestureUntilMs || movedUp;
        state.pinnedToBottom = nextPinnedToBottom({
          wasPinned: state.pinnedToBottom,
          nearBottom,
          userGesture,
          layoutShift
        });
        // 上へ動かし始めたところなら、まだ操作の途中。中身の伸びで底へ引き戻さない
        if (nearBottom && !goingUp) state.gestureUntilMs = 0;
        if (main.scrollTop > 0) state.userMoved = true;
        // アイコン列の伸びはブラウザの位置合わせが拾わないことがある。
        // 底を見ていたなら、その伸びで空いた分だけ底へ戻す。
        if (state.pinnedToBottom && distanceFromBottom(main) > NL_MAIN_BOTTOM_STICK_PX) {
          setProgrammaticTop(main, main.scrollHeight - main.clientHeight);
        }
      },
      { passive: true }
    );
    // 中身が伸びただけではスクロールの知らせが来ない。遅いPCでは次の refresh まで底から離れたままになり、
    // そのあと読み手が動かしたのも「伸びたせい」と取り違えて底へ戻していた。伸びた時点で底へそろえ、見えている高さも覚え直す。
    const sizeWatcher = new ResizeObserver(() => {
      if (main.scrollHeight === state.lastSeenScrollHeight) return;
      // 読み手が動かした知らせ(scroll)は次のフレームに来る。先に底へ戻さず、そちらに任せる
      if (readerMovedUp(main)) return;
      state.lastSeenScrollHeight = main.scrollHeight;
      if (!state.pinnedToBottom || Date.now() <= state.gestureUntilMs) return;
      if (distanceFromBottom(main) > 1) setProgrammaticTop(main, main.scrollHeight - main.clientHeight);
    });
    const watchChildren = () => {
      for (const child of main.children) sizeWatcher.observe(child);
    };
    watchChildren();
    // 応援タイムラインのように、あとから直下へ移ってくる部品もある
    new MutationObserver(watchChildren).observe(main, { childList: true });
  };

  /** @param {HTMLElement|null} main @param {{ inlineMode: boolean, wasInitialRefresh: boolean }} opts */
  const applyAfterRefresh = (main, { inlineMode, wasInitialRefresh }) => {
    if (!main) return;
    attach(main);
    const decision = decideNlMainScrollAfterRefresh({
      inlineMode,
      wasInitialRefresh,
      userMoved: state.userMoved,
      pinnedToBottom: state.pinnedToBottom && !readerMovedUp(main),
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

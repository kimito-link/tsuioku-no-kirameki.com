import { NL_MAIN_BOTTOM_STICK_PX, isNlMainNearBottom, decideNlMainScrollAfterRefresh, nextPinnedToBottom } from '../../lib/nlMainScrollReveal.js';
import { shouldForwardPopScrollKey } from '../../lib/popScrollKeyForward.js';
import { popKeyScrollAllowedTarget } from './wirePopKeyboardScroll.js';

/** @param {HTMLElement} main */
const distanceFromBottom = (main) => main.scrollHeight - main.clientHeight - main.scrollTop;

/** @param {EventTarget|null} target @param {HTMLElement} main @param {number} delta */
function innerScrollConsumes(target, main, delta) {
  for (let el = target instanceof Element ? target : null; el && el !== main; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 2) continue;
    const style = getComputedStyle(el);
    if (!/auto|scroll/.test(style.overflowY)) continue;
    if (delta < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight) return true;
    if (/contain|none/.test(style.overscrollBehaviorY)) return true;
  }
  return false;
}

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
    lastSeenTop: 0,
    lastSeenClientHeight: 0,
    readerInput: false,
    readerInputAt: 0,
    readerPointerHeld: false,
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

  /**
   * 最下部を見ている間に中身が入れ替わると、ブラウザの位置合わせ(scroll anchoring)で上へ動くことがある。
   * 読み手の操作が無く中身の高さも変わったときだけ、自動の位置合わせとして扱う。
   * @param {HTMLElement} main
   */
  const automaticLayoutShiftUp = (main) =>
    state.pinnedToBottom &&
    !readerInputActive() &&
    Date.now() > state.gestureUntilMs &&
    main.scrollTop > 0 &&
    main.scrollTop < state.lastSeenTop &&
    main.scrollHeight !== state.lastSeenScrollHeight;

  // クリックなど、スクロールしなかった操作をいつまでも覚えていない。
  // つまみのドラッグ中と、続けて上へ動かしている間は読み手の操作として残す。
  const readerInputActive = () =>
    state.readerInput && (state.readerPointerHeld || Date.now() - state.readerInputAt <= 1000);

  const rememberReaderInput = () => {
    state.readerInput = true;
    state.readerInputAt = Date.now();
  };

  /** @param {HTMLElement|null} main */
  const attach = (main) => {
    if (!main || state.wired) return;
    state.wired = true;
    state.lastScrollHeight = main.scrollHeight;
    state.lastSeenScrollHeight = main.scrollHeight;
    state.lastSeenTop = main.scrollTop;
    state.lastSeenClientHeight = main.clientHeight;
    const markGesture = () => {
      state.userMoved = true;
      rememberReaderInput();
      state.gestureUntilMs = Date.now() + 700;
    };
    // 新着と重なると、上へ回しても scrollTop が減らず、更新前の高さではまだ底に見える。
    let leavingBottom = false;
    const scrollInput = (/** @type {EventTarget|null} */ target, /** @type {number} */ delta) => {
      if (delta && innerScrollConsumes(target, main, delta)) return;
      if (delta > 0 && distanceFromBottom(main) <= 1) {
        leavingBottom = false;
        state.pinnedToBottom = true;
        state.gestureUntilMs = 0;
        return;
      }
      markGesture();
      if (!delta) return;
      leavingBottom = delta < 0;
      if (leavingBottom) state.pinnedToBottom = false;
    };
    const wheel = (/** @type {WheelEvent} */ e) => {
      if (!e.ctrlKey && !e.defaultPrevented) scrollInput(e.target, e.deltaY);
    };
    const keydown = (/** @type {KeyboardEvent} */ e) => {
      if (!shouldForwardPopScrollKey(e) || !popKeyScrollAllowedTarget(e.target)) return;
      scrollInput(e.target, ['PageUp', 'Home', 'ArrowUp'].includes(e.key) ? -1 : 1);
    };
    main.addEventListener('wheel', wheel, { passive: true });
    let touchY = 0;
    main.addEventListener('touchstart', (e) => {
      touchY = e.touches?.[0]?.clientY ?? 0;
      markGesture();
    }, { passive: true });
    main.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      scrollInput(e.target, touchY - y);
      touchY = y;
    }, { passive: true });
    main.addEventListener('pointerdown', markGesture, { passive: true });
    main.addEventListener('keydown', keydown, { passive: true });
    // 右下のボタンや文書全体で受ける操作も、読み手が動かした操作として扱う
    const ownerDoc = main.ownerDocument;
    const outsideInput = (/** @type {WheelEvent|KeyboardEvent} */ e) => {
      if (e.target instanceof Node && main.contains(e.target)) return;
      rememberReaderInput();
      if (e instanceof KeyboardEvent) keydown(e);
      if (e instanceof WheelEvent && e.target instanceof Element && e.target.closest('#nlPopTopBtn, #composeQuickOpenBtn')) wheel(e);
    };
    ownerDoc.addEventListener('wheel', outsideInput, { passive: true, capture: true });
    ownerDoc.addEventListener('keydown', outsideInput, { passive: true, capture: true });
    main.addEventListener('pointerdown', () => { state.readerPointerHeld = true; }, { passive: true });
    const releasePointer = () => {
      if (!state.readerPointerHeld) return;
      state.readerPointerHeld = false;
      state.readerInputAt = Date.now();
    };
    ownerDoc.addEventListener('pointerup', releasePointer, { passive: true, capture: true });
    ownerDoc.addEventListener('pointercancel', releasePointer, { passive: true, capture: true });
    ownerDoc.defaultView?.addEventListener('blur', releasePointer);
    main.addEventListener(
      'scroll',
      () => {
        const now = Date.now();
        const seenScrollHeight = state.lastSeenScrollHeight;
        const currentClientHeight = main.clientHeight;
        const seenClientHeight = state.lastSeenClientHeight;
        // TOPへなどのボタンが出て表示領域が縮んでも、縮む前の高さで底にいたかを判定する
        const viewportShrunk = seenClientHeight > 0 && currentClientHeight > 0 && currentClientHeight < seenClientHeight;
        const layoutShift = main.scrollHeight !== seenScrollHeight;
        const automaticShiftUp = automaticLayoutShiftUp(main);
        // 滑らかなスクロールが続いている間は、読み手の操作として扱い続ける
        if (!automaticShiftUp && readerInputActive() && main.scrollTop < state.lastSeenTop) {
          state.readerInputAt = now;
        }
        const movedUp = !automaticShiftUp && readerMovedUp(main);
        const goingUp = !automaticShiftUp && main.scrollTop < state.lastSeenTop;
        // スクロールバーで実際に底へ戻った場合も追従を再開する。
        if (!layoutShift && main.scrollTop > state.lastSeenTop && distanceFromBottom(main) <= 1) leavingBottom = false;
        state.lastSeenScrollHeight = main.scrollHeight;
        state.lastSeenTop = main.scrollTop;
        state.lastSeenClientHeight = currentClientHeight;
        if (
          state.programmaticTop != null &&
          now <= state.programmaticUntilMs &&
          Math.abs(main.scrollTop - state.programmaticTop) <= 2
        ) {
          state.programmaticTop = null;
          if (viewportShrunk && state.pinnedToBottom && distanceFromBottom(main) > 1) {
            setProgrammaticTop(main, main.scrollHeight - main.clientHeight);
          }
          return;
        }
        state.programmaticTop = null;
        // 列を描き直す間、中身が画面より短くなることがある。動かせる幅が無い間は、底にいたかを決め直さない
        if (main.scrollHeight - main.clientHeight <= 8) return;
        // 底へ動かした瞬間に列が伸びると、今の高さでは底に見えない。読み手が見ていた高さでも比べる
        const compareToPreviousHeight = viewportShrunk && !goingUp && main.scrollTop > 0;
        const nearBottom = !leavingBottom && isNlMainNearBottom({
          scrollTop: main.scrollTop,
          scrollHeight: Math.min(main.scrollHeight, seenScrollHeight),
          clientHeight: compareToPreviousHeight ? seenClientHeight : main.clientHeight
        });
        const userGesture = now <= state.gestureUntilMs || movedUp;
        state.pinnedToBottom = nextPinnedToBottom({
          wasPinned: state.pinnedToBottom,
          nearBottom,
          userGesture,
          layoutShift: layoutShift || (viewportShrunk && !goingUp && main.scrollTop > 0)
        });
        if (automaticShiftUp) state.pinnedToBottom = true;
        // 上へ動かし始めたところなら、まだ操作の途中。中身の伸びで底へ引き戻さない
        if (nearBottom && !goingUp) {
          state.gestureUntilMs = 0;
          state.readerInput = false;
        }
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
      const previousClientHeight = state.lastSeenClientHeight;
      const viewportShrunk =
        previousClientHeight > 0 && main.clientHeight > 0 && main.clientHeight < previousClientHeight;
      const contentChanged = main.scrollHeight !== state.lastSeenScrollHeight;
      if (!contentChanged && !viewportShrunk) {
        // まだ処理していないスクロールが無いときだけ、広がった表示領域を覚える
        if (main.scrollTop === state.lastSeenTop) state.lastSeenClientHeight = main.clientHeight;
        return;
      }
      // 読み手が動かした知らせ(scroll)は次のフレームに来る。先に底へ戻さず、そちらに任せる
      const automaticShiftUp = automaticLayoutShiftUp(main);
      if (readerMovedUp(main) && !automaticShiftUp) return;
      const unreadScroll = main.scrollTop !== state.lastSeenTop;
      if (!contentChanged && unreadScroll) return;
      state.lastSeenScrollHeight = main.scrollHeight;
      if (!state.pinnedToBottom || Date.now() <= state.gestureUntilMs) {
        // 表示領域が縮んだことは、次の scroll でも判定できるよう残す
        if (!viewportShrunk && !unreadScroll) state.lastSeenClientHeight = main.clientHeight;
        return;
      }
      state.lastSeenClientHeight = main.clientHeight;
      if (distanceFromBottom(main) > 1) setProgrammaticTop(main, main.scrollHeight - main.clientHeight);
    });
    sizeWatcher.observe(main);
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
      pinnedToBottom: state.pinnedToBottom && (!readerMovedUp(main) || automaticLayoutShiftUp(main)),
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

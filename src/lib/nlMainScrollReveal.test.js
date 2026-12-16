import { describe, it, expect } from 'vitest';
import {
  computeScrollDeltaToRevealInParent,
  isNlMainNearBottom,
  decideNlMainScrollAfterRefresh,
  nextPinnedToBottom
} from './nlMainScrollReveal.js';

describe('computeScrollDeltaToRevealInParent', () => {
  const pad = 12;

  it('上下ともパディング内なら delta は 0', () => {
    const parent = { top: 100, bottom: 500 };
    const el = { top: 120, bottom: 400 };
    expect(computeScrollDeltaToRevealInParent(parent, el, pad)).toBe(0);
  });

  it('上端がパディング未満なら上にスクロール（delta 負）', () => {
    const parent = { top: 100, bottom: 500 };
    const el = { top: 105, bottom: 200 };
    expect(computeScrollDeltaToRevealInParent(parent, el, pad)).toBe(105 - 100 - pad);
  });

  it('要素が親の上に見切れている場合も上方向に補正', () => {
    const parent = { top: 100, bottom: 500 };
    const el = { top: 80, bottom: 150 };
    expect(computeScrollDeltaToRevealInParent(parent, el, pad)).toBe(80 - 100 - pad);
  });

  it('下端がパディングを食い込むなら下にスクロール（delta 正）', () => {
    const parent = { top: 100, bottom: 500 };
    const el = { top: 400, bottom: 510 };
    expect(computeScrollDeltaToRevealInParent(parent, el, pad)).toBe(510 - 500 + pad);
  });

  it('上優先: 上端も下端も外れているときは上端ルールが先', () => {
    const parent = { top: 100, bottom: 500 };
    const el = { top: 90, bottom: 520 };
    expect(computeScrollDeltaToRevealInParent(parent, el, pad)).toBe(90 - 100 - pad);
  });

  it('pad 省略時は 12', () => {
    const parent = { top: 0, bottom: 100 };
    const el = { top: 5, bottom: 50 };
    expect(computeScrollDeltaToRevealInParent(parent, el)).toBe(5 - 12);
  });

  it('ちょうど境界付近（上端ちょうど pad）', () => {
    const parent = { top: 100, bottom: 500 };
    const el = { top: 112, bottom: 200 };
    expect(computeScrollDeltaToRevealInParent(parent, el, pad)).toBe(0);
  });
});

describe('isNlMainNearBottom / decideNlMainScrollAfterRefresh', () => {
  it('スクロール可能な領域で底面から24px以内なら最下部と判定する', () => {
    expect(isNlMainNearBottom({ scrollTop: 1200, scrollHeight: 2000, clientHeight: 800 })).toBe(true);
    expect(isNlMainNearBottom({ scrollTop: 1176, scrollHeight: 2000, clientHeight: 800 })).toBe(true);
    expect(isNlMainNearBottom({ scrollTop: 1175, scrollHeight: 2000, clientHeight: 800 })).toBe(false);
    expect(isNlMainNearBottom({ scrollTop: 0, scrollHeight: 800, clientHeight: 800 })).toBe(false);
  });

  it('初回 refresh でユーザー未操作かつ scrollTop=0 のときだけ top に合わせる', () => {
    expect(
      decideNlMainScrollAfterRefresh({
        inlineMode: true,
        wasInitialRefresh: true,
        userMoved: false,
        pinnedToBottom: false,
        scrollTop: 0,
        scrollHeight: 2000,
        clientHeight: 800,
        prevScrollHeight: 0
      })
    ).toEqual({ action: 'top', scrollTop: 0 });
  });

  it('初回 refresh でもユーザーがすでに下へ移動していれば 0 へ戻さない', () => {
    expect(
      decideNlMainScrollAfterRefresh({
        inlineMode: true,
        wasInitialRefresh: true,
        userMoved: true,
        pinnedToBottom: false,
        scrollTop: 600,
        scrollHeight: 2000,
        clientHeight: 800,
        prevScrollHeight: 2000
      })
    ).toEqual({ action: 'none' });
  });

  it('最下部閲覧中に上位コンテンツが伸びたら最下部を維持する', () => {
    expect(
      decideNlMainScrollAfterRefresh({
        inlineMode: true,
        wasInitialRefresh: false,
        userMoved: true,
        pinnedToBottom: true,
        scrollTop: 1200,
        scrollHeight: 2328,
        clientHeight: 800,
        prevScrollHeight: 2000
      })
    ).toEqual({ action: 'bottom', scrollTop: 1528 });
  });

  it('非同期更新の待ち中に最下部から途中へ移動したら(pinnedToBottom=false)最下部へ戻さない', () => {
    expect(
      decideNlMainScrollAfterRefresh({
        inlineMode: true,
        wasInitialRefresh: false,
        userMoved: true,
        pinnedToBottom: false,
        scrollTop: 500,
        scrollHeight: 2328,
        clientHeight: 800,
        prevScrollHeight: 2000
      })
    ).toEqual({ action: 'none' });
  });

  it('底に着いたら貼り、利用者が離したら外し、描画で伸びただけなら貼ったままにする', () => {
    expect(nextPinnedToBottom({ wasPinned: false, nearBottom: true, userGesture: false })).toBe(true);
    expect(nextPinnedToBottom({ wasPinned: true, nearBottom: false, userGesture: true })).toBe(false);
    expect(nextPinnedToBottom({ wasPinned: true, nearBottom: false, userGesture: false, layoutShift: true })).toBe(true);
    expect(nextPinnedToBottom({ wasPinned: true, nearBottom: false, userGesture: false, layoutShift: false })).toBe(false);
    expect(nextPinnedToBottom({ wasPinned: false, nearBottom: false, userGesture: false })).toBe(false);
  });

  it('standalone(inlineMode=false)でも途中スクロール時は自動スクロールしない', () => {
    expect(
      decideNlMainScrollAfterRefresh({
        inlineMode: false,
        wasInitialRefresh: false,
        userMoved: true,
        pinnedToBottom: false,
        scrollTop: 400,
        scrollHeight: 2000,
        clientHeight: 800,
        prevScrollHeight: 1800
      })
    ).toEqual({ action: 'none' });
  });
});

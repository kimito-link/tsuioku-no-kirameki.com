import { describe, expect, it, vi } from 'vitest';
import { createYtVideoAutoFeedController } from './ytVideoAutoFeed.js';

const VID1 = 'dQw4w9WgXcQ';
const VID2 = 'jNQXAC9IVRw';

describe('createYtVideoAutoFeedController (動画ページで待っていれば自動で増える)', () => {
  it('POP が見えていて続きがある YouTube 動画なら、1回だけ all を自動送信する', () => {
    const sendSignal = vi.fn();
    const ctrl = createYtVideoAutoFeedController({ sendSignal, isVisible: () => true });

    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true })).toBe(true);
    expect(sendSignal).toHaveBeenCalledTimes(1);
    expect(sendSignal).toHaveBeenCalledWith(VID1, 'all');

    // 同じ動画で再描画されても重複送信しない
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true })).toBe(false);
    expect(sendSignal).toHaveBeenCalledTimes(1);

    // 別の動画へ移ったら新しい動画に対して1回だけ送信する
    expect(ctrl.maybeAutoStart({ videoId: VID2, hasActionAll: true })).toBe(true);
    expect(sendSignal).toHaveBeenCalledTimes(2);
    expect(sendSignal).toHaveBeenLastCalledWith(VID2, 'all');

    // 前の動画へ戻ると、ページは読みかけを捨てているので、もう一度送る
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true })).toBe(true);
    expect(sendSignal).toHaveBeenLastCalledWith(VID1, 'all');
  });

  it('同じ動画のページを読み込み直したら、もう一度送る。止めた動画と、ほかの動画の再読み込みでは送らない', () => {
    const sendSignal = vi.fn();
    const ctrl = createYtVideoAutoFeedController({ sendSignal, isVisible: () => true });
    ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true });

    ctrl.onPageReload(VID2);
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true })).toBe(false);
    ctrl.onPageReload(VID1);
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true, loading: true })).toBe(false);
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true })).toBe(true);
    expect(sendSignal).toHaveBeenCalledTimes(2);

    ctrl.onUserSignal(VID1, 'stop');
    ctrl.onPageReload(VID1);
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true })).toBe(false);
  });

  it('ユーザーが「止める」を押した動画は自動で再開しない', () => {
    const sendSignal = vi.fn();
    const ctrl = createYtVideoAutoFeedController({ sendSignal, isVisible: () => true });

    ctrl.onUserSignal(VID1, 'stop');
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true })).toBe(false);
    expect(sendSignal).not.toHaveBeenCalled();
  });

  it('非表示タブ・読み込み中・完了・上限・エラー時は自動送信しない', () => {
    const sendSignal = vi.fn();
    let visible = false;
    const ctrl = createYtVideoAutoFeedController({ sendSignal, isVisible: () => visible });

    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true })).toBe(false);
    visible = true;
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true, loading: true })).toBe(false);
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true, done: true })).toBe(false);
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true, full: true })).toBe(false);
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: true, error: true })).toBe(false);
    expect(ctrl.maybeAutoStart({ videoId: VID1, hasActionAll: false })).toBe(false);
    expect(ctrl.maybeAutoStart({ videoId: 'invalid', hasActionAll: true })).toBe(false);
    expect(sendSignal).not.toHaveBeenCalled();
  });
});

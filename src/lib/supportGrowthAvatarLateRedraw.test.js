/** @vitest-environment happy-dom */
// 2026-12-11: 時間切れのあいだに欄が描き直されて img が新しくなると、あとから本人の顔が届いても
//   新しい img はゆっくり顔のまま残っていた(届いた顔は古い img にだけ貼られていた)。
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createSupportAvatarLoadGuard } from './supportGrowthAvatarLoad.js';

const FALLBACK = 'images/yukkuri-charactore-english/link/link-yukkuri-half-eyes-mouth-closed.png';

afterEach(() => {
  vi.useRealTimers();
});

describe('時間切れのあとに描き直された img にも、届いた本人の顔を貼る', () => {
  it('同じ欄で img が作り直されても、後から届いた顔に差し替わる', () => {
    vi.useFakeTimers();
    const YT = 'https://yt3.ggpht.com/redraw-same-guard=s88-c-k-c0x00ffffff-no-rj';
    const g = createSupportAvatarLoadGuard({ fallbackSrc: FALLBACK, timeoutMs: 3000 });
    const first = document.createElement('img');
    first.src = g.pickDisplaySrc(YT);
    const probe = g.noteRemoteAttempt(first, YT);
    vi.advanceTimersByTime(3001);

    // 欄の描き直しで img が新しくなる
    const redrawn = document.createElement('img');
    redrawn.src = g.pickDisplaySrc(YT);
    g.noteRemoteAttempt(redrawn, YT);
    expect(redrawn.getAttribute('src')).toBe(FALLBACK);

    probe.dispatchEvent(new Event('load'));
    expect(redrawn.getAttribute('src')).toBe(YT);
    expect(g.pickDisplaySrc(YT)).toBe(YT);
  });

  it('覚えを共有する別の欄の img にも、後から届いた顔を貼る', () => {
    vi.useFakeTimers();
    const YT = 'https://yt3.ggpht.com/redraw-shared-guard=s88-c-k-c0x00ffffff-no-rj';
    const panel = createSupportAvatarLoadGuard({ fallbackSrc: FALLBACK, timeoutMs: 3000, sharedMemory: true });
    const venue = createSupportAvatarLoadGuard({ fallbackSrc: FALLBACK, timeoutMs: 3000, sharedMemory: true });
    const a = document.createElement('img');
    const probe = panel.noteRemoteAttempt(a, YT);
    vi.advanceTimersByTime(3001);

    const b = document.createElement('img');
    b.src = venue.pickDisplaySrc(YT);
    const onRemoteSuccess = vi.fn();
    void onRemoteSuccess;
    venue.noteRemoteAttempt(b, YT);
    expect(b.getAttribute('src')).toBe(FALLBACK);

    probe.dispatchEvent(new Event('load'));
    expect(b.getAttribute('src')).toBe(YT);
  });

  it('待っている間に別の人の顔に替わった img には貼らない', () => {
    vi.useFakeTimers();
    const A = 'https://yt3.ggpht.com/redraw-other-a=s88-c-k-c0x00ffffff-no-rj';
    const B = 'https://yt3.ggpht.com/redraw-other-b=s88-c-k-c0x00ffffff-no-rj';
    const g = createSupportAvatarLoadGuard({ fallbackSrc: FALLBACK, timeoutMs: 3000 });
    const first = document.createElement('img');
    const probeA = g.noteRemoteAttempt(first, A);
    vi.advanceTimersByTime(3001);
    const redrawn = document.createElement('img');
    g.noteRemoteAttempt(redrawn, A);
    g.noteRemoteAttempt(redrawn, B);
    probeA.dispatchEvent(new Event('load'));
    expect(redrawn.getAttribute('src')).not.toBe(A);
  });

  it('時間切れのあと error で確定したら、待っていた img はゆっくり顔のまま', () => {
    vi.useFakeTimers();
    const YT = 'https://yt3.ggpht.com/redraw-error=s88-c-k-c0x00ffffff-no-rj';
    const g = createSupportAvatarLoadGuard({ fallbackSrc: FALLBACK, timeoutMs: 3000 });
    const first = document.createElement('img');
    const probe = g.noteRemoteAttempt(first, YT);
    vi.advanceTimersByTime(3001);
    const redrawn = document.createElement('img');
    redrawn.src = g.pickDisplaySrc(YT);
    g.noteRemoteAttempt(redrawn, YT);
    probe.dispatchEvent(new Event('error'));
    expect(redrawn.getAttribute('src')).toBe(FALLBACK);
    expect(g.pickDisplaySrc(YT)).toBe(FALLBACK);
  });
});

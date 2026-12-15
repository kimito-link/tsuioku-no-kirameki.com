import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  computeInlinePanelLayout,
  computeInlinePanelSizeAndOffset,
  dockHostBottomCss,
  effectiveInlinePanelPlacement,
  inlinePanelToolbarOffscreen,
  INLINE_PANEL_TOOLBAR_VISIBLE_PX,
  INLINE_PANEL_VENUE_CLEAR_PX,
  INLINE_VIEWPORT_BESIDE_MIN_WIDTH,
  isValidBroadcastPlayerRect,
  selectBestPlayerRectIndex,
  shouldRescueAnchoredToolbar
} from './inlinePanelLayout.js';

const VP = { innerWidth: 1280, innerHeight: 720 };

describe('isValidBroadcastPlayerRect', () => {
  it('16:9 の十分な大きさなら true', () => {
    expect(
      isValidBroadcastPlayerRect(
        { width: 960, height: 540, top: 100, left: 40 },
        VP
      )
    ).toBe(true);
  });

  it('小さすぎると false', () => {
    expect(
      isValidBroadcastPlayerRect(
        { width: 200, height: 150, top: 100, left: 40 },
        VP
      )
    ).toBe(false);
  });

  it('260×140 以上なら狭いプレイヤーでも true（インライン埋め込み閾値と一致）', () => {
    expect(
      isValidBroadcastPlayerRect(
        { width: 270, height: 152, top: 100, left: 40 },
        VP
      )
    ).toBe(true);
  });

  it('極端なアスペクトは false', () => {
    expect(
      isValidBroadcastPlayerRect(
        { width: 800, height: 100, top: 100, left: 40 },
        VP
      )
    ).toBe(false);
  });

  it('画面下端外は false', () => {
    expect(
      isValidBroadcastPlayerRect(
        { width: 640, height: 360, top: 700, left: 40 },
        VP
      )
    ).toBe(false);
  });
});

describe('selectBestPlayerRectIndex', () => {
  it('有効な矩形のうち面積最大のインデックスを返す', () => {
    const rects = [
      { width: 320, height: 180, top: 10, left: 10 },
      { width: 960, height: 540, top: 10, left: 10 },
      { width: 100, height: 100, top: 10, left: 10 }
    ];
    expect(selectBestPlayerRectIndex(rects, VP)).toBe(1);
  });

  it('有効なものがなければ -1', () => {
    expect(
      selectBestPlayerRectIndex(
        [{ width: 50, height: 50, top: 0, left: 0 }],
        VP
      )
    ).toBe(-1);
  });
});

describe('computeInlinePanelSizeAndOffset', () => {
  it('親と同幅の video は margin 0・幅は video に合わせる', () => {
    const video = { width: 800, height: 450, top: 0, left: 100 };
    const parent = { width: 800, height: 500, top: 0, left: 100 };
    expect(
      computeInlinePanelSizeAndOffset(video, parent, VP)
    ).toEqual({ panelWidthPx: 800, marginLeftPx: 0 });
  });

  it('親より左に寄った video は marginLeft がずれ分になる', () => {
    const video = { width: 640, height: 360, top: 0, left: 180 };
    const parent = { width: 960, height: 400, top: 0, left: 100 };
    expect(
      computeInlinePanelSizeAndOffset(video, parent, VP)
    ).toEqual({ panelWidthPx: 640, marginLeftPx: 80 });
  });

  it('右端ギリギリでも最小幅は維持（残り幅が狭くても minWidth は下回らない）', () => {
    const video = { width: 900, height: 500, top: 0, left: 1200 };
    const narrow = { innerWidth: 1280, innerHeight: 720 };
    const r = computeInlinePanelSizeAndOffset(
      video,
      { width: 1200, height: 600, top: 0, left: 80 },
      narrow
    );
    expect(r.marginLeftPx).toBe(1120);
    expect(r.panelWidthPx).toBe(320);
  });

  it('parent が null でも幅は計算できる（margin 0）', () => {
    const r = computeInlinePanelSizeAndOffset(
      { width: 640, height: 360, top: 0, left: 20 },
      null,
      VP
    );
    expect(r.marginLeftPx).toBe(0);
    expect(r.panelWidthPx).toBe(640);
  });
});

describe('computeInlinePanelLayout', () => {
  const video = { width: 400, height: 225, top: 80, left: 120 };
  const parent = { width: 1200, height: 2000, top: 0, left: 16 };

  it('video モードは computeInlinePanelSizeAndOffset と一致', () => {
    const a = computeInlinePanelLayout('video', {
      videoRect: video,
      rowRect: { width: 900, height: 400, top: 80, left: 40 },
      parentRect: parent,
      viewport: VP
    });
    const b = computeInlinePanelSizeAndOffset(video, parent, VP);
    expect(a).toEqual(b);
  });

  it('player_row で row が広いときは row 幅・row 左基準で margin', () => {
    const rowRect = { width: 900, height: 500, top: 80, left: 40 };
    const r = computeInlinePanelLayout('player_row', {
      videoRect: video,
      rowRect,
      parentRect: parent,
      viewport: VP
    });
    expect(r.panelWidthPx).toBe(900);
    expect(r.marginLeftPx).toBe(24);
  });

  it('player_row で rowRect が null のときは video 基準にフォールバック', () => {
    const a = computeInlinePanelLayout('player_row', {
      videoRect: video,
      rowRect: null,
      parentRect: parent,
      viewport: VP
    });
    const b = computeInlinePanelSizeAndOffset(video, parent, VP);
    expect(a).toEqual(b);
  });
});

describe('effectiveInlinePanelPlacement', () => {
  it('beside は広いビューポートのまま', () => {
    expect(
      effectiveInlinePanelPlacement(
        'beside',
        INLINE_VIEWPORT_BESIDE_MIN_WIDTH + 40
      )
    ).toBe('beside');
  });

  it('beside は狭いビューポートで below に落とす', () => {
    expect(
      effectiveInlinePanelPlacement('beside', INLINE_VIEWPORT_BESIDE_MIN_WIDTH - 1)
    ).toBe('below');
  });

  it('閾値ちょうどでは beside を維持', () => {
    expect(
      effectiveInlinePanelPlacement('beside', INLINE_VIEWPORT_BESIDE_MIN_WIDTH)
    ).toBe('beside');
  });

  it('floating は幅に関係なくそのまま', () => {
    expect(effectiveInlinePanelPlacement('floating', 400)).toBe('floating');
  });

  it('below はタブ幅に関係なく常に below（自動で横付きに切り替えない）', () => {
    expect(effectiveInlinePanelPlacement('below', 400)).toBe('below');
    expect(effectiveInlinePanelPlacement('below', 1280)).toBe('below');
    expect(effectiveInlinePanelPlacement('below', 1600)).toBe('below');
    expect(effectiveInlinePanelPlacement('below', 2400)).toBe('below');
  });

  it('dock_bottom は幅に関係なくそのまま', () => {
    expect(effectiveInlinePanelPlacement('dock_bottom', 400)).toBe(
      'dock_bottom'
    );
  });

  it('空の保存値は dock_bottom 扱い', () => {
    expect(effectiveInlinePanelPlacement('', 400)).toBe('dock_bottom');
  });

  it.each([
    ['beside', INLINE_VIEWPORT_BESIDE_MIN_WIDTH - 1, 'below'],
    ['beside', INLINE_VIEWPORT_BESIDE_MIN_WIDTH, 'beside'],
    ['beside', INLINE_VIEWPORT_BESIDE_MIN_WIDTH + 1, 'beside'],
    ['beside', 1920, 'beside'],
    ['beside', 3440, 'beside'],
    ['below', 800, 'below'],
    ['below', INLINE_VIEWPORT_BESIDE_MIN_WIDTH - 1, 'below'],
    ['below', INLINE_VIEWPORT_BESIDE_MIN_WIDTH, 'below'],
    ['below', 2560, 'below'],
    ['dock_bottom', 400, 'dock_bottom'],
    ['dock_bottom', 2560, 'dock_bottom'],
    ['floating', 400, 'floating'],
    ['floating', 2560, 'floating']
  ])(
    '代表ビューポート: effectiveInlinePanelPlacement(%s, %i) → %s',
    (stored, vw, expected) => {
      expect(effectiveInlinePanelPlacement(stored, vw)).toBe(expected);
    }
  );
});

describe('inlinePanelToolbarOffscreen', () => {
  it('視聴ページで測った位置(上端 1036・高さ 900)はボタン列が画面の外', () => {
    expect(inlinePanelToolbarOffscreen({ panelTop: 1036, viewportHeight: 900 })).toBe(true);
  });

  it('上端が画面内に収まっていれば下付きのまま(公式配信で見えていた 729)', () => {
    expect(inlinePanelToolbarOffscreen({ panelTop: 729, viewportHeight: 900 })).toBe(false);
  });

  it('ボタン列の高さぶんだけ画面に入っていれば押せる', () => {
    const vh = 900;
    expect(
      inlinePanelToolbarOffscreen({
        panelTop: vh - INLINE_PANEL_TOOLBAR_VISIBLE_PX,
        viewportHeight: vh
      })
    ).toBe(false);
    expect(
      inlinePanelToolbarOffscreen({
        panelTop: vh - INLINE_PANEL_TOOLBAR_VISIBLE_PX + 1,
        viewportHeight: vh
      })
    ).toBe(true);
  });

  it('矩形が取れない・高さが 0 のときは今の配置を崩さない', () => {
    expect(inlinePanelToolbarOffscreen({ panelTop: NaN, viewportHeight: 900 })).toBe(false);
    expect(inlinePanelToolbarOffscreen({ panelTop: 2000, viewportHeight: 0 })).toBe(false);
    expect(inlinePanelToolbarOffscreen({})).toBe(false);
  });

  it('埋め込みの描画がこの判定で画面下固定に戻す', () => {
    const src = readFileSync(new URL('../extension/content-entry.js', import.meta.url), 'utf8');
    const dock = readFileSync(new URL('./inlinePanelToolbarDock.js', import.meta.url), 'utf8');
    expect(src).toContain('shouldRescueAnchoredToolbar(');
    expect(src).toContain('renderInlinePanelDockBottomHost(INLINE_PANEL_VENUE_CLEAR_PX)');
    expect(src).toContain('dockHostBottomCss(');
    expect(dock).toContain('inlinePanelToolbarOffscreen(');
  });
});

describe('shouldRescueAnchoredToolbar', () => {
  const el = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom }) });

  it('横付きは挿入点の上端で判定する', () => {
    expect(shouldRescueAnchoredToolbar({
      beside: true,
      insertAfter: el(1036, 1200),
      viewportHeight: 900
    })).toBe(true);
  });

  it('下付きでボタン列が画面内なら移さない', () => {
    expect(shouldRescueAnchoredToolbar({
      beside: false,
      insertAfter: el(400, 729),
      viewportHeight: 900
    })).toBe(false);
  });

  it('挿入点が無いときは文書の高さで判定する', () => {
    expect(shouldRescueAnchoredToolbar({
      bodyFallback: true,
      scrollHeight: 2000,
      viewportHeight: 900
    })).toBe(true);
  });

  it('会場を開いているあいだと矩形が画面外でも移さない', () => {
    expect(shouldRescueAnchoredToolbar({
      beside: true,
      insertAfter: el(1036, 1200),
      venueOpen: true,
      viewportHeight: 900
    })).toBe(false);
  });

  it('矩形の取得に失敗したら今の配置を崩さない', () => {
    expect(shouldRescueAnchoredToolbar({
      insertAfter: { getBoundingClientRect: () => { throw new Error('rect'); } },
      viewportHeight: 900
    })).toBe(false);
  });

  it('画面下固定は会場ボタンの分だけ上げ、指定が無ければセーフエリアだけ', () => {
    expect(INLINE_PANEL_VENUE_CLEAR_PX).toBe(76);
    expect(dockHostBottomCss(76)).toBe('calc(76px + env(safe-area-inset-bottom, 0px))');
    expect(dockHostBottomCss(0)).toBe('env(safe-area-inset-bottom, 0px)');
    expect(dockHostBottomCss(undefined)).toBe('env(safe-area-inset-bottom, 0px)');
  });
});

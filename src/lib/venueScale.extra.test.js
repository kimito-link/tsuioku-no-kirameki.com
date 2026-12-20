/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  VENUE_SCALE_CSS,
  VENUE_SCALE_STEPS,
  createVenueScaleControl,
  stepVenueScaleIndex,
  venueScaleIndex
} from './venueScale.js';

function makeControl(onChange) {
  const seating = document.createElement('div');
  seating.className = 'nlsb-seating';
  document.body.append(seating);
  const control = createVenueScaleControl(seating, { doc: document, onChange });
  seating.append(control.button);
  return { seating, control, button: control.button };
}

function zoomOf(seating) {
  return seating.style.getPropertyValue('--nlsb-venue-user-zoom');
}

function wheel(seating, { deltaY = 0, ctrlKey = false } = {}) {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY });
  // happy-dom の WheelEvent は初期化子の ctrlKey を落とすことがあるため、明示的に付ける。
  Object.defineProperties(event, {
    deltaY: { value: deltaY },
    ctrlKey: { value: ctrlKey }
  });
  seating.dispatchEvent(event);
  return event;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('venueScaleIndex', () => {
  it('既知の id は段階の位置を返す', () => {
    expect(venueScaleIndex('s')).toBe(0);
    expect(venueScaleIndex('m')).toBe(1);
    expect(venueScaleIndex('l')).toBe(2);
    expect(venueScaleIndex('xl')).toBe(3);
  });

  it('知らない id・null・undefined・空文字・大文字は既定の普通（1）になる', () => {
    for (const id of ['nope', null, undefined, '', 'S', 'M', 'L', 'XL', ' s', 's ']) {
      expect(venueScaleIndex(id)).toBe(1);
    }
  });

  it('文字列でない値も既定の普通（1）になる', () => {
    for (const id of [0, 1, 2, 3, true, false, {}, [], ['s']]) {
      expect(venueScaleIndex(id)).toBe(1);
    }
  });
});

describe('stepVenueScaleIndex', () => {
  it('正の方向で大きく、負の方向で小さくなる', () => {
    expect(stepVenueScaleIndex(1, 1)).toBe(2);
    expect(stepVenueScaleIndex(1, -1)).toBe(0);
    expect(stepVenueScaleIndex(2, 1)).toBe(3);
    expect(stepVenueScaleIndex(2, -1)).toBe(1);
  });

  it('両端では止まる', () => {
    expect(stepVenueScaleIndex(3, 1)).toBe(3);
    expect(stepVenueScaleIndex(0, -1)).toBe(0);
  });

  it('direction が 0 なら動かない', () => {
    expect(stepVenueScaleIndex(0, 0)).toBe(0);
    expect(stepVenueScaleIndex(1, 0)).toBe(1);
    expect(stepVenueScaleIndex(3, 0)).toBe(3);
  });

  it('direction の大きさによらず1段だけ動く', () => {
    expect(stepVenueScaleIndex(1, 100)).toBe(2);
    expect(stepVenueScaleIndex(1, -100)).toBe(0);
    expect(stepVenueScaleIndex(1, 0.5)).toBe(2);
    expect(stepVenueScaleIndex(1, -0.5)).toBe(0);
  });

  it('direction が NaN なら動かない', () => {
    expect(stepVenueScaleIndex(1, Number.NaN)).toBe(1);
    expect(stepVenueScaleIndex(3, Number.NaN)).toBe(3);
  });

  it('index が NaN なら既定の普通（1）から動く', () => {
    expect(stepVenueScaleIndex(Number.NaN, 1)).toBe(2);
    expect(stepVenueScaleIndex(Number.NaN, -1)).toBe(0);
    expect(stepVenueScaleIndex(Number.NaN, 0)).toBe(1);
  });

  it('index が無限大でも既定の普通（1）から動く', () => {
    expect(stepVenueScaleIndex(Number.POSITIVE_INFINITY, 1)).toBe(2);
    expect(stepVenueScaleIndex(Number.NEGATIVE_INFINITY, -1)).toBe(0);
    expect(stepVenueScaleIndex(Number.POSITIVE_INFINITY, 0)).toBe(1);
  });

  it('範囲外の index は 0〜3 に収まる', () => {
    expect(stepVenueScaleIndex(10, 1)).toBe(3);
    expect(stepVenueScaleIndex(10, -1)).toBe(3);
    expect(stepVenueScaleIndex(10, 0)).toBe(3);
    expect(stepVenueScaleIndex(-5, 1)).toBe(0);
    expect(stepVenueScaleIndex(-5, -1)).toBe(0);
    expect(stepVenueScaleIndex(-5, 0)).toBe(0);
  });

  it('小数の index は丸められず、そのまま1段分だけずれる', () => {
    expect(stepVenueScaleIndex(1.5, 1)).toBe(2.5);
    expect(stepVenueScaleIndex(1.5, -1)).toBe(0.5);
    expect(stepVenueScaleIndex(1.5, 0)).toBe(1.5);
    expect(stepVenueScaleIndex(0.2, -1)).toBe(0);
    expect(stepVenueScaleIndex(2.9, 1)).toBe(3);
  });
});

describe('段階と CSS', () => {
  it('段階は小・普通・大・特大の4つで、配列は凍結されている', () => {
    expect(VENUE_SCALE_STEPS).toEqual([
      { id: 's', label: '小', zoom: 0.85 },
      { id: 'm', label: '普通', zoom: 1 },
      { id: 'l', label: '大', zoom: 1.2 },
      { id: 'xl', label: '特大', zoom: 1.4 }
    ]);
    expect(Object.isFrozen(VENUE_SCALE_STEPS)).toBe(true);
  });

  it('CSS は seating に zoom 変数を当て、幅で打ち消す', () => {
    expect(VENUE_SCALE_CSS).toContain('.nlsb-seating');
    expect(VENUE_SCALE_CSS).toContain('zoom: var(--nlsb-venue-user-zoom, 1)');
    expect(VENUE_SCALE_CSS).toContain(
      'width: calc(100% / max(1, var(--nlsb-venue-user-zoom, 1)))'
    );
  });
});

describe('createVenueScaleControl', () => {
  it('最初のボタンは「大きさ 普通」で、倍率は 1 になる', () => {
    const { seating, button } = makeControl();
    expect(button.textContent).toBe('大きさ 普通');
    expect(button.title).toBe('会場の文字と顔と高さを変える');
    expect(button.type).toBe('button');
    expect(button.className).toBe('nlsb-comeview-btn nlsb-venue-scale');
    expect(zoomOf(seating)).toBe('1');
  });

  it('押すたびに 普通→大→特大→小→普通 と回り、onChange に段の id が渡る', () => {
    const onChange = vi.fn();
    const { seating, button } = makeControl(onChange);

    button.click();
    expect(button.textContent).toBe('大きさ 大');
    expect(zoomOf(seating)).toBe('1.2');

    button.click();
    expect(button.textContent).toBe('大きさ 特大');
    expect(zoomOf(seating)).toBe('1.4');

    button.click();
    expect(button.textContent).toBe('大きさ 小');
    expect(zoomOf(seating)).toBe('0.85');

    button.click();
    expect(button.textContent).toBe('大きさ 普通');
    expect(zoomOf(seating)).toBe('1');

    expect(onChange.mock.calls).toEqual([['l'], ['xl'], ['s'], ['m']]);
    expect(button.title).toBe('会場の文字と顔と高さを変える');
  });

  it('クリックは既定動作と伝播を止める', () => {
    const { seating, button } = makeControl();
    const onSeatingClick = vi.fn();
    seating.addEventListener('click', onSeatingClick);

    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    button.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(onSeatingClick).not.toHaveBeenCalled();
    expect(button.textContent).toBe('大きさ 大');
  });

  it('onChange が無くても、関数でなくても押せる', () => {
    const first = makeControl();
    expect(() => first.button.click()).not.toThrow();
    expect(first.button.textContent).toBe('大きさ 大');

    const second = makeControl('not-a-function');
    expect(() => second.button.click()).not.toThrow();
    expect(second.button.textContent).toBe('大きさ 大');
  });

  it('別々に作ったボタンは互いに影響しない', () => {
    const first = makeControl();
    const second = makeControl();

    first.button.click();

    expect(first.button.textContent).toBe('大きさ 大');
    expect(zoomOf(first.seating)).toBe('1.2');
    expect(second.button.textContent).toBe('大きさ 普通');
    expect(zoomOf(second.seating)).toBe('1');
  });
});

describe('setId', () => {
  it('押す前なら保存値を反映し、onChange は呼ばない', () => {
    const onChange = vi.fn();
    const { seating, control, button } = makeControl(onChange);

    control.setId('xl');
    expect(button.textContent).toBe('大きさ 特大');
    expect(zoomOf(seating)).toBe('1.4');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('押す前なら何度でも保存値で上書きできる', () => {
    const { seating, control, button } = makeControl();

    control.setId('s');
    expect(button.textContent).toBe('大きさ 小');
    expect(zoomOf(seating)).toBe('0.85');

    control.setId('l');
    expect(button.textContent).toBe('大きさ 大');
    expect(zoomOf(seating)).toBe('1.2');
  });

  it('押す前の setId に知らない id が来たら普通に戻る', () => {
    const { seating, control, button } = makeControl();

    control.setId('xl');
    control.setId('nope');
    expect(button.textContent).toBe('大きさ 普通');
    expect(zoomOf(seating)).toBe('1');

    control.setId(null);
    expect(button.textContent).toBe('大きさ 普通');
    expect(zoomOf(seating)).toBe('1');
  });

  it('setId で特大にしたあと押すと小へ回る', () => {
    const onChange = vi.fn();
    const { seating, control, button } = makeControl(onChange);

    control.setId('xl');
    button.click();

    expect(button.textContent).toBe('大きさ 小');
    expect(zoomOf(seating)).toBe('0.85');
    expect(onChange.mock.calls).toEqual([['s']]);
  });

  it('ボタンを押した後（touched）は setId で上書きしない', () => {
    const onChange = vi.fn();
    const { seating, control, button } = makeControl(onChange);

    button.click();
    expect(button.textContent).toBe('大きさ 大');

    control.setId('s');
    expect(button.textContent).toBe('大きさ 大');
    expect(zoomOf(seating)).toBe('1.2');
    expect(onChange.mock.calls).toEqual([['l']]);
  });
});

describe('ホイール', () => {
  it('Ctrl なしのホイールでは変わらず、既定動作も止めない', () => {
    const onChange = vi.fn();
    const { seating, button } = makeControl(onChange);

    const up = wheel(seating, { deltaY: -100 });
    const down = wheel(seating, { deltaY: 100 });

    expect(up.defaultPrevented).toBe(false);
    expect(down.defaultPrevented).toBe(false);
    expect(button.textContent).toBe('大きさ 普通');
    expect(zoomOf(seating)).toBe('1');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Ctrl+上ホイールで大きく、Ctrl+下ホイールで小さくなる', () => {
    const onChange = vi.fn();
    const { seating, button } = makeControl(onChange);
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    const up = wheel(seating, { deltaY: -100, ctrlKey: true });
    expect(up.defaultPrevented).toBe(true);
    expect(button.textContent).toBe('大きさ 大');
    expect(zoomOf(seating)).toBe('1.2');

    now += 1000;
    const down = wheel(seating, { deltaY: 100, ctrlKey: true });
    expect(down.defaultPrevented).toBe(true);
    expect(button.textContent).toBe('大きさ 普通');
    expect(zoomOf(seating)).toBe('1');
    expect(onChange.mock.calls).toEqual([['l'], ['m']]);
  });

  it('Ctrl+ホイールの deltaY が 0 なら下向きとして小さくなる', () => {
    const { seating, button } = makeControl();

    wheel(seating, { deltaY: 0, ctrlKey: true });

    expect(button.textContent).toBe('大きさ 小');
    expect(zoomOf(seating)).toBe('0.85');
  });

  it('Ctrl+ホイールは端で止まり、回り込まない', () => {
    const onChange = vi.fn();
    const { seating, control, button } = makeControl(onChange);
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    control.setId('xl');
    wheel(seating, { deltaY: -100, ctrlKey: true });
    expect(button.textContent).toBe('大きさ 特大');
    expect(zoomOf(seating)).toBe('1.4');

    control.setId('s');
    now += 1000;
    wheel(seating, { deltaY: 100, ctrlKey: true });
    expect(button.textContent).toBe('大きさ 小');
    expect(zoomOf(seating)).toBe('0.85');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Ctrl+ホイールで変えた後（touched）は setId で上書きしない', () => {
    const { seating, control, button } = makeControl();

    wheel(seating, { deltaY: -100, ctrlKey: true });
    expect(button.textContent).toBe('大きさ 大');

    control.setId('s');
    expect(button.textContent).toBe('大きさ 大');
    expect(zoomOf(seating)).toBe('1.2');
  });

  it('連続する Ctrl+ホイールは 180ms の間だけ無視され、ちょうど 180ms 後は効く', () => {
    const onChange = vi.fn();
    const { seating, button } = makeControl(onChange);
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    wheel(seating, { deltaY: -100, ctrlKey: true });
    expect(button.textContent).toBe('大きさ 大');

    now = 1179;
    wheel(seating, { deltaY: -100, ctrlKey: true });
    expect(button.textContent).toBe('大きさ 大');
    expect(zoomOf(seating)).toBe('1.2');

    now = 1180;
    wheel(seating, { deltaY: -100, ctrlKey: true });
    expect(button.textContent).toBe('大きさ 特大');
    expect(zoomOf(seating)).toBe('1.4');
    expect(onChange.mock.calls).toEqual([['l'], ['xl']]);
  });
});

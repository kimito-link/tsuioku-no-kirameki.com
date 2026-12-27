/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VENUE_MENU_CSS, createVenueControls, venueControlsFit, venueVoiceNoteLabel } from './venueMenu.js';
import { VOICE_ENGINE_MISSING_LIGHT_TEXT, VOICE_LIGHT_SILENT_TEXT, VOICE_LIGHT_BLOCKED_TEXT } from './voiceLagNotice.js';
import { voiceEngineDeviceNote } from './voiceLoadingState.js';

const mk = (/** @type {string} */ tag, /** @type {string} */ cls, text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });
const btn = (/** @type {string} */ text, cls = '') => mk('button', `nlsb-comeview-btn ${cls}`, text);

/** ブラウザが配置を計算し終えたあとの「大きさが変わった」の知らせ */
let notifySizes = () => {};

function build(width, menuButtons = /** @type {HTMLElement[]} */ ([])) {
  let reads = 0;
  const seating = mk('div', 'nlsb-seating');
  let w = width;
  Object.defineProperty(seating, 'clientWidth', { get: () => { reads += 1; return w; } });
  const size = btn('大きさ 普通', 'nlsb-venue-scale');
  const max = btn('最大化');
  const win = btn('別ウィンドウ');
  const lag = mk('span', 'nlsb-voice-lag');
  lag.append(mk('span', 'nlsb-voice-lag__text'));
  lag.hidden = true;
  const statStrip = mk('div', 'nlsb-stat-strip');
  for (const [label, val, top] of [['記録', '160', 0], ['フォロワー', '72,140人', 24]]) {
    const cell = mk('span', 'nlsb-stat');
    cell.append(mk('span', 'nlsb-stat__label', String(label)), mk('span', 'nlsb-stat__val', String(val)));
    Object.defineProperties(cell, { offsetTop: { value: top }, offsetHeight: { value: 20 } });
    statStrip.append(cell);
  }
  const controls = createVenueControls(seating, {
    windowButtons: [size, btn('最小化'), max, win, btn('✕ 閉じる', 'nlsb-close-btn')],
    windowMenuButtons: [size, max, win],
    tools: [btn('🎁 ギフト'), btn('コメント一覧'), btn('参加者'), btn('診断')],
    menuButtons,
    voiceButton: btn('🔊 読み上げ: ON'),
    voiceNotes: { status: mk('span', 'nlsb-voice-status'), lag, gpuTip: mk('span', 'nlsb-voice-gpu-tip') },
    statStrip
  });
  seating.append(controls.windowHost, statStrip, controls.toolsHost);
  document.body.replaceChildren(seating);
  notifySizes();
  const texts = (/** @type {string} */ sel) => [...seating.querySelectorAll(sel)].map((b) => b.textContent);
  return {
    controls, seating, lag, statStrip,
    layoutReads: () => reads,
    resize: (/** @type {number} */ next) => { w = next; notifySizes(); },
    bar: () => texts('.nlsb-window-buttons > button'),
    tools: () => texts('.nlsb-tools > button:not([hidden])'),
    menu: () => texts('.nlsb-menu > button'),
    numbers: () => texts('.nlsb-menu-stats > *')
  };
}

beforeEach(() => {
  // happy-dom に popover の開閉は無い
  HTMLElement.prototype.hidePopover = function hidePopover() { this.dataset.open = 'no'; };
  vi.stubGlobal('ResizeObserver', class {
    constructor(/** @type {() => void} */ cb) { notifySizes = cb; }
    observe() {}
    disconnect() {}
  });
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('窓の幅とメニュー', () => {
  it('描き直しでは会場の幅や位置を読まない(読むと会場全体の配置を計算し直す)。メニューの数字は新しくなる', () => {
    const v = build(1400);
    const before = v.layoutReads();
    const val = /** @type {HTMLElement} */ (v.statStrip.lastElementChild?.querySelector('.nlsb-stat__val'));
    val.textContent = '72,141人';
    v.controls.paint();
    expect(v.numbers()).toEqual(['フォロワー', '72,141人']);
    expect(v.layoutReads()).toBe(before);
  });

  it('広い窓では、ボタンを全部そのまま出す', () => {
    const v = build(1400);
    expect(v.bar()).toEqual(['大きさ 普通', '最小化', '最大化', '別ウィンドウ', '✕ 閉じる']);
    expect(v.tools()).toEqual(['🔊 読み上げ: ON', '🎁 ギフト', 'コメント一覧', '参加者', '診断', 'メニュー']);
    expect(v.menu()).toEqual([]);
  });

  it('入らない数字があるときだけ、広い窓にもメニューが出る', () => {
    const v = build(1400);
    expect(v.numbers()).toEqual(['フォロワー', '72,140人']);
    v.statStrip.lastElementChild?.remove();
    notifySizes();
    expect(v.tools()).not.toContain('メニュー');
  });

  it('いつもメニューに入れるボタンは、広い窓でも中にあり、押してもメニューは開いたまま', () => {
    const v = build(1400, [btn('見守り機能: OFF', 'nlsb-watch-over-btn')]);
    v.statStrip.lastElementChild?.remove();
    notifySizes();
    expect(v.tools()).toContain('メニュー');
    expect(v.menu()).toEqual(['見守り機能: OFF']);
    v.resize(536);
    expect(v.menu().at(-1)).toBe('見守り機能: OFF');
    const menu = /** @type {HTMLElement} */ (v.seating.querySelector('.nlsb-menu'));
    /** @type {HTMLElement} */ (menu.querySelector('.nlsb-watch-over-btn')).click();
    expect(menu.dataset.open).toBeUndefined();
  });

  it('どの幅でも 読み上げ・最小化・閉じる は外に残り、ボタンは1つも消えない', () => {
    const v = build(1400);
    const all = [...v.bar(), ...v.tools()].sort();
    for (const width of [860, 536, 860, 1400, 536]) {
      v.resize(width);
      expect(v.bar()).toEqual(expect.arrayContaining(['最小化', '✕ 閉じる']));
      expect(v.bar().at(-1)).toBe('✕ 閉じる');
      expect(v.tools()).toEqual(expect.arrayContaining(['🔊 読み上げ: ON', 'メニュー']));
      expect([...v.bar(), ...v.tools(), ...v.menu()].sort()).toEqual(all);
    }
    expect(v.menu()).toEqual(['🎁 ギフト', 'コメント一覧', '参加者', '診断', '大きさ 普通', '最大化', '別ウィンドウ']);
    v.resize(1400);
    expect(v.bar()).toEqual(['大きさ 普通', '最小化', '最大化', '別ウィンドウ', '✕ 閉じる']);
  });

  it('メニューの中のボタンを押すと閉じる。続けて押す「大きさ」では閉じない', () => {
    const v = build(536);
    const menu = /** @type {HTMLElement} */ (v.seating.querySelector('.nlsb-menu'));
    /** @type {HTMLElement} */ (menu.querySelector('.nlsb-venue-scale')).click();
    expect(menu.dataset.open).toBeUndefined();
    /** @type {HTMLElement} */ (menu.querySelector('button')).click();
    expect(menu.dataset.open).toBe('no');
  });

  it('幅の決まり', () => {
    expect([650, 651, 1000, 1001].map(venueControlsFit)).toEqual(['narrow', 'mid', 'mid', 'wide']);
    expect(VENUE_MENU_CSS).toContain('.nlsb-window-buttons .nlsb-close-btn');
  });
});

describe('読み上げの印', () => {
  it('伝えることがあるときだけ、短い言葉で出す', () => {
    expect(venueVoiceNoteLabel({})).toBe('');
    expect(venueVoiceNoteLabel({ lag: VOICE_ENGINE_MISSING_LIGHT_TEXT, error: true })).toBe('PCの声 ?');
    expect(venueVoiceNoteLabel({ lag: VOICE_LIGHT_SILENT_TEXT })).toBe('声が出ません ?');
    expect(venueVoiceNoteLabel({ lag: VOICE_LIGHT_BLOCKED_TEXT })).toBe('押すと声が出ます');
    expect(venueVoiceNoteLabel({ loading: true })).toBe('声の準備中 ?');
    expect(venueVoiceNoteLabel({ error: true })).toBe('声が出ません ?');
    expect(venueVoiceNoteLabel({ lag: '読み上げが約9秒遅れています' })).toBe('声の遅れ ?');
    expect(venueVoiceNoteLabel({ gpuTip: '読み上げを速くするには' })).toBe('声を速くする ?');
  });

  it('VOICEVOX が使えているときのお知らせ(GPU に対応しています 等)では、印を出さない', () => {
    const v = build(1400);
    const chip = /** @type {HTMLElement} */ (v.seating.querySelector('.nlsb-voice-note-btn'));
    const status = /** @type {HTMLElement} */ (v.seating.querySelector('.nlsb-voice-status'));
    status.textContent = voiceEngineDeviceNote(true);
    v.controls.paint();
    expect(chip.hidden).toBe(true);
    status.classList.add('is-error');
    v.controls.paint();
    expect(chip.textContent).toBe('声が出ません ?');
  });

  it('PC の声のあいだだけ印が出て、VOICEVOX につながると消える', () => {
    const v = build(1400);
    const chip = /** @type {HTMLElement} */ (v.seating.querySelector('.nlsb-voice-note-btn'));
    expect(chip.hidden).toBe(true);
    v.lag.hidden = false;
    /** @type {HTMLElement} */ (v.lag.firstElementChild).textContent = VOICE_ENGINE_MISSING_LIGHT_TEXT;
    v.controls.paint();
    expect([chip.hidden, chip.textContent]).toEqual([false, 'PCの声 ?']);
    v.lag.hidden = true;
    v.controls.paint();
    expect(chip.hidden).toBe(true);
  });
});

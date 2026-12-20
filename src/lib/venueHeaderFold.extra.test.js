/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  countVenueHeaderFoldItems,
  createVenueHeaderFold,
  VENUE_HEADER_EXTRAS_OPEN_CLASS,
  VENUE_HEADER_FOLD_CSS,
  venueHeaderExtrasOpen,
  venueHeaderFoldLabel
} from './venueHeaderFold.js';

function makeHeader(html = '') {
  const header = document.createElement('div');
  header.className = 'nlsb-header';
  header.innerHTML = html;
  document.body.append(header);
  return header;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('venueHeaderFoldLabel', () => {
  it('open が true なら ▴、false なら ▾ で件数を出す', () => {
    expect(venueHeaderFoldLabel(8, false)).toBe('▾ ほか 8件');
    expect(venueHeaderFoldLabel(8, true)).toBe('▴ ほか 8件');
    expect(venueHeaderFoldLabel(0, false)).toBe('▾ ほか 0件');
    expect(venueHeaderFoldLabel(0, true)).toBe('▴ ほか 0件');
  });

  it('open は真偽値以外でも truthy なら ▴、falsy なら ▾', () => {
    expect(venueHeaderFoldLabel(3, 1)).toBe('▴ ほか 3件');
    expect(venueHeaderFoldLabel(3, 'open')).toBe('▴ ほか 3件');
    expect(venueHeaderFoldLabel(3, '')).toBe('▾ ほか 3件');
    expect(venueHeaderFoldLabel(3, null)).toBe('▾ ほか 3件');
    expect(venueHeaderFoldLabel(3, undefined)).toBe('▾ ほか 3件');
  });

  it('文字列の数字は数として読み、小数は切り捨てる', () => {
    expect(venueHeaderFoldLabel('8', false)).toBe('▾ ほか 8件');
    expect(venueHeaderFoldLabel(' 8 ', false)).toBe('▾ ほか 8件');
    expect(venueHeaderFoldLabel('8.9', false)).toBe('▾ ほか 8件');
    expect(venueHeaderFoldLabel(8.9, false)).toBe('▾ ほか 8件');
    expect(venueHeaderFoldLabel(8.1, true)).toBe('▴ ほか 8件');
    expect(venueHeaderFoldLabel(0.999, false)).toBe('▾ ほか 0件');
    expect(venueHeaderFoldLabel('1e2', false)).toBe('▾ ほか 100件');
  });

  it('負の件数は 0 件に丸める', () => {
    expect(venueHeaderFoldLabel(-3, false)).toBe('▾ ほか 0件');
    expect(venueHeaderFoldLabel(-0.1, false)).toBe('▾ ほか 0件');
    expect(venueHeaderFoldLabel('-3', true)).toBe('▴ ほか 0件');
    expect(venueHeaderFoldLabel(-Infinity, false)).toBe('▾ ほか 0件');
  });

  it('NaN・null・数にならない値は 0 件、Infinity はそのまま出る', () => {
    expect(venueHeaderFoldLabel(NaN, false)).toBe('▾ ほか 0件');
    expect(venueHeaderFoldLabel(null, false)).toBe('▾ ほか 0件');
    expect(venueHeaderFoldLabel(undefined, true)).toBe('▴ ほか 0件');
    expect(venueHeaderFoldLabel('', false)).toBe('▾ ほか 0件');
    expect(venueHeaderFoldLabel('テストA', false)).toBe('▾ ほか 0件');
    expect(venueHeaderFoldLabel({}, false)).toBe('▾ ほか 0件');
    expect(venueHeaderFoldLabel(Infinity, false)).toBe('▾ ほか Infinity件');
    expect(venueHeaderFoldLabel('Infinity', true)).toBe('▴ ほか Infinity件');
  });
});

describe('venueHeaderExtrasOpen', () => {
  it('true だけ開き、それ以外はすべてしまったまま', () => {
    expect(venueHeaderExtrasOpen(true)).toBe(true);
    expect(venueHeaderExtrasOpen(false)).toBe(false);
    expect(venueHeaderExtrasOpen(undefined)).toBe(false);
    expect(venueHeaderExtrasOpen(null)).toBe(false);
    expect(venueHeaderExtrasOpen(1)).toBe(false);
    expect(venueHeaderExtrasOpen(0)).toBe(false);
    expect(venueHeaderExtrasOpen('true')).toBe(false);
    expect(venueHeaderExtrasOpen('')).toBe(false);
    expect(venueHeaderExtrasOpen(NaN)).toBe(false);
    expect(venueHeaderExtrasOpen({})).toBe(false);
    expect(venueHeaderExtrasOpen([])).toBe(false);
  });
});

describe('countVenueHeaderFoldItems', () => {
  it('header が無い・querySelectorAll が無いものは 0', () => {
    expect(countVenueHeaderFoldItems(null)).toBe(0);
    expect(countVenueHeaderFoldItems(undefined)).toBe(0);
    expect(countVenueHeaderFoldItems(false)).toBe(0);
    expect(countVenueHeaderFoldItems(0)).toBe(0);
    expect(countVenueHeaderFoldItems('')).toBe(0);
    expect(countVenueHeaderFoldItems({})).toBe(0);
    expect(countVenueHeaderFoldItems({ querySelectorAll: 'テストA' })).toBe(0);
    expect(countVenueHeaderFoldItems({ querySelectorAll: null })).toBe(0);
  });

  it('何も無ければ 0（件数を作らない）', () => {
    expect(countVenueHeaderFoldItems(makeHeader())).toBe(0);
    expect(countVenueHeaderFoldItems(makeHeader('<div class="nlsb-stat-strip"></div>'))).toBe(0);
    expect(countVenueHeaderFoldItems(makeHeader('<span class="テストA">1</span>'))).toBe(0);
  });

  it('数字チップは hidden でないものを1件ずつ数える', () => {
    const header = makeHeader(`
      <div class="nlsb-stat-strip">
        <span class="nlsb-stat">テストA 1</span>
        <span class="nlsb-stat" hidden>テストB 2</span>
        <span class="nlsb-stat">テストC 3</span>
        <span class="nlsb-stat" hidden="false">テストD 4</span>
      </div>`);
    expect(countVenueHeaderFoldItems(header)).toBe(2);
  });

  it('数字チップは文字が空でも、display:none でも hidden 属性が無ければ数える', () => {
    const header = makeHeader(`
      <span class="nlsb-stat"></span>
      <span class="nlsb-stat" style="display: none">テストA 1</span>
      <span class="nlsb-stat hidden">テストB 2</span>
      <span class="nlsb-stat-extra">テストC 3</span>`);
    expect(countVenueHeaderFoldItems(header)).toBe(3);
  });

  it('場の空気は出ているときだけ1件、hidden なら数えない', () => {
    expect(countVenueHeaderFoldItems(makeHeader('<div class="nlsb-atm">テストA</div>'))).toBe(1);
    document.body.innerHTML = '';
    expect(countVenueHeaderFoldItems(makeHeader('<div class="nlsb-atm" hidden>テストA</div>'))).toBe(0);
    document.body.innerHTML = '';
    // 場の空気は文字の有無を見ない（読み上げの案内と違う）
    expect(countVenueHeaderFoldItems(makeHeader('<div class="nlsb-atm"></div>'))).toBe(1);
  });

  it('読み上げの案内3種は、文字がある行だけ1件ずつ数える', () => {
    const header = makeHeader(`
      <div class="nlsb-voice-status">テストA</div>
      <div class="nlsb-voice-lag">テストB</div>
      <div class="nlsb-voice-gpu-tip"><span>テストC</span></div>`);
    expect(countVenueHeaderFoldItems(header)).toBe(3);
  });

  it('読み上げの案内は hidden か文字が空白だけなら数えない', () => {
    const header = makeHeader(`
      <div class="nlsb-voice-status" hidden>テストA</div>
      <div class="nlsb-voice-lag">   </div>
      <div class="nlsb-voice-gpu-tip">\n\t\u3000</div>`);
    expect(countVenueHeaderFoldItems(header)).toBe(0);
  });

  it('読み上げの案内は前後の空白を除いて文字があれば数える', () => {
    const header = makeHeader(`
      <div class="nlsb-voice-status">  テストA  </div>
      <div class="nlsb-voice-lag"></div>`);
    expect(countVenueHeaderFoldItems(header)).toBe(1);
  });

  it('数字・場の空気・案内を合計し、hidden の分は引く', () => {
    const header = makeHeader(`
      <div class="nlsb-stat-strip">
        <span class="nlsb-stat">テストA 1</span>
        <span class="nlsb-stat">テストB 2</span>
        <span class="nlsb-stat" hidden>テストC 3</span>
      </div>
      <div class="nlsb-atm">テストD</div>
      <div class="nlsb-voice-status">テストE</div>
      <div class="nlsb-voice-lag" hidden>テストF</div>
      <div class="nlsb-voice-gpu-tip"> </div>`);
    expect(countVenueHeaderFoldItems(header)).toBe(4);
  });

  it('場の空気と案内は種類ごとに最初の1つだけを見る', () => {
    const header = makeHeader(`
      <div class="nlsb-atm" hidden>テストA</div>
      <div class="nlsb-atm">テストB</div>
      <div class="nlsb-voice-status"> </div>
      <div class="nlsb-voice-status">テストC</div>`);
    expect(countVenueHeaderFoldItems(header)).toBe(0);
  });

  it('hidden プロパティを付け外しすると件数も変わる', () => {
    const header = makeHeader(`
      <span class="nlsb-stat">テストA 1</span>
      <div class="nlsb-atm">テストB</div>
      <div class="nlsb-voice-status">テストC</div>`);
    expect(countVenueHeaderFoldItems(header)).toBe(3);
    header.querySelector('.nlsb-stat').hidden = true;
    header.querySelector('.nlsb-atm').hidden = true;
    header.querySelector('.nlsb-voice-status').hidden = true;
    expect(countVenueHeaderFoldItems(header)).toBe(0);
    header.querySelector('.nlsb-stat').hidden = false;
    expect(countVenueHeaderFoldItems(header)).toBe(1);
  });
});

describe('createVenueHeaderFold', () => {
  it('ボタンの type は button、既定はしまった状態で未操作', () => {
    const fold = createVenueHeaderFold(document);
    expect(fold.el.tagName).toBe('BUTTON');
    expect(fold.el.type).toBe('button');
    expect(fold.el.className).toBe('nlsb-header-fold');
    expect(fold.isOpen()).toBe(false);
    expect(fold.touched()).toBe(false);
  });

  it('ボタンが .nlsb-header の外にあるときは件数0の文言', () => {
    const fold = createVenueHeaderFold(document);
    document.body.append(fold.el);
    fold.paint();
    expect(fold.el.textContent).toBe('▾ ほか 0件');
    expect(fold.el.title).toBe('数字と案内を出す');
    fold.setOpen(true);
    expect(fold.el.textContent).toBe('▴ ほか 0件');
    expect(fold.el.title).toBe('数字と案内をしまう');
  });

  it('ヘッダーの中では件数を出し、開閉で印・文言・title が変わる', () => {
    const header = makeHeader(`
      <span class="nlsb-stat">テストA 1</span>
      <span class="nlsb-stat">テストB 2</span>
      <div class="nlsb-atm">テストC</div>
      <div class="nlsb-voice-status">テストD</div>`);
    const fold = createVenueHeaderFold(document);
    header.append(fold.el);

    fold.paint();
    expect(fold.el.textContent).toBe('▾ ほか 4件');
    expect(fold.el.title).toBe('数字と案内を出す');
    expect(header.classList.contains(VENUE_HEADER_EXTRAS_OPEN_CLASS)).toBe(false);

    fold.setOpen(true);
    expect(fold.isOpen()).toBe(true);
    expect(fold.el.textContent).toBe('▴ ほか 4件');
    expect(fold.el.title).toBe('数字と案内をしまう');
    expect(header.classList.contains(VENUE_HEADER_EXTRAS_OPEN_CLASS)).toBe(true);

    fold.setOpen(false);
    expect(fold.isOpen()).toBe(false);
    expect(fold.el.textContent).toBe('▾ ほか 4件');
    expect(fold.el.title).toBe('数字と案内を出す');
    expect(header.classList.contains(VENUE_HEADER_EXTRAS_OPEN_CLASS)).toBe(false);
  });

  it('setOpen は true 以外では開かず、クリック扱いにしない', () => {
    const onChange = vi.fn();
    const header = makeHeader('<span class="nlsb-stat">テストA 1</span>');
    const fold = createVenueHeaderFold(document, { onChange });
    header.append(fold.el);

    fold.setOpen(true);
    expect(fold.isOpen()).toBe(true);
    expect(fold.touched()).toBe(false);
    expect(onChange).not.toHaveBeenCalled();

    for (const next of [1, 'true', null, undefined, false]) {
      fold.setOpen(next);
      expect(fold.isOpen()).toBe(false);
      expect(fold.touched()).toBe(false);
      expect(onChange).not.toHaveBeenCalled();
      expect(header.classList.contains(VENUE_HEADER_EXTRAS_OPEN_CLASS)).toBe(false);
    }
  });

  it('クリックで開閉し、touched になって onChange を呼ぶ', () => {
    const onChange = vi.fn();
    const header = makeHeader('<span class="nlsb-stat">テストA 1</span>');
    const fold = createVenueHeaderFold(document, { onChange });
    header.append(fold.el);
    fold.paint();

    fold.el.click();
    expect(fold.isOpen()).toBe(true);
    expect(fold.touched()).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(fold.el.textContent).toBe('▴ ほか 1件');
    expect(fold.el.title).toBe('数字と案内をしまう');
    expect(header.classList.contains(VENUE_HEADER_EXTRAS_OPEN_CLASS)).toBe(true);

    fold.el.click();
    expect(fold.isOpen()).toBe(false);
    expect(fold.touched()).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(fold.el.textContent).toBe('▾ ほか 1件');
    expect(fold.el.title).toBe('数字と案内を出す');
    expect(header.classList.contains(VENUE_HEADER_EXTRAS_OPEN_CLASS)).toBe(false);
  });

  it('クリックは既定動作と伝播を止める', () => {
    const header = makeHeader('<span class="nlsb-stat">テストA 1</span>');
    const fold = createVenueHeaderFold(document);
    header.append(fold.el);
    const parentClick = vi.fn();
    header.addEventListener('click', parentClick);

    const event = new Event('click', { bubbles: true, cancelable: true });
    fold.el.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(parentClick).not.toHaveBeenCalled();
    expect(fold.isOpen()).toBe(true);
  });

  it('クリック後の setOpen も onChange を呼ばず、touched は戻らない', () => {
    const onChange = vi.fn();
    const fold = createVenueHeaderFold(document, { onChange });
    document.body.append(fold.el);
    fold.el.click();
    expect(onChange).toHaveBeenCalledTimes(1);

    fold.setOpen(false);
    expect(fold.isOpen()).toBe(false);
    expect(fold.touched()).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('onChange が無い・関数でなくてもクリックで落ちない', () => {
    const plain = createVenueHeaderFold(document);
    document.body.append(plain.el);
    expect(() => plain.el.click()).not.toThrow();
    expect(plain.isOpen()).toBe(true);

    const odd = createVenueHeaderFold(document, { onChange: 'テストA' });
    document.body.append(odd.el);
    expect(() => odd.el.click()).not.toThrow();
    expect(odd.isOpen()).toBe(true);
  });

  it('paint はいまの件数を読み直す', () => {
    const header = makeHeader('<span class="nlsb-stat">テストA 1</span>');
    const fold = createVenueHeaderFold(document);
    header.append(fold.el);
    fold.paint();
    expect(fold.el.textContent).toBe('▾ ほか 1件');

    const stat = document.createElement('span');
    stat.className = 'nlsb-stat';
    stat.textContent = 'テストB 2';
    header.append(stat);
    const voice = document.createElement('div');
    voice.className = 'nlsb-voice-lag';
    voice.textContent = 'テストC';
    header.append(voice);
    fold.paint();
    expect(fold.el.textContent).toBe('▾ ほか 3件');

    stat.hidden = true;
    voice.textContent = '   ';
    fold.paint();
    expect(fold.el.textContent).toBe('▾ ほか 1件');
  });
});

describe('VENUE_HEADER_FOLD_CSS', () => {
  it('開いている印のクラス名は is-extras-open', () => {
    expect(VENUE_HEADER_EXTRAS_OPEN_CLASS).toBe('is-extras-open');
  });

  it('しまった状態で隠すのは数字の帯・場の空気・読み上げの案内3種だけ', () => {
    const rule = VENUE_HEADER_FOLD_CSS.match(/([^{}]+)\{\s*display:\s*none;?\s*\}/);
    expect(rule).not.toBeNull();
    expect(rule[1].trim()).toBe(
      '.nlsb-header:not(.is-extras-open) ' +
        ':is(.nlsb-stat-strip, .nlsb-atm, .nlsb-voice-status, .nlsb-voice-lag, .nlsb-voice-gpu-tip)'
    );
    expect(VENUE_HEADER_FOLD_CSS.match(/display:\s*none/g)).toHaveLength(1);
  });

  it('発言欄・操作ボタンを隠す書き方は無い', () => {
    expect(VENUE_HEADER_FOLD_CSS).not.toMatch(/textarea/);
    expect(VENUE_HEADER_FOLD_CSS).not.toMatch(/\binput\b/);
    expect(VENUE_HEADER_FOLD_CSS).not.toMatch(/(^|[\s,])button\b/);
    expect(VENUE_HEADER_FOLD_CSS).not.toMatch(/visibility:\s*hidden/);
    expect(VENUE_HEADER_FOLD_CSS).toContain('.nlsb-header-fold {');
  });
});

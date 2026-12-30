// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { createVenueComposeBox, venueComposeResultText } from './venueComposeBox.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('会場から発言する入力欄', () => {
  it('送れたら欄を空にして「送信しました」', async () => {
    const post = vi.fn(async () => ({ ok: true }));
    const form = createVenueComposeBox(post);
    document.body.append(form);
    const input = /** @type {HTMLInputElement} */ (form.querySelector('input'));
    input.value = '  こんにちは   みんな ';
    input.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick();
    expect(post).toHaveBeenCalledWith('こんにちは みんな');
    expect(input.value).toBe('');
    expect(form.querySelector('.nlsb-compose-status')?.textContent).toBe('送信しました');
  });
  it('送れなかったら文字を残して理由を出す', async () => {
    const form = createVenueComposeBox(async () => ({ ok: false, error: 'コメント入力欄が見つかりません' }));
    const input = /** @type {HTMLInputElement} */ (form.querySelector('input'));
    input.value = 'test';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick();
    expect(input.value).toBe('test');
    expect(form.querySelector('.nlsb-compose-status')?.textContent).toBe('コメント入力欄が見つかりません');
  });
  it('空なら送らない・送信ボタンは押せない', async () => {
    const post = vi.fn(async () => ({ ok: true }));
    const form = createVenueComposeBox(post);
    expect(/** @type {HTMLButtonElement} */ (form.querySelector('button')).disabled).toBe(true);
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick();
    expect(post).not.toHaveBeenCalled();
  });
  it('公式コメント欄の maxlength を使って上限と残り文字数を表示する', () => {
    document.body.innerHTML = '<textarea aria-label="コメント本文" maxlength="69"></textarea>';
    const form = createVenueComposeBox(async () => ({ ok: true }), { doc: document, platform: 'youtube' });
    document.body.append(form);
    const input = /** @type {HTMLInputElement} */ (form.querySelector('.nlsb-compose-input'));
    const counter = form.querySelector('.nlsb-compose-counter');
    expect(input.maxLength).toBe(69);
    expect(counter?.textContent).toBe('残り 69');
    input.value = 'hello';
    input.dispatchEvent(new Event('input'));
    expect(counter?.textContent).toBe('残り 64');
    document.body.innerHTML = '';
  });
  it('上限の分からないサービスには数字を表示しない', () => {
    document.body.innerHTML = '';
    const form = createVenueComposeBox(async () => ({ ok: true }), { doc: document, platform: 'tiktok' });
    const input = /** @type {HTMLInputElement} */ (form.querySelector('.nlsb-compose-input'));
    expect(input.maxLength).toBe(-1);
    expect(form.querySelector('.nlsb-compose-counter')?.hidden).toBe(true);
  });
  it('打っているキーは会場やページへ伝えない', () => {
    const form = createVenueComposeBox(async () => ({ ok: true }));
    document.body.append(form);
    const seen = vi.fn();
    window.addEventListener('keydown', seen);
    form.querySelector('input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    window.removeEventListener('keydown', seen);
    expect(seen).not.toHaveBeenCalled();
  });
  it('Esc で入力欄から外れる。ただし変換を取り消す Esc では外れない', () => {
    const form = createVenueComposeBox(async () => ({ ok: true }));
    document.body.append(form);
    const input = /** @type {HTMLInputElement} */ (form.querySelector('input'));
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }));
    expect(document.activeElement).toBe(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 229, bubbles: true }));
    expect(document.activeElement).toBe(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).not.toBe(input);
    form.remove();
  });
  it('YouTube の理由コードは日本語にする・例外も一言にする', async () => {
    expect(venueComposeResultText({ ok: false, reason: 'no-chat-frame' }, (r) => (r === 'no-chat-frame' ? 'チャット欄がありません' : '')).text).toBe('チャット欄がありません');
    expect(venueComposeResultText({ ok: false, reason: 'x' }).text).toBe('送信できませんでした(x)');
    const form = createVenueComposeBox(async () => {
      throw new Error('Extension context invalidated.');
    });
    const input = /** @type {HTMLInputElement} */ (form.querySelector('input'));
    input.value = 'a';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick();
    expect(form.querySelector('.nlsb-compose-status')?.textContent).toBe('Extension context invalidated.');
  });
});

describe('会場のギフトボタン', () => {
  it('公式のギフトボタンを押し、記録用の透明化を外す', async () => {
    const { openOfficialGiftPanel } = await import('./venueComposeBox.js');
    let clicked = 0;
    let removed = 0;
    const doc = /** @type {any} */ ({
      querySelector: (sel) => (sel === '[class*="gift-button"]' ? { click: () => { clicked++; } } : null),
      getElementById: (id) => (id === 'nls-stealth-gift-sidebar' ? { remove: () => { removed++; } } : null)
    });
    expect(openOfficialGiftPanel(doc)).toEqual({ ok: true });
    expect(clicked).toBe(1);
    expect(removed).toBe(1);
  });
  it('開いたあと番組ギフトのタブへ切り替える(選ばれていれば押さない)', async () => {
    const { showGiftItemsTabSoon } = await import('./venueComposeBox.js');
    document.body.innerHTML = '<div class="___gift-sidebar___a"><button id="r" aria-selected="true">ランキング</button><button id="g" aria-selected="false">番組ギフト</button></div>';
    let n = 0;
    document.getElementById('g')?.addEventListener('click', () => { n++; });
    showGiftItemsTabSoon(document, { waitMs: 1 });
    await new Promise((r) => setTimeout(r, 20));
    expect(n).toBe(1);
    document.getElementById('g')?.setAttribute('aria-selected', 'true');
    showGiftItemsTabSoon(document, { waitMs: 1 });
    await new Promise((r) => setTimeout(r, 20));
    expect(n).toBe(1);
  });
  it('ギフトの子の窓は合図を受けたら番組ギフトのタブを押す(li の class で選択中なら押さない)', async () => {
    const { startGiftItemsTabResponder, GIFT_ITEMS_TAB_REQ_KEY } = await import('./venueComposeBox.js');
    document.body.innerHTML = '<ul><li class="item"><button class="button" id="g">番組ギフト</button></li><li class="item is-active"><button class="button">ランキング</button></li></ul>';
    let n = 0;
    document.getElementById('g')?.addEventListener('click', () => { n++; });
    /** @type {any} */
    let cb = null;
    const win = /** @type {any} */ ({ self: 1, top: 2, location: { hostname: 'gift.nicovideo.jp', pathname: '/live/lv1/purchase' }, document });
    startGiftItemsTabResponder(win, (f) => { cb = f; });
    cb({ [GIFT_ITEMS_TAB_REQ_KEY]: { newValue: { at: Date.now() } } });
    await new Promise((r) => setTimeout(r, 400));
    expect(n).toBe(1);
    document.getElementById('g')?.parentElement?.classList.add('is-active');
    cb({ [GIFT_ITEMS_TAB_REQ_KEY]: { newValue: { at: Date.now() } } });
    await new Promise((r) => setTimeout(r, 400));
    expect(n).toBe(1);
  });
  it('ボタンが無ければ no-button(押さない)', async () => {
    const { openOfficialGiftPanel } = await import('./venueComposeBox.js');
    const doc = /** @type {any} */ ({ querySelector: () => null, getElementById: () => null });
    expect(openOfficialGiftPanel(doc)).toEqual({ ok: false, reason: 'no-button' });
  });
  it('見つからないときの一言はボタンの名前に合わせる(YouTube はスーパーチャット)', async () => {
    const { createVenueGiftButton } = await import('./venueComposeBox.js');
    const tucks = [];
    const btn = createVenueGiftButton(async () => ({ ok: false }), { label: '💲 スーパーチャット', tuck: (on) => tucks.push(on) });
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(btn.textContent).toBe('スーパーチャットのボタンが見つかりません');
    expect(tucks).toEqual([true, false]);
  });
  it('理由の言い換えがあればそれを出す(未ログインなど)', async () => {
    const { createVenueGiftButton } = await import('./venueComposeBox.js');
    const btn = createVenueGiftButton(async () => ({ ok: false, reason: 'not-signed-in' }), {
      label: '💲 スーパーチャット',
      reasonText: (r) => (r === 'not-signed-in' ? 'ログインすると使えます' : ''),
    });
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(btn.textContent).toBe('ログインすると使えます');
  });
});

describe('会場から発言するとき公式の欄を出す', () => {
  it('送っているあいだ会場は消さず、終わったら通過の印も外す', async () => {
    document.documentElement.classList.add('nlsb-venue-open');
    const root = document.createElement('div');
    root.id = 'nlsb-venue-root';
    document.body.append(root);
    let during = { tucked: false, pass: false };
    const post = async () => {
      during = {
        tucked: root.classList.contains('nlsb-is-tucked'),
        pass: root.classList.contains('nlsb-is-composer-pass'),
      };
      return { ok: true };
    };
    const form = createVenueComposeBox(post);
    document.body.append(form);
    const input = /** @type {HTMLInputElement} */ (form.querySelector('input'));
    input.value = 'こんにちは';
    input.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick();
    expect(during.tucked).toBe(false);
    expect(during.pass).toBe(true);
    expect(root.classList.contains('nlsb-is-tucked')).toBe(false);
    expect(root.classList.contains('nlsb-is-composer-pass')).toBe(false);
  });
});

describe('会場：送信中に書き始めた次の下書き', () => {
  it('前の送信が成功しても、送信中に書いた次の文は消さない', async () => {
    /** @type {(r: {ok: boolean}) => void} */
    let finish = () => {};
    const form = createVenueComposeBox(() => new Promise((r) => { finish = r; }));
    document.body.append(form);
    const input = /** @type {HTMLInputElement} */ (form.querySelector('input'));
    input.value = '最初のコメント';
    input.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    input.value = '次のコメントの下書き';
    input.dispatchEvent(new Event('input'));
    finish({ ok: true });
    await tick();
    expect(input.value).toBe('次のコメントの下書き');
    expect(/** @type {HTMLButtonElement} */ (form.querySelector('.nlsb-compose-send')).disabled).toBe(false);
    form.remove();
  });
});


it('送信中に同じ文を入力し直したら、その次の下書きも消さない', async () => {
  /** @type {(r: {ok: boolean}) => void} */
  let finish = () => {};
  const form = createVenueComposeBox(() => new Promise((r) => { finish = r; }));
  document.body.append(form);
  const input = /** @type {HTMLInputElement} */ (form.querySelector('input'));
  input.value = 'ありがとう';
  input.dispatchEvent(new Event('input'));
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  input.value = '';
  input.dispatchEvent(new Event('input'));
  input.value = 'ありがとう';
  input.dispatchEvent(new Event('input'));
  finish({ ok: true });
  await tick();
  expect(input.value).toBe('ありがとう');
  form.remove();
});

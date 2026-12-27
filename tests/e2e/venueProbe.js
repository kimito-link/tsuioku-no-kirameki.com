/**
 * 会場(視聴ページの中・.nlsb-toggle で開く)の状態を、全サービス共通の形で読み取る計器。
 * 2026-12-05 りんく「全部の機能がちゃんと動くようになってから動画・申請」→ 会場の全機能を全サービスで確かめる。
 * 見た目をりんくに聞かず、DOM と storage の計器で判定する([[feedback-instrument-not-ask]])。
 */
import { expect } from '@playwright/test';
import { expectOwnUiKeptFromTranslate } from './pageTranslateGuard.js';

/** 会場の今の状態(席・吹き出し・気持ちの色・PICK UP・数字の帯・壊れ画像)。 */
export function readVenueState(page) {
  return page.evaluate(() => {
    const q = (/** @type {string} */ s) => Array.from(document.querySelectorAll(s));
    const txt = (/** @type {Element | null | undefined} */ e) => String(e?.textContent || '').replace(/\s+/g, ' ').trim();
    const root = document.querySelector('.nlsb-root');
    const seats = q('.nlsb-seat').filter((s) => !s.classList.contains('nlsb-is-empty'));
    const imgs = q('.nlsb-root img').filter((i) => /** @type {HTMLElement} */ (i).offsetParent !== null);
    const broken = imgs.filter((i) => /** @type {HTMLImageElement} */ (i).complete && /** @type {HTMLImageElement} */ (i).naturalWidth === 0).map((i) => /** @type {HTMLImageElement} */ (i).src.slice(0, 120));
    const strip = document.querySelector('.nlsb-stat-strip');
    /** @type {Record<string, string>} */
    const stats = {};
    for (const c of strip?.querySelectorAll('[data-stat]') || []) stats[c.getAttribute('data-stat') || ''] = txt(c.querySelector('.nlsb-stat__val'));
    const pickup = document.querySelector('.nlsb-pickup');
    return {
      open: !!root && document.documentElement.classList.contains('nlsb-venue-open'),
      seatCount: seats.length,
      seatNames: seats.map((s) => txt(s.querySelector('.nlsb-seat-name, [class*="name"]')) || txt(s)).slice(0, 40),
      seatRects: seats.slice(0, 3).map((s) => { const r = s.getBoundingClientRect(); const cs = getComputedStyle(s); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), cs.visibility, cs.opacity, cs.display]; }),
      stageRect: (() => { const st = document.querySelector('.nlsb-stage'); if (!st) return null; const r = st.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })(),
      emptyMsgVisible: (() => { const e = /** @type {HTMLElement|null} */ (document.querySelector('.nlsb-empty-message')); return !!e && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden'; })(),
      seatToned: seats.filter((s) => /** @type {HTMLElement} */ (s).dataset.emotion).length,
      laneCells: q('.nl-story-userlane-cell').length,
      laneNames: q('.nl-story-userlane-cell').map((c) => txt(c)).slice(0, 40),
      bubbles: q('.nlsb-bubble').map((b) => ({ text: txt(b.querySelector('.nlsb-bubble-text')), who: txt(b.querySelector('.nlsb-bubble-who')), emotion: /** @type {HTMLElement} */ (b).dataset.emotion || '' })),
      pickup: pickup ? { empty: pickup.hasAttribute('data-empty'), body: txt(pickup.querySelector('.nlsb-pickup__body')), meta: txt(pickup.querySelector('.nlsb-pickup__meta')), face: pickup.querySelector('.nlsb-pickup__face')?.getAttribute('src') || '' } : null,
      strip: strip ? { source: strip.getAttribute('data-source'), stale: strip.getAttribute('data-stale'), stats } : null,
      brokenImgs: broken,
      emptyMessage: txt(document.querySelector('.nlsb-empty-message')),
      title: txt(document.querySelector('.nlsb-title')),
      centerTitle: txt(document.querySelector('.nlsb-center-title')),
    };
  });
}

/** 視聴ページの会場ボタンを押して開く。 */
/** 文字の書き換わりの計器: 開いたページの控えの合計(まだ書かれていなければ undefined) */
export function readVenueRewritten(/** @type {any} */ sw) {
  return sw.evaluate(async () => {
    const key = 'nls_page_translate_diag_venue_v1';
    const pages = (await chrome.storage.local.get(key))[key]?.pages;
    return pages && Object.values(pages).reduce((n, r) => n + r.rewritten, 0);
  });
}

export async function openInlineVenue(page) {
  await page.bringToFront();
  await page.locator('.nlsb-toggle').click({ timeout: 30_000 });
  await page.waitForFunction(() => document.documentElement.classList.contains('nlsb-venue-open'), null, { timeout: 15_000 });
}

/**
 * 2026-12-23 りんく(TikTok): 「ほか」を押さないと閉じるボタンが出ず誰も気づかない。
 *   ボタンは何も開かないうちから見えて押せる。入りきらない分はメニューにあり、閉じると読み上げは必ず外に残る。
 * @returns {Promise<string[]>} おかしい所(空なら合格)
 */
export function readVenueChromeProblems(page) {
  return page.evaluate(() => {
    /** @type {string[]} */
    const bad = [];
    const shown = Array.from(document.querySelectorAll('.nlsb-window-buttons > button:not(.nl-update-badge[hidden]), .nlsb-tools > button:not([hidden])'));
    for (const el of shown) {
      const name = el.textContent;
      const r = el.getBoundingClientRect();
      if (!r.width) bad.push(`${name} が見えない`);
      else if (r.left < 0 || r.top < 0 || r.right > window.innerWidth || r.bottom > window.innerHeight) bad.push(`${name} が窓の外にある`);
      else if (!el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) bad.push(`${name} の上に別の物が重なっている`);
    }
    const inMenu = Array.from(document.querySelectorAll('.nlsb-menu > button'));
    if (inMenu.length && document.querySelector('.nlsb-menu-btn')?.hidden) bad.push('メニューに入れたボタンがあるのに、メニューが出ていない');
    const all = [...shown, ...inMenu].map((el) => el.textContent).join('|');
    for (const word of ['大きさ', '最大化', '閉じる', '読み上げ', 'コメント一覧', '参加者', '診断']) if (!all.includes(word)) bad.push(`${word} がどこにも無い`);
    if (!shown.some((el) => el.classList.contains('nlsb-close-btn'))) bad.push('閉じるがメニューに隠れている');
    return bad;
  });
}

/**
 * 会場の「イベント順位」に、公式の値がそのまま出ているか(全サービス共通の計器)。
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Expect} expect
 * @param {{ label: string, heading: string, self: string[], rows: string[] }} want self=順位・点・次まで / rows=「順位 名前 点」
 */
export async function expectVenueEventBoard(page, expect, { label, heading, self, rows }) {
  const read = () => page.evaluate(() => {
    const el = /** @type {HTMLElement | null} */ (document.querySelector('.nlsb-topbar-event'));
    if (!el?.offsetParent) return null;
    const texts = (/** @type {string} */ s) => Array.from(el.querySelectorAll(s), (e) => e.textContent);
    return {
      heading: texts('.nlsb-topbar-event-head > span')[0],
      self: texts('.nlsb-topbar-event-self > *'),
      rows: Array.from(el.querySelectorAll('.nlsb-topbar-event-row'), (r) => Array.from(r.querySelectorAll('span'), (e) => e.textContent).filter(Boolean).join(' ')),
    };
  });
  await expect.poll(read, { timeout: 30_000, message: `${label}: 会場のイベント順位` }).toEqual({ heading, self, rows });
  await page.locator('.nlsb-topbar').screenshot({ path: `test-results/venue-event-${label}.png` });
}

/** 吹き出しの効果音の計器(会場が書く)。 */
export async function readGiftEffectDiag(sw) {
  return sw.evaluate(async () => {
    const all = await chrome.storage.local.get(null);
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [k, v] of Object.entries(all)) if (/gift.?effect.?diag/i.test(k)) out[k] = v;
    return out;
  });
}

/**
 * 記録の試験(各サービス)の最後に、視聴ページの会場を開いて基本の機能を確かめる。
 * 席・吹き出しの気持ちの判定・数字の帯の記録件数・壊れ画像なし・席を押すと発言パネル。
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Expect} expect
 * @param {{ label: string, minSeats: number }} opts
 */
export async function expectVenueBasics(page, expect, { label, minSeats }) {
  await openInlineVenue(page);
  expect(await readVenueChromeProblems(page), `${label}: ボタンが押せる`).toEqual([]);
  await expect.poll(async () => (await readVenueState(page)).seatCount, { timeout: 15_000, message: `${label}: 席に人が座る` }).toBeGreaterThanOrEqual(minSeats);
  // 帯の記録件数は会場が視聴ページから15秒に1回まで作り直す(venueStatCardsSelf.js)。移った直後は前の値のことがある
  const recordsOf = (/** @type {any} */ s) => Number(String(s?.strip?.stats.records || '').replace(/[^\d]/g, ''));
  await expect.poll(async () => recordsOf(await readVenueState(page)), { timeout: 30_000, message: `${label}: 帯の記録件数` }).toBeGreaterThan(0);
  const st = await readVenueState(page);
  console.log(`[venue ${label}]`, JSON.stringify({ seats: st.seatCount, bubbles: st.bubbles, strip: st.strip }));
  // 顔の絵が無い人は、ytNicoShim.js が 150ms 待ってから仮の絵に替える。その間だけ空の img が見えるので、残り続けるものだけを壊れ画像とする
  await expect.poll(async () => (await readVenueState(page)).brokenImgs, { timeout: 5_000, message: `${label}: 会場に壊れ画像が無い` }).toEqual([]);
  expect(st.strip, `${label}: 数字の帯が出る`).toBeTruthy();
  // 開いた瞬間に出る吹き出しには、気持ちの判定(data-emotion)が付く
  for (const b of st.bubbles) expect(b.emotion, `${label}: 吹き出し「${b.text}」の気持ちの判定`).not.toBe('');
  // 席の顔を押すと、その人の発言パネルが開く
  const seatImg = page.locator('.nlsb-seat:not(.nlsb-is-empty) img').first();
  await seatImg.click({ timeout: 5000 });
  await expect(page.locator('.nlsb-speech-panel'), `${label}: 席を押すと発言パネル`).toBeVisible({ timeout: 5000 });
  // 2026-12-23: 会場の文字はページ翻訳の対象から外れ、書き換わりの計器も動いている(「ytm:」付きに分かれると状態ページに出ない)
  await expectOwnUiKeptFromTranslate(page.context());
  await expect.poll(async () => {
    const sw = page.context().serviceWorkers().find((/** @type {any} */ w) => w.url().startsWith('chrome-extension://'));
    return sw && readVenueRewritten(sw);
  }, { timeout: 10_000, message: `${label}: 文字の書き換わりの計器` }).toBe(0);
}

/**
 * PICK UP に出ている人の顔が、本人のサムネか。サムネのある人が頭文字の丸やゆっくり顔なら赤になる(全サービス共通の計器)。
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Expect} expect
 * @param {{ label: string, text: string, face: string }} opts text=枠に出ているはずの本文 / face=本人のサムネの URL
 */
export async function expectPickupFace(page, expect, { label, text, face }) {
  await expect
    .poll(async () => {
      const p = (await readVenueState(page)).pickup;
      return { body: p?.body, face: p?.face.slice(0, 120) };
    }, { timeout: 20_000, message: `${label}: PICK UP の顔が本人のサムネ` })
    .toEqual({ body: text, face });
}

/**
 * 発言して座った人の席の顔が、すぐ本人のサムネになるか(全サービス共通の計器)。
 * 2026-12-26: ニコ生以外は、30秒ごとの集計が来るまで仮の顔だった。
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Expect} expect
 * @param {{ label: string, who: RegExp, face: string }} opts
 */
export async function expectSeatFace(page, expect, { label, who, face }) {
  const img = page.locator('.nlsb-seat', { hasText: who }).first().locator('img').first();
  await expect(img, `${label}: 席の顔がすぐ本人のサムネになる`).toHaveAttribute('src', face, { timeout: 6_000 });
}

/** 会場から送る自分のコメント。本文は記録の中で見分けられる形にする。 */
export const OWN_COMMENT = Object.freeze({ id: '70777', name: 'じぶんテスト', text: 'かいじょうから送った文' });

/**
 * 会場の「ここから発言」で送った自分のコメントが、公式の欄に届き、会場の吹き出しと帯の記録件数に1件だけ入るか(全サービス共通の計器)。
 * 2026-12-23 りんく(TikTok の会場で「送信しても自分のがカウントされない」)。それまでの試験は裏の口(YT_SEND_COMMENT)に
 * 直接頼み「公式の欄に届いた」で終わっていて、会場のボタンと、送ったあとの件数を見ていなかった。
 * expectVenueBasics のあと(会場が開いた状態)で呼ぶ。
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Expect} expect
 * @param {{ label: string, sent: () => Promise<string[]>, echo: () => unknown, savedTexts: () => Promise<string[]>, face: string }} opts
 *   sent=公式の欄から送られた本文 / echo=そのサービスのサーバーが自分のコメントを流す / savedTexts=記録に入った本文 / face=本人のサムネの URL
 */
export async function expectOwnCommentCounted(page, expect, { label, sent, echo, savedTexts, face }) {
  const { text, name } = OWN_COMMENT;
  await page.bringToFront();
  const recordsOf = (/** @type {any} */ s) => Number(String(s?.strip?.stats.records || '').replace(/[^\d]/g, ''));
  // 帯の件数が落ち着いてから比べる(開く前の分があとから足されるため)
  let before = -1;
  await expect
    .poll(async () => {
      const now = recordsOf(await readVenueState(page));
      const same = now > 0 && now === before;
      before = now;
      return same;
    }, { timeout: 60_000, intervals: [4000], message: `${label}: 帯の記録件数が落ち着く` })
    .toBe(true);
  // 発言欄のマイク(りんくの顔)は、どのサービスの会場でも見えて押せる
  await expect(page.locator('.nlsb-compose .nl-mic-btn'), `${label}: 発言欄のマイクが見える`).toBeVisible();
  await page.locator('.nl-mic-btn').click({ trial: true });
  expect(await page.locator('.nl-mic-btn img').evaluate((/** @type {HTMLImageElement} */ i) => i.naturalWidth), `${label}: マイクの横のりんくの顔が出る`).toBeGreaterThan(0);
  await page.locator('.nlsb-compose-input').fill(text);
  await page.locator('.nlsb-compose-send').click({ timeout: 10_000 });
  await expect.poll(sent, { timeout: 15_000, message: `${label}: 会場から送った文が公式の欄に届く` }).toContain(text);
  await expect(page.locator('.nlsb-compose-status'), `${label}: 送れたと出る`).toHaveText('送信しました', { timeout: 10_000 });
  await echo();
  await expect
    .poll(async () => (await readVenueState(page)).bubbles.some((/** @type {any} */ b) => b.text.includes(text)), { timeout: 15_000, message: `${label}: 自分のコメントが会場の吹き出しに出る` })
    .toBe(true);
  await expectSeatFace(page, expect, { label, who: new RegExp(`${name}|${OWN_COMMENT.id}`), face }); // ニコ生の流れには名前が無く、席は番号で出る
  await expectPickupFace(page, expect, { label, text, face });
  await expect.poll(async () => recordsOf(await readVenueState(page)), { timeout: 40_000, message: `${label}: 自分のコメントが帯の記録件数に入る` }).toBe(before + 1);
  expect((await savedTexts()).filter((t) => t === text), `${label}: 自分のコメントは1件だけ記録される`).toHaveLength(1);
}

/**
 * ツールバーのボタンを押して、本物の横の欄(サイドパネル)を開く。実窓サイズ(testWithRealWindow)で使う。
 * 窓は、仮想画面の中央(640,512)に止まっている本物のマウスに掛からない高さにする(掛かると、つかみが外れることがある)。
 * @param {import('@playwright/test').BrowserContext} context
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Worker} sw
 */
export async function openSidePanel(context, page, sw) {
  await sw.evaluate(async () => {
    const [w] = await chrome.windows.getAll({ windowTypes: ['normal'] });
    await chrome.windows.update(w.id, { left: 0, top: 0, width: 1240, height: 500 });
  });
  const cdp = await /** @type {any} */ (context.browser()).newBrowserCDPSession();
  const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
  await page.bringToFront();
  const targetId = targetInfos.find((/** @type {any} */ t) => t.url === page.url()).targetId;
  await cdp.send('Extensions.triggerAction', { id: new URL(sw.url()).host, targetId });
  await expect.poll(() => page.evaluate(() => window.outerWidth - window.innerWidth), { timeout: 15_000 }).toBeGreaterThan(200);
}

/** 横の欄の真ん中の横の位置(ブラウザの窓の中だが、ページの外) @param {import('@playwright/test').Page} page */
export const besidePageX = (page) => page.evaluate(() => (window.innerWidth + window.outerWidth) / 2);

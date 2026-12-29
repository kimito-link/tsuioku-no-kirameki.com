/**
 * 会場を窓の大きさに合わせる(2026-12-10 りんく「会場モードに位置とかたかさをウィンドサイズでちょうせいしたほうがいいかも?」)を
 * 【実ブラウザで・いくつもの窓の大きさで】確かめる計器。退化したら重なった部品の名前で赤になる。
 *   - 応援者トップの顔(見えている部分)・見出し・公式ランキングが重ならない(狭い窓で顔が公式の下に潜っていた)
 *   - ヘッダー・応援者トップ・席の3段が重ならず、箱が窓の中に収まる
 *   - 席が見える高さが残る(低い窓でヘッダーだけで埋まっていた)
 *   - 箱の高さが決まり(venueFit.js の resolveVenueBoxMaxHeightPx)を超えない
 *   - 数字の帯はどの窓でも1行・低い窓や狭い窓では詰めた形になっている
 *   - ボタンと数字は最初から見え、入りきらない分は「メニュー」にある(何かを開かないと閉じられない形に戻さない)
 * 正本: src/lib/venueFit.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue, readVenueChromeProblems } from './venueProbe.js';
import { VENUE_FIT_COMPACT_BOTTOM_GAP_PX, findVenueClippings, findVenueOverlaps, resolveVenueBoxMaxHeightPx, resolveVenueFit } from '../../src/lib/venueFit.js';

const LV = 'lv888888888';
const SIZES = [
  [461, 800], // 3つ並べるいちばん狭い幅
  [480, 520], // 見守り機能の案内が場所を取って、席の顔が1つも見えなかった大きさ
  [360, 740],
  [390, 844], // スマホの幅(12/27 ミクチャの実ページで、公式の点がイベント順位の枠に重なった)
  [400, 600],
  [400, 760],
  [480, 700], // 狭い窓で案内が出るいちばん小さい大きさ
  [480, 800],
  [560, 800], // 12/13 Twitch 実ページで席の顔が1つも見えなかった大きさ
  [700, 700],
  [580, 1100], // りんくのスクショ(横の欄を開いたツイキャス)と同じくらい
  [800, 600],
  [1280, 720],
  [1280, 800],
  [1920, 1080]
];
/** 席が1段は見えること(顔 + 名前の高さ) */
const MIN_SEATS_VISIBLE_PX = 56;

function seed(now) {
  const comments = [];
  for (let i = 0; i < 60; i += 1) {
    comments.push({ id: `c${i}`, commentNo: String(i + 1), text: `こんにちは ${i}`, liveId: LV, userId: String(100000 + (i % 30)), nickname: `ユーザー${i % 30}`, capturedAt: now - (60 - i) * 1000 });
  }
  return {
    [`nls_comments_${LV}`]: comments,
    // 公式の応援ランキング(名前が長くても重ならないこと)
    [`nls_koken_api_contrib_${LV}`]: { liveId: LV, rows: [1, 2, 3].map((r) => ({ rank: r, name: `とてもながいなまえのおうえんしゃさん${r}`, contribution: 1_000_000_000 * r })) },
    // イベントの順位も一緒に出ているとき(2つ参加・名前が長い)
    [`nls_event_score_ranking_${LV}`]: {
      liveId: LV,
      capturedAt: now,
      events: [1, 2].map((n) => ({
        key: `test-${n}`,
        title: `とてもながいなまえのイベント${n}`,
        gotAt: now,
        self: { id: '12', name: 'この配信', rank: 12, score: 1234567, scoreToNext: 98765 },
        rows: [1, 2, 3].map((r) => ({ id: String(r), name: `とてもながいなまえのはいしんしゃさん${r}`, rank: r, score: 9000000 - r })),
      }))
    }
  };
}

/** 会場の部品の「見えている」矩形(はみ出しを隠す親で切った後)を読む */
function readBoxes(page) {
  return page.evaluate(() => {
    /** @param {Element} el */
    const visibleRect = (el) => {
      const r = el.getBoundingClientRect();
      let x1 = r.left;
      let y1 = r.top;
      let x2 = r.right;
      let y2 = r.bottom;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
          const pr = p.getBoundingClientRect();
          if (cs.overflowX !== 'visible') { x1 = Math.max(x1, pr.left); x2 = Math.min(x2, pr.right); }
          if (cs.overflowY !== 'visible') { y1 = Math.max(y1, pr.top); y2 = Math.min(y2, pr.bottom); }
        }
      }
      return { x: x1, y: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) };
    };
    const rawRect = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    };
    const one = (/** @type {string} */ s) => { const e = document.querySelector(s); return e && !e.closest('[hidden]') ? visibleRect(e) : null; };
    const strip = document.querySelector('.nlsb-stat-strip');
    return {
      seating: one('.nlsb-seating'),
      bar: one('.nlsb-bar'),
      compose: one('.nlsb-compose'),
      header: one('.nlsb-header'),
      topbar: one('.nlsb-topbar'),
      label: one('.nlsb-topbar-label'),
      official: one('.nlsb-topbar-official'),
      event: one('.nlsb-topbar-event'),
      topbarClippings: Array.from(document.querySelectorAll('.nlsb-topbar-label, .nlsb-topbar-official, .nlsb-topbar-event, .nlsb-topbar-cell')).map((el, i) => ({
        name: el.classList.contains('nlsb-topbar-label') ? 'label' : el.classList.contains('nlsb-topbar-official') ? 'official' : el.classList.contains('nlsb-topbar-event') ? 'event' : `cell${i}`,
        rect: rawRect(el),
        containerRect: visibleRect(el)
      })),
      seats: one('.nlsb-seats'),
      cells: Array.from(document.querySelectorAll('.nlsb-topbar-cell')).map((c) => visibleRect(c)),
      // 席の顔(全体が見えているものだけ数える)。説明の行だけ見えて顔が0、を赤にする(12/13 Twitch 実ページ)
      seatFacesFullyVisible: Array.from(document.querySelectorAll('.nlsb-seats .nl-story-userlane-cell')).filter((c) => {
        const full = c.getBoundingClientRect();
        const vis = visibleRect(c);
        return full.height > 0 && vis.height >= full.height - 1 && vis.width >= full.width - 1;
      }).length,
      // 名前は「…」で切れてよいが、順位・点・次までの数は枠からはみ出さない
      boardOverflows: Array.from(document.querySelectorAll('.nlsb-topbar-official, .nlsb-topbar-event')).flatMap((box) => Array.from(box.querySelectorAll('span, button')).filter((x) => x.getBoundingClientRect().width && x.getBoundingClientRect().right > box.getBoundingClientRect().right).map((x) => x.textContent)),
      bottomGap: parseFloat(getComputedStyle(document.querySelector('.nlsb-stage')).paddingBottom),
      stripHeight: strip ? strip.getBoundingClientRect().height : 0,
      viewport: { width: window.innerWidth, height: window.innerHeight }
    };
  });
}

test('会場は窓の大きさに合わせて、部品が重ならず席が見える', async ({ context }) => {
  test.setTimeout(240_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  await sw.evaluate((items) => chrome.storage.local.set(items), seed(Date.now()));
  const page = await context.newPage();
  const problems = [];
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
    await openInlineVenue(page);
    await expect(page.locator('.nlsb-topbar-official')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.nlsb-topbar-event-self')).toContainText('12位', { timeout: 30_000 });
    await expect.poll(async () => page.locator('.nlsb-topbar-cell').count(), { timeout: 30_000 }).toBeGreaterThan(3);
    // 読み上げの案内が長い状態(VOICEVOX が無い PC・GPU の案内あり)にする。実ページの Twitch ではこの分ヘッダーが高く、席が見えなくなった
    await page.evaluate(() => {
      const st = document.querySelector('.nlsb-voice-status');
      if (st) st.textContent = 'いまは PC の声で読んでいます';
      const tip = /** @type {HTMLElement|null} */ (document.querySelector('.nlsb-voice-gpu-tip'));
      if (tip) { tip.hidden = false; tip.textContent = '⚡ 読み上げを速くするには: VOICEVOX の「設定」→「オプション」→「エンジンモード」を「GPU」に(切り替えると VOICEVOX が再起動します)'; }
    });
    await page.waitForTimeout(800); // 入場の動きが落ち着くまで
    const b = await readBoxes(page);
    const at = `${width}x${height}`;

    if (SHOTS) await page.locator('.nlsb-seating').screenshot({ path: path.join(SHOTS, `topbar-${at}.png`) });
    const topRow = [
      { name: 'label', rect: b.label },
      { name: 'official', rect: b.official },
      { name: 'event', rect: b.event },
      ...b.cells.map((rect, i) => ({ name: `cell${i}`, rect }))
    ];
    for (const o of findVenueOverlaps(topRow)) problems.push(`${at} 応援者トップで ${o.a} と ${o.b} が重なる(${o.overlapPx}px²)`);
    for (const text of b.boardOverflows) problems.push(`${at} 順位表の「${text}」が枠からはみ出す`);
    if (!b.cells.some((c) => c.width >= 40)) problems.push(`${at} 応援者トップの顔が1つも見えない`);
    for (const c of findVenueClippings(b.topbarClippings)) {
      problems.push(`${at} 応援者トップの ${c.name} が上下に見切れる`);
    }
    for (const o of findVenueOverlaps([{ name: 'bar', rect: b.bar }, { name: 'compose', rect: b.compose }, { name: 'header', rect: b.header }, { name: 'topbar', rect: b.topbar }, { name: 'seats', rect: b.seats }])) {
      problems.push(`${at} 会場の段で ${o.a} と ${o.b} が重なる`);
    }
    const s = b.seating;
    if (s.y < 0 || s.y + s.height > height + 1 || s.x < 0 || s.x + s.width > width + 1) problems.push(`${at} 会場の箱が窓からはみ出す ${JSON.stringify(s)}`);
    const maxH = resolveVenueBoxMaxHeightPx(height);
    if (s.height > maxH + 2) problems.push(`${at} 箱の高さ ${Math.round(s.height)}px が決まりの ${Math.round(maxH)}px を超える`);
    if (!b.seats || b.seats.height < MIN_SEATS_VISIBLE_PX) problems.push(`${at} 席が見える高さ ${Math.round(b.seats?.height || 0)}px(${MIN_SEATS_VISIBLE_PX}px 未満)`);
    if (b.seatFacesFullyVisible < 1) problems.push(`${at} 席の顔が1つも全部は見えていない`);
    const fit = resolveVenueFit(b.viewport);
    if (b.stripHeight > 26) problems.push(`${at} 数字の帯が1行でない(${Math.round(b.stripHeight)}px)`);
    problems.push(...(await readVenueChromeProblems(page)).map((x) => `${at} ${x}`));
    if ((b.bottomGap <= VENUE_FIT_COMPACT_BOTTOM_GAP_PX) !== (fit === 'compact')) problems.push(`${at} 舞台の下の余白 ${b.bottomGap}px が ${fit} の形でない`);
  }
  expect(problems).toEqual([]);
});

// 2026-12-22 りんく「広かった会場もせまくなったような」・2026-12-23「これに関してはデフォルトですぐだすべきでは？」:
//   ボタンと数字を最初から全部見せる形で、席が狭くならないこと。数字の多い YouTube・声の案内が出ている状態で測る。
const FULL_SIZES = [
  [1920, 1080],
  [1440, 783],
  [1280, 720],
  [885, 783], // りんくのノートPC(YouTube・横の欄を開いた)
  [560, 800]
];
const MIN_SEATS_FULL_PX = 200;
const SHOTS = process.env.VENUE_FIT_SHOTS || '';

/** りんくの画面と同じ中身にする: 数字を多く・PC の声の案内を出す(会場の幅が変わると並べ直す) */
async function fillLikeYoutube(page) {
  await page.evaluate(() => {
    const strip = document.querySelector('.nlsb-stat-strip');
    for (const [label, val] of [['高評価', '3,354'], ['チャンネル登録者', '41.2万人'], ['推定(視聴者の購入額)', '約¥12,300'], ['数え始め', '18:39〜'], ['関連でライブ中', '1件']]) {
      const el = document.createElement('span');
      el.className = 'nlsb-stat';
      el.innerHTML = `<span class="nlsb-stat__label">${label}</span><span class="nlsb-stat__val">${val}</span>`;
      strip.append(el);
    }
    const lag = /** @type {HTMLElement} */ (document.querySelector('.nlsb-voice-lag'));
    lag.hidden = false;
    lag.querySelector('.nlsb-voice-lag__text').textContent = 'いまは PC の声で読んでいます';
    /** @type {HTMLElement} */ (lag.querySelector('.nlsb-voicevox-guide')).hidden = false;
  });
}

/** 開いた箱の中の押せる物・読む物が、窓の中にあって隠れていないか */
function popupProblems(page, sel) {
  return page.evaluate((panelSel) => Array.from(document.querySelectorAll(`${panelSel} > button, ${panelSel} a, ${panelSel} dd`)).filter((el) => {
    const r = el.getBoundingClientRect();
    return !r.width || r.left < 0 || r.top < 0 || r.right > window.innerWidth || r.bottom > window.innerHeight || !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }).map((el) => `${panelSel} の ${el.textContent} が押せない・読めない`), sel);
}

test('数字とボタンが多くても席は広いままで、入らない分はメニューから使える', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  // 見守り機能の案内は選ぶまでの一度だけ場所を使う。選んだあとの、ふだんの広さで測る(案内が出ている間の席はすぐ上の試験が見る)
  await sw.evaluate((items) => chrome.storage.local.set(items), { ...seed(Date.now()), nls_mood_show_negative_comments_v1: true });
  const page = await context.newPage();
  const problems = [];
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  await expect(page.locator('.nlsb-topbar-official')).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => page.locator('.nlsb-topbar-cell').count(), { timeout: 30_000 }).toBeGreaterThan(3);
  // Twitch や ABEMA のように、ページが先に Esc を止めても、開いた箱は閉じる
  await page.evaluate(() => document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true));
  for (const [width, height] of FULL_SIZES) {
    const at = `${width}x${height}`;
    const shot = async (/** @type {string} */ name) => {
      if (!SHOTS) return;
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `venue-${name}-${at}.png`) });
    };
    await page.locator('.nlsb-stat-strip .nlsb-stat:not([data-stat])').evaluateAll((els) => els.forEach((e) => e.remove()));
    await fillLikeYoutube(page);
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(600);
    await shot('full');
    problems.push(...(await readVenueChromeProblems(page)).map((x) => `${at} ${x}`));
    const b = await readBoxes(page);
    console.log(`${at} 席 ${Math.round(b.seats.height)}px・全部見える顔 ${b.seatFacesFullyVisible}`);
    if (b.seats.height < MIN_SEATS_FULL_PX) problems.push(`${at} 席が ${Math.round(b.seats.height)}px(${MIN_SEATS_FULL_PX}px 未満)`);
    if (b.seatFacesFullyVisible < 5) problems.push(`${at} 全部見える席の顔が ${b.seatFacesFullyVisible}`);

    await page.locator('.nlsb-voice-note-btn').click();
    await expect(page.locator('.nlsb-voice-note')).toContainText('VOICEVOX（無料）');
    await expect(page.locator('.nlsb-voice-note').getByRole('link', { name: '公式サイトから入手' })).toHaveAttribute('href', 'https://voicevox.hiroshiba.jp/');
    problems.push(...(await popupProblems(page, '.nlsb-voice-note')).map((x) => `${at} ${x}`));
    await page.keyboard.press('Escape');
    await expect(page.locator('.nlsb-voice-note')).toBeHidden();

    // どの数字も、1行の中かメニューのどちらかにある
    const lost = await page.evaluate(() => {
      const strip = document.querySelector('.nlsb-stat-strip').getBoundingClientRect();
      const listed = Array.from(document.querySelectorAll('.nlsb-menu-stats dt')).map((e) => e.textContent);
      return Array.from(document.querySelectorAll('.nlsb-stat:not([hidden])')).filter((el) => {
        const r = el.getBoundingClientRect();
        return (r.bottom > strip.bottom + 1 || r.right > strip.right + 1) && !listed.includes(el.querySelector('.nlsb-stat__label').textContent);
      }).map((el) => el.textContent);
    });
    for (const text of lost) problems.push(`${at} ${text} がどこにも出ていない`);
    const menuBtn = page.locator('.nlsb-menu-btn');
    if (await menuBtn.isVisible()) {
      await menuBtn.click();
      await shot('menu');
      problems.push(...(await popupProblems(page, '.nlsb-menu')).map((x) => `${at} ${x}`));
      // Esc はメニューだけを閉じ、会場は残る
      await page.keyboard.press('Escape');
      await expect(page.locator('.nlsb-menu')).toBeHidden();
      await expect(page.locator('.nlsb-seating')).toBeVisible();
    }
  }
  expect(problems).toEqual([]);

  // 本物のふわっち(560x800・参加者0人でギフトの段だけある時): 段が説明の長さまで広がって中央に寄り、左が切れていた
  const spill = await page.locator('.nlsb-seats').evaluate((seats) => {
    const was = seats.className;
    seats.classList.remove('nlsb-mode-vip');
    seats.classList.add('nlsb-mode-empty');
    const box = seats.getBoundingClientRect();
    const out = Array.from(seats.querySelectorAll('.nlsb-venue-lane-stack, .nl-story-userlane-tier-wrap')).map((e) => e.getBoundingClientRect())
      .filter((r) => r.width && (r.left < box.left || r.right > box.right)).map((r) => [Math.round(r.left), Math.round(r.right)]);
    seats.className = was;
    return out;
  });
  expect(spill).toEqual([]);

  // メニューの「参加者」から一覧が開き、メニューは閉じる(いまは 560px の窓)
  await page.locator('.nlsb-menu-btn').click();
  await page.locator('.nlsb-menu').getByRole('button', { name: '参加者' }).click();
  await expect(page.locator('.nlsb-menu')).toBeHidden();
  await expect(page.locator('.nlsb-roster-panel').filter({ hasText: 'ユーザー' }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  // 閉じるは、何も開かないまま押せる
  await page.locator('.nlsb-close-btn').click();
  await expect(page.locator('.nlsb-seating')).toBeHidden();
});

// 2026-12-22 りんく「POPもひらいたとき、会場の実なども見やすさを調整したほうがいいかも?」
test('横の欄(POP)を開いている間は、同じ数字を会場で繰り返さず席に回す。閉じると戻る', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  // 席の動かし方の案内は初めの一度だけ1行を使う。動かしたあとの、ふだんの広さで比べる
  await sw.evaluate((items) => chrome.storage.local.set(items), { ...seed(Date.now()), nls_venue_scroll_hint_seen: true });
  const page = await context.newPage();
  await page.setViewportSize({ width: 702, height: 783 }); // りんくのスクショ(POP を広げた YouTube)
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  await expect.poll(async () => page.locator('.nlsb-topbar-cell').count(), { timeout: 30_000 }).toBeGreaterThan(3);
  const root = page.locator('.nlsb-root');
  const strip = page.locator('.nlsb-stat-strip');
  const mood = page.locator('.nlsb-bar > .nlsb-atm');
  const shot = async (/** @type {string} */ name) => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, `venue-${name}-702x783.png`) });
  };
  await page.waitForTimeout(800);
  await expect(strip).toBeVisible();
  await expect(mood).toBeVisible();
  // 狭い会場でも、場の空気の言葉は切れずに読める
  for (const width of [480, 560, 702]) {
    await page.setViewportSize({ width, height: 783 });
    // ゲージの中身は描き直しで差し替わる。中の部品をつかんで測ると外れた部品の 0px を読むので、外枠から毎回探して測る
    await expect.poll(() => mood.evaluate((el) => {
      const temp = /** @type {HTMLElement} */ (el.querySelector('.nlsb-atm__temp'));
      return { shown: temp.clientWidth > 20, cut: temp.scrollWidth - temp.clientWidth, thermo: (el.querySelector('.nlsb-atm__thermo')?.clientWidth || 0) >= 60 };
    }), { message: `幅${width}` }).toEqual({ shown: true, cut: 0, thermo: true });
    if (SHOTS) await page.locator('.nlsb-bar').screenshot({ path: path.join(SHOTS, `bar-${width}.png`) });
  }
  const before = await readBoxes(page);
  await shot('pop-closed');

  // 横の欄の本物のページを同じウィンドウに開き、会場のタブを前に戻す(横の欄は「前に出ているタブ」へつなぐ)
  const panel = await context.newPage();
  await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`);
  await page.bringToFront();
  await expect(root).toHaveClass(/nlsb-panel-open/, { timeout: 10_000 });
  await expect(strip).toBeHidden();
  await expect(mood).toBeHidden();
  await page.waitForTimeout(800);
  const during = await readBoxes(page);
  await shot('pop-open');
  console.log(`702x783 席 POP なし ${Math.round(before.seats.height)}px(顔 ${before.seatFacesFullyVisible}) / POP あり ${Math.round(during.seats.height)}px(顔 ${during.seatFacesFullyVisible})`);
  expect(during.seats.height).toBeGreaterThan(before.seats.height + 20);
  expect(during.seatFacesFullyVisible).toBeGreaterThanOrEqual(before.seatFacesFullyVisible);

  // 応援者トップと席の間に、映像がのぞくすき間を作らない
  const gap = await page.evaluate(() => {
    const top = document.querySelector('.nlsb-toprow')?.getBoundingClientRect().bottom ?? NaN;
    return (document.querySelector('.nlsb-seats .nl-story-userlane-guide__line')?.getBoundingClientRect().top ?? NaN) - top;
  });
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(8);

  // ページを開き直しても、横の欄が開いていれば印が付く
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(root).toHaveClass(/nlsb-panel-open/, { timeout: 15_000 });

  await panel.close();
  await expect(root).not.toHaveClass(/nlsb-panel-open/, { timeout: 10_000 });
});

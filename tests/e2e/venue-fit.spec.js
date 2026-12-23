/**
 * 会場を窓の大きさに合わせる(2026-12-10 りんく「会場モードに位置とかたかさをウィンドサイズでちょうせいしたほうがいいかも?」)を
 * 【実ブラウザで・いくつもの窓の大きさで】確かめる計器。退化したら重なった部品の名前で赤になる。
 *   - 応援者トップの顔(見えている部分)・見出し・公式ランキングが重ならない(狭い窓で顔が公式の下に潜っていた)
 *   - ヘッダー・応援者トップ・席の3段が重ならず、箱が窓の中に収まる
 *   - 席が見える高さが残る(低い窓でヘッダーだけで埋まっていた)
 *   - 箱の高さが決まり(venueFit.js の resolveVenueBoxMaxHeightPx)を超えない
 *   - 数字の帯はどの窓でも1行・低い窓や狭い窓では詰めた形になっている
 *   - 「ほか」を開いても席の場所が残る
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
    [`nls_koken_api_contrib_${LV}`]: { liveId: LV, rows: [1, 2, 3].map((r) => ({ rank: r, name: `とてもながいなまえのおうえんしゃさん${r}`, contribution: 1000 * r })) }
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
      header: one('.nlsb-header'),
      topbar: one('.nlsb-topbar'),
      label: one('.nlsb-topbar-label'),
      official: one('.nlsb-topbar-official'),
      topbarClippings: Array.from(document.querySelectorAll('.nlsb-topbar-label, .nlsb-topbar-official, .nlsb-topbar-cell')).map((el, i) => ({
        name: el.classList.contains('nlsb-topbar-label') ? 'label' : el.classList.contains('nlsb-topbar-official') ? 'official' : `cell${i}`,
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
      bottomGap: parseFloat(getComputedStyle(document.querySelector('.nlsb-stage')).paddingBottom),
      stripWrap: strip ? getComputedStyle(strip).flexWrap : '',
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
    await expect.poll(async () => page.locator('.nlsb-topbar-cell').count(), { timeout: 30_000 }).toBeGreaterThan(3);
    // 読み上げの案内が長い状態(VOICEVOX が無い PC・GPU の案内あり)にする。実ページの Twitch ではこの分ヘッダーが高く、席が見えなくなった
    await page.evaluate(() => {
      const st = document.querySelector('.nlsb-voice-status');
      if (st) st.textContent = 'VOICEVOX が見つからないので、いまは PC の声で読んでいます。VOICEVOX を起動すると自動でその声に切り替わります';
      const tip = /** @type {HTMLElement|null} */ (document.querySelector('.nlsb-voice-gpu-tip'));
      if (tip) { tip.hidden = false; tip.textContent = '⚡ 読み上げを速くするには: VOICEVOX の「設定」→「オプション」→「エンジンモード」を「GPU」に(切り替えると VOICEVOX が再起動します)'; }
    });
    await page.waitForTimeout(800); // 入場の動きが落ち着くまで
    const b = await readBoxes(page);
    const at = `${width}x${height}`;

    const topRow = [
      { name: 'label', rect: b.label },
      { name: 'official', rect: b.official },
      ...b.cells.map((rect, i) => ({ name: `cell${i}`, rect }))
    ];
    for (const o of findVenueOverlaps(topRow)) problems.push(`${at} 応援者トップで ${o.a} と ${o.b} が重なる(${o.overlapPx}px²)`);
    for (const c of findVenueClippings(b.topbarClippings)) {
      problems.push(`${at} 応援者トップの ${c.name} が上下に見切れる`);
    }
    for (const o of findVenueOverlaps([{ name: 'header', rect: b.header }, { name: 'topbar', rect: b.topbar }, { name: 'seats', rect: b.seats }])) {
      problems.push(`${at} 会場の段で ${o.a} と ${o.b} が重なる`);
    }
    const s = b.seating;
    if (s.y < 0 || s.y + s.height > height + 1 || s.x < 0 || s.x + s.width > width + 1) problems.push(`${at} 会場の箱が窓からはみ出す ${JSON.stringify(s)}`);
    const maxH = resolveVenueBoxMaxHeightPx(height);
    if (s.height > maxH + 2) problems.push(`${at} 箱の高さ ${Math.round(s.height)}px が決まりの ${Math.round(maxH)}px を超える`);
    if (!b.seats || b.seats.height < MIN_SEATS_VISIBLE_PX) problems.push(`${at} 席が見える高さ ${Math.round(b.seats?.height || 0)}px(${MIN_SEATS_VISIBLE_PX}px 未満)`);
    if (b.seatFacesFullyVisible < 1) problems.push(`${at} 席の顔が1つも全部は見えていない`);
    const fit = resolveVenueFit(b.viewport);
    if (b.stripWrap !== 'nowrap') problems.push(`${at} 数字の帯が1行でない(${b.stripWrap})`);
    if ((b.bottomGap <= VENUE_FIT_COMPACT_BOTTOM_GAP_PX) !== (fit === 'compact')) problems.push(`${at} 舞台の下の余白 ${b.bottomGap}px が ${fit} の形でない`);
  }
  expect(problems).toEqual([]);
});

// 2026-12-22 りんく「広かった会場もせまくなったような」: 上の試験は「ほか」をしまった形だけを見ていた。
//   開いたことを覚えるので一度開くと次からも開いたまま。数字2行・案内2行・ボタン2行が並び、席は 73px しか残らなかった。
const OPEN_SIZES = [
  [885, 783], // りんくのスクショ(YouTube・横の欄を開いたノートPC)
  [560, 800],
  [1280, 720],
  [1920, 1080]
];
/** 「ほか」を開いたときに席へ残す高さ(顔2段と段の説明が見える) */
const MIN_SEATS_WHEN_OPEN_PX = 130;
const SHOTS = process.env.VENUE_FIT_SHOTS || '';

/** りんくの画面と同じ中身にする: YouTube の数字7つ・PC の声の案内と VOICEVOX の入手先 */
async function fillLikeYoutube(page) {
  await page.evaluate(() => {
    const strip = document.querySelector('.nlsb-stat-strip');
    for (const t of ['経過 93時間22分', '高評価 3,354', 'チャンネル登録者 41.2万人', '数え始め 18:39〜', '関連でライブ中 1件']) {
      const el = document.createElement('span');
      el.className = 'nlsb-stat';
      el.textContent = t;
      strip.append(el);
    }
    const lag = /** @type {HTMLElement} */ (document.querySelector('.nlsb-voice-lag'));
    lag.hidden = false;
    lag.innerHTML = '<span class="nlsb-voice-lag__text">VOICEVOX が見つからないので、いまは PC の声で読んでいます。VOICEVOX を起動すると自動でその声に切り替わります</span><span class="nlsb-voicevox-guide"><span>VOICEVOX は無料で使えます</span><a href="#x">公式サイトから入手</a><button type="button">閉じる</button></span>';
  });
}

test('「ほか」を開いても席の場所は残り、会場を開き直すとしまった形から始まる', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  // 前の版で「開いたまま」を覚えた PC でも、しまった形から始まる
  await sw.evaluate((items) => chrome.storage.local.set(items), { ...seed(Date.now()), nls_venue_header_extras_v1: true });
  const page = await context.newPage();
  const problems = [];
  for (const [width, height] of OPEN_SIZES) {
    const at = `${width}x${height}`;
    const shot = async (/** @type {string} */ name) => {
      if (!SHOTS) return;
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `venue-${name}-${at}.png`) });
    };
    await page.setViewportSize({ width, height });
    await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
    await openInlineVenue(page);
    await expect(page.locator('.nlsb-topbar-official')).toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => page.locator('.nlsb-topbar-cell').count(), { timeout: 30_000 }).toBeGreaterThan(3);
    await page.waitForTimeout(800);
    await expect(page.locator('.nlsb-seating')).not.toHaveClass(/is-extras-open/);
    await shot('closed');
    const closed = await readBoxes(page);
    problems.push(...(await readVenueChromeProblems(page)).map((x) => `${at} ${x}`));
    await page.locator('.nlsb-header-fold').click();
    await fillLikeYoutube(page);
    await page.waitForTimeout(300);
    await shot('open');
    const b = await readBoxes(page);
    console.log(`${at} 席 しまった形 ${Math.round(closed.seats.height)}px / 開いた形 ${Math.round(b.seats.height)}px(下の段 ${Math.round(b.header.height)}px)`);
    if (b.seats.height < MIN_SEATS_WHEN_OPEN_PX) problems.push(`${at} 「ほか」を開くと席が ${Math.round(b.seats.height)}px(${MIN_SEATS_WHEN_OPEN_PX}px 未満)`);
    if (b.seatFacesFullyVisible < 1) problems.push(`${at} 「ほか」を開くと席の顔が1つも全部は見えない`);
    const box = await page.locator('.nlsb-header').boundingBox();
    for (const sel of ['.nlsb-voicevox-guide a', '.nlsb-voicevox-guide button']) {
      const r = await page.locator(`.nlsb-header ${sel}`).boundingBox();
      if (!r || r.x < box.x || r.x + r.width > box.x + box.width + 1 || r.y + r.height > box.y + box.height + 1) problems.push(`${at} ${sel} が段からはみ出して押せない`);
    }
  }
  expect(problems).toEqual([]);
  // 再読み込みせず、閉じるボタンで閉じて開き直しても同じ
  await page.locator('.nlsb-toprow .nlsb-close-btn').click();
  await openInlineVenue(page);
  await expect(page.locator('.nlsb-seating')).not.toHaveClass(/is-extras-open/);
});

// 2026-12-22 りんく「POPもひらいたとき、会場の実なども見やすさを調整したほうがいいかも?」
test('横の欄(POP)を開いている間は、同じ数字を会場で繰り返さず席に回す。閉じると戻る', async ({ context }) => {
  test.setTimeout(120_000);
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  await sw.evaluate((items) => chrome.storage.local.set(items), seed(Date.now()));
  const page = await context.newPage();
  await page.setViewportSize({ width: 702, height: 783 }); // りんくのスクショ(POP を広げた YouTube)
  await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
  await openInlineVenue(page);
  await expect.poll(async () => page.locator('.nlsb-topbar-cell').count(), { timeout: 30_000 }).toBeGreaterThan(3);
  await page.locator('.nlsb-header-fold').click();
  await fillLikeYoutube(page);
  const root = page.locator('.nlsb-root');
  const strip = page.locator('.nlsb-stat-strip');
  const mood = page.locator('.nlsb-seating > .nlsb-atm');
  const shot = async (/** @type {string} */ name) => {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, `venue-${name}-702x783.png`) });
  };
  await page.waitForTimeout(800);
  await expect(strip).toBeVisible();
  await expect(mood).toBeVisible();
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
  expect(during.seats.height).toBeGreaterThan(before.seats.height + 40);
  expect(during.seatFacesFullyVisible).toBeGreaterThan(before.seatFacesFullyVisible);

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

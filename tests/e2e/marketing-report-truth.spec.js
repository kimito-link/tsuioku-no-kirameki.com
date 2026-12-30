// marketing-report-truth.spec.js — マーケHTML(分析レポート)が正しく出るかの計器(2026-12-23 りんく「クロムはレポートがただしくでるかも計器にくわえて」)。
//   本物の拡張の書き出しページを開き、ダウンロードされた HTML を開いて、記録した数と見比べる。
//   全サービスのライブと動画・録画、無料とサポーターの出し分けを通す。
//   新しい章を足したときは CHAPTER_CHECKS に1つ足す(章が正本の並びに入った時点から見る)。
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { test, expect } from './fixtures.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';
import { OPERATOR_SECTION_ORDER } from '../../src/lib/marketingOperatorReport.js';
import { giftAmountText, marketingViewFor } from '../../src/lib/platform/marketingPlatformPlan.js';
import { KEY_COMMENTER_FOLLOW_CACHE, KEY_COMMENTER_FOLLOWING_LIST_CACHE, KEY_COMMENTER_FOLLOWING_LIST_CONSENT, KEY_MARKETING_EXPORT_MASK_LABELS, KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_YT_VIDEO_WATCH_CARD } from '../../src/lib/storageKeys.js';
import { maskLabelForShare } from '../../src/lib/privacyDisplay.js';
import { KEY_SUPPORTER_FIRST_SEEN_AT } from '../../src/lib/supporterAccess.js';
import { INFLUENCE_CACHE_KEY, influenceKeysForPerson } from '../../src/lib/influentialViewer.js';
import { reportFollowerNoun } from '../../src/lib/reportInfluence.js';
import { broadcastProgramLabel, compactBroadcastLabel } from '../../src/lib/broadcastSessionRows.js';

/** 人の ID がそのまま載っているか。時刻など、もっと長い数字の一部は数えない */
const idPattern = (id) => new RegExp(`(?<!\\d)${id}(?!\\d)`);
/** 1人ずつのコメントの数。いちばん多い人が1人に決まるよう、全部違う数にする */
const COUNTS = [10, 8, 7, 5, 4, 3, 2, 1];
const COMMENTS = COUNTS.reduce((a, b) => a + b, 0);
/** [人, 額]。9人目はギフトだけの人 */
const GIFTS = [[1, 500], [2, 1200], [9, 300]];
const PEOPLE = COUNTS.length + 1;

/** platform, 配信の鍵, ギフトの通貨, 人の ID */
const LIVES = [
  ['youtube', 'abcdEFGH123', 'JPY', (n) => `UCtestperson00000000000${n}`],
  ['twitch', 'tw.testchan.41234567890', 'BITS', (n) => `tw:100${n}`],
  ['kick', 'kk.testkick.9001', 'KICKS', (n) => `kk:200${n}`],
  ['tiktok', 'tt.some.user.7571234567890123456', 'TTCOIN', (n) => `tt:300${n}`],
  ['whowatch', 'ww.24680.42', 'WWPT', (n) => `ww:400${n}`],
  ['showroom', 'sr.test_room.98765', 'SRPT', (n) => `sr:500${n}`],
  ['mixch', 'mx.1234567.888001', 'MXCOIN', (n) => `mx:600${n}`],
  ['twitcasting', 'tc.c:hostuser.842841215', 'TCSCORE', (n) => `tc:c:fan${n}`],
  ['abema', 'ab.n-abema-news.slot1', '', (n) => `ab:700${n}`],
];
/** platform, 鍵, 種類, 人の ID, カードを置く場所 */
const VIDEOS = [
  ['niconico', 'sm12345678', 'video', (n) => `9100${n}`, KEY_NICO_VIDEO_WATCH_CARD],
  ['youtube', 'vidEFGH1234', 'video', (n) => `UCtestperson00000000000${n}`, KEY_YT_VIDEO_WATCH_CARD],
  ['twitch', 'twvod:2345678901', 'live_replay', (n) => `tw:100${n}`, KEY_VOD_VIDEO_WATCH_CARD],
  ['kick', 'kkvod:testkick:abcd-1234', 'live_replay', (n) => `kk:200${n}`, KEY_VOD_VIDEO_WATCH_CARD],
  ['twitcasting', 'tcvod:hostuser:842841215', 'live_replay', (n) => `tc:c:fan${n}`, KEY_VOD_VIDEO_WATCH_CARD],
  ['tiktok', 'ttvod:someuser:7571234567890123456', 'video', (n) => `tt:300${n}`, KEY_VOD_VIDEO_WATCH_CARD],
  ['instagram', 'igpost:DAbcDEfgh12', 'video', (n) => `ig:300${n}`, KEY_VOD_VIDEO_WATCH_CARD],
];

/** 利用者に見せない言葉。値の欠けと、作り手の言葉 */
const FORBIDDEN = /undefined|NaN|\[object|NDGR|koken|giftUsers|capturedAt|commentNo|sub-app|totalCounts|将来有料|lv9\d{11}/;

/** その人が何件目に書くかを混ぜた並び(同じ人が続かない) */
function commentPlan() {
  const left = [...COUNTS];
  const plan = [];
  while (left.some((n) => n > 0)) left.forEach((n, p) => { if (n > 0) { left[p] -= 1; plan.push(p + 1); } });
  return plan;
}

async function openHelper(context) {
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const base = sw.url().replace(/\/[^/]*$/, '');
  await context.route(/^https?:/, (r) => r.abort());
  const helper = await context.newPage();
  await helper.goto(`${base}/status.html`);
  await seedFollowers(helper);
  return { base, helper };
}

/** その人のフォロワー(登録者)の数。コメントの多い順とは逆に並ぶ */
const followersOf = (p) => p * 2000;

/** 影響力の人数の控え。横の欄や会場が2日前に読んだ形(読んでから24時間でレポートから人数が消えていた・2026-12-27) */
async function seedFollowers(helper) {
  const persons = [...LIVES.map((x) => x[3]), ...VIDEOS.map((x) => x[3])];
  const cache = {};
  for (const person of persons) for (let p = 1; p <= COUNTS.length; p += 1) {
    for (const key of influenceKeysForPerson({ userId: person(p) })) cache[key] = { count: followersOf(p), at: Date.now() - 2 * 86_400_000 };
  }
  await helper.evaluate((bag) => chrome.storage.local.set(bag), { [INFLUENCE_CACHE_KEY]: cache });
}

/** 本人の顔の画像。ギフトだけの人(9人目)にもある */
const faceOf = (svc, p) => `https://faces.${svc}.example/${p}.png`;

/** メディアキットの章の材料(横の欄が1分ごとに控える配信の行)。拡張の部品と同じ形の DB に書く */
async function seedSummary(helper, liveId, row) {
  await helper.evaluate(async ({ names, rows }) => {
    for (const name of names) {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => {
          const s = req.result.createObjectStore('samples', { keyPath: 'id', autoIncrement: true });
          s.createIndex('byLiveCaptured', ['liveId', 'capturedAt']);
          s.createIndex('byCapturedAt', 'capturedAt');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const tx = db.transaction('samples', 'readwrite');
      for (const r of rows) tx.objectStore('samples').add(r);
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
      db.close();
    }
  }, {
    names: ['nls_broadcast_summary_v1', 'ytm:nls_broadcast_summary_v1'],
    rows: [600_000, 60_000].map((ago) => ({ liveId, capturedAt: Date.now() - ago, commentStorageCount: COMMENTS, ...row })),
  });
}

/** ニコ生以外のライブ。本物と同じ入口(YT_CHAT_ITEMS)から記録する */
async function seedForeignLive(helper, [svc, key, currency, person]) {
  const now = Date.now();
  const row = (id, p, extra) => ({ id: `${svc}-${id}`, channelId: person(p), name: `応援${p}`, text: '', kind: 'text', amount: 0, currency: '', iconUrl: faceOf(svc, p), badges: [], ts: '', ...extra });
  const items = commentPlan().map((p, i) => row(i, p, { text: `こんばんは${i}`, postedAtMs: now - 600_000 + i * 10_000 }));
  if (currency) {
    GIFTS.forEach(([p, amount], g) => items.push(row(`g${g}`, p, {
      kind: 'superchat', amount, currency, postedAtMs: now - 100_000 + g * 1000,
      ...(currency === 'JPY' ? { amountText: `￥${amount}` } : { text: `ギフト${g}` }),
    })));
    // 金額の出ない応援(メンバー加入)。YouTube だけ
    if (svc === 'youtube') items.push(row('m', 3, { kind: 'membership', text: 'メンバーになりました', postedAtMs: now - 50_000 }));
  }
  await helper.evaluate((payload) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload }), { videoId: key, items });
  const lv = computePseudoLvForVideoId(key);
  await seedSummary(helper, lv, { broadcasterName: '配信者テスト', broadcasterIconUrl: faceOf(svc, 'caster') });
  return { page: 'yt-marketing-export.html', id: lv };
}

/** 公式のギフト履歴が読めたとき。保存済みの GIFTS と同じ3件を返す(読めないと「一部を読み込めなかった」の知らせと「もう一度作る」が出る) */
async function routeGiftHistory(context) {
  const histories = GIFTS.map(([p, point], g) => ({
    id: `k${g}`, itemName: `花${g}`, supporterName: `応援${p}`, supporterId: `9100${p}`, point, contributionPoint: point * 10, publishedAt: Math.floor(Date.now() / 1000) - 60 * (g + 1),
  }));
  await context.route(/api\.koken\.nicovideo\.jp\/.*\/histories/, (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ meta: { status: 200 }, data: { histories } }),
  }));
}

async function seedNicoLive(helper) {
  const lv = 'lv350000001';
  const now = Date.now();
  const start = now - 600_000;
  const comments = commentPlan().map((p, i) => ({
    id: `n${i}`, liveId: lv, commentNo: String(i + 1), text: `こんばんは${i}`, userId: `9100${p}`, nickname: `応援${p}`, capturedAt: start + i * 10_000,
  }));
  const history = GIFTS.map(([p, points], g) => ({
    itemName: `花${g}`, senderName: `応援${p}`, points, time: `0:0${g + 1}:00`, sortKey: (g + 1) * 60, thumbnailUrl: '', senderAvatarUrl: '',
    userId: `9100${p}`, kokenHistoryId: `k${g}`, publishedAt: Math.floor((start + (g + 1) * 60_000) / 1000), contribution: points * 10,
  }));
  const total = GIFTS.reduce((n, [, a]) => n + a, 0);
  await helper.evaluate((bag) => chrome.storage.local.set(bag), {
    [`nls_comments_${lv}`]: comments,
    [`nls_gift_subapp_history_${lv}`]: { liveId: lv, capturedAt: now, source: 'koken-api', history, totalCounts: [], officialTotalPoint: total, officialRemaining: 0 },
    [`nls_gift_users_${lv}`]: GIFTS.map(([p]) => ({ userId: `9100${p}`, nickname: `応援${p}`, capturedAt: now, throwCount: 1 })),
  });
  await seedSummary(helper, lv, { broadcasterName: '配信者テスト', broadcasterUserId: '91009' });
  return { page: 'marketing-export.html', id: lv };
}

/** 動画・録画。横の欄が保存する動画のカードから書き出す */
async function seedVideo(helper, [platform, key, kind, person, storageKey]) {
  const now = Date.now();
  const videoRows = commentPlan().map((p, i) => ({
    id: `v${i}`, channelId: person(p), name: `応援${p}`, text: `こんばんは${i}`, kind: 'text', platform, postedAtMs: now - 86_400_000 + i * 10_000, recordedAt: now,
  }));
  const card = {
    platform, kind, contentKind: kind, videoRows, behavior: { rows: [] },
    facts: { platform, contentKind: kind, viewCount: 1234, commentCount: COMMENTS, title: 'テスト動画' },
    head: { title: 'テスト動画', channelName: '配信者テスト' }, title: 'テスト動画', ownerName: '配信者テスト',
  };
  await helper.evaluate((bag) => chrome.storage.local.set(bag), { [storageKey]: { identityKey: key, videoId: key, at: now, card } });
  return platform === 'niconico'
    ? { page: 'marketing-export.html', id: key }
    : { page: 'yt-marketing-export.html', id: computePseudoLvForVideoId(key) };
}

/** 書き出して、ダウンロードされた HTML を新しいタブで開く */
async function exportReport(context, base, target, testInfo) {
  const page = await context.newPage();
  const waiting = page.waitForEvent('download', { timeout: 60_000 });
  await page.goto(`${base}/${target.page}?lv=${target.id}`);
  const file = testInfo.outputPath('report.html');
  const download = await waiting;
  await download.saveAs(file);
  expect((await fs.stat(file)).size).toBeGreaterThan(10_000);
  // 利用者のフォルダに残る名前。内部の番号を出さない
  expect(download.suggestedFilename()).toMatch(/^\d{4}-\d{2}-\d{2}_.+_marketing\.html$/);
  expect(download.suggestedFilename()).not.toMatch(FORBIDDEN);
  const report = await context.newPage();
  await report.setViewportSize({ width: 1200, height: 900 });
  await report.goto(pathToFileURL(file).href);
  await report.addStyleTag({ content: '*{content-visibility:visible!important}' });
  await report.locator('details').evaluateAll((xs) => xs.forEach((x) => { x.open = true; }));
  await expect(report.locator('#nl-marketing-export-v1')).toHaveCount(1);
  return report;
}

/** 言葉・空の章・目次・横のはみ出し。どのレポートでも同じ */
async function checkShape(report) {
  const seen = await report.evaluate(() => {
    const empty = [...document.querySelectorAll('section.mkt-section')].filter((s) => {
      const copy = /** @type {HTMLElement} */ (s.cloneNode(true));
      copy.querySelectorAll('h1,h2,script,style').forEach((x) => x.remove());
      return !copy.textContent.trim() && !s.querySelector('svg,img');
    }).map((s) => s.id || s.className);
    const dead = [...document.querySelectorAll('.mkt-toc a')].map((a) => a.getAttribute('href') || '').filter((h) => !document.getElementById(h.slice(1)));
    return { text: document.body.innerText, empty, dead, toc: document.querySelectorAll('.mkt-toc a').length };
  });
  expect(seen.empty, '見出しだけの章').toEqual([]);
  expect(seen.dead, '行き先の無い目次').toEqual([]);
  expect(seen.toc).toBeGreaterThan(5);
  const bad = seen.text.split('\n').filter((l) => FORBIDDEN.test(l)).slice(0, 5);
  expect(bad, '利用者に見せない言葉').toEqual([]);
  for (const width of [1200, 390]) {
    await report.setViewportSize({ width, height: 900 });
    const over = await report.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `幅 ${width} の横のはみ出し`).toBeLessThanOrEqual(1);
  }
  await report.setViewportSize({ width: 1200, height: 900 });
  return seen.text;
}

/** 記録した数とレポートの数。gifts=ギフトの記録があるか */
async function checkNumbers(report, view, gifts) {
  const joins = gifts && view?.id === 'youtube' ? 1 : 0;
  const people = gifts ? PEOPLE : COUNTS.length;
  const data = JSON.parse(await report.locator('#nl-marketing-export-v1').textContent() || '{}');
  expect(data.report.totalComments, 'コメントの件数').toBe(COMMENTS);

  const top = report.locator('#mkt-top-users tbody tr');
  await expect(top, 'コメントした人の数').toHaveCount(COUNTS.length);
  for (const [i, n] of COUNTS.entries()) {
    await expect(top.nth(i), `${i + 1}番目の人`).toContainText(`応援${i + 1}`);
    await expect(top.nth(i)).toContainText(String(n));
  }

  // 応援者の一覧。コメントとギフトの両方がある人も1行。ギフトの無い Instagram の投稿には出さず、よく書いてくれた人の表だけにする
  const cheer = await report.locator('#mkt-supporter-chikuran tbody tr').evaluateAll((trs) => trs.map((tr) => ({
    name: tr.querySelector('[data-label="応援者"]')?.textContent.trim() || '',
    comments: Number(tr.querySelector('[data-label="コメント"]')?.textContent),
  })));
  if (view?.id === 'instagram') { expect(cheer.length, '投稿には応援者の一覧を出さない').toBe(0); return; }
  expect(cheer.length, '応援者の人数').toBe(people);
  for (const [i, n] of COUNTS.entries()) expect(cheer.filter((r) => r.name.includes(`応援${i + 1}`)).map((r) => r.comments)).toEqual([n]);

  if (!gifts) return;
  const amounts = [...GIFTS].sort((a, b) => b[1] - a[1]).map(([p, a]) => [`応援${p}`, giftAmountText(a, view)]);
  const total = giftAmountText(GIFTS.reduce((n, [, a]) => n + a, 0), view);
  const ledger = report.locator('#mkt-gift-ledger');
  await expect(ledger).toContainText(`投げ ${GIFTS.length + joins} 件 / 合計 ${total} / 送り主 ${GIFTS.length + joins} 名`);
  const senders = ledger.locator('.mkt-gift-sender-table > tbody > tr');
  await expect(senders).toHaveCount(GIFTS.length + joins);
  for (const [i, [name, amount]] of amounts.entries()) {
    await expect(senders.nth(i)).toContainText(name);
    await expect(senders.nth(i)).toContainText(amount);
  }
  const throws = ledger.locator('.mkt-gift-ledger-table tbody tr');
  await expect(throws).toHaveCount(GIFTS.length + joins);
  expect(await throws.locator('[data-label="時刻"]').allTextContents()).not.toContain('—');
  // 見出しの列と中身の列の数が合う
  expect(await throws.first().locator('td').count()).toBe(await ledger.locator('.mkt-gift-ledger-table th').count());

  // 「時刻」はコメントの表と同じ時計の時刻(配信開始からの経過時間でない)
  for (const t of await ledger.locator('.mkt-gift-ledger-time').allTextContents()) expect(t).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  const both = report.locator('#mkt-supporters-gifts');
  await expect(both).toContainText(`${people}名(うちギフト ${GIFTS.length + joins}名)・コメント ${COMMENTS}件・ギフト合計 ${total}`);
  await expect(both.locator('details.mkt-sg').filter({ hasText: '応援1' }).first()).toContainText(`コメント ${COUNTS[0]} 件 ／ ギフト 1 回・${giftAmountText(500, view)}`);

  // サービスの単位以外の pt を混ぜない
  if (view && view.pointUnit !== 'pt') {
    const stray = (await report.locator('#mkt-gift-deep,#mkt-gift-ledger,#mkt-supporters-gifts,#mkt-gift-moments,#mkt-supporter-chikuran').allInnerTexts())
      .join('\n').split('\n').filter((l) => /\d ?pt\b|(^|\s)pt(\s|$)/.test(l));
    expect(stray, 'ほかのサービスの単位').toEqual([]);
  }
}

/** 章ごとの検査。鍵は正本の並び(OPERATOR_SECTION_ORDER)の名前 */
const CHAPTER_CHECKS = {
  // 見本は約6分の記録なので、時間帯(動画は日)は1つだけ。比べる相手が無いのに「いちばん多い」と言わない。
  peaks: async (report) => {
    const section = report.locator('#mkt-op-peaks');
    const isVideo = (await section.innerText()).includes('コメントが集まった日');
    const bars = await section.locator('.mkt-op-bar').count();
    // 動画の見本が日をまたぐ時刻に走ったときだけ、2日に分かれる
    if (isVideo && bars === 2) return;
    expect(bars, '1つだけの山に棒を描かない').toBe(0);
    await expect(section).toContainText(`${isVideo ? 'の1日分です' : 'ごろの15分以内に収まっています'}（${COMMENTS}件）`);
    await expect(report.locator('#mkt-op-lead')).not.toContainText('いちばん多い');
  },
  // 前向きなコメント。数えた件数 = 前向き + 気になる + そのほか
  cheers: async (report) => {
    const n = await report.locator('#mkt-op-cheers').evaluate((el) => {
      const read = (/** @type {string} */ k) => {
        const hit = el.matches(`[data-cheers-${k}]`) ? el : el.querySelector(`[data-cheers-${k}]`);
        return Number(hit?.getAttribute(`data-cheers-${k}`));
      };
      return { total: read('total'), pos: read('pos'), neg: read('neg'), other: read('other') };
    });
    expect(n.total).toBe(COMMENTS);
    expect(n.pos + n.neg + n.other).toBe(n.total);
  },
  // 影響力ランキング。人数の多い順で、コメントの数はトップコメンターの章と同じ
  influence: async (report, view) => {
    const chapter = report.locator('#mkt-op-influence');
    if (view?.id === 'abema') return expect(chapter, '人数を読めないサービス').toHaveCount(0);
    const rows = await chapter.locator('[data-influence-rank]').evaluateAll((trs) => trs.map((tr) => [
      tr.querySelector('.mkt-op-name')?.textContent, ...[...tr.querySelectorAll('td.num')].map((td) => td.textContent),
    ]));
    expect(rows).toEqual(COUNTS.map((n, i) => [`応援${i + 1}`, String(COUNTS.length - i), `${followersOf(i + 1).toLocaleString('ja-JP')}人`, String(n)]).reverse());
    await expect(chapter).toContainText(`コメントした ${COUNTS.length}人のうち、${reportFollowerNoun(view?.id || 'niconico')}数を読めたのは ${COUNTS.length}人です。`);
  },
};

/** 外の画像が1枚も読めないとき(この試験はネットを切っている)、顔の所に壊れた印や空白を残さない */
async function checkBrokenFaces(report) {
  await report.locator('img[loading="lazy"]').evaluateAll((xs) => xs.forEach((x) => { x.loading = 'eager'; }));
  const broken = () => report.locator('img').evaluateAll((xs) => xs
    .filter((x) => x.complete && !x.naturalWidth)
    .map((x) => `${x.className} ${x.getAttribute('src')}`.slice(0, 120)).slice(0, 10));
  await expect.poll(broken, '読めないまま残った画像').toEqual([]);
}

/** メディアキットの応援者と配信者の顔。ニコ生以外は記録にある本人の画像で、番号からニコニコの住所やページを作らない。gifts=ギフトだけの人も載るか */
async function checkKitFaces(report, svc, gifts) {
  const kit = report.locator('#mkt-media-kit');
  const seen = await kit.locator('.s-row').evaluateAll((rows) => rows.map((row) => ({
    name: row.querySelector('.s-name')?.textContent.trim(), face: row.querySelector('.s-avatar')?.getAttribute('style') || '',
  })));
  expect(new Set(seen.map((r) => r.name)).size, 'メディアキットの応援者').toBe(gifts ? PEOPLE : COUNTS.length);
  const want = (p) => (svc === 'niconico' ? `/usericon/s/9/9100${p}.jpg` : faceOf(svc, p));
  for (const { name, face } of seen) expect(face, name).toContain(want(Number(name.replace('応援', ''))));
  if (svc === 'niconico') return;
  expect(await kit.locator('.avatar').getAttribute('style')).toContain(faceOf(svc, 'caster'));
  const wrong = await report.locator('a[href*="nicovideo.jp/user"],img[src*="usericon"],[style*="usericon"]').evaluateAll((xs) => xs.map((x) => x.outerHTML.slice(0, 160)));
  expect(wrong, 'ニコニコの顔・ページ').toEqual([]);
}

async function checkAll(report, view, gifts) {
  const text = await checkShape(report);
  await checkBrokenFaces(report);
  await checkNumbers(report, view, gifts);
  for (const [key, check] of Object.entries(CHAPTER_CHECKS)) if (OPERATOR_SECTION_ORDER.includes(key)) await check(report, view);
  if (!view) return;
  // ニコ生だけの言葉を、ほかのサービスのレポートに出さない
  expect(text.split('\n').filter((l) => /ニコ生|ニコニコ|(?<!\d)184(?!\d)|プレミアム会員|広告pt/.test(l)).slice(0, 5)).toEqual([]);
}

/**
 * 横の欄の「合計順」の段が、レポートと同じ額・同じ単位で出る。中身の無い「広告ランキング」(ニコニ広告)の段は出ない。
 *   旧: Twitch・Kick・TikTok・ふわっち・ミクチャ・ツイキャスの合計順だけ「1,200 pt」、公式の順位表が2つある
 *   サービスでは順位表が来るまで空の「ニコニ広告の貢献度ランキング」が出ていた(2026-12-26)
 */
async function checkPanelGiftRanks(context, base, svc, gifts) {
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 420, height: 900 });
  await panel.goto(`${base}/yt-sidepanel.html`);
  await expect(panel.locator('html')).toHaveClass(new RegExp(svc === 'youtube' ? 'nl-cap-foreign' : `nl-cap-${svc}(?![\\w-])`));
  if (gifts) {
    const view = marketingViewFor(svc);
    const tight = (s) => String(s).replace(/\s+/g, '');
    const amounts = GIFTS.map(([, a]) => tight(svc === 'youtube' ? `${a.toLocaleString('ja-JP')}円` : giftAmountText(a, view)));
    // 額の出ない加入は「0円」でなく、何をしてくれたかを出す
    if (svc === 'youtube') amounts.push('メンバー加入');
    amounts.sort();
    const shown = async () => (await panel.locator('[data-lane="contributionRanking"] .nl-top-support-rank__count').allInnerTexts())
      .map(tight).sort();
    await expect.poll(shown, { message: `${svc}: 横の欄の合計順の額` }).toEqual(amounts);
  }
  // 人ごとの件数は、ギフト・加入の行を入れないコメントだけの数(レポートの人ごとの件数と同じ)
  const roomCounts = () => panel.locator('#topSupportRankStrip .nl-top-support-rank__line').evaluateAll((lines) => Object.fromEntries(lines
    .filter((l) => /応援\d/.test(l.textContent || ''))
    .map((l) => [(l.textContent || '').match(/応援\d+/)?.[0], parseInt(l.querySelector('.nl-top-support-rank__count')?.textContent || '0', 10)])));
  await expect.poll(roomCounts, { message: `${svc}: 横の欄の人ごとの件数` })
    .toEqual(Object.fromEntries(COUNTS.map((n, i) => [`応援${i + 1}`, n])));
  await expect(panel.locator('[data-lane="adRanking"]'), `${svc}: 中身の無い広告ランキングの段`).toBeHidden();
  await panel.close();
}

test.describe('ライブのレポート', () => {
  test('niconico', async ({ context }, testInfo) => {
    const { base, helper } = await openHelper(context);
    const target = await seedNicoLive(helper);
    const report = await exportReport(context, base, target, testInfo);
    await checkAll(report, null, true);
    await checkKitFaces(report, 'niconico', false);
  });
  for (const live of LIVES) test(live[0], async ({ context }, testInfo) => {
    const { base, helper } = await openHelper(context);
    const target = await seedForeignLive(helper, live);
    const report = await exportReport(context, base, target, testInfo);
    await checkAll(report, marketingViewFor(live[0]), !!live[2]);
    await checkKitFaces(report, live[0], !!live[2]);
    await checkPanelGiftRanks(context, base, live[0], !!live[2]);
  });
});

// 途中から開いた配信は、開く前の分を配信の最初から順に読み足す。読み終わる前のレポートで、読んでいない時間を0件のように見せない
test('途中から開いた配信のレポートは、まだ読んでいない時間を書く', async ({ context }, testInfo) => {
  const { base, helper } = await openHelper(context);
  const key = 'tw.testchan.41234567891';
  const now = Date.now();
  const row = (id, p, postedAtMs, extra = {}) => ({ id: `late-${id}`, channelId: `tw:100${p}`, name: `応援${p}`, text: `こんばんは${id}`, kind: 'text', amount: 0, currency: '', iconUrl: '', badges: [], ts: '', postedAtMs, ...extra });
  const items = [
    ...Array.from({ length: 20 }, (_, i) => row(`p${i}`, (i % 4) + 1, now - 6 * 3_600_000 + i * 1000, { skipVoice: true })),
    ...Array.from({ length: 5 }, (_, i) => row(`l${i}`, (i % 4) + 1, now - 5000 + i * 1000)),
  ];
  await helper.evaluate((payload) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload }), { videoId: key, items });
  const lv = computePseudoLvForVideoId(key);
  await seedSummary(helper, lv, { broadcasterName: '配信者テスト', broadcasterIconUrl: '' });
  const report = await exportReport(context, base, { page: 'yt-marketing-export.html', id: lv }, testInfo);
  const peaks = report.locator('#mkt-op-peaks');
  await expect(peaks).toContainText('記録にある中でいちばん多いのは');
  await expect(peaks).toContainText('のコメントは記録にありません');
});

// ch…(チャンネル放送)は同じ保存キーに毎週の番組が積まれる。「過去の配信と比べる」は番組ごとに日付の名前で出し、
//   今の番組を過去に入れない(旧: 今の配信が ch… だと前の週が 1 つも出なかった)。
test('チャンネル放送: 同じ ch… の前の週が「ch2525 12/15」の名前で別々に並ぶ', async ({ context }, testInfo) => {
  const { base, helper } = await openHelper(context);
  const ch = 'ch2525';
  const WEEK = 7 * 86_400_000;
  const now = Date.now();
  const starts = [now - 2 * WEEK, now - WEEK, now - 600_000];
  const comments = starts.flatMap((start, w) => commentPlan().slice(0, 6 + w * 4).map((p, i) => ({
    id: `c${w}-${i}`, liveId: ch, commentNo: String(i + 1), text: `こんばんは${w}-${i}`, userId: `9100${p}`, nickname: `応援${p}`, capturedAt: start + i * 10_000,
  })));
  await helper.evaluate((bag) => chrome.storage.local.set(bag), { [`nls_comments_${ch}`]: comments });
  const report = await exportReport(context, base, { page: 'marketing-export.html', id: ch }, testInfo);
  const data = JSON.parse(await report.locator('#nl-marketing-export-v1').textContent() || '{}');
  expect(data.report.totalComments, '今週の番組のコメントだけ').toBe(14);
  const axis = await report.locator('#mkt-recent-cmp text.mkt-axis').allTextContents();
  expect(axis, '古い順に、前の週 2 つと今の配信').toEqual([
    compactBroadcastLabel(broadcastProgramLabel(ch, starts[0])),
    compactBroadcastLabel(broadcastProgramLabel(ch, starts[1])),
    ch,
  ]);
  await expect(report.locator('#mkt-recent-cmp')).toContainText('直近 3 配信の比較');
  await checkShape(report);
});

// 「共有・掲載用に伏せる」を ON にすると、過去の配信をまたいだ「横断応援者ランキング」の名前も、
//   トップコメンターと同じ伏せ字になる(旧: この表だけ実名のまま出ていた)。
test('共有用に伏せる: 横断応援者ランキングの名前も伏せ字になる', async ({ context }, testInfo) => {
  const { base, helper } = await openHelper(context);
  const ch = 'ch2526';
  const WEEK = 7 * 86_400_000;
  const now = Date.now();
  const starts = [now - 2 * WEEK, now - WEEK, now - 600_000];
  const comments = starts.flatMap((start, w) => commentPlan().slice(0, 6 + w * 4).map((p, i) => ({
    id: `m${w}-${i}`, liveId: ch, commentNo: String(i + 1), text: `こんばんは${w}-${i}`, userId: `9100${p}`, nickname: `応援${p}`, capturedAt: start + i * 10_000,
  })));
  await helper.evaluate((bag) => chrome.storage.local.set(bag), { [`nls_comments_${ch}`]: comments, [KEY_MARKETING_EXPORT_MASK_LABELS]: true });
  const report = await exportReport(context, base, { page: 'marketing-export.html', id: ch }, testInfo);
  const cross = report.locator('#mkt-cross-supporter-ranking');
  await expect(cross).toBeVisible();
  const names = await cross.locator('tbody td[data-label="応援者"]').allTextContents();
  expect(names.length, '前の週にコメントした人').toBeGreaterThan(0);
  for (const name of names) expect(name.trim()).toBe(maskLabelForShare('応援1'));
  expect(await cross.innerText()).not.toMatch(/応援\d/);
});

// 「共有・掲載用に伏せる」を ON にすると、埋め込み JSON に「フォロー情報の控え」(人の ID ごとの表・
//   その人がフォローしている人の ID)を入れない(旧: このPCに控えた人の ID がそのまま JSON に残っていた)。
test('共有用に伏せる: 埋め込み JSON にフォロー情報の控えの ID を残さない', async ({ context }, testInfo) => {
  const { base, helper } = await openHelper(context);
  const target = await seedNicoLive(helper);
  const now = Date.now();
  const OTHER = '93000099'; // このPCの控えには居るが、この配信には居ない人
  const FOLLOWEE = '94000077'; // 視聴者がフォローしている人
  const follow = Object.fromEntries(COUNTS.map((_, i) => [`9100${i + 1}`, { followerCount: 4321, followeeCount: 12, fetchedAt: now }]));
  follow[OTHER] = { followerCount: 7, fetchedAt: now };
  const following = Object.fromEntries(COUNTS.map((_, i) => [`9100${i + 1}`, { userIds: [FOLLOWEE], totalCount: 1, fetchedAt: now, status: 'ok', truncated: false, pageCount: 1 }]));
  await helper.evaluate((bag) => chrome.storage.local.set(bag), {
    [KEY_COMMENTER_FOLLOW_CACHE]: follow, [KEY_COMMENTER_FOLLOWING_LIST_CACHE]: following, [KEY_COMMENTER_FOLLOWING_LIST_CONSENT]: '1', [KEY_MARKETING_EXPORT_MASK_LABELS]: true,
  });
  const report = await exportReport(context, base, target, testInfo);
  const data = JSON.parse(await report.locator('#nl-marketing-export-v1').textContent() || '{}');
  // 控えは読まれている(数の集計とフォロワー数は入る)
  expect(data.maskShareLabels).toBe(true);
  expect(data.report.followingListCoverage?.ok, 'フォロー一覧を控えた人の数').toBe(COUNTS.length);
  expect(data.report.topUsers[0].followerCount).toBe(4321);
  // 人の ID の表は入れない
  expect(data.report.commenterFollowPriorEntries).toBeUndefined();
  expect(data.report.commenterFollowingListCache).toBeUndefined();
  for (const u of data.report.topUsers) expect(u.userId).not.toMatch(/^9100\d$/);
  const html = await report.content();
  for (const id of [OTHER, FOLLOWEE]) expect(html, id).not.toContain(id);
});

test('ニコ生: 同意するまでフォロー一覧を読まず、同意すると重なる人の名前が出て、やめると消える', async ({ context }, testInfo) => {
  const { base, helper } = await openHelper(context);
  const target = await seedNicoLive(helper);
  await helper.evaluate((k) => chrome.storage.local.set({ [k]: false }), KEY_MARKETING_EXPORT_MASK_LABELS);
  /** @type {string[]} */
  const asked = [];
  const reply = (route, data) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ meta: { status: 200 }, data }) });
  // 1人目の一覧は空(非公開と見分けがつかない)。ほかの人は 424242 をフォローしている
  await context.route(/nvapi\.nicovideo\.jp\/v1\/users\/\d+\/following\/users/, (route) => {
    expect(route.request().headers()['x-frontend-id']).toBe('6');
    const uid = new URL(route.request().url()).pathname.split('/')[3];
    asked.push(uid);
    const items = uid === '91001' ? [] : [{ id: 424242 }, { id: Number(`5${uid}`) }];
    // 91002 はフォローが多く、途中までしか読めない
    const many = uid === '91002';
    return reply(route, { items, summary: { followees: many ? 900 : items.length, hasNext: many, cursor: many ? '2' : '' } });
  });
  await context.route(/nvapi\.nicovideo\.jp\/v1\/users\/424242$/, (route) => reply(route, { user: { id: 424242, nickname: '重なりさん', icons: { small: 'https://example.test/s.jpg', large: 'https://example.test/l.jpg' } } }));

  const page = await context.newPage();
  const first = page.waitForEvent('download', { timeout: 60_000 });
  await page.goto(`${base}/${target.page}?lv=${target.id}`);
  await first;
  await expect(page.locator('#mktFollowTasteAsk')).toBeVisible();
  await expect(page.locator('#mktFollowTasteOn')).toBeHidden();
  expect(asked).toEqual([]);
  await page.locator('#mktDoneStage').screenshot({ path: testInfo.outputPath('ask.png') });

  const second = page.waitForEvent('download', { timeout: 90_000 });
  await page.locator('#mktFollowTasteYes').click();
  const file = testInfo.outputPath('follow-taste.html');
  await (await second).saveAs(file);
  expect(new Set(asked).size).toBe(COUNTS.length);
  const report = await context.newPage();
  await report.goto(pathToFileURL(file).href);
  await report.locator('details').evaluateAll((xs) => xs.forEach((x) => { x.open = true; }));
  const panel = report.locator('.mkt-cfa-following-list').first();
  await expect(panel).toContainText(`${COUNTS.length}人を調べ、${COUNTS.length - 1}人のフォロー一覧を読めました`);
  await expect(panel).toContainText('フォローの多い人は200人まで読んでいる');
  await expect(panel.locator('tbody tr')).toHaveCount(1);
  await expect(panel.locator('tbody tr')).toContainText('重なりさん');
  await expect(panel.locator('tbody tr')).toContainText(`${COUNTS.length - 1}人中 ${COUNTS.length - 1}人`);
  // スマホの幅でも、人数の列は横に送らずに見える
  await report.setViewportSize({ width: 390, height: 800 });
  const count = await panel.locator('td[data-label="人数"]').boundingBox();
  expect(count && count.x + count.width).toBeLessThanOrEqual(390);
  await panel.screenshot({ path: testInfo.outputPath('panel.png') });
  // 誰が誰をフォローしているかはファイルに残らない
  const html = await fs.readFile(file, 'utf8');
  expect(html).not.toMatch(idPattern('591002'));
  expect(html).not.toMatch(/followsBroadcaster|followingListStatus|followingListCount/);
  const liveRows = await helper.evaluate(async (k) => JSON.stringify((await chrome.storage.local.get(k))[k]), `nls_commenter_follow_live_${target.id}`);
  expect(liveRows).toContain('91002');
  expect(liveRows).not.toMatch(/followsBroadcaster|followingListStatus|followingListCount/);

  await expect(page.locator('#mktFollowTasteIn')).toBeVisible();
  await expect(page.locator('#mktFollowTasteNotIn')).toBeHidden();
  await page.locator('#mktFollowTasteNo').click();
  await expect(page.locator('#mktFollowTasteStopped')).toBeVisible();
  expect(await helper.evaluate((k) => chrome.storage.local.get(k), KEY_COMMENTER_FOLLOWING_LIST_CACHE)).toEqual({});
  await page.locator('#mktDoneStage').screenshot({ path: testInfo.outputPath('stopped.png') });
});

test('ニコ生: 誰のフォロー一覧も読めなければ「入っていません」と出す。読んだ一覧は24時間で消える', async ({ context }) => {
  const { base, helper } = await openHelper(context);
  const target = await seedNicoLive(helper);
  await helper.evaluate((k) => chrome.storage.local.set({ [k]: false }), KEY_MARKETING_EXPORT_MASK_LABELS);
  await context.route(/nvapi\.nicovideo\.jp\/v1\/users\/\d+\/following\/users/, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
  const page = await context.newPage();
  const first = page.waitForEvent('download', { timeout: 60_000 });
  await page.goto(`${base}/${target.page}?lv=${target.id}`);
  await first;
  const second = page.waitForEvent('download', { timeout: 90_000 });
  await page.locator('#mktFollowTasteYes').click();
  await second;
  await expect(page.locator('#mktFollowTasteNotIn')).toBeVisible();
  await expect(page.locator('#mktFollowTasteIn')).toBeHidden();

  const [sw] = context.serviceWorkers();
  const keptAfterPurge = (ageHours) => sw.evaluate(async ([key, h]) => {
    await chrome.storage.local.set({ [key]: { 91001: { userIds: ['1'], status: 'ok', fetchedAt: Date.now() - h * 3_600_000 } } });
    await globalThis.purgeExpiredFollowingLists();
    return key in (await chrome.storage.local.get(key));
  }, [KEY_COMMENTER_FOLLOWING_LIST_CACHE, ageHours]);
  expect(await keptAfterPurge(23)).toBe(true);
  expect(await keptAfterPurge(25)).toBe(false);
});

test('ニコ生: フォロー一覧を読んでいる途中で「やめる」と、残りの人を読まず、レポートにも入れない', async ({ context }) => {
  const { base, helper } = await openHelper(context);
  const target = await seedNicoLive(helper);
  await helper.evaluate((k) => chrome.storage.local.set({ [k]: false }), KEY_MARKETING_EXPORT_MASK_LABELS);
  let asked = 0;
  await context.route(/nvapi\.nicovideo\.jp\/v1\/users\/\d+\/following\/users/, async (route) => {
    asked += 1;
    // 2人目を読んでいる間に、ほかのタブの「調べるのをやめる」と同じ2つのキーを消す
    if (asked === 2) await helper.evaluate((keys) => chrome.storage.local.remove(keys), [KEY_COMMENTER_FOLLOWING_LIST_CONSENT, KEY_COMMENTER_FOLLOWING_LIST_CACHE]);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ meta: { status: 200 }, data: { items: [{ id: 424242 }], summary: { followees: 1, hasNext: false, cursor: '' } } }) });
  });
  const page = await context.newPage();
  const first = page.waitForEvent('download', { timeout: 60_000 });
  await page.goto(`${base}/${target.page}?lv=${target.id}`);
  await first;
  const second = page.waitForEvent('download', { timeout: 90_000 });
  await page.locator('#mktFollowTasteYes').click();
  const html = await fs.readFile(await (await second).path(), 'utf8');
  expect(asked).toBe(2);
  expect(html).not.toMatch(idPattern('424242'));
  await expect(page.locator('#mktFollowTasteAsk')).toBeVisible();
  await expect(page.locator('#mktFollowTasteOn')).toBeHidden();
  expect(await helper.evaluate((k) => chrome.storage.local.get(k), KEY_COMMENTER_FOLLOWING_LIST_CACHE)).toEqual({});
});

test('ニコ生: フォロー一覧が 429 で断られたら、1人目で止める', async ({ context }) => {
  const { base, helper } = await openHelper(context);
  const target = await seedNicoLive(helper);
  await helper.evaluate((k) => chrome.storage.local.set({ [k]: false }), KEY_MARKETING_EXPORT_MASK_LABELS);
  let asked = 0;
  await context.route(/nvapi\.nicovideo\.jp\/v1\/users\/\d+\/following\/users/, (route) => {
    asked += 1;
    return route.fulfill({ status: 429, contentType: 'application/json', body: '{}' });
  });
  const page = await context.newPage();
  const first = page.waitForEvent('download', { timeout: 60_000 });
  await page.goto(`${base}/${target.page}?lv=${target.id}`);
  await first;
  const second = page.waitForEvent('download', { timeout: 90_000 });
  await page.locator('#mktFollowTasteYes').click();
  await second;
  expect(asked).toBe(1);
  await expect(page.locator('#mktFollowTasteNotIn')).toBeVisible();
});

test('ニコ生: コメントした人が全員匿名なら、フォロー一覧の案内を出さない', async ({ context }) => {
  const { base, helper } = await openHelper(context);
  const target = await seedNicoLive(helper);
  await helper.evaluate(async ([mask, key]) => {
    const rows = (await chrome.storage.local.get(key))[key];
    await chrome.storage.local.set({ [mask]: false, [key]: rows.map((r) => ({ ...r, userId: `a:anon${r.userId}`, nickname: '' })) });
  }, [KEY_MARKETING_EXPORT_MASK_LABELS, `nls_comments_${target.id}`]);
  const page = await context.newPage();
  const done = page.waitForEvent('download', { timeout: 60_000 });
  await page.goto(`${base}/${target.page}?lv=${target.id}`);
  await done;
  await expect(page.locator('#mktDoneStage')).toBeVisible();
  await expect(page.locator('#mktFollowTaste')).toBeHidden();
});

test('ニコ生: 名前を伏せるレポートでは、フォロー一覧の案内を出さない', async ({ context }) => {
  const { base, helper } = await openHelper(context);
  const target = await seedNicoLive(helper);
  await helper.evaluate((k) => chrome.storage.local.set({ [k]: true }), KEY_MARKETING_EXPORT_MASK_LABELS);
  const page = await context.newPage();
  const done = page.waitForEvent('download', { timeout: 60_000 });
  await page.goto(`${base}/${target.page}?lv=${target.id}`);
  await done;
  await expect(page.locator('#mktDoneStage')).toBeVisible();
  await expect(page.locator('#mktFollowTaste')).toBeHidden();
});

test.describe('動画・録画のレポート', () => {
  for (const video of VIDEOS) test(video[0], async ({ context }, testInfo) => {
    const { base, helper } = await openHelper(context);
    const target = await seedVideo(helper, video);
    await checkAll(await exportReport(context, base, target, testInfo), marketingViewFor(video[0]), false);
  });
});

test('書き出しの途中で別のタブへ移っても、レポートが保存される', async ({ context }, testInfo) => {
  const { base, helper } = await openHelper(context);
  const target = await seedForeignLive(helper, LIVES[2]);
  // 見えていないタブの Chrome と同じ: rAF は呼ばれない
  await context.addInitScript(() => {
    if (!location.pathname.endsWith('marketing-export.html')) return;
    Object.defineProperty(document, 'hidden', { get: () => true });
    window.requestAnimationFrame = () => 0;
  });
  await exportReport(context, base, target, testInfo);
});

test('録画のコメントの読み出しに8秒より長くかかっても、全部の件数でレポートを作る', async ({ context }, testInfo) => {
  const { base, helper } = await openHelper(context);
  const video = VIDEOS[3];
  const target = await seedVideo(helper, video);
  const archived = () => helper.evaluate((liveId) => chrome.runtime.sendMessage({ type: 'YT_VIDEO_COMMENT_ARCHIVE_GET', liveId }).then((r) => r?.items?.length || 0), target.id);
  await expect.poll(archived, { timeout: 20_000 }).toBe(COMMENTS);
  // カードは直近の数件だけを持つ。全部の行は控えにしかない
  await helper.evaluate(async (k) => {
    const wrap = (await chrome.storage.local.get(k))[k];
    wrap.card.videoRows = wrap.card.videoRows.slice(-3);
    await chrome.storage.local.set({ [k]: wrap });
  }, video[4]);
  await context.addInitScript(() => {
    if (!location.pathname.endsWith('marketing-export.html')) return;
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async (...args) => {
      if (args[0]?.type === 'YT_VIDEO_COMMENT_ARCHIVE_GET') await new Promise((done) => { setTimeout(done, 10_000); });
      return send(...args);
    };
  });
  await checkAll(await exportReport(context, base, target, testInfo), marketingViewFor(video[0]), false);
});

test('録画のコメントを控えに書けなかったあとでも、残っているカードから控えを作り直して読む', async ({ context }) => {
  const { helper } = await openHelper(context);
  const [sw] = context.serviceWorkers();
  await sw.evaluate(() => {
    const real = IDBObjectStore.prototype.put;
    self.__failedPuts = 0;
    IDBObjectStore.prototype.put = () => { self.__failedPuts += 1; throw new DOMException('write failed', 'UnknownError'); };
    self.__healWrites = () => { IDBObjectStore.prototype.put = real; };
  });
  const target = await seedVideo(helper, VIDEOS[3]);
  await expect.poll(() => sw.evaluate(() => self.__failedPuts), { timeout: 20_000 }).toBeGreaterThan(0);
  await helper.waitForTimeout(1000);
  await sw.evaluate(() => self.__healWrites());
  const archived = () => helper.evaluate((liveId) => chrome.runtime.sendMessage({ type: 'YT_VIDEO_COMMENT_ARCHIVE_GET', liveId }).then((r) => r?.items?.length || 0), target.id);
  expect(await archived()).toBe(COMMENTS);
});

/** 控えだけに全部の行がある録画を作り、裏方の IndexedDB の読み取りを本当に失敗させる。戻す関数を返す */
async function videoWithBrokenArchive(context, helper) {
  const target = await seedVideo(helper, VIDEOS[3]);
  const archived = () => helper.evaluate((liveId) => chrome.runtime.sendMessage({ type: 'YT_VIDEO_COMMENT_ARCHIVE_GET', liveId }).then((r) => r?.items?.length || 0), target.id);
  await expect.poll(archived, { timeout: 20_000 }).toBe(COMMENTS);
  await helper.evaluate(async (k) => {
    const wrap = (await chrome.storage.local.get(k))[k];
    wrap.card.videoRows = wrap.card.videoRows.slice(-3);
    await chrome.storage.local.set({ [k]: wrap });
  }, VIDEOS[3][4]);
  const [sw] = context.serviceWorkers();
  await sw.evaluate(() => {
    const real = IDBIndex.prototype.getAll;
    IDBIndex.prototype.getAll = () => { throw new DOMException('read failed', 'UnknownError'); };
    self.__healReads = () => { IDBIndex.prototype.getAll = real; };
  });
  return { target, heal: () => sw.evaluate(() => self.__healReads()) };
}

test('録画のコメントを最後まで読めなかったら、読み直すか、読めた分だけで作るかを選べる', async ({ context }, testInfo) => {
  const { base, helper } = await openHelper(context);
  const { target } = await videoWithBrokenArchive(context, helper);
  const page = await context.newPage();
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.goto(`${base}/${target.page}?lv=${target.id}`);
  await expect(page.locator('#mktErrorText')).toContainText('コメントを最後まで読めませんでした。');
  await expect(page.locator('#mktErrorText')).toContainText('今読めているのは 3件です。');
  await page.screenshot({ path: testInfo.outputPath('read-failed.png') });
  // 読み直しはすぐ失敗して同じ画面に戻るので、隠れた瞬間はページの中で見張る
  await page.locator('#mktErrorStage').evaluate((el) => {
    new MutationObserver(() => { if (!el.classList.contains('is-visible')) window.__errorStageHid = true; }).observe(el, { attributes: true });
  });
  await page.locator('#mktRetryBtn').click();
  await expect.poll(() => page.evaluate(() => window.__errorStageHid === true)).toBe(true);
  await expect(page.locator('#mktErrorStage')).toBeVisible();
  expect(downloads, '黙って作らない').toBe(0);
  await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('#mktPartBtn').click()]);
  await expect(page.locator('#mktDoneText')).toContainText('(読めた分だけ)');
});

test('録画のコメントの読み取りが直ったら、「もう一度実行」で全部の件数のレポートになる', async ({ context }) => {
  const { base, helper } = await openHelper(context);
  const { target, heal } = await videoWithBrokenArchive(context, helper);
  const page = await context.newPage();
  await page.goto(`${base}/${target.page}?lv=${target.id}`);
  await expect(page.locator('#mktErrorStage')).toBeVisible();
  await heal();
  await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('#mktRetryBtn').click()]);
  await expect(page.locator('#mktDoneText')).toContainText(`${COMMENTS}件`);
  await expect(page.locator('#mktDoneText')).not.toContainText('(読めた分だけ)');
});

test('作り終えたタブを再読み込みしても作り直さず、「もう一度作る」で作り直せる', async ({ context }, testInfo) => {
  const { base, helper } = await openHelper(context);
  const target = await seedNicoLive(helper);
  await routeGiftHistory(context);
  const page = await context.newPage();
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.goto(`${base}/${target.page}?lv=${target.id}`);
  await expect(page.locator('#mktDoneStage')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#mktRebuildBtn')).toBeHidden();
  const said = await page.locator('#mktDoneText').textContent();
  await expect.poll(() => downloads).toBe(1);
  await page.reload();
  await expect(page.locator('#mktDoneTitle')).toHaveText('このレポートはダウンロード済みです');
  await expect(page.locator('#mktDoneText')).toHaveText(said || '');
  await page.waitForTimeout(3000);
  expect(downloads).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('reopened.png') });
  await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('#mktRebuildBtn').click()]);
  await expect(page.locator('#mktDoneTitle')).toHaveText('ダウンロードを開始しました');
});

test('公式のギフト履歴を読めなかったレポートは、読めなかった部分を知らせて「もう一度作る」を出す', async ({ context }) => {
  const { base, helper } = await openHelper(context);
  const target = await seedNicoLive(helper);
  const page = await context.newPage();
  await page.goto(`${base}/${target.page}?lv=${target.id}`);
  await expect(page.locator('#mktDoneStage')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#mktDoneText')).toContainText('一部（ギフト履歴）を読み込めなかった');
  await expect(page.locator('#mktRebuildBtn')).toBeVisible();
});

test.describe('無料とサポーターの出し分け(ストアの版と同じ関所)', () => {
  const DAY = 86_400_000;
  for (const [label, seed] of [['ニコ生', seedNicoLive], ['ほかのサービス', (h) => seedForeignLive(h, LIVES[1])]]) {
    test(`${label}: お試しの14日は開き、過ぎたら鍵がかかる`, async ({ context }, testInfo) => {
      const { base, helper } = await openHelper(context);
      const target = await seed(helper);
      // 開発用の読み込みは関所を通すので、ストアから入れた拡張と同じ manifest に見せる
      await context.addInitScript(() => {
        const real = globalThis.chrome?.runtime?.getManifest;
        if (real) chrome.runtime.getManifest = () => ({ ...real.call(chrome.runtime), update_url: 'https://clients2.google.com/service/update2/crx' });
      });
      const trialStart = () => helper.evaluate((k) => chrome.storage.local.get(k).then((b) => b[k] ?? null), KEY_SUPPORTER_FIRST_SEEN_AT);
      const empty = await context.newPage();
      await empty.goto(`${base}/${target.page}?lv=lv350009999`);
      await expect(empty.locator('#mktErrorText')).toContainText('コメントが0件です。');
      expect(await trialStart(), '0件のレポートではお試しを始めない').toBeNull();
      const before = Date.now();
      await exportReport(context, base, target, testInfo);
      await expect.poll(trialStart, { message: 'レポートができた日から数える' }).toBeGreaterThanOrEqual(before);
      const first = context.pages().find((p) => p.url().includes(target.id));
      await expect(first.locator('#mktDoneSupporterTitle')).toContainText('あと14日');
      await first.close();

      const firstSeen = (/** @type {number} */ days) => helper.evaluate(([k, at]) => chrome.storage.local.set({ [k]: at }), [KEY_SUPPORTER_FIRST_SEEN_AT, Date.now() - days * DAY]);
      await firstSeen(3);
      await exportReport(context, base, target, testInfo);
      const done = context.pages().find((p) => p.url().includes(target.id));
      await expect(done.locator('#mktDoneSupporter')).toBeVisible();

      await firstSeen(15);
      const page = await context.newPage();
      let downloads = 0;
      page.on('download', () => { downloads += 1; });
      await page.goto(`${base}/${target.page}?lv=${target.id}`);
      await expect(page.locator('#mktLockStage')).toBeVisible();
      await expect(page.locator('#mktLockPrice')).toContainText('980');
      await expect(page.locator('#mktLockJoinBtn')).toBeVisible();
      await page.waitForTimeout(2000);
      expect(downloads).toBe(0);
    });
  }
});

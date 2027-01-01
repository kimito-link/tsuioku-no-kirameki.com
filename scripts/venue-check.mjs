/**
 * venue-check.mjs — 会場の全機能を、全サービスの本物のページで通し確認する計器(見るだけ)。
 *
 * ■ なぜ要るか(2026-12-05 りんく「全部の機能がちゃんと動くようになってから動画・申請」)
 *   会場の機能(席・吹き出し・気持ちの色・ギフト音・数字の帯・PICK UP・ドラッグ・来てくれた人の並び・発言パネル)を、
 *   ニコ生・YouTube・Twitch・Kick・ツイキャス・ふわっち・SHOWROOM・ミクチャ・TikTok・ABEMA のライブと動画で
 *   1回ずつ開いて、DOM と storage の計器で ○ × — を付ける。りんくに見え方を聞かない([[feedback-instrument-not-ask]])。
 *   対象の一覧と配信の選び方は record-demo-check.mjs と同じ scripts/demo-check-targets.mjs を使う(二重に持たない)。
 *
 * ■ 安全(普段の環境に触らない)
 *   - 拡張は --ext に渡したフォルダ(一時 checkout の extension/)から読む
 *   - プロファイルは毎回新しい一時フォルダ
 *   - 見るだけ。コメント送信・ギフト・課金などはしない(PICK UP のドラッグ位置は一時プロファイルにだけ残る)
 *
 * ■ 使い方(PC で。画面が要るので headless にはしない)
 *   npm run build
 *   node scripts/venue-check.mjs --ext extension
 *   node scripts/venue-check.mjs --ext extension --only kick-live,twitch-live --watch 90
 *   node scripts/venue-check.mjs --ext extension --url twitch-live=https://www.twitch.tv/xxxx
 *
 * ■ 出るもの(--out 既定 .artifacts/venue-check/<日時>/)
 *   result.md / result.json … ○×の表と各サービスの生の数字 / NN-<id>.png … 会場を開いた画面
 *
 * ■ ○ × の決め方(—=待つ間に起きなかった・このページには無い。× と取り違えない)
 *   会場が開く   : 会場ボタンで html.nlsb-venue-open になる
 *   席           : 名前のある席が1つ以上
 *   席の顔       : 見えている画像に壊れ画像が無い
 *   吹き出し     : 見ている間に吹き出しが1つ以上出た(コメントが来なければ —)
 *   気持ちの色   : 吹き出しか席に data-emotion が付いた
 *   PICK UP      : 見ている間に PICK UP に発言が出た
 *   ドラッグ     : PICK UP をマウスで引っ張ると動き、ダブルクリックで戻る
 *   数字の帯     : 帯が出て、「—」以外の数字が1つ以上
 *   ギフト音     : 会場の計器(gift_effect_diag)でギフトを見つけたら音が鳴った(ギフトが来なければ —)
 *   席の並び     : 一度座った人が別の席へ移らない(来てくれた人の見せ方・#769)
 *   発言パネル   : 席を押すとその人の発言パネルが開く
 *   拡張のエラー : 拡張(chrome-extension://)から出たエラーが0件
 *   影響力の札(会場)/(POP): 発言パネルを開いた状態で、顔の計器(__nlsInfluenceFaceAudit・src/lib/influenceFaceAudit.js)を読む。
 *                  人数が分かっているのに札が無い顔・札の部品を通っていない顔が1つでもあれば ×。
 *                  まだ人数を読みに行っている途中の顔(未読)は数だけ出す
 *   影響力の順位 : 会場の「影響力」と POP の影響力の段の両方に人が並び、どの行にも人数の札がある(2026-12-28)
 *   数の一致     : 同じ見出しの数が、会場と POP で同じ(ライブで動くぶんの差は許す)
 *   ページの数字 : ページ自身が見せている数(いいね・コメント・フォロワー・視聴者など)と、会場・POP の数が同じ(2026-12-29)。
 *                  どの数をどこで見るかの表は scripts/lib/page-numbers.mjs の PAGE_NUMBER_ROWS。
 *                  読めた数を全部書き出した物は result.json の pageNumbers
 *   ページとの重なり : 会場の箱の外に出した物が、ページの名前・ボタン・見出しに被さっていない
 *   並びの空き   : 2段以上並んだ人の右に、1列ぶん以上の空きが無い
 *
 * --numbers … 「ページの数字」だけを急いで見る(1ページ 1〜2 分)
 * --viewport 530x1110 … 横の欄を開いた普段の窓の形で見る(既定 1600x900)
 */
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { TARGETS } from './demo-check-targets.mjs';
import { countCutBubbleTexts } from '../src/lib/venueBubbleText.js';
import { browserWindow } from './lib/browser-window.mjs';
import { agreeToRecordingForCheck, discoverTarget } from './lib/discover-target.mjs';
import {
  judgeColumnGap, judgeCounts, judgeInfluenceRanking, readColumnGap, readFloatingPieces, readPageCovers, readPopSurface, readVenueSurface,
} from './lib/venue-pop-compare.mjs';
import { dumpPageNumbers, judgePageNumbers, pageNumberRowsFor, readPageNumbers } from './lib/page-numbers.mjs';

const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i > -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt;
};
const argAll = (name) => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] ? [argv[i + 1]] : []));
const extDir = resolve(arg('ext', 'extension'));
const warmSec = Number(arg('warm', '20')) || 20;
const watchSec = Number(arg('watch', '60')) || 60;
// 未読が残るときに待つ上限(秒)。コメントの多い動画は 45 秒では読み終わらない
const settleMs = (Number(arg('settle', '45')) || 45) * 1000;
const only = (arg('only', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const urlOverrides = Object.fromEntries(argAll('url').map((s) => [s.slice(0, s.indexOf('=')), s.slice(s.indexOf('=') + 1)]));
// ページの数字だけを急いで突き合わせる(席・札などは見ない)
const numbersOnly = argv.includes('--numbers');
const [viewW, viewH] = arg('viewport', '1600x900').split('x').map(Number);
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const outDir = resolve(arg('out', join('.artifacts', 'venue-check', stamp)));
mkdirSync(outDir, { recursive: true });
const manifest = JSON.parse(readFileSync(join(extDir, 'manifest.json'), 'utf8'));
/** @type {Map<string, string>} */
const foundUrls = new Map();
const targets = TARGETS.filter((t) => !only.length || only.includes(t.id));
if (argv.includes('--list')) {
  for (const t of TARGETS) console.log(`${t.id}\t${t.label}`);
  process.exit(0);
}

/** 会場の今の状態(tests/e2e/venueProbe.js と同じ読み方) */
function readVenue(page) {
  return page.evaluate(() => {
    const q = (s) => Array.from(document.querySelectorAll(s));
    const txt = (e) => String(e?.textContent || '').replace(/\s+/g, ' ').trim();
    const seats = q('.nlsb-seat').filter((s) => !s.classList.contains('nlsb-is-empty'));
    const imgs = q('.nlsb-root img').filter((i) => i.offsetParent !== null);
    const strip = document.querySelector('.nlsb-stat-strip');
    const stats = {};
    for (const c of strip?.querySelectorAll('[data-stat]') || []) stats[c.getAttribute('data-stat') || ''] = txt(c.querySelector('.nlsb-stat__val'));
    const pickup = document.querySelector('.nlsb-pickup');
    return {
      open: document.documentElement.classList.contains('nlsb-venue-open'),
      seatNames: seats.map((s) => txt(s)).filter(Boolean),
      seatAt: seats.map((s) => [txt(s), s.dataset.seatIndex || '']).filter((x) => x[0]),
      seatToned: seats.filter((s) => s.dataset.emotion && s.dataset.emotion !== 'plain').length,
      seatTagged: seats.filter((s) => s.dataset.emotion).length,
      // 壊れ画像: 3秒後の次の見回りでもまだ壊れているものだけ数える(代わりの顔へ差し替わる途中を数えない)
      broken: imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => {
        const was = i.dataset.nlVcBroken === '1';
        i.dataset.nlVcBroken = '1';
        const cls = (e) => (e && typeof e.className === 'string' ? e.className.trim().split(/\s+/)[0] : '');
        return was ? `${cls(i)}<${cls(i.parentElement)}<${cls(i.parentElement?.parentElement)} ${String(i.getAttribute('src') || i.src).slice(0, 60)}` : '';
      }).filter(Boolean),
      bubbles: q('.nlsb-bubble').map((b) => ({ text: txt(b.querySelector('.nlsb-bubble-text')).slice(0, 40), emotion: b.dataset.emotion || '' })),
      pickup: pickup ? { empty: pickup.hasAttribute('data-empty'), body: txt(pickup.querySelector('.nlsb-pickup__body')).slice(0, 60), visible: pickup.getBoundingClientRect().width > 0 } : null,
      strip: strip ? { source: strip.getAttribute('data-source'), stale: strip.getAttribute('data-stale'), stats } : null,
    };
  });
}

async function readGiftDiag(ctx) {
  const sw = ctx.serviceWorkers()[0];
  if (!sw) return null;
  return sw.evaluate(async () => {
    const all = await chrome.storage.local.get(null);
    for (const [k, v] of Object.entries(all)) if (/gift_effect_diag/.test(k)) return v;
    return null;
  }).catch(() => null);
}

async function clearGiftDiag(ctx) {
  const sw = ctx.serviceWorkers()[0];
  if (!sw) return;
  await sw.evaluate(async () => {
    const all = await chrome.storage.local.get(null);
    const keys = Object.keys(all).filter((k) => /gift_effect_diag/.test(k));
    if (keys.length) await chrome.storage.local.remove(keys);
  }).catch(() => {});
}

/** 一度座った人が別の席へ移った回数(同じ名前の人が2人いる席は数えない) */
function orderSwaps(prev, next) {
  const uniq = (/** @type {[string,string][]} */ a) => {
    const m = new Map();
    const dup = new Set();
    for (const [n, i] of a) { if (m.has(n)) dup.add(n); m.set(n, i); }
    for (const d of dup) m.delete(d);
    return m;
  };
  const a = uniq(prev);
  const b = uniq(next);
  let moved = 0;
  for (const [n, i] of a) if (b.has(n) && b.get(n) !== i) moved++;
  return moved;
}

const CHECKS = ['会場が開く', '席', '席の顔', '吹き出し', '全文が読める', '気持ちの色', 'PICK UP', 'ドラッグ', '数字の帯', 'ギフト音', '席の並び', '発言パネル', '影響力の札(会場)', '影響力の札(POP)', '影響力の順位', '数の一致', 'ページの数字', 'ページとの重なり', '並びの空き', '拡張のエラー'];

/**
 * 顔の計器を読む。会場は視聴ページの拡張の世界(content script)にいるので、裏方から同じ世界で呼ぶ。POP は拡張のページの枠。
 * @returns {Promise<{ venue: any, pop: any }>}
 */
async function readInfluenceAudit(ctx, page) {
  const sw = ctx.serviceWorkers()[0];
  const venue = sw ? await sw.evaluate(async (u) => {
    const tabs = await chrome.tabs.query({});
    const tab = tabs.find((t) => t.url === u) || tabs.find((t) => t.url && t.url.split('#')[0] === u.split('#')[0]);
    if (!tab || tab.id == null) return { error: 'タブが見つからない' };
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: async () => {
      const g = /** @type {any} */ (globalThis);
      const a = await g.__nlsInfluenceFaceAudit?.();
      return a ? { ...a, reads: g.__nlsInfluenceReadStats?.() ?? null } : null;
    } });
    return r?.result ?? null;
  }, page.url()).catch((e) => ({ error: String(e.message || e).slice(0, 100) })) : null;
  const frame = page.frames().find((f) => /\/(yt-sidepanel|popup)\.html/.test(f.url()));
  const pop = frame ? await frame.evaluate(async () => {
    const g = /** @type {any} */ (globalThis);
    const a = await g.__nlsInfluenceFaceAudit?.();
    return a ? { ...a, reads: g.__nlsInfluenceReadStats?.() ?? null } : null;
  }).catch((e) => ({ error: String(e.message || e).slice(0, 100) })) : null;
  return { venue, pop };
}

/**
 * 人数を取りに行っている途中(未読)の顔が残っているあいだは、読み終わるまで待って読み直す。
 * 未読のまま数えると「読み終わったあとに札が出るか」が分からないため(2026-12-24 0.1.2609 で未読 20)。
 * @returns {Promise<{ venue: any, pop: any, waitedMs: number }>}
 */
async function readInfluenceAuditSettled(ctx, page, maxMs = settleMs) {
  const started = Date.now();
  let r = await readInfluenceAudit(ctx, page);
  while ((Number(r.venue?.unread) > 0 || Number(r.pop?.unread) > 0) && Date.now() - started < maxMs) {
    await page.waitForTimeout(3000);
    r = await readInfluenceAudit(ctx, page);
  }
  return { ...r, waitedMs: Date.now() - started };
}

/**
 * POP(横の欄)の顔の計器を読む。視聴ページの中には POP が無いので、横の欄と同じ sidepanel.html を別のページで開き、
 * 中の枠(popup.html / yt-sidepanel.html)の計器を読む。横の欄は前面のタブの配信を映すので、視聴ページを前面に戻してから読み直す。
 * 未読が残るあいだは会場と同じく最大45秒待つ。
 */
async function readPopAuditSettled(ctx, page, maxMs = settleMs, compare = null) {
  const sw = ctx.serviceWorkers()[0];
  if (!sw) return { error: '裏方が見つからない' };
  const panel = await ctx.newPage();
  try {
    await panel.goto(`${sw.url().replace(/\/[^/]*$/, '')}/sidepanel.html`, { waitUntil: 'domcontentloaded' });
    await page.bringToFront();
    await panel.reload({ waitUntil: 'domcontentloaded' });
    const read = async () => {
      const frame = panel.frames().find((f) => /\/(yt-sidepanel|popup)\.html/.test(f.url()));
      return frame ? frame.evaluate(async () => {
        const g = /** @type {any} */ (globalThis);
        const a = await g.__nlsInfluenceFaceAudit?.();
        return a ? { ...a, reads: g.__nlsInfluenceReadStats?.() ?? null } : null;
      }).catch(() => null) : null;
    };
    const started = Date.now();
    let a = await read();
    while ((!a || !a.faces || Number(a.unread) > 0) && Date.now() - started < maxMs) {
      await page.waitForTimeout(3000);
      a = await read();
    }
    const frame = panel.frames().find((f) => /\/(yt-sidepanel|popup)\.html/.test(f.url()));
    if (compare && frame) await compare(frame, panel);
    return a ? { ...a, waitedMs: Date.now() - started } : null;
  } catch (e) {
    return { error: String(e.message || e).slice(0, 100) };
  } finally {
    await panel.close().catch(() => {});
  }
}

/** @param {any} a 計器の結果 */
function influenceMark(a, timeline = []) {
  if (!a) return { mark: '—', detail: '計器が無い(この画面は開いていない)' };
  if (a.error) return { mark: '×', detail: `計器を読めない: ${a.error}` };
  const where = Object.entries(a.byWhere || {}).map(([w, t]) => `${w} ${t.faces}顔/人数${t.withCount}/札なし${t.missing}/人数なし${t.noCount}/未読${t.unread}/部品外${t.unregistered}`).join('、');
  const detail = `顔 ${a.faces}・人数あり ${a.withCount}(札なし ${a.missing})・人数を出していない ${a.noCount}・未読 ${a.unread}・ID なし ${a.noKeys}・部品を通っていない ${a.unregistered}` +
    `・消えた札 ${a.dropped ?? '?'}・控えから消えた人 ${a.lost ?? '?'}` + (a.droppedAt?.length ? `(${a.droppedAt.slice(0, 5).join('、')})` : '') +
    (a.reads ? `・人数の読み取り 頼んだ${a.reads.asked}/読めた${a.reads.read}/失敗${a.reads.failed}/満杯で断った${a.reads.full}/待ち${a.reads.queued}・届くまで 中央${fmtSec(a.reads.waitP50Ms)}/最長${fmtSec(a.reads.waitMaxMs)}` + (a.reads.failures?.length ? `(失敗: ${a.reads.failures.slice(0, 3).join('、')})` : '') : '') +
    (timeline.length ? `・会場を開いてから: ${timeline.map((p) => `${p.at}秒 未読${p.unread}/人数あり${p.withCount}${p.missing ? `/札なし${p.missing}` : ''}${p.dropped ? `/消えた${p.dropped}` : ''}`).join(' ')}` : '') +
    (a.missingKeys?.length ? `・札なしの人 ${a.missingKeys.slice(0, 5).join(' ')}` : '') + (a.missingAt?.length ? `・札なしの部品 ${a.missingAt.slice(0, 5).join('、')}` : '') + (a.unregisteredAt?.length ? `・部品外 ${a.unregisteredAt.slice(0, 5).join('、')}` : '') + (where ? `【場所ごと】${where}` : '');
  const droppedEver = Math.max(Number(a.dropped) || 0, Number(a.lost) || 0, ...timeline.map((p) => Math.max(p.dropped || 0, p.lost || 0)));
  return { mark: a.faces === 0 ? '—' : a.missing || a.unregistered || droppedEver ? '×' : '○', detail };
}

/** @param {number | null | undefined} ms */
function fmtSec(ms) {
  return typeof ms === 'number' ? `${(ms / 1000).toFixed(1)}秒` : '—';
}

/** ページ・会場・POP の数を同じ時に3回読み、ページの数とくらべる。 */
async function checkPageNumbers(ctx, page, t, index, set, raw) {
  const rows = pageNumberRowsFor(t.id);
  const samples = [];
  const popAudit = await readPopAuditSettled(ctx, page, numbersOnly ? 15_000 : settleMs, async (frame, panel) => {
    for (let i = 0; i < 3; i++) {
      if (i) await page.waitForTimeout(4000);
      const onPage = await readPageNumbers(page, rows).catch(() => ({}));
      const venue = await readVenueSurface(page).catch((e) => ({ error: String(e.message || e).slice(0, 100), stats: {} }));
      const pop = await readPopSurface(frame).catch((e) => ({ error: String(e.message || e).slice(0, 100), stats: {} }));
      raw.surfaces.push({ venue, pop });
      samples.push({ page: onPage, shown: { ...venue.stats, ...pop.stats } }, { page: onPage, shown: { ...pop.stats, ...venue.stats } });
    }
    await panel.setViewportSize({ width: 480, height: 1110 });
    await panel.screenshot({ path: join(outDir, `${String(index).padStart(2, '0')}-${t.id}-pop.png`) }).catch(() => {});
  });
  const r = judgePageNumbers(rows, samples);
  raw.pageNumbers = { judged: r.rows, samples, dump: await dumpPageNumbers(page).catch((e) => String(e.message || e).slice(0, 100)) };
  set('ページの数字', samples.length || !rows.length ? r.mark : '×', samples.length ? r.detail : `POP を開けず、くらべられない(${popAudit?.error || ''})`);
  return popAudit;
}

async function runTarget(ctx, t, index) {
  const checks = Object.fromEntries(CHECKS.map((n) => [n, { mark: '—', detail: '' }]));
  const set = (n, mark, detail = '') => { checks[n] = { mark, detail }; };
  const found = await discoverTarget(ctx, t, { urlOverrides, foundUrls });
  if (!found.url) {
    for (const n of CHECKS) set(n, '—', found.how);
    return { id: t.id, label: t.label, url: null, how: found.how, checks, raw: null };
  }
  const page = await ctx.newPage();
  const extErrors = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = m.location()?.url || '';
    if (loc.startsWith('chrome-extension://')) extErrors.push(`${m.text().slice(0, 160)} @${loc.split('/').pop()}:${m.location()?.lineNumber}`);
  });
  const raw = { samples: [], giftAfter: null };
  try {
    await page.goto(found.url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(warmSec * 1000);
    // 会場ボタンは会場スクリプト(約800KB)を後から載せて出る。最大 90 秒待ち、出るまでの秒数を残す
    const tb = Date.now();
    const toggle = page.locator('.nlsb-toggle').first();
    while (!(await toggle.count()) && Date.now() - tb < 90_000) await page.waitForTimeout(1000);
    raw.page = await page.evaluate(() => ({
      href: location.href,
      inlineHost: !!document.getElementById('nls-inline-popup-host'),
      pageToken: document.documentElement.hasAttribute('data-nls-page-token'),
      nlsbRoot: document.querySelectorAll('.nlsb-root').length,
      toggles: document.querySelectorAll('.nlsb-toggle').length,
      video: document.querySelectorAll('video').length,
    })).catch(() => null);
    if (!(await toggle.count())) {
      set('会場が開く', t.venue === false ? '—' : '×', `会場ボタンが無い(${warmSec + 90} 秒待った・${JSON.stringify(raw.page)})`);
      await page.screenshot({ path: join(outDir, `${String(index).padStart(2, '0')}-${t.id}-nobutton.png`) }).catch(() => {});
      return { id: t.id, label: t.label, url: found.url, how: found.how, checks, raw };
    }
    raw.toggleAfterSec = Math.round((Date.now() - tb) / 1000) + warmSec;
    // ギフト音の計器はプロファイル全体で1つ。前のサービスの値を読まないよう、開く前に消す(PC 1回目の偽の○)
    await clearGiftDiag(ctx);
    // ボタンの上に何かが被さっていないか(ページの同意ダイアログ・ログイン窓など)
    raw.toggleCover = await toggle.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const vis = getComputedStyle(el);
      const d = (e) => e ? `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 3).join('.') : ''}` : 'null';
      return { rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], display: vis.display, visibility: vis.visibility, opacity: vis.opacity, hit: hit === el || el.contains(hit) ? 'self' : d(hit), hitParents: hit && hit !== el && !el.contains(hit) ? [hit.parentElement, hit.parentElement?.parentElement].map(d) : [] };
    }).catch((e) => ({ error: String(e).slice(0, 100) }));
    let clickErr = '';
    await toggle.click({ timeout: 5000 }).catch((e) => { clickErr = String(e.message || e).split('\n')[0].slice(0, 160); });
    await page.waitForTimeout(3000);
    let first = await readVenue(page);
    if (!first.open && clickErr) {
      // 人の手なら被さった物を閉じてから押す。ここでは被さりを記録したうえで、ボタンを直接押して会場自体は確かめる
      await toggle.evaluate((el) => el.click()).catch(() => {});
      await page.waitForTimeout(3000);
      first = await readVenue(page);
    }
    const coverNote = raw.toggleCover && raw.toggleCover.hit && raw.toggleCover.hit !== 'self' ? `ボタンの上に ${raw.toggleCover.hit} が被さっている` : '';
    set('会場が開く', first.open ? (coverNote ? '×' : '○') : '×', [first.open ? '' : '開かない', coverNote, clickErr && !first.open ? clickErr : '', `ボタンが出るまで ${raw.toggleAfterSec} 秒`].filter(Boolean).join('・'));
    if (!first.open) {
      await page.screenshot({ path: join(outDir, `${String(index).padStart(2, '0')}-${t.id}-noopen.png`) }).catch(() => {});
      return { id: t.id, label: t.label, url: found.url, how: found.how, checks, raw };
    }

    if (numbersOnly) {
      raw.surfaces = [];
      await page.waitForTimeout(12_000);
      await checkPageNumbers(ctx, page, t, index, set, raw);
      await page.screenshot({ path: join(outDir, `${String(index).padStart(2, '0')}-${t.id}.png`) }).catch(() => {});
      return { id: t.id, label: t.label, url: found.url, how: found.how, checks, raw };
    }

    const bubbleTexts = new Set();
    const seenTexts = new Set();
    const cutTexts = [];
    let cutMax = 0;
    let toned = 0;
    let tagged = 0;
    let untagged = 0;
    let pickupSeen = '';
    let swaps = 0;
    let prevSeats = first.seatAt;
    let maxSeats = first.seatNames.length;
    const brokenAll = new Set(first.broken);
    let strip = first.strip;
    raw.influenceTimeline = [];
    for (let s = 0; s < watchSec; s += 3) {
      await page.waitForTimeout(3000);
      // 札が付くまでの時間と、一度付いた札が消えないかを、会場を開いた直後から6秒ごとに見る
      if (s % 6 === 0) {
        const ia = await readInfluenceAudit(ctx, page).catch(() => null);
        const a = ia?.venue;
        if (a && !a.error) raw.influenceTimeline.push({ at: s + 3, faces: a.faces, withCount: a.withCount, unread: a.unread, missing: a.missing || 0, dropped: a.dropped || 0, lost: a.lost || 0 });
      }
      const v = await readVenue(page).catch(() => null);
      if (!v) continue;
      raw.samples.push({ at: s + 3, seats: v.seatNames.length, bubbles: v.bubbles.length, pickup: v.pickup, toned: v.seatToned });
      const bt = await page.evaluate(`(${countCutBubbleTexts.toString()})(document)`).catch(() => null);
      if (bt) { bt.texts.forEach((t) => seenTexts.add(t)); cutMax = Math.max(cutMax, bt.cut); cutTexts.push(...bt.cutLengths); }
      for (const b of v.bubbles) {
        if (b.text) bubbleTexts.add(b.text);
        if (b.emotion && b.emotion !== 'plain') toned++;
        if (b.emotion) tagged++; else if (b.text) untagged++;
      }
      toned += v.seatToned;
      if (v.pickup && !v.pickup.empty && v.pickup.body) pickupSeen = v.pickup.body;
      swaps += orderSwaps(prevSeats, v.seatAt);
      prevSeats = v.seatAt;
      maxSeats = Math.max(maxSeats, v.seatNames.length);
      for (const b of v.broken) brokenAll.add(b);
      strip = v.strip;
    }
    raw.giftAfter = await readGiftDiag(ctx);

    set('席', maxSeats > 0 ? '○' : (t.quietOk ? '—' : '×'), `${maxSeats} 席`);
    set('席の顔', brokenAll.size === 0 ? '○' : '×', brokenAll.size ? `壊れ画像 ${brokenAll.size}: ${[...brokenAll][0]}` : '');
    set('全文が読める', seenTexts.size ? (cutMax ? '×' : '○') : '—', seenTexts.size ? `${seenTexts.size} 件中 同時に切れた最大 ${cutMax} 件${cutMax ? `(長さ ${[...new Set(cutTexts)].slice(0, 4).join('・')})` : ''}` : 'コメントが来なかった');
    set('吹き出し', bubbleTexts.size > 0 ? '○' : '—', bubbleTexts.size ? `${bubbleTexts.size} 件` : 'コメントが来なかった');
    // 色が付いた(plain 以外)か、少なくとも判定が付いた(plain=色の無い普通の発言)なら仕組みは動いている。
    //   判定そのものが付かない吹き出しだけなら ×
    set('気持ちの色', toned > 0 ? '○' : tagged > 0 ? '○' : (bubbleTexts.size ? '×' : '—'),
      toned ? `${toned} 回` : tagged ? `判定は付いた(${tagged} 回)が全部「ふつう」` : untagged ? `判定の付かない吹き出し ${untagged}` : '');
    set('PICK UP', pickupSeen ? '○' : (bubbleTexts.size ? '×' : '—'), pickupSeen.slice(0, 30));
    const nonDash = strip ? Object.values(strip.stats).filter((x) => x && !/^—/.test(x)).length : 0;
    set('数字の帯', strip && nonDash > 0 ? '○' : '×', strip ? `${nonDash}/${Object.keys(strip.stats).length} 個に数字(${strip.source})` : '帯が無い');
    const gd = raw.giftAfter || {};
    const detected = Number(gd.giftDetected || 0) + Number(gd.adDetected || 0);
    const played = Number(gd.giftSoundPlayed || 0) + Number(gd.adSoundPlayed || 0) + Number(gd.giftSoundCoalesced || 0);
    const soundErr = Number(gd.giftSoundError || 0) + Number(gd.giftSoundNoPath || 0) + Number(gd.adSoundError || 0) + Number(gd.adSoundNoPath || 0);
    set('ギフト音', !detected ? '—' : played > 0 && !soundErr ? '○' : '×', detected ? `見つけた ${detected}・鳴った ${played}・失敗 ${soundErr}` : 'ギフトが来なかった');
    set('席の並び', swaps === 0 ? '○' : '×', swaps ? `座った人が別の席へ移った ${swaps} 回` : '');

    // PICK UP のドラッグ(出ているときだけ)
    const pk = page.locator('.nlsb-pickup').first();
    const box = await pk.boundingBox().catch(() => null);
    const pkEmpty = await pk.getAttribute('data-empty').catch(() => '1');
    if (box && box.width > 0 && pkEmpty == null) {
      await page.mouse.move(box.x + 30, box.y + box.height / 2);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + 30 + 8 * i, box.y + box.height / 2 + 12 * i);
      await page.mouse.up();
      const moved = await pk.boundingBox().catch(() => null);
      const dy = moved ? Math.round(moved.y - box.y) : 0;
      await page.mouse.dblclick(moved ? moved.x + 30 : box.x + 30, moved ? moved.y + 10 : box.y + 10);
      await page.waitForTimeout(300);
      const back = await pk.boundingBox().catch(() => null);
      // 戻り先は自動の位置。映像や順位の枠が後から出ると開いた時と高さが変わるので、開いた時の位置とは比べない。
      // 「置いた場所の印が消え、離した場所から動いた」で見る(印だけ消えて動かないのは不具合)。
      const reset = !!back && !!moved && (await pk.getAttribute('data-moved').catch(() => '')) == null
        && (Math.abs(back.x - moved.x) > 3 || Math.abs(back.y - moved.y) > 3);
      // 会場の「動かす」の上は通さないので、下へは少ししか動かないページがある。横か縦のどちらかで動けばよい。
      const dx = moved ? Math.round(moved.x - box.x) : 0;
      set('ドラッグ', Math.max(Math.abs(dx), Math.abs(dy)) >= 40 && reset ? '○' : '×', `動いた 横${dx}px 縦${dy}px・戻った ${reset ? 'はい' : 'いいえ'}`);
    } else {
      set('ドラッグ', '—', 'PICK UP が出ていない');
    }

    // 席を押すと発言パネル(画面に見えている席の顔を押す。押した点に何があったかも残す)
    const seatPick = await page.evaluate(() => {
      const vw = innerWidth; const vh = innerHeight;
      const cands = [...document.querySelectorAll('.nlsb-seat:not(.nlsb-is-empty)'), ...document.querySelectorAll('.nlsb-root a.nl-story-userlane-cell')];
      for (const s of cands) {
        const target = s.querySelector('img') || s;
        const r = target.getBoundingClientRect();
        const x = r.left + r.width / 2; const y = r.top + r.height / 2;
        if (r.width < 4 || x < 0 || y < 0 || x > vw || y > vh) continue;
        const hit = document.elementFromPoint(x, y);
        const d = (e) => e ? `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}` : 'null';
        return { x, y, inSeat: !!hit && s.contains(hit), hit: d(hit), kind: s.classList.contains('nlsb-seat') ? 'seat' : 'tile' };
      }
      return null;
    }).catch(() => null);
    raw.seatPick = seatPick;
    if (seatPick) {
      await page.mouse.click(seatPick.x, seatPick.y);
      const opened = await page.waitForFunction(() => {
        const p = document.querySelector('.nlsb-speech-panel');
        return !!p && !p.hidden && p.getBoundingClientRect().height > 0;
      }, null, { timeout: 4000 }).then(() => true).catch(() => false);
      set('発言パネル', opened ? '○' : '×', opened ? '' : `席の顔を押しても開かない(押した点: ${seatPick.inSeat ? '席の中' : seatPick.hit})`);
      await page.waitForTimeout(1500);
      raw.influence = await readInfluenceAuditSettled(ctx, page);
      await page.keyboard.press('Escape').catch(() => {});
    } else {
      const seen = await page.evaluate(() => {
        const vis = (s) => [...document.querySelectorAll(s)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; }).length;
        return { seats: vis('.nlsb-seat:not(.nlsb-is-empty)'), tiles: vis('.nlsb-root a.nl-story-userlane-cell'), anyTile: document.querySelectorAll('.nlsb-root .nl-story-userlane-cell').length };
      }).catch(() => null);
      raw.seatSeen = seen;
      set('発言パネル', '—', `画面に見えている席・顔が無い(${JSON.stringify(seen)})`);
    }
    raw.influence ??= await readInfluenceAuditSettled(ctx, page);
    // 会場と POP を同じ時に並べて読む。ライブは数が動くので3回
    raw.surfaces = [];
    const popAudit = await checkPageNumbers(ctx, page, t, index, set, raw);
    raw.influence.pop ||= popAudit;
    const last = raw.surfaces.at(-1);
    const rank = last ? judgeInfluenceRanking(last.venue, last.pop, Math.max(Number(raw.influence.venue?.withCount) || 0, Number(raw.influence.pop?.withCount) || 0)) : { mark: '×', detail: 'POP を開けず、くらべられない' };
    set('影響力の順位', rank.mark, rank.detail);
    const counts = judgeCounts(raw.surfaces.map((x) => ({ venue: x.venue.stats, pop: x.pop.stats })));
    set('数の一致', counts.mark, counts.detail);
    await page.bringToFront();
    raw.gaps = await readColumnGap(page).catch(() => []);
    const gap = judgeColumnGap(raw.gaps);
    set('並びの空き', gap.mark, gap.detail);
    raw.covers = await readPageCovers(page).catch(() => []);
    raw.floating = await readFloatingPieces(page).catch(() => []);
    set('ページとの重なり', raw.covers.length ? '×' : '○', [...raw.covers.slice(0, 4).map((c) => `${c.page} に ${c.by}`), raw.floating.length ? `箱の外の物: ${raw.floating.slice(0, 6).join('、')}` : ''].filter(Boolean).join('・'));
    for (const [n, a, tl] of [['影響力の札(会場)', raw.influence.venue, raw.influenceTimeline || []], ['影響力の札(POP)', raw.influence.pop, []]]) {
      const m = influenceMark(a, tl);
      set(n, m.mark, m.detail);
    }
    await page.screenshot({ path: join(outDir, `${String(index).padStart(2, '0')}-${t.id}.png`) }).catch(() => {});
  } catch (e) {
    set('拡張のエラー', '×', `試験が止まった: ${String(e.message || e).slice(0, 100)}`);
  } finally {
    if (checks['拡張のエラー'].mark === '—') set('拡張のエラー', extErrors.length ? '×' : '○', extErrors.length ? `${extErrors.length} 件: ${extErrors[0]}` : '');
    raw.extErrors = extErrors.slice(0, 20);
    await page.close().catch(() => {});
  }
  return { id: t.id, label: t.label, url: found.url, how: found.how, checks, raw };
}

function tableMd(results) {
  const head = `| サービス | ${CHECKS.join(' | ')} |\n|---|${CHECKS.map(() => '---').join('|')}|`;
  const rows = results.map((r) => `| ${r.label} | ${CHECKS.map((n) => r.checks[n].mark).join(' | ')} |`);
  return [head, ...rows].join('\n');
}

const profile = mkdtempSync(join(tmpdir(), 'nl-venue-check-'));
// headless の名乗り(HeadlessChrome)だと YouTube がチャットを出さない(「ブラウザが古い」)ので、普通の Chrome の名乗りにする
const probe = await chromium.launch();
const userAgent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${probe.version()} Safari/537.36`;
await probe.close();
const ctx = await chromium.launchPersistentContext(profile, {
  userAgent,
  ...browserWindow(),
  viewport: { width: viewW, height: viewH },
  locale: 'ja-JP',
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--autoplay-policy=no-user-gesture-required',
    '--no-first-run',
    '--no-default-browser-check',
  ],
});
const results = [];
try {
  await agreeToRecordingForCheck(ctx);
  let i = 1;
  for (const t of targets) {
    console.log(`[${i}/${targets.length}] ${t.label}`);
    const r = await runTarget(ctx, t, i);
    for (const n of CHECKS) console.log(`  ${r.checks[n].mark} ${n} ${r.checks[n].detail}`);
    results.push(r);
    i++;
  }
} finally {
  await ctx.close().catch(() => {});
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* 残ってもよい */ }
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify({ at: new Date().toISOString(), version: manifest.version, results }, null, 2));
const detail = results.map((r) => `### ${r.label}\n${r.url || '(開けず)'}(${r.how})\n\n` +
  CHECKS.filter((n) => r.checks[n].detail).map((n) => `- ${r.checks[n].mark} ${n}: ${r.checks[n].detail}`).join('\n')).join('\n\n');
const md = `# 会場の通し確認(版 ${manifest.version})\n\n${new Date().toLocaleString('ja-JP')}\n\n${tableMd(results)}\n\n${detail}\n`;
writeFileSync(join(outDir, 'result.md'), md);
console.log(`\n${md}\n結果: ${join(outDir, 'result.md')}`);
process.exit(results.some((r) => CHECKS.some((n) => r.checks[n].mark === '×')) ? 1 : 0);

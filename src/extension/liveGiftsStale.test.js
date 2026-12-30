/** @vitest-environment happy-dom */
/**
 * 🚩 /live/gifts/(新しく出たギフト)の上の1行と「放送中」。本物の live-gifts-entry.js を束ね、
 *   本物の tsuioku-no-kirameki/live/gifts/index.html に、/api/live-ranking?newgifts=1 と同じ形の応答で描かせて確かめる。
 *   1. 集計が止まっても「放送中: …」が残り(最後の集計の onAir のまま)、古いと分からなかった。
 *      /live/ と同じしきい値(liveRankingView.js の STALE_MIN=60分)を過ぎたら、放送中と言わず、古いことを書く。
 *   2. 「12/24 12:00から記録しています」に年が無く、年が明けると何年の 12/24 か分からなかった(#2293 の /live/total/ と同じ)。
 *      見ている今か最後の集計と年が違えば年を付ける。今年の分と新しい集計は、今までと1文字も変えない。
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HOUR = 60 * 60 * 1000;
/** 日本時間の y/m/d h:mi(ミリ秒) */
const jst = (/** @type {number} */ y, /** @type {number} */ m, /** @type {number} */ d, h = 0, mi = 0) => Date.UTC(y, m - 1, d, h - 9, mi);

let bundle = '';
let pageBody = '';

beforeAll(async () => {
  const out = await build({
    entryPoints: [path.join(repoRoot, 'src/extension/live-gifts-entry.js')],
    bundle: true, write: false, format: 'iife', platform: 'browser', logLevel: 'silent'
  });
  bundle = out.outputFiles[0].text;
  const html = readFileSync(path.join(repoRoot, 'tsuioku-no-kirameki/live/gifts/index.html'), 'utf8');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script').forEach((s) => s.remove());
  pageBody = doc.body.innerHTML;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** /api/live-ranking?newgifts=1 の応答と同じ形({ ok, since, at, gifts })。 */
function giftsPayload(/** @type {number} */ since, /** @type {number} */ at) {
  return {
    ok: true, since, at,
    gifts: [{
      key: 'user123_1.png', name: 'きらきらケーキ', img: 'https://secure-dcdn.cdn.nimg.jp/nicolive/gift/user123_1.png?updatedAt=1766800000',
      point: 500, madeAt: at - HOUR, makerId: '123', makerName: '配信者あかね',
      liveId: 'lv350000001', liveTitle: 'クリスマス配信', firstAt: at - HOUR, onAir: true
    }]
  };
}

/**
 * 見ている今を nowMs にして、ページを開いたところから描かせる。
 * @returns {Promise<{ meta: HTMLElement, root: HTMLElement }>}
 */
async function openPage(/** @type {number} */ nowMs, /** @type {any} */ payload) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(nowMs);
  document.body.innerHTML = pageBody;
  vi.stubGlobal('fetch', vi.fn(async (/** @type {string} */ url) => {
    expect(String(url)).toBe('/api/live-ranking?newgifts=1');
    return { ok: true, status: 200, json: async () => payload };
  }));
  new Function(bundle)();
  const meta = /** @type {HTMLElement} */ (document.getElementById('meta'));
  const root = /** @type {HTMLElement} */ (document.getElementById('gifts-root'));
  await vi.waitFor(() => expect(meta.textContent).not.toBe('読み込み中…'), { timeout: 3000 });
  return { meta, root };
}

describe('🚩 /live/gifts/ 新しい集計で今年の分は、今までと1文字も変わらない', () => {
  it('3分前の集計: 上の1行は年なし・月日つき、届いた配信は「放送中」', async () => {
    const now = jst(2026, 12, 28, 21, 0);
    const { meta, root } = await openPage(now, giftsPayload(jst(2026, 12, 24, 12, 0), now - 3 * 60 * 1000));
    expect(meta.textContent).toBe('12/24 12:00から記録しています。最後の集計 12/28 20:57');
    expect(meta.querySelector('.stale')).toBeNull();
    expect(root.textContent).toContain('放送中: クリスマス配信');
    expect(root.textContent).not.toContain('届いた配信');
  });

  it('59分前の集計(しきい値の手前)も今までどおり', async () => {
    const now = jst(2026, 12, 28, 21, 0);
    const { meta, root } = await openPage(now, giftsPayload(jst(2026, 12, 24, 12, 0), now - 59 * 60 * 1000));
    expect(meta.textContent).toBe('12/24 12:00から記録しています。最後の集計 12/28 20:01');
    expect(root.textContent).toContain('放送中: クリスマス配信');
  });
});

describe('🚩 /live/gifts/ 集計が止まったら「放送中」と言わず、古いことを書く', () => {
  it('3時間前で止まった集計: 「放送中」を出さず「届いた配信」、上の1行に /live/ と同じ注意', async () => {
    const now = jst(2026, 12, 28, 21, 0);
    const { meta, root } = await openPage(now, giftsPayload(jst(2026, 12, 24, 12, 0), jst(2026, 12, 28, 18, 0)));
    expect(root.textContent).not.toContain('放送中');
    expect(root.textContent).toContain('届いた配信: クリスマス配信');
    expect(meta.textContent).toBe('12/24 12:00から記録しています。最後の集計 12/28 18:00・⚠ 3時間前の情報です（更新が止まっている可能性があります）');
    expect(meta.querySelector('.stale')?.textContent).toBe('⚠ 3時間前の情報です（更新が止まっている可能性があります）');
  });

  it('時計ずれで集計が未来に見えても、古いとは言わない(今までどおり)', async () => {
    const now = jst(2026, 12, 28, 21, 0);
    const { meta, root } = await openPage(now, giftsPayload(jst(2026, 12, 24, 12, 0), now + 2 * 60 * 1000));
    expect(meta.textContent).toBe('12/24 12:00から記録しています。最後の集計 12/28 21:02');
    expect(root.textContent).toContain('放送中: クリスマス配信');
  });
});

describe('🚩 /live/gifts/ 年が明けたら、記録を始めた日と最後の集計に年を付ける', () => {
  it('年明け(1/5)に見る: 去年の 12/24 から記録 → 「2026/12/24 12:00から」、今年の集計は年なし', async () => {
    const now = jst(2027, 1, 5, 10, 0);
    const { meta, root } = await openPage(now, giftsPayload(jst(2026, 12, 24, 12, 0), jst(2027, 1, 5, 9, 58)));
    expect(meta.textContent).toBe('2026/12/24 12:00から記録しています。最後の集計 1/5 09:58');
    expect(root.textContent).toContain('放送中: クリスマス配信');
  });

  it('年をまたいだ直後(1/1 00:05)、最後の集計は去年の 23:55: 両方に年', async () => {
    const now = jst(2027, 1, 1, 0, 5);
    const { meta } = await openPage(now, giftsPayload(jst(2026, 12, 24, 12, 0), jst(2026, 12, 31, 23, 55)));
    expect(meta.textContent).toBe('2026/12/24 12:00から記録しています。最後の集計 2026/12/31 23:55');
  });

  it('集計が去年で止まったまま年が明けた: 両方に年と古い注意、「放送中」は出さない', async () => {
    const now = jst(2027, 1, 1, 12, 0);
    const { meta, root } = await openPage(now, giftsPayload(jst(2026, 12, 24, 12, 0), jst(2026, 12, 31, 18, 0)));
    expect(meta.textContent).toBe('2026/12/24 12:00から記録しています。最後の集計 2026/12/31 18:00・⚠ 18時間前の情報です（更新が止まっている可能性があります）');
    expect(root.textContent).not.toContain('放送中');
  });
});

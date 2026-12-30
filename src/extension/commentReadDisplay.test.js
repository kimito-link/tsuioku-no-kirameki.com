/** @vitest-environment happy-dom */
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chunkIndexKey, planMigrateMainToChunks, readChunkedComments } from '../lib/commentChunkStore.js';
import { tailStorageKey } from '../lib/commentTailBuffer.js';
import { commentsStorageKey, watchSnapshotStorageKey } from '../lib/storageKeys.js';
import { combineCanonicalComeviewRows } from '../lib/comeviewCanonicalRead.js';
import { correctBeginBasedVposRowsForSnapshot } from '../lib/vposBase.js';
import { runStorageOpWithTimeout } from '../lib/storageOpTimeout.js';
import { speechEmptyMessage } from '../lib/venueSpeechStats.js';

const lv = 'lv350000001';
const main = commentsStorageKey(lv);
const tail = tailStorageKey(lv);
const row = { liveId: lv, userId: '123', text: '応援しています', commentNo: '1', capturedAt: 1750000000000 };
const missing = { [chunkIndexKey(lv)]: planMigrateMainToChunks(lv, [row]).index };
const source = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
let open;

beforeAll(async () => {
  // 窓の起動と定期実行だけテスト側から操作し、本番の読み・描画を使う。
  const contents = source('./comeview-entry.js').replace('void main();', `
    _liveId = '${lv}';
    export { requestFullRefresh, showUserDetail, showNgPanel, timerTick, processHotSnapshots, flushDeferredHotSnapshots, pollHotSnapshots, switchToLiveId };
    export const setPaused = (v) => { _paused = v; };
  `);
  const out = await build({
    stdin: { contents, resolveDir: dirname(fileURLToPath(import.meta.url)) },
    bundle: true, write: false, format: 'iife', globalName: 'cv',
    plugins: [{ name: 'local-js', setup(b) {
      b.onResolve({ filter: /^\./ }, ({ path, resolveDir }) => ({ path: resolve(resolveDir, path), namespace: 'local' }));
      b.onLoad({ filter: /.*/, namespace: 'local' }, ({ path }) => ({ contents: readFileSync(path, 'utf8'), resolveDir: dirname(path) }));
    } }]
  });
  open = new Function(out.outputFiles[0].text + '\nreturn cv;');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function setup(get) {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('[]')));
  vi.stubGlobal('indexedDB', undefined);
  vi.stubGlobal('chrome', { storage: { local: { get, set: async () => {} } } });
  document.body.innerHTML = '<span id="cvCount">0 件</span><div id="cvList"><div id="cvEmpty">コメントを待っています…</div></div>' +
    '<div id="cvPanel"><span id="cvPanelTitle"></span><div id="cvPanelBody"></div></div>';
  return open();
}

const count = () => document.getElementById('cvCount').textContent;
const panel = () => document.getElementById('cvPanelBody').textContent;

it('コメビュは以前の記録のデータベースを開けないときも0件と断定しない', async () => {
  const cv = setup(async () => ({}));
  vi.stubGlobal('indexedDB', { open() { throw Error('unavailable'); } });
  await cv.requestFullRefresh();
  expect(count()).not.toBe('0 件');
});

it('会場は正常に空なら発言なし、直近分だけの取得失敗なら読めた行を残す', async () => {
  let fail = false;
  const get = async (keys) => {
    if (!fail) return {};
    if (keys.includes(tail)) throw Error('storage');
    return { [main]: [row] };
  };
  vi.stubGlobal('chrome', { storage: { local: { get } } });
  expect(speechEmptyMessage('🎁10', await readSpeech(lv))).toContain('ギフト・広告のみ');
  fail = true;
  expect(await readSpeech(lv)).toMatchObject({ readFailed: true, rows: [expect.objectContaining({ text: row.text })] });
});

it('コメビュは初回の保存領域の失敗を0件にせず、再試行で本当の0件に戻す', async () => {
  let fail = true;
  const cv = setup(async () => { if (fail) throw Error('storage'); return {}; });
  await cv.requestFullRefresh();
  expect(count()).not.toContain('0 件');
  expect(document.getElementById('cvList').textContent).toContain('読み込め');
  fail = false;
  await cv.timerTick();
  expect(count()).toBe('0 件');
  expect(document.getElementById('cvList').textContent).not.toContain('読み込め');
});

it('コメビュは本体が時間切れでも0件と断定せず、次の読み直しで復帰する', async () => {
  let hang = true;
  const cv = setup(async (keys) => hang && keys.includes(main) ? new Promise(() => {}) : { [main]: [row] });
  const pending = cv.requestFullRefresh();
  await vi.advanceTimersByTimeAsync(8100);
  await pending;
  expect(count()).not.toContain('0 件');
  hang = false;
  await cv.requestFullRefresh();
  expect(count()).toBe('1 件');
  expect(document.getElementById('cvList').textContent).toContain(row.text);
});

it.each(['最初の読み込み', 'コメント本体'])('コメビュは前回が0件でも%sの失敗を区別する', async (step) => {
  let fail = false;
  const cv = setup(async (keys) => {
    if (fail && (step === '最初の読み込み' || keys.includes(main))) throw Error('storage');
    return {};
  });
  await cv.requestFullRefresh();
  expect(count()).toBe('0 件');
  fail = true;
  await cv.requestFullRefresh();
  expect(count()).toBe('—');
  expect(document.getElementById('cvList').textContent).toContain('読み込め');
});

it('コメビュは一部の記録が欠けても直前の一覧と件数を消さない', async () => {
  let bag = { [main]: [row] };
  const cv = setup(async () => bag);
  await cv.requestFullRefresh();
  expect(count()).toBe('1 件');
  bag = missing;
  await cv.requestFullRefresh();
  expect(count()).toContain('1 件');
  expect(document.getElementById('cvList').textContent).toContain(row.text);
});

it('コメビュの個人詳細は読み取り失敗を発言なしとせず、再度開くと読み直す', async () => {
  let fail = true;
  const cv = setup(async (keys) => {
    if (fail && keys.includes(main)) throw Error('storage');
    return { [main]: [row] };
  });
  await cv.showUserDetail(row);
  expect(panel()).toContain('読み込め');
  expect(panel()).not.toContain('発言がありません');
  fail = false;
  await cv.showUserDetail(row);
  expect(panel()).toContain('全 1 件');
  expect(panel()).toContain(row.text);
});

it('コメビュの個人詳細は時間切れで手元にある発言だけを全件と呼ばない', async () => {
  let hang = false;
  const cv = setup(async (keys) => hang && keys.includes(main) ? new Promise(() => {}) : { [main]: [row] });
  await cv.requestFullRefresh();
  hang = true;
  const pending = cv.showUserDetail(row);
  await vi.advanceTimersByTimeAsync(6100);
  await pending;
  expect(panel()).toContain(row.text);
  expect(panel()).not.toContain('全 1 件');
});

// 会場の常駐処理を起動せず、クリック時の読み口をそのまま使う。
const venue = source('./venueBar.js');
const read = venue.slice(venue.indexOf('const readVenueCommentRowsForSpeech ='), venue.indexOf('const onSpeechOutsideClick ='));
const deps = { readChunkedComments, commentsStorageKey, tailStorageKey, watchSnapshotStorageKey,
  combineCanonicalComeviewRows, correctBeginBasedVposRowsForSnapshot, runStorageOpWithTimeout, hasVenueExtensionContext: () => true };
const readSpeech = new Function(...Object.keys(deps), read + '\nreturn readVenueCommentRowsForSpeech;')(...Object.values(deps));

it.each(['直近分の取得失敗', '記録の一部欠落'])('会場は%sをギフトのみと断定しない', async (reason) => {
  const get = async (keys) => {
    if (reason === '記録の一部欠落') return missing;
    if (keys.includes(tail)) throw Error('storage');
    return {};
  };
  vi.stubGlobal('chrome', { storage: { local: { get } } });
  const state = await readSpeech(lv);
  expect(speechEmptyMessage('🎁10', state)).toContain('読み込み');
});

const other = { liveId: 'lv350000002', userId: '456', text: '次の配信の発言', commentNo: '1', capturedAt: 1750000100000 };
const list = () => document.getElementById('cvList').textContent;

it('コメビュは一時停止中に保留した前の配信の新着を、切り替えた配信へ足さない', async () => {
  const cv = setup(async () => ({ [main]: [row], [commentsStorageKey(other.liveId)]: [other] }));
  await cv.requestFullRefresh();
  cv.setPaused(true);
  cv.processHotSnapshots([row, { ...row, text: '前の配信の保留', commentNo: '2', capturedAt: row.capturedAt + 1000 }], []);
  await cv.switchToLiveId(other.liveId);
  cv.setPaused(false);
  await cv.flushDeferredHotSnapshots();
  expect(list()).toContain(other.text);
  expect(list()).not.toContain('前の配信の保留');
  expect(count()).toBe('1 件');
});

it('コメビュは切り替え前に始めた定期の読み取りが遅れて届いても、前の配信の行を足さない', async () => {
  let release;
  let hold = false;
  const late = { ...row, text: '遅れて届いた前の配信', commentNo: '2', capturedAt: row.capturedAt + 1000 };
  const cv = setup(async (keys) => {
    if (hold && [].concat(keys).includes(tail)) return new Promise((r) => { release = () => r({ [tail]: [late] }); });
    return { [main]: [row], [commentsStorageKey(other.liveId)]: [other] };
  });
  await cv.requestFullRefresh();
  hold = true;
  const polling = cv.pollHotSnapshots();
  await cv.switchToLiveId(other.liveId);
  release();
  await polling;
  expect(list()).toContain(other.text);
  expect(list()).not.toContain(late.text);
});

it.each(['別の人の詳細', '非表示にした人'])('コメビュの個人詳細は読み取り中に%sを開くと、前の人の発言を足さない', async (next) => {
  const second = { ...row, userId: '456', text: '2人目の発言', commentNo: '2' };
  let release;
  let hold = true;
  const cv = setup(async (keys) => {
    if (hold && [].concat(keys).includes(main)) return new Promise((r) => { release = () => r({ [main]: [row, second] }); });
    return { [main]: [row, second] };
  });
  const first = cv.showUserDetail(row);
  await vi.advanceTimersByTimeAsync(100);
  hold = false;
  if (next === '別の人の詳細') await cv.showUserDetail(second);
  else cv.showNgPanel();
  const before = panel();
  release();
  await first;
  expect(panel()).toBe(before);
  expect(panel()).not.toContain(row.text);
});

it('コメビュは過去の行を読んでいるとき、全体の読み直しで行が増えても読んでいる行を動かさない', async () => {
  const at = (n) => ({ ...row, commentNo: String(n), text: `${n}番`, capturedAt: row.capturedAt + n * 1000 });
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => at(from + i));
  let rows = range(11, 50);
  const cv = setup(async () => ({ [main]: rows, [tail]: rows }));
  // 1 行 20px、窓 100px の一覧として測る
  const list = document.getElementById('cvList');
  const lines = () => [...list.querySelectorAll('.nl-tl-row')];
  Object.defineProperty(list, 'clientHeight', { get: () => 100 });
  Object.defineProperty(list, 'scrollHeight', { get: () => lines().length * 20 });
  const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const i = lines().indexOf(this);
    const top = i < 0 ? 0 : i * 20 - list.scrollTop;
    return /** @type {DOMRect} */ ({ top, bottom: top + (i < 0 ? 100 : 20) });
  });
  const reading = () => {
    const el = lines().find((x) => x.getBoundingClientRect().bottom > 0);
    return [el.textContent.match(/\d+番/)[0], el.getBoundingClientRect().top];
  };
  await cv.requestFullRefresh(true);
  list.scrollTop = 205;
  expect(reading()).toEqual(['21番', -5]);

  rows = range(11, 55); // 末尾に 5 件
  await cv.requestFullRefresh();
  expect(lines()).toHaveLength(45);
  expect(reading()).toEqual(['21番', -5]);

  rows = range(8, 57); // 前に 3 件、末尾に 2 件(一覧の作り直し)
  await cv.requestFullRefresh();
  expect(lines()).toHaveLength(50);
  expect(reading()).toEqual(['21番', -5]);
  rect.mockRestore();
});

it('コメビュは一時停止中の読み直しで一覧を動かさず、読んでいる途中で止めたときも新着を出さない', async () => {
  let rows = [row];
  let afterRead = () => {};
  const cv = setup(async () => {
    const bag = { [main]: rows, [tail]: rows };
    afterRead();
    return bag;
  });
  const shown = () => document.querySelectorAll('#cvList .nl-tl-row').length;
  await cv.requestFullRefresh(true);
  expect(shown()).toBe(1);

  rows = [row, { ...row, commentNo: '2', text: '止めている間の発言', capturedAt: row.capturedAt + 1000 }];
  cv.setPaused(true);
  await cv.requestFullRefresh();
  expect(shown()).toBe(1);

  cv.setPaused(false);
  afterRead = () => cv.setPaused(true); // 読み始めたあとに止める
  await cv.requestFullRefresh();
  expect(shown()).toBe(1);

  afterRead = () => {};
  cv.setPaused(false);
  await cv.requestFullRefresh();
  expect(shown()).toBe(2);
});

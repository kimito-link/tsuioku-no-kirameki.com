import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { correctBeginBasedVposRowsForSnapshot } from './vposBase.js';
import { pickAppendedComeviewSnapshotRows } from './comeviewInstantRender.js';
import { combineCanonicalComeviewRows } from './comeviewCanonicalRead.js';
import { extractUserCommentRows, comeviewUserKeyForRow } from './comeviewActions.js';
import { formatVenueHoverRelativeTime } from './venueHoverCard.js';

// #1588 の続き: 配信開始(beginTime)に vpos を足して保存した公式番組の行(10 分遅い)を、
// 保存した行を時刻にして見せる読み手は全部 lib/vposBase.js の同じ道で直す(読むときだけ・保存は書き換えない)。

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (/** @type {string} */ rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

/** 保存したコメント行を読む呼び出し(定義・コメント行は数えない) */
const READ_CALL_RE = /\b(readChunkedComments|tailStorageKey|swBackfillStagedKey|commentsStorageKey|readAllCommentsFromDb|readRecentCommentsWithCountForLive|readRecentCommentsForLive)\(/g;

/** @param {string} src */
function countReadCalls(src) {
  let n = 0;
  for (const line of src.split('\n')) {
    const t = line.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) continue;
    for (const m of line.matchAll(READ_CALL_RE)) {
      if (/function\s*$/.test(line.slice(0, m.index))) continue;
      n += 1;
    }
  }
  return n;
}

/**
 * 保存したコメント行を読むファイルの一覧(2026-12-17 に全部を見た結果)。
 *   helper = そのファイルの中で correctBeginBasedVposRows(ForSnapshot) を通す
 *   shared = 直す道を持つ共有の読み(readCommentsForExport など)へ渡すだけ
 *   writer = 記録を書く側・畳む側(直した時刻を保存へ書き戻さないため、ここでは直さない)
 * 呼び出しの数が変わったら、足した読みが時刻を見せるなら直す道を通してから数を合わせる。
 * @type {Record<string, { calls: number, route: 'helper'|'shared'|'writer', why: string }>}
 */
const STORED_ROW_READERS = {
  'src/lib/readAllCommentsForLive.js': {
    calls: 11,
    route: 'helper',
    why: '応援タイムライン・HTML レポート・マーケ・メディアキットの共有の読み。readAllCommentsForBackup(自動バックアップの控え・4)は時刻を見せず保存の値のまま控えるので直さない'
  },
  'src/extension/popup-entry.js': {
    calls: 9,
    route: 'helper',
    why: '表示は全部 buildDisplayCommentEntries を通る。ほかは演出の検出(時刻を見ない)と記録の有無の確認'
  },
  'src/extension/comeview-entry.js': { calls: 8, route: 'helper', why: '正本の読み・テール(全量の描き直し・新着の差分・設定の変化)' },
  'src/extension/venueBar.js': {
    calls: 7,
    route: 'helper',
    why: '発言パネル(◯分前)は直す。席・レーンの並び順と吹き出しは時刻を見せない(並びは一様にずれるだけ)'
  },
  'src/extension/marketing-export-entry.js': { calls: 1, route: 'shared', why: 'IndexedDB の読みを readCommentsForExport に渡すだけ' },
  'src/extension/content-entry.js': { calls: 18, route: 'writer', why: '記録の書き手(重複の種・テールの畳み込み・保存)と、開いた時の件数だけの読み(時刻を見ない)' },
  'src/extension/backfill-sw-entry.js': { calls: 2, route: 'writer', why: '取り置きの書き手(遡り1・タブから渡された行と畳み込み1)' },
  'src/extension/offscreen-entry.js': { calls: 1, route: 'writer', why: 'IndexedDB の要約(recent)の書き手' },
  'src/lib/swBackfillStaging.js': { calls: 2, route: 'writer', why: '取り置きの鍵を作るだけ' }
};

/** @param {string} dir */
function walkJs(dir) {
  /** @type {string[]} */
  const out = [];
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...walkJs(rel));
    else if (e.name.endsWith('.js') && !e.name.endsWith('.test.js')) out.push(rel);
  }
  return out;
}

describe('保存したコメント行の読み手の一覧(新しい読み手が直す道を通らないまま増えたら落ちる)', () => {
  const found = /** @type {Record<string, number>} */ ({});
  for (const rel of [...walkJs('src/extension'), ...walkJs('src/lib')]) {
    const n = countReadCalls(read(rel));
    if (n) found[rel] = n;
  }

  it('読み手のファイルと呼び出しの数が一覧と同じ', () => {
    expect(found).toEqual(Object.fromEntries(Object.entries(STORED_ROW_READERS).map(([k, v]) => [k, v.calls])));
  });

  it('helper のファイルは直す道を実際に呼んでいる / shared は共有の読みへ渡している', () => {
    for (const [rel, v] of Object.entries(STORED_ROW_READERS)) {
      const src = read(rel);
      if (v.route === 'helper') expect(src, rel).toMatch(/correctBeginBasedVposRows(?:ForSnapshot)?\(/);
      if (v.route === 'shared') expect(src, rel).toMatch(/readCommentsForExport\(/);
    }
  });
});

const LV = 'lv342383970';
const BEGIN_MS = 1695034800 * 1000;
const VPOS_BASE_MS = BEGIN_MS - 600_000;
const officialSnap = { liveId: LV, programStartAtMs: BEGIN_MS, vposBaseAtMs: VPOS_BASE_MS };
/** #1506 より前の式(配信開始 + vpos×10ms)で保存された行 */
const oldRow = (/** @type {number} */ no, /** @type {number} */ vpos) => ({
  commentNo: String(no), text: `old${no}`, userId: '14087594', liveId: LV, vpos, capturedAt: BEGIN_MS + vpos * 10
});

describe('コメビュ: テール(nls_ctail_<lv>)の行も直す', () => {
  const src = read('src/extension/comeview-entry.js');
  /** @param {string} name */
  const body = (name) => {
    const start = src.indexOf(`function ${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    return src.slice(start, src.indexOf('\n}\n', start));
  };

  it('新着の差分(processHotSnapshots)は、今のテールも前のテールも同じ基準で直してから比べる', () => {
    const b = body('processHotSnapshots');
    expect(b).toMatch(/const tail = fixTailTimes\(capComeviewHotTail\(nextTail\)\)/);
    expect(b).toMatch(/const prevTail = fixTailTimes\(_tailRows\);/);
    expect(b).toMatch(/pickAppendedComeviewSnapshotRows\(prevTail, tail, 'comment'\)/);
  });

  it('全量の描き直し(performFullRefresh)はスナップショットも一緒に読み、テールを直して持つ', () => {
    const b = body('performFullRefresh');
    expect(b).toMatch(/const snapKey = watchSnapshotStorageKey\(lv\);/);
    expect(b).toMatch(/\n\s*snapKey,\n/);
    expect(b).toMatch(/setWatchSnapshot\(bag\[snapKey\]\);\n\s*_tailRows = fixTailTimes\(/);
  });

  it('スナップショットの変化を受け取り、配信が替われば捨てる', () => {
    expect(src).toMatch(/if \(snapKey && changes\[snapKey\] && setWatchSnapshot\(changes\[snapKey\]\.newValue\)\) void requestFullRefresh\(\);/);
    expect(src).toMatch(/_tailRows = \[\];\n\s*_watchSnapshot = null;/);
    expect(src).toMatch(/const fixTailTimes = \(rows\) => correctBeginBasedVposRowsForSnapshot\([^)]*\), _watchSnapshot, _liveId\);/);
  });

  it('直さないと、テールにしかない昔の行は時刻が 10 分遅いまま出る(直す前の確認)', () => {
    const tail = [oldRow(1, 60000)];
    expect(Number(tail[0].capturedAt) - BEGIN_MS).toBe(600_000);
    expect(Number(correctBeginBasedVposRowsForSnapshot(tail, officialSnap, LV)[0].capturedAt) - BEGIN_MS).toBe(0);
  });

  it('スナップショットが後から届いても、前のテールを同じく直して比べるので全部を新着にしない', () => {
    const prevRaw = [oldRow(1, 60000), { text: '番号の無い行', userId: 'u2', liveId: LV, vpos: 61000, capturedAt: BEGIN_MS + 610_000 }];
    const nextRaw = [...prevRaw, oldRow(3, 62000)];
    const fix = (/** @type {any[]} */ rows) => correctBeginBasedVposRowsForSnapshot(rows, officialSnap, LV);
    // 前の描画のときはまだスナップショットが無かった(_tailRows は直していない)
    const added = pickAppendedComeviewSnapshotRows(fix(prevRaw), fix(nextRaw), 'comment');
    expect(added.map((r) => r.commentNo)).toEqual(['3']);
    expect(Number(added[0].capturedAt)).toBe(VPOS_BASE_MS + 620_000);
    // 直さずに比べると、番号の無い行も「新着」になって二重に出る
    expect(pickAppendedComeviewSnapshotRows(prevRaw, fix(nextRaw), 'comment')).toHaveLength(3);
  });
});

describe('会場の発言パネル: 「◯分前」と最後の発言の時刻も直す', () => {
  const src = read('src/extension/venueBar.js');

  it('テールと一緒にスナップショットを読み、合流した行を直す', () => {
    expect(src).toMatch(
      /get\(\[tKey, snapKey\]\), 8000\);\n\s*rows = combineCanonicalComeviewRows\([^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*rows = correctBeginBasedVposRowsForSnapshot\(rows, bag\?\.\[snapKey\], lid\);/
    );
  });

  it('開始の 2 分後の発言を 15 分後に開くと「13分前」(直さないと「3分前」)', () => {
    const now = BEGIN_MS + 15 * 60_000;
    const chunk = [oldRow(1, 60000 + 12000)]; // vposBaseTime から 720 秒 = 開始の 2 分後
    const merged = correctBeginBasedVposRowsForSnapshot(combineCanonicalComeviewRows(chunk, []), officialSnap, LV);
    const { rows } = extractUserCommentRows(merged, comeviewUserKeyForRow({ userId: '14087594' }), 200);
    expect(formatVenueHoverRelativeTime(rows[0].capturedAt, now)).toBe('13分前');
    expect(formatVenueHoverRelativeTime(chunk[0].capturedAt, now)).toBe('3分前');
  });
});

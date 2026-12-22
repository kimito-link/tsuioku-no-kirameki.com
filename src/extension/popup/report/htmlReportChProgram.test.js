import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { buildHtmlReportDocument } from './htmlReportDocument.js';
import { readCommentsForExport } from '../../../lib/readAllCommentsForLive.js';
import { pickCommentsForExport } from '../../../lib/pickCommentsForExport.js';
import { commentsStorageKey } from '../../../lib/storageKeys.js';

/**
 * ch…(チャンネル放送)の保存キーには毎週の番組のコメントが積まれる(chStorageLiveId.js の退避)。
 * HTML レポートの「保存コメント数」・よく書いた人・コメント一覧に先週の番組を混ぜない。
 * 保存 → 書き出し用の読み(readCommentsForExport) → 選ぶ(pickCommentsForExport) → 組み立て、の本物の順で確かめる。
 */
const CH = 'ch2649012';
const MIN = 60_000;
const LAST_WEEK_AT = Date.parse('2026-12-15T11:00:00.000Z'); // 先週の番組(20:00 JST)
const THIS_WEEK_AT = LAST_WEEK_AT + 7 * 24 * 60 * MIN; // 今週の番組

/**
 * @param {string} liveId
 * @param {number} t0
 * @param {number} count
 * @param {{ userId: string, nickname: string, text: string, firstNo: number }} who
 */
function programRows(liveId, t0, count, who) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${liveId}_${who.firstNo + i}`,
    liveId,
    commentNo: String(who.firstNo + i),
    text: `${who.text}${i}`,
    userId: who.userId,
    nickname: who.nickname,
    capturedAt: t0 + i * MIN,
    vpos: i * 6000
  }));
}

/** 保存の順(先週の番組の後ろに今週の番組が足される) */
function storedRows(liveId) {
  return [
    ...programRows(liveId, LAST_WEEK_AT, 30, { userId: '41001', nickname: 'センシュウノジョウレン', text: '先週の番組のコメント', firstNo: 1 }),
    ...programRows(liveId, THIS_WEEK_AT, 12, { userId: '52002', nickname: 'コンシュウノヒト', text: '今週の番組のコメント', firstNo: 1 })
  ];
}

/** @param {string} liveId @param {unknown[]} rows */
async function readExportComments(liveId, rows) {
  const key = commentsStorageKey(liveId);
  return readCommentsForExport(liveId, {
    readAllFromCommentDb: async () => null,
    getMany: async (keys) => (keys.includes(key) ? { [key]: rows } : {}),
    nowMs: THIS_WEEK_AT + 20 * MIN
  });
}

function installChromeStub() {
  globalThis.chrome = /** @type {any} */ ({
    runtime: { getURL: (p) => `chrome-extension://fake/${p}`, sendMessage: (_m, cb) => cb?.(null), lastError: undefined },
    storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } }
  });
  globalThis.fetch = /** @type {any} */ (vi.fn(async () => ({ ok: false })));
}

function deps() {
  return {
    readOfficialEventDomBundleFromStorage: vi.fn(async () => null),
    resolveBroadcasterProfileModel: vi.fn(async () => null),
    withTimeout: (p) => p,
    readAllCommentsForLive: vi.fn(async () => []),
    yieldToBrowserPaint: vi.fn(async () => {}),
    getCachedAnonymousIdenticonDataUrl: vi.fn(() => ''),
    watchMetaSnapshot: null,
    inlinePassive: false
  };
}

/** @param {any[]} comments @param {string} liveId */
function buildReport(comments, liveId) {
  return buildHtmlReportDocument(comments, null, '', liveId, `https://live.nicovideo.jp/watch/${liveId}`, null, /** @type {any} */ (deps()));
}

describe('ch… の HTML レポートは今の番組のコメントだけで作る', () => {
  beforeEach(() => {
    installChromeStub();
  });

  it('保存コメント数・よく書いた人・コメント一覧に先週の番組が入らない', async () => {
    const full = await readExportComments(CH, storedRows(CH));
    expect(full).toHaveLength(42); // 保存には両方の番組がある

    const comments = pickCommentsForExport(full, [], false, CH);
    const html = await buildReport(comments, CH);
    expect(html).toMatch(/保存コメント数<\/th><td>12<\/td>/);
    expect(html).toContain('コンシュウノヒト');
    expect(html).toContain('今週の番組のコメント0');
    expect(html).not.toContain('センシュウノジョウレン');
    expect(html).not.toContain('先週の番組のコメント');
  });

  it('切る前(放送 ID を渡さない)は先週の番組が混ざっていた', async () => {
    const full = await readExportComments(CH, storedRows(CH));
    const html = await buildReport(pickCommentsForExport(full, [], false), CH);
    expect(html).toMatch(/保存コメント数<\/th><td>42<\/td>/);
    expect(html).toContain('センシュウノジョウレン');
  });

  it('lv… は今までどおり保存の全部を使う', async () => {
    const lv = 'lv349876543';
    const full = await readExportComments(lv, storedRows(lv));
    const comments = pickCommentsForExport(full, [], false, lv);
    expect(comments).toBe(full);
    const html = await buildReport(comments, lv);
    expect(html).toMatch(/保存コメント数<\/th><td>42<\/td>/);
    expect(html).toContain('センシュウノジョウレン');
  });

  it('保存が空で表示の行に頼るときも、ch… は今の番組だけ', () => {
    const mem = storedRows(CH);
    const out = pickCommentsForExport([], mem, true, CH);
    expect(out).toHaveLength(12);
    expect(out.every((c) => c.userId === '52002')).toBe(true);
  });
});

describe('配線: 書き出しのコメントを選ぶところで放送 ID を渡す', () => {
  it('popup-entry.js(HTML レポート・レポートの下見)', () => {
    const src = readFileSync(new URL('../../popup-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('pickCommentsForExport(full, memEntries, memLive === lid, lid)');
  });

  it('marketing-export-entry.js(マーケ分析と、その中の HTML レポートの章)', () => {
    const src = readFileSync(new URL('../../marketing-export-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('pickCommentsForExport(full, [], false, liveId)');
  });
});

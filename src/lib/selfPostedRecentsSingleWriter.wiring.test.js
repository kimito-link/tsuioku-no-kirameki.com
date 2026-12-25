import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/** @param {string} dir */
function walk(dir) {
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.(js|mjs)$/.test(name) && !name.includes('.test.')) out.push(p);
  }
  return out;
}

describe('自分の投稿の控え(nls_self_posted_recents)を書くのは裏方だけ', () => {
  it('src のどこも控えを直接書かない(書くのは selfPostedRecentsOwner.js の1か所)', () => {
    const writers = walk(join(ROOT, 'src'))
      .filter((p) => /\[KEY_SELF_POSTED_RECENTS\]\s*:|['"]nls_self_posted_recents['"]\s*\]?\s*:/.test(readFileSync(p, 'utf8')))
      .map((p) => relative(ROOT, p).replace(/\\/g, '/'));
    expect(writers).toEqual(['src/lib/selfPostedRecentsOwner.js']);
  });

  it('popup の送信・取り消し・照合は操作を裏方へ送る', () => {
    const src = read('src/extension/popup-entry.js');
    expect(src).toContain("sendSelfPostedOps([{ kind: 'append', ...item, dedupeMs: SELF_POST_DUPLICATE_WINDOW_MS }])");
    expect(src).toContain("await sendSelfPostedOps([{ kind: 'remove', items: [item] }]);");
    // 控えが裏方に載ってから送る(#1354)
    expect(src).toContain('if (appended) noted = await appended.sent;');
    expect(src).toContain('withInFlightSelfPosted(stored, selfPostedAppendsInFlight.values())');
  });

  it('控えを使う(消す)のは content の記録だけ。popup の照合は画面に印を付けるだけ(#1354)', () => {
    const popup = read('src/extension/popup-entry.js');
    const fn = popup.slice(popup.indexOf('function reconcileStoredOwnPostedEntries'), popup.indexOf('function buildDisplayCommentEntries'));
    expect(fn).not.toMatch(/sendSelfPostedOps|storageSetSafe/);
    // popup が控えを消すのは自分の送信が失敗して、その送信で足した控えを取り消すときの1か所だけ。
    expect(popup.match(/kind: 'remove'/g)).toHaveLength(1);
    const content = read('src/extension/content-entry.js');
    expect(content).toContain('pickSelfPostedMarks(chunkMode ? added : next, pendingItems, liveId, normalizeCommentText)');
    // content が控えを消すのは、記録で使ったときと、ページの欄から送れなかったときの取り消しだけ。
    expect(content.match(/kind: 'remove'/g)).toHaveLength(2);
    expect(content).toContain("[{ kind: 'remove', items: [item] }]");
  });

  it('横の欄の送信が時間切れ(応答不明)なら、控えに「届いたか分からない」印を付ける操作を裏方へ送る(#1366 の 1)', () => {
    const src = read('src/extension/popup-entry.js');
    expect(src).toContain('if (appended && shouldMarkOptimisticPostUnconfirmed(result)) markSelfPostedItemUnconfirmed(appended.item, requestSelfCommentInstantPaint);');
    expect(src).toContain("void sendSelfPostedOps([{ kind: 'unconfirm', items: [item] }]);");
    expect(src).toContain('selfPostedRecentsCache = withSelfPostedUnconfirmed(selfPostedRecentsCache, [item]);');
    // 窓を短くするのは照合の正本(行を拾った時刻で見る)。content の記録は storage から読んだ印をそのまま渡す。
    expect(read('src/lib/selfPostedMatcher.js')).toContain('if (rec.unconfirmed === true) item.unconfirmed = true;');
  });

  it('時間切れの仮の行「送信中」は、照合と同じ窓が過ぎたら出さない。窓が過ぎた直後に描き直す(#1419 の残り)', () => {
    const popup = read('src/extension/popup-entry.js');
    const fn = popup.slice(popup.indexOf('function buildDisplayCommentEntries'), popup.indexOf('function storyGrowthAvatarSrcCandidate'));
    expect(fn).toContain('buildPendingSelfPostedRows(selfPostedRecentsCache, lid, consumedIndexes, Date.now(), watchMetaCache.snapshot)');
    expect(read('src/lib/popupEntryPendingSelfPost.js')).toContain('selectPendingSelfPostedItems(recents, liveId, consumedIndexes, now)');
    // 描き直しが表示用の行の記憶で止まらないよう、窓の過ぎ方も記憶の鍵に入る(displayEntriesMemo.js)
    expect(read('src/lib/displayEntriesMemo.js')).toContain('isUnconfirmedSelfPostedRecentExpired(it, now)');
    const mark = popup.slice(popup.indexOf('function markSelfPostedItemUnconfirmed'), popup.indexOf('function markSelfPostedItemUnconfirmed') + 600);
    expect(mark).toContain('setTimeout(repaint, item.at + SELF_POST_UNCONFIRMED_LATE_MS + 1000 - Date.now())');
    // 窓の正本は照合と同じ定数(selfPostedMatcher.js)。仮の行を選ぶ関数はそれを使う。
    expect(read('src/lib/popupEntryPendingSelfPost.js')).toContain("import { isUnconfirmedSelfPostedRecentExpired } from './selfPostedMatcher.js';");
  });

  it('content の入力欄からの送信と記録の消費も裏方へ送り、消費は行を書けたあと', () => {
    const src = read('src/extension/content-entry.js');
    expect(src).toMatch(/sendSelfPostedRecentsOps\(\(m\) => chrome\.runtime\.sendMessage\(m\), \[\n\s+\{ kind: 'append', liveId: lid, at: now, textNorm, textRaw: rawText, dedupeMs: SELF_POST_NATIVE_DEDUPE_MS \}/);
    const write = src.indexOf('if (chunkMode && chunkCommentWrite) liveChunkIndex = chunkCommentWrite.index;');
    const remove = src.indexOf("[{ kind: 'remove', items: consumed.usedItems }], 1500)");
    expect(write).toBeGreaterThan(-1);
    expect(remove).toBeGreaterThan(write);
  });

  it('裏方は受け口のバンドルを読み込み、ビルドがそれを作る', () => {
    expect(read('extension/background.js')).toContain("importScripts('dist/self-posted-sw.js')");
    expect(read('scripts/build.mjs')).toContain("outfile: 'extension/dist/self-posted-sw.js'");
    const entry = read('src/extension/self-posted-sw-entry.js');
    expect(entry).toContain('chrome.runtime.onMessage.addListener');
    expect(entry).toContain('createSelfPostedRecentsOwner');
  });
});

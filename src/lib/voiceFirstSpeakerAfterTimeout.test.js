// コメビュを開いた直後(まだ一度も全体を描けていない)に記録の読みが時間切れ(8秒)になると、
// テールの人しか覚えられず、前からコメントしている人(チャンクにだけ居る人)の次の1件を
// 「この配信で初めてのコメント」とみなして、混雑中も読んでいた(遅い PC)。
// 決まり: 記録を全部読んで覚えるまでは、その配信の誰も「初めて」とは言わない(読み上げは止めない)。
// 記録の行は本物の形(画面から読んだ行・通信の行)をチャンクに書いたもの。テールは記録の最新の行。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCommentDedupeState, mergeNewCommentsIncremental } from './commentRecord.js';
import { ndgrChatsToMergeRows } from './ndgrChatRows.js';
import { chunkIndexKey, planAppendRowsAsChunks, planMigrateMainToChunks, readChunkedComments } from './commentChunkStore.js';
import { commentsStorageKey } from './storageKeys.js';
import { readComeviewCanonicalRows } from './comeviewCanonicalRead.js';
import { combineCanonicalComeviewRows } from './comeviewRows.js';
import { runStorageOpWithTimeout } from './storageOpTimeout.js';
import { voiceSpeakerKeyForItem } from './voiceAssignment.js';
import {
  classifyVoiceImportance,
  createVoiceFirstSpeakerState,
  markVoiceSpeakersSeededInLive,
  noteVoiceFirstInLiveAfterSeed,
  noteVoiceSpeakerInLive,
  seedVoiceSpeakersInLive,
  voiceSpeakerKeysOfRows
} from './voiceBusyPriority.js';

const LV = 'lv350000777';
/** 前からいる人: 画面(コメント欄の表)から読んだ行(parseNicoLiveTableRow の形)。チャンクにだけ居る。 */
const EARLY_ROW = { commentNo: '41', text: 'こんばんは', userId: '12345678', nickname: 'りんくファン', capturedAt: 1_766_500_000_000 };
/** あとから来た人: 通信(NDGR)で届いた行(decodeChat の形を保存の形へ)。最新なのでテールにも居る。 */
const LATE_ROWS = ndgrChatsToMergeRows([
  { no: 42, rawUserId: 87654321, hashedUserId: '', name: 'あとから', content: 'わこつ', vpos: 361500, accountStatus: 0, is184: false }
]);

/** @param {Record<string, unknown>} bag */
const getManyFrom = (bag) => async (/** @type {string[]} */ keys) => {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const k of keys) if (k in bag) out[k] = bag[k];
  return out;
};

async function storedBag() {
  const state = buildCommentDedupeState(LV, []);
  const stored = [
    ...mergeNewCommentsIncremental(LV, state, [EARLY_ROW]).added,
    ...mergeNewCommentsIncremental(LV, state, LATE_ROWS).added
  ];
  const plan = planAppendRowsAsChunks(LV, planMigrateMainToChunks(LV, []).index, stored);
  return { bag: { ...plan.writes, [chunkIndexKey(LV)]: plan.index }, tail: stored.slice(-1) };
}

/**
 * コメビュの全体描き直し(comeview-entry.js performFullRefresh)の読み→覚えるまでと同じ手順。
 * @param {ReturnType<typeof createVoiceFirstSpeakerState>} st
 * @param {Record<string, unknown>} bag
 * @param {unknown[]} tail
 * @param {{ stall: boolean }} opt stall=チャンクの読みが返ってこない(遅い PC)
 */
async function fullRefreshLikeComeview(st, bag, tail, { stall }) {
  /** @type {unknown[]} */
  let comments = [];
  let canonicalReadDone = true;
  try {
    const res = await runStorageOpWithTimeout(
      () => readComeviewCanonicalRows(LV, 3000, {
        readDbRecentWithCount: async () => ({ rows: [], total: 0 }),
        readDbAll: async () => null,
        readLocalRows: async () => stall
          ? new Promise(() => {})
          : (await readChunkedComments(LV, commentsStorageKey(LV), getManyFrom(bag))).rows,
        readTail: async () => tail
      }),
      20
    );
    comments = res.rows;
  } catch {
    // 一度も描けていない(_canonicalReconciled=false)ので、テールだけで描く
    comments = [];
    canonicalReadDone = false;
  }
  comments = combineCanonicalComeviewRows(comments, tail);
  seedVoiceSpeakersInLive(st, LV, voiceSpeakerKeysOfRows(comments, []));
  if (canonicalReadDone) markVoiceSpeakersSeededInLive(st, LV);
  return comments;
}

/** コメビュの声の件の鍵(voiceUserKeyForItem: userId・nickname)。 */
const earlyKey = voiceSpeakerKeyForItem({ userId: '12345678', nickname: 'りんくファン' });

describe('コメビュ: 開いた直後の記録の読みが時間切れでも、前からいる人を「初めて」にしない', () => {
  it('時間切れ(テールだけ)のあと、チャンクにだけ居る人の次の1件は大事扱いにならない', async () => {
    const { bag, tail } = await storedBag();
    const st = createVoiceFirstSpeakerState();
    const drawn = await fullRefreshLikeComeview(st, bag, tail, { stall: true });
    // 時間切れなのでテールの人しか見えていない(前からいる人は記録に居るのに覚えられていない)
    expect(drawn.map((r) => /** @type {any} */ (r).userId)).toEqual(['87654321']);
    expect(st.seen.has(earlyKey)).toBe(false);
    // 直す前の判定(noteVoiceSpeakerInLive)だと「初めて」になっていた
    const before = { liveId: st.liveId, seen: new Set(st.seen) };
    expect(noteVoiceSpeakerInLive(before, LV, earlyKey)).toBe(true);
    // 今の判定: 全部読んで覚えるまでは「初めて」と言わない
    expect(classifyVoiceImportance({
      kind: 'comment',
      text: 'ただいま',
      userId: '12345678',
      firstInLive: noteVoiceFirstInLiveAfterSeed(st, LV, earlyKey)
    })).toBe('');
  });

  it('あとで全部読めたら、本当に初めての人はまた「初めて」になる・前からいる人はならない', async () => {
    const { bag, tail } = await storedBag();
    const st = createVoiceFirstSpeakerState();
    await fullRefreshLikeComeview(st, bag, tail, { stall: true });
    await fullRefreshLikeComeview(st, bag, tail, { stall: false });
    expect(noteVoiceFirstInLiveAfterSeed(st, LV, earlyKey)).toBe(false);
    expect(noteVoiceFirstInLiveAfterSeed(st, LV, voiceSpeakerKeyForItem({ userId: '99999999', nickname: 'はじめて' }))).toBe(true);
  });

  it('時間切れでなければ今までどおり(全部読めた時点で初めての人は「初めて」)', async () => {
    const { bag, tail } = await storedBag();
    const st = createVoiceFirstSpeakerState();
    await fullRefreshLikeComeview(st, bag, tail, { stall: false });
    expect(noteVoiceFirstInLiveAfterSeed(st, LV, earlyKey)).toBe(false);
    expect(noteVoiceFirstInLiveAfterSeed(st, LV, '77777777')).toBe(true);
  });

  it('記録が空の配信でも、全部読めたら印が付く・別の配信へ移ったら印は消える', () => {
    const st = createVoiceFirstSpeakerState();
    seedVoiceSpeakersInLive(st, LV, []);
    markVoiceSpeakersSeededInLive(st, LV);
    expect(noteVoiceFirstInLiveAfterSeed(st, LV, '12345678')).toBe(true);
    expect(noteVoiceFirstInLiveAfterSeed(st, 'lv350000778', '55555555')).toBe(false);
  });
});

describe('配線(コメビュ)', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const cv = readFileSync(path.join(repoRoot, 'src/extension/comeview-entry.js'), 'utf8');
  it('声の件は「全部読んで覚えたあと」の判定を使う', () => {
    // 知らせの件(レイド等)は初めてにしない印を前に置く(noticeRowsNotComments.test.js)
    expect(cv).toContain('firstInLive: !isVoiceNoticeItem(item) && noteVoiceFirstInLiveAfterSeed(_voiceFirstSpeakerState, _liveId, userKey)');
    expect(cv).not.toContain('firstInLive: noteVoiceSpeakerInLive(');
  });
  it('時間切れでテールだけのときは印を付けない・覚えたあと読む前に印を付ける', () => {
    const start = cv.indexOf('async function performFullRefresh(');
    const body = cv.slice(start, cv.indexOf('\nfunction requestFullRefresh(', start));
    const timedOut = body.indexOf('canonicalReadDone = false;');
    expect(timedOut).toBeGreaterThan(body.indexOf('} catch {\n    // ★時間切れ'));
    const seed = body.indexOf('seedVoiceSpeakersInLive(_voiceFirstSpeakerState, lv,');
    const mark = body.indexOf('if (_liveId === lv && canonicalReadDone) markVoiceSpeakersSeededInLive(_voiceFirstSpeakerState, lv);');
    expect(mark).toBeGreaterThan(seed);
    expect(body.indexOf('enqueueLiveVoiceItems(refreshVoiceItems);')).toBeGreaterThan(mark);
    expect(body.indexOf('enqueueLiveVoiceItems(primes);')).toBeGreaterThan(mark);
  });
});

// 読み直し・開き直しのあと、前からコメントしている人を「この配信で初めてのコメント」とみなして、
// 混雑中にも読んでいたのを直す(記録にもう居る人を覚える・voiceBusyPriority.js seedVoiceSpeakersInLive)。
// 記録の行は本物の形(画面から読んだ行・通信の行・同じ番号の印付きの通信の行)をチャンクに書いて読み直したもの。
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCommentDedupeState, mergeNewCommentsIncremental } from './commentRecord.js';
import { ndgrChatsToMergeRows } from './ndgrChatRows.js';
import { chunkIndexKey, planAppendRowsAsChunks, planMigrateMainToChunks, readChunkedComments } from './commentChunkStore.js';
import { commentsStorageKey } from './storageKeys.js';
import { userLaneCandidatesFromStorage } from './userLaneCandidatesFromStorage.js';
import {
  classifyVoiceImportance,
  createVoiceFirstSpeakerState,
  noteVoiceSpeakerInLive,
  seedVoiceSpeakersInLive,
  voiceSpeakerKeysOfRows
} from './voiceBusyPriority.js';
import { voiceSpeakerKeyForItem } from './voiceAssignment.js';
import { VoicePlayer } from './voicePlayer.js';

const LV = 'lv350000001';
/** 画面(コメント欄の表)から読んだ行(parseNicoLiveTableRow の形)。 */
const DOM_ROW = { commentNo: '41', text: 'こんばんは', userId: '12345678', nickname: 'りんくファン', avatarUrl: 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/1234/12345678.jpg', capturedAt: 1_766_500_000_000 };
/** 通信(NDGR)で届いた同じ番号の行と、184 の人の行(decodeChat の形を ndgrChatsToMergeRows で保存の形へ)。 */
const NDGR_ROWS = ndgrChatsToMergeRows([
  { no: 41, rawUserId: 12345678, hashedUserId: '', name: 'りんくファン', content: 'こんばんは🌙', vpos: 360000, accountStatus: 0, is184: false },
  { no: 42, rawUserId: null, hashedUserId: 'a:Qx7pLm2Vb9Tz', name: '', content: '初見です', vpos: 361500, accountStatus: 0, is184: true }
]);

/** @param {Record<string, unknown>} bag */
const getManyFrom = (bag) => async (/** @type {string[]} */ keys) => {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const k of keys) if (k in bag) out[k] = bag[k];
  return out;
};

/** 配信中に記録したものを、ページを読み直したあとに読む(チャンクの印付きの行は畳まれる)。 */
async function storedRowsAfterReload() {
  const state = buildCommentDedupeState(LV, []);
  const stored = [
    ...mergeNewCommentsIncremental(LV, state, [DOM_ROW]).added,
    ...mergeNewCommentsIncremental(LV, state, NDGR_ROWS).added
  ];
  expect(stored.some((r) => /** @type {any} */ (r).ndgrUpgrade === true)).toBe(true);
  const plan = planAppendRowsAsChunks(LV, planMigrateMainToChunks(LV, []).index, stored);
  const bag = { ...plan.writes, [chunkIndexKey(LV)]: plan.index };
  const read = await readChunkedComments(LV, commentsStorageKey(LV), getManyFrom(bag));
  expect(read.rows).toHaveLength(2);
  return read.rows;
}

describe('記録にもう居る人は、この配信で初めてのコメントではない', () => {
  it('会場: 参加者(記録から集めた人)を覚えると、読み直したあとの次の1件は「初めて」にならない', async () => {
    const rows = await storedRowsAfterReload();
    const st = createVoiceFirstSpeakerState();
    const keys = voiceSpeakerKeysOfRows(userLaneCandidatesFromStorage(rows, LV, { requireText: true }));
    expect(keys.sort()).toEqual(['12345678', 'a:Qx7pLm2Vb9Tz']);
    expect(seedVoiceSpeakersInLive(st, LV, keys)).toBe(2);
    // 会場の声の件と同じ鍵(buildVenueHeadlessVoiceItem: userId・名前)
    const regular = voiceSpeakerKeyForItem({ userId: '12345678', nickname: '' });
    expect(classifyVoiceImportance({ kind: 'comment', text: 'ただいま', userId: '12345678', firstInLive: noteVoiceSpeakerInLive(st, LV, regular) })).toBe('');
    expect(noteVoiceSpeakerInLive(st, LV, 'a:Qx7pLm2Vb9Tz')).toBe(false);
    // 記録に居ない人は今までどおり「初めて」
    expect(noteVoiceSpeakerInLive(st, LV, '99999999')).toBe(true);
  });

  it('コメビュ: 記録の行から覚える。これから読む行(同じ番号)の人は覚えない', async () => {
    const rows = await storedRowsAfterReload();
    const voicing = [{ kind: 'comment', commentNo: '42', userId: 'a:Qx7pLm2Vb9Tz', nickname: '匿名', text: '初見です' }];
    const keys = voiceSpeakerKeysOfRows(rows, voicing);
    expect(keys).toEqual(['12345678']);
    const st = createVoiceFirstSpeakerState();
    seedVoiceSpeakersInLive(st, LV, keys);
    // コメビュの鍵(voiceUserKeyForItem: userId・nickname)
    expect(noteVoiceSpeakerInLive(st, LV, voiceSpeakerKeyForItem({ userId: 'a:Qx7pLm2Vb9Tz', nickname: '匿名' }))).toBe(true);
    expect(noteVoiceSpeakerInLive(st, LV, voiceSpeakerKeyForItem({ userId: '12345678', nickname: 'りんくファン' }))).toBe(false);
  });

  it('人の ID も名前も無い行(来場のお知らせ等)は覚えない・別の配信へ移ったら数え直す', () => {
    expect(voiceSpeakerKeysOfRows([{ commentNo: '', text: '好きな人が来場しました', userId: null }])).toEqual([]);
    const st = createVoiceFirstSpeakerState();
    seedVoiceSpeakersInLive(st, LV, ['12345678']);
    expect(noteVoiceSpeakerInLive(st, 'lv350000002', '12345678')).toBe(true);
  });
});

describe('VoicePlayer: 読み直したあと、混雑中に前からいる人のふつうのコメントを読まない', () => {
  function makePlayer() {
    return new VoicePlayer({
      storage: { get: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue() },
      isObsMode: () => false,
      audioConstructor: function () {
        return { duration: 1, playbackRate: 1, preservesPitch: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), play: vi.fn().mockResolvedValue(), pause: vi.fn() };
      },
      createObjectURL: vi.fn().mockReturnValue('blob:test'),
      revokeObjectURL: vi.fn(),
      fetchVoicevoxAlive: vi.fn().mockResolvedValue(true),
      fetchVoiceStyleIds: vi.fn().mockResolvedValue([1, 2, 3]),
      fetchSynthesizeVoice: vi.fn(() => new Promise(() => {})),
      resolveVoice: vi.fn().mockReturnValue({ speaker: 1, speedOffset: 0 })
    });
  }

  it('読み直した直後(新しい会場)でも、記録にいる人の次の1件は大事扱いにせず、深い混雑では読まない', async () => {
    const rows = await storedRowsAfterReload();
    const player = makePlayer();
    await player.enable({ persist: false });
    // 待ちを深くする(4件以上=深い混雑)
    player.enqueue(['わこつ', '待ってた', 'こんばんは', 'きたよ', '音量ちょうどいい'].map((text, i) => ({ kind: 'comment', userId: `p${i}`, nickname: `p${i}`, text, liveId: LV })));
    await new Promise((r) => setTimeout(r, 5));
    expect(player.queue.length).toBeGreaterThanOrEqual(4);
    const regularItem = { kind: 'comment', userId: '12345678', nickname: 'りんくファン', text: 'ただいま', liveId: LV };
    // 覚える前(読み直した直後の会場): 記録にいる人でも「初めて」=大事扱い
    expect(player.previewImportant(regularItem)).toBe(true);
    expect(player.noteSpeakersInLive(LV, voiceSpeakerKeysOfRows(userLaneCandidatesFromStorage(rows, LV, { requireText: true })))).toBe(2);
    expect(player.previewImportant(regularItem)).toBe(false);
    const onDropped = vi.fn();
    const before = Number(player.diag.busySkipTotal) || 0;
    player.enqueue([{ ...regularItem, onDropped }]);
    expect(onDropped).toHaveBeenCalledTimes(1);
    expect((Number(player.diag.busySkipTotal) || 0) - before).toBe(1);
    // 本当に初めての人は今までどおり読む
    player.enqueue([{ kind: 'comment', userId: '77777777', nickname: 'はじめて', text: 'はじめまして', liveId: LV }]);
    expect(player.queue.map((q) => q.body)).toContain('はじめまして');
  });
});

describe('配線(会場・コメビュが記録にいる人を覚える)', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const read = (/** @type {string} */ rel) => readFileSync(path.join(repoRoot, rel), 'utf8');
  it('会場: 参加者を集めたあとに覚える', () => {
    const venue = read('src/extension/venueBar.js');
    expect(venue).toContain('voicePlayer.noteSpeakersInLive(liveId, voiceSpeakerKeysOfParticipants(aggregatedCandidates, seedRows));');
  });
  it('コメビュ: 全体を描き直したとき、読む前に覚える', () => {
    const cv = read('src/extension/comeview-entry.js');
    const seed = cv.indexOf('seedVoiceSpeakersInLive(_voiceFirstSpeakerState, lv, voiceSpeakerKeysOfRows(comments, [...refreshVoiceItems, ...primes]))');
    expect(seed).toBeGreaterThan(0);
    expect(cv.indexOf('enqueueLiveVoiceItems(refreshVoiceItems);')).toBeGreaterThan(seed);
    expect(cv.indexOf('enqueueLiveVoiceItems(primes);')).toBeGreaterThan(seed);
  });
});

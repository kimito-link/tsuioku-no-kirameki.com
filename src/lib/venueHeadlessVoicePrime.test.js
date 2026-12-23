/**
 * 会場を閉じたまま読み上げ ON のとき(視聴ページの中の会場・venueBar.js の閉じた経路)、
 *   開く前からあったコメント(配信を開いた直後・ページの中で配信を移った直後のまとめ届き)を読まない。
 *   開いた会場(venueBubbleVoiceSync.js)と裏のタブ(createVenueHiddenSpeechBuffer)は前から読まない。
 *
 * 行は本物の通り道で作る: NDGR のコメント(content-entry.js flushNdgrChatRowsBatch と同じ foldNdgrFlushRows →
 *   stampNdgrRowsCapturedAt)・裏方の過去ログ(nls_backfill_sw_rows の行)→ persistCommentRows の
 *   isPersistableHarvestedCommentRow → 会場の入口 createVenueLiveCommentHandler(liveFeedSpeechRows)→
 *   venueBar.js と同じ設定の pickNewVenueSpeech → pickVenueHeadlessVoiceSpeeches → buildVenueHeadlessVoiceItem。
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { foldNdgrFlushRows } from './ndgrFlushDedupKey.js';
import { stampNdgrRowsCapturedAt } from './ndgrChatCapturedAt.js';
import { isPersistableHarvestedCommentRow } from './persistableCommentRow.js';
import { createVenueLiveCommentHandler } from './venueLiveCommentRoute.js';
import { liveFeedSpeechRows, pickNewVenueSpeech } from './venueSpeech.js';
import { buildVenueHeadlessVoiceItem, pickVenueHeadlessVoiceSpeeches } from './venueHeadlessVoiceItem.js';
import { createVenueHiddenSpeechBuffer } from './venuePaintSchedule.js';

const venueSrc = fs.readFileSync(path.resolve('src/extension/venueBar.js'), 'utf8');
const NOW = Date.UTC(2026, 11, 23, 3, 0, 0);
const START = NOW - 60 * 60 * 1000;

/** venueBar.js の閉じた経路(processSpeechRows の `if (!open || tucked || pageHidden)` の表のタブ側)と同じ手順。 */
function makeClosedVenue(firstLiveId) {
  let currentLiveId = firstLiveId;
  let clock = NOW;
  let speechLiveId = '';
  let speechState = { seenKeys: /** @type {Set<string>|null} */ (null), primed: false, hiNo: 0, primedAt: 0, openNo: 0 };
  /** @type {string[]} */
  const voiced = [];
  const processSpeechRows = (/** @type {Array<Record<string, any>>} */ rows) => {
    const primeBurst = !(speechState && speechState.primed === true);
    const result = pickNewVenueSpeech(rows, speechState, { maxEmit: 24, primeEmit: 3, oldNoGap: 300, now: clock });
    speechState = { seenKeys: result.seenKeys, primed: result.primed, hiNo: Number(result.hiNo) || 0, primedAt: Number(result.primedAt), openNo: Number(result.openNo) };
    for (const speech of pickVenueHeadlessVoiceSpeeches(result.speeches, { primeBurst })) {
      voiced.push(String(buildVenueHeadlessVoiceItem(speech, { receivedAt: NOW, liveId: currentLiveId }).text));
    }
  };
  const onLiveComments = createVenueLiveCommentHandler({
    currentLiveId: () => currentLiveId,
    speechLiveId: () => speechLiveId,
    resetSpeechTracking: (/** @type {string} */ id) => {
      speechLiveId = id;
      speechState = { seenKeys: null, primed: false, hiNo: 0, primedAt: 0, openNo: 0 };
    },
    liveFeedRows: liveFeedSpeechRows,
    processSpeechRows,
    isOpen: () => false,
    rosterDriven: () => true,
    now: () => NOW,
    touchRoster: () => {},
    scheduleRosterCommit: () => {}
  });
  /** content-entry.js persistCommentRows と同じく、保存してよい行だけを会場へ渡す。 */
  const push = (/** @type {string} */ lv, /** @type {any[]} */ rows, /** @type {string} */ source) =>
    onLiveComments(lv, rows.filter((r) => isPersistableHarvestedCommentRow(r)), source);
  return { voiced, push, advance: (/** @type {number} */ ms) => { clock += ms; }, moveTo: (/** @type {string} */ lv) => { currentLiveId = lv; } };
}

/** いま書かれた NDGR のコメント1束(content-entry.js flushNdgrChatRowsBatch と同じ畳み込みと時刻付け)。 */
function ndgrBatch(/** @type {string} */ lv, /** @type {Array<[number, string, string]>} */ list) {
  const raw = list.map(([no, text, uid]) => ({ commentNo: String(no), text, userId: uid, nickname: `u${uid}`, vpos: 110_000 + no, capturedLid: lv }));
  return stampNdgrRowsCapturedAt(foldNdgrFlushRows(raw), { programStartMs: NOW - 1_100_000, programEnded: false, nowMs: NOW });
}

/** 裏方の過去ログ(nls_backfill_sw_rows)の行。 */
function backfillRows(/** @type {Array<[number, string, string]>} */ list) {
  return list.map(([no, text, uid], i) => ({ commentNo: String(no), text, userId: uid, capturedAt: START + i * 60_000 }));
}

describe('閉じた会場の読み上げは、開く前からあったコメントを読まない', () => {
  it('ページを開いて最初に届いた過去ログ5件は読まず、そのあと来た新しいコメントは読む', () => {
    const v = makeClosedVenue('lv900000001');
    v.push('lv900000001', backfillRows([
      [101, '開く前その1', '11111'], [102, '開く前その2', '22222'], [103, '開く前その3', '33333'],
      [104, '開く前その4', '44444'], [105, '開く前その5', '55555']
    ]), 'backfill');
    expect(v.voiced).toEqual([]);
    v.push('lv900000001', ndgrBatch('lv900000001', [[106, 'いま来た', '66666']]), 'ndgr');
    expect(v.voiced).toEqual(['いま来た']);
  });

  it('ページの中で別の配信へ移った直後の3件は読まず、移った先の新しいコメントは読む', () => {
    const v = makeClosedVenue('lv900000001');
    v.push('lv900000001', ndgrBatch('lv900000001', [[1, '前の配信', '11111']]), 'ndgr');
    v.push('lv900000001', ndgrBatch('lv900000001', [[2, '前の配信の新着', '22222']]), 'ndgr');
    expect(v.voiced).toEqual(['前の配信の新着']);
    v.moveTo('lv900000002');
    v.push('lv900000002', ndgrBatch('lv900000002', [
      [501, '移る前A', '33333'], [502, '移る前B', '44444'], [503, '移る前C', '55555']
    ]), 'ndgr');
    expect(v.voiced).toEqual(['前の配信の新着']);
    v.push('lv900000002', ndgrBatch('lv900000002', [[504, '移った先の新着', '66666']]), 'ndgr');
    expect(v.voiced).toEqual(['前の配信の新着', '移った先の新着']);
  });

  it('過去ログが何束かに分かれて届いても、開いた直後・あとから届いた分とも読まない', () => {
    const v = makeClosedVenue('lv900000001');
    const at = (/** @type {number} */ no, /** @type {number|undefined} */ capturedAt) => ({ commentNo: String(no), text: `c${no}`, userId: String(10000 + no), capturedAt });
    v.push('lv900000001', [at(100, NOW - 40_000)], 'backfill');
    v.advance(1_000);
    // 2束目: 番号は1束目より新しいが、開く前に書かれている
    v.push('lv900000001', [at(180, NOW - 15 * 60_000), at(181, NOW - 20_000)], 'ndgr_forward');
    // 書かれた時刻が分からない行(ページの一覧から読んだ・時刻を決められなかった)
    v.push('lv900000001', [at(200, undefined)], 'deep');
    v.push('lv900000001', [at(201, NOW + 500)], 'ndgr_forward');
    expect(v.voiced).toEqual(['c201']);
    v.advance(120_000);
    v.push('lv900000001', [at(150, NOW - 10 * 60_000), at(151, undefined)], 'backfill');
    expect(v.voiced).toEqual(['c201']);
    v.push('lv900000001', [at(202, NOW + 120_000), at(203, undefined)], 'ndgr');
    expect(v.voiced).toEqual(['c201', 'c202', 'c203']);
  });

  it('読んだあとに過去分が数千件届いても、同じコメントを二度読まない', () => {
    const v = makeClosedVenue('lv900000001');
    const at = (/** @type {number} */ no, /** @type {number|undefined} */ capturedAt) => ({ commentNo: String(no), text: `c${no}`, userId: String(10000 + no), capturedAt });
    v.push('lv900000001', [at(6000, NOW)], 'ndgr');
    v.advance(20_000);
    v.push('lv900000001', [at(6001, NOW + 20_000)], 'ndgr');
    v.push('lv900000001', Array.from({ length: 5000 }, (_, i) => at(i + 1, NOW - 3_600_000)), 'backfill');
    v.push('lv900000001', [at(6001, undefined)], 'visible');
    expect(v.voiced).toEqual(['c6001']);
  });

  it('PC の時計が10分進んでいても、1分たてば新しいコメントを読む', () => {
    const v = makeClosedVenue('lv900000001');
    const at = (/** @type {number} */ no, /** @type {number} */ capturedAt) => ({ commentNo: String(no), text: `c${no}`, userId: String(10000 + no), capturedAt });
    v.push('lv900000001', [at(1, NOW - 600_000)], 'ndgr');
    v.advance(61_000);
    v.push('lv900000001', [at(2, NOW - 539_000)], 'ndgr');
    expect(v.voiced).toEqual(['c2']);
  });

  it('裏のタブ(createVenueHiddenSpeechBuffer)と同じ決まり: まとめ届きは0件・ふだんの新着と読む文字の無い行の扱いも同じ', () => {
    const speeches = [
      { key: 'a', userId: '1', name: 'a', text: 'こんにちは', voiceText: 'こんにちは' },
      { key: 'b', userId: '2', name: 'b', text: '👍', voiceText: '' }
    ];
    const buf = createVenueHiddenSpeechBuffer({ maxKeep: 3 });
    expect(buf.push(speeches, { isPrimeBurst: true })).toBe(0);
    expect(pickVenueHeadlessVoiceSpeeches(speeches, { primeBurst: true })).toEqual([]);
    expect(buf.push(speeches, { isPrimeBurst: false })).toBe(1);
    expect(pickVenueHeadlessVoiceSpeeches(speeches, { primeBurst: false }).map((s) => s.key)).toEqual(['a']);
  });

  it('配線: venueBar.js の閉じた経路は primeBurst を渡して選び、上の手順と同じ設定で pickNewVenueSpeech を呼ぶ', () => {
    const start = venueSrc.indexOf('const processSpeechRows =');
    const end = venueSrc.indexOf('// 熱量の色温度', start);
    const body = venueSrc.slice(start, end);
    expect(body).toContain('const primeBurst = !(speechState && speechState.primed === true);');
    expect(body).toContain('pickNewVenueSpeech(rows, speechState, { maxEmit: 24, primeEmit: 3, oldNoGap: VENUE_OLD_SPEECH_NO_GAP, now: isStandalone || options.statPlatform ? 0 : speechReceivedAt,');
    expect(venueSrc).toContain('const VENUE_OLD_SPEECH_NO_GAP = 300;');
    const headless = body.indexOf('if (!open || tucked || pageHidden) {');
    const pick = body.indexOf('for (const speech of pickVenueHeadlessVoiceSpeeches(result.speeches, { primeBurst }))', headless);
    const enqueue = body.indexOf('voicePlayer.enqueue([buildVenueHeadlessVoiceItem(speech, {', headless);
    expect(headless).toBeGreaterThanOrEqual(0);
    expect(pick).toBeGreaterThan(headless);
    expect(enqueue).toBeGreaterThan(pick);
    // 閉じた経路の中で result.speeches をそのまま回して読む道を残さない
    expect(body.slice(headless).includes('for (const speech of result.speeches) {\n        if (typeof speech.voiceText')).toBe(false);
  });
});

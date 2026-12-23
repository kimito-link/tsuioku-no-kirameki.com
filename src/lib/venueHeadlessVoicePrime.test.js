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
  let speechLiveId = '';
  let speechState = { seenKeys: /** @type {Set<string>|null} */ (null), primed: false, hiNo: 0 };
  /** @type {string[]} */
  const voiced = [];
  const processSpeechRows = (/** @type {Array<Record<string, any>>} */ rows) => {
    const primeBurst = !(speechState && speechState.primed === true);
    const result = pickNewVenueSpeech(rows, speechState, { maxEmit: 24, primeEmit: 3, oldNoGap: 300 });
    speechState = { seenKeys: result.seenKeys, primed: result.primed, hiNo: Number(result.hiNo) || 0 };
    for (const speech of pickVenueHeadlessVoiceSpeeches(result.speeches, { primeBurst })) {
      voiced.push(String(buildVenueHeadlessVoiceItem(speech, { receivedAt: NOW, liveId: currentLiveId }).text));
    }
  };
  const onLiveComments = createVenueLiveCommentHandler({
    currentLiveId: () => currentLiveId,
    speechLiveId: () => speechLiveId,
    resetSpeechTracking: (/** @type {string} */ id) => {
      speechLiveId = id;
      speechState = { seenKeys: null, primed: false, hiNo: 0 };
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
  return { voiced, push, moveTo: (/** @type {string} */ lv) => { currentLiveId = lv; } };
}

/** NDGR のコメント1束(content-entry.js flushNdgrChatRowsBatch と同じ畳み込みと時刻付け)。 */
function ndgrBatch(/** @type {string} */ lv, /** @type {Array<[number, string, string]>} */ list) {
  const raw = list.map(([no, text, uid]) => ({ commentNo: String(no), text, userId: uid, nickname: `u${uid}`, vpos: (no * 1000), capturedLid: lv }));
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
    expect(body).toContain('pickNewVenueSpeech(rows, speechState, { maxEmit: 24, primeEmit: 3, oldNoGap: VENUE_OLD_SPEECH_NO_GAP,');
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

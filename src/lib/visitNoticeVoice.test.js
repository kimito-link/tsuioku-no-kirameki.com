/** @vitest-environment happy-dom */
// 来場のお知らせ(「「○○」が好きな1人が来場しました」)は、会場と同じくコメビュとスマホへ送る声でも読まない。
//   会場は名前の無い行を吹き出さない(venueSpeech.js venueSpeakerKey)ので読まないが、
//   コメビュ(comeviewVoiceBodyOf)とスマホへ送る声(phoneVoiceSender)は本文があれば読んでいた(PR #1966 の報告)。
//   記録の通り道は本物を使う: 通信(NDGR)の来場 → ndgrDecode → 保存行 / 画面(DOM)の来場 → nicoliveDom → 保存行。
import { describe, expect, it, vi } from 'vitest';
import { decodeChunkedMessage } from './ndgrDecode.js';
import { ndgrChatsToMergeRows } from './ndgrChatRows.js';
import { cleanNdgrChatRows } from './cleanNdgrChatRows.js';
import { parseNicoLiveTableRow } from './nicoliveDom.js';
import { mergeNewComments } from './commentRecord.js';
import { buildComeviewTimeline, comeviewVoiceBodyOf } from './comeviewInstantRender.js';
import { buildCommentTimelineMirrorSnapshot } from './commentTimelineMirror.js';
import { createPhoneVoiceSender } from './phoneVoiceSender.js';
import { pickNewVenueSpeech } from './venueSpeech.js';
import { isUnvoicedVisitNotice } from './visitNoticeVoice.js';

const LV = 'lv352069392';
const VISIT = '「猫」が好きな1人が来場しました';
const T0 = 1_766_000_000_000;

function encodeVarint(value) {
  const bytes = [];
  let v = value;
  while (v > 0x7f) {
    bytes.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  bytes.push(v & 0x7f);
  return bytes;
}
const tag = (fieldNum, wireType) => encodeVarint((fieldNum << 3) | wireType);
const lenDelimited = (fieldNum, payload) => [...tag(fieldNum, 2), ...encodeVarint(payload.length), ...payload];
const varintField = (fieldNum, value) => [...tag(fieldNum, 0), ...encodeVarint(value)];
const strField = (fieldNum, str) => lenDelimited(fieldNum, [...new TextEncoder().encode(str)]);

/** 通信の来場(SimpleNotificationV2 VISITED: top.1 の field 23, type 6)を、本物の通り道で保存行にする。 */
function storedNdgrVisit(capturedAt) {
  const v2 = [...varintField(1, 6), ...strField(2, VISIT)];
  const decoded = decodeChunkedMessage(new Uint8Array(lenDelimited(1, lenDelimited(23, v2))));
  const rows = cleanNdgrChatRows(ndgrChatsToMergeRows(decoded.chats)).map((r) => ({ ...r, capturedAt }));
  return mergeNewComments(LV, [], rows).next;
}

/** 画面の来場(data-comment-type="generalSystemMessage" の行・番号つき)を、本物の通り道で保存行にする。 */
function storedDomVisit(no, capturedAt) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="table-row" role="row" data-comment-type="generalSystemMessage">
      <span class="comment-number">${no}</span>
      <span class="comment-text">${VISIT}</span>
    </div>`;
  const parsed = parseNicoLiveTableRow(wrap.querySelector('.table-row'));
  return mergeNewComments(LV, [], [{ ...parsed, capturedAt, arrivalCapture: 'dom' }]).next;
}

/** ふつうのコメント(番号・人つき)。 */
function storedComment(no, capturedAt) {
  return mergeNewComments(LV, [], [{ commentNo: String(no), text: `コメント${no}`, userId: `u${no}`, nickname: `N${no}`, capturedAt }]).next;
}

describe('来場のお知らせは会場と同じくコメビュ・スマホへ送る声でも読まない', () => {
  it('通信と画面の来場は、保存行で「声にしない来場」と分かる(ふつうのコメントは違う)', () => {
    const [ndgr] = storedNdgrVisit(T0);
    const [dom] = storedDomVisit('535', T0);
    const [plain] = storedComment(1, T0);
    expect(ndgr.text).toBe(VISIT);
    expect(dom.commentNo).toBe('535');
    expect(isUnvoicedVisitNotice(ndgr)).toBe(true);
    expect(isUnvoicedVisitNotice(dom)).toBe(true);
    expect(isUnvoicedVisitNotice(plain)).toBe(false);
    // 人の付いたコメントは、本文がたまたま来場の文でも読む(会場も席があれば吹き出す)。
    expect(isUnvoicedVisitNotice({ ...plain, text: VISIT })).toBe(false);
  });

  it('会場は来場を吹き出さない(今の決まり)', () => {
    const rows = [...storedComment(1, T0), ...storedNdgrVisit(T0 + 1000), ...storedDomVisit('3', T0 + 2000), ...storedComment(4, T0 + 3000)];
    const r = pickNewVenueSpeech(rows, {}, { primeEmit: 10 });
    expect(r.speeches.map((s) => s.text)).toEqual(['コメント1', 'コメント4']);
  });

  it('コメビュの読み上げ本文は、来場では空(一覧には今までどおり出る)', () => {
    const rows = [...storedComment(1, T0), ...storedNdgrVisit(T0 + 1000), ...storedDomVisit('3', T0 + 2000), ...storedComment(4, T0 + 3000)];
    const timeline = buildComeviewTimeline(rows, [], 10);
    expect(timeline.map((it) => it.text)).toEqual(['コメント1', VISIT, VISIT, 'コメント4']);
    expect(timeline.map((it) => comeviewVoiceBodyOf(it))).toEqual(['コメント1', '', '', 'コメント4']);
  });

  it('スマホへ送る声は、番号つきの画面の来場を読まない', async () => {
    const synth = vi.fn(async () => new ArrayBuffer(8));
    let clock = T0 + 500;
    const sender = createPhoneVoiceSender({
      listStyleIds: async () => [3],
      loadSettings: async () => ({ assignments: {}, readName: false }),
      synth,
      encode: async () => new Uint8Array([79, 103, 103, 83]),
      post: async () => true,
      now: () => clock
    });
    const mirror = (comments) =>
      buildCommentTimelineMirrorSnapshot({
        liveId: LV,
        comments,
        capturedAt: clock,
        // content-entry.js と同じ名前の出し方(userId が無ければ空)
        resolveName: (c) => (c && c.userId ? String(c.userId) : '')
      })?.rows || [];
    const first = storedComment(1, T0);
    await sender.tick({ wanted: true, liveId: LV, rows: mirror(first) });
    clock = T0 + 30_000;
    const next = [...first, ...storedDomVisit('2', T0 + 1000), ...storedNdgrVisit(T0 + 1500), ...storedComment(3, T0 + 2000)];
    expect(await sender.tick({ wanted: true, liveId: LV, rows: mirror(next) })).toBe(1);
    expect(synth.mock.calls.map((c) => c[0])).toEqual(['コメント3']);
    // 番号の無い通信の来場は「コメントなのに番号が無い行」(声にできなかった行)に数えない。
    expect(sender.stats().noNumber).toBe(0);
    expect(sender.stats().picked).toBe(1);
  });
});

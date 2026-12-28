/**
 * ギフトの品名(itemName)と pt(point)が、PC → サーバー → スマホの新着(Ably)で落ちないこと。
 *
 * ★なぜ: 送る形(sanitizeLiveEvent)が品名と pt を持たず、PC の送信前・サーバーの受け口・スマホの受け取りの
 *   3か所すべてで捨てていた。スマホの新着ではギフトが「誰かが何かを投げた」だけになり、品名と pt つきで
 *   描けるのは約5秒後のポーリングの鏡だけだった(スマホはギフトの新着を使えずに捨てている)。
 * ★古い PC(ストア版 0.1.2631 など)は品名と pt を送らない=その形の出力は今までと1文字も変えない。
 */
import { describe, expect, it } from 'vitest';
import {
  liveEventToMirrorRow,
  mergeLiveRowsIntoMirror,
  mirrorRowToLiveEvent,
  parseLiveEventsMessage,
  sanitizeLiveEvent,
  sanitizeLiveEventsBody
} from './liveEvents.js';
import { buildCommentTimelineMirrorSnapshot, restoreCommentTimelineRows } from './commentTimelineMirror.js';
import { pickNewGiftsForNotice } from './phoneNativeCues.js';
import { pickPhoneGiftSound } from './phoneSoundCues.js';

const giftRow = { at: 2000, name: '花子', text: '', avatarUrl: '', userId: 'g1', kind: 'gift', itemName: 'ロケット', point: 5000 };
/** 0.1.2631 の PC が送るギフトの形(mirrorRowToLiveEvent が品名と pt を落とした後)。 */
const oldGiftEvent = { type: 'gift', no: '', at: 2000, name: '花子', text: '', avatarUrl: '', userId: 'g1', kind: 'gift' };

describe('ギフトの品名と pt を新着で落とさない', () => {
  it('★品名と pt つきのギフトは、サーバーの検査を通っても品名と pt が残る', () => {
    expect(sanitizeLiveEvent({ ...oldGiftEvent, itemName: 'ロケット', point: 5000 })).toEqual({ ...oldGiftEvent, itemName: 'ロケット', point: 5000 });
  });

  it('★PC の送信前(鏡の行 → イベント)でも品名と pt を落とさず、スマホで鏡の行に戻すと元の行と同じ', () => {
    const ev = mirrorRowToLiveEvent(giftRow);
    expect(ev).toMatchObject({ type: 'gift', itemName: 'ロケット', point: 5000 });
    expect(liveEventToMirrorRow(ev)).toEqual(giftRow);
  });

  it('★送信の本文 → Ably の中身 → スマホの受け取りまで通しても品名と pt が残る', () => {
    const body = sanitizeLiveEventsBody({ liveId: 'lv1', sendId: 'send-0001', events: [mirrorRowToLiveEvent(giftRow)], dropped: 0 });
    const relayed = JSON.stringify({ id: 'x', name: 'events', data: JSON.stringify({ liveId: body.liveId, events: body.events, dropped: 0 }) });
    const got = parseLiveEventsMessage(relayed);
    expect(got.events[0]).toMatchObject({ itemName: 'ロケット', point: 5000 });
  });

  it('★品名は文字列だけ・HTML の記号と制御文字は取る・長さは鏡と同じ120文字まで(絵文字を半分にしない)', () => {
    const e = (itemName) => sanitizeLiveEvent({ ...oldGiftEvent, itemName });
    expect(e('<img src=x onerror=alert(1)>ロケット').itemName).toBe('img src=x onerror=alert(1)ロケット');
    expect(e('ロケ\u0000ット\n').itemName).toBe('ロケット');
    expect(e('あ'.repeat(300)).itemName).toHaveLength(120);
    expect(e(`a${'🎉'.repeat(300)}`).itemName.isWellFormed()).toBe(true);
    expect(e({ toString: () => 'x' })).not.toHaveProperty('itemName');
    expect(e(['ロケット'])).not.toHaveProperty('itemName');
    expect(e('   ')).not.toHaveProperty('itemName');
  });

  it('★pt は 0 より大きい整数だけ(文字の数字は数にする・小数は切り捨て・上限あり)、それ以外は付けない', () => {
    const e = (point) => sanitizeLiveEvent({ ...oldGiftEvent, itemName: 'ロケット', point });
    expect(e(5000).point).toBe(5000);
    expect(e('300').point).toBe(300);
    expect(e(12.9).point).toBe(12);
    expect(e(1e15).point).toBe(1_000_000_000);
    for (const bad of [0, -5, NaN, Infinity, 'abc', null, undefined, {}, '<b>1</b>']) expect(e(bad)).not.toHaveProperty('point');
  });

  it('★古い PC(0.1.2631)の形は出力が今までと同じ(品名と pt の欄を足さない)', () => {
    expect(sanitizeLiveEvent(oldGiftEvent)).toEqual(oldGiftEvent);
    expect(Object.keys(sanitizeLiveEvent(oldGiftEvent))).toEqual(['type', 'no', 'at', 'name', 'text', 'avatarUrl', 'userId', 'kind']);
    expect(liveEventToMirrorRow(oldGiftEvent)).toEqual({ at: 2000, name: '花子', text: '', avatarUrl: '', userId: 'g1', kind: 'gift' });
  });

  it('★コメント・広告・配信切り替えには品名と pt を付けない(送られてきても捨てる)', () => {
    const comment = sanitizeLiveEvent({ type: 'comment', no: '5', at: 1, name: 'a', text: 'こんにちは', itemName: 'x', point: 9 });
    expect(comment).not.toHaveProperty('itemName');
    expect(comment).not.toHaveProperty('point');
    const ad = sanitizeLiveEvent({ type: 'ad', at: 1, name: 'a', text: '広告', itemName: 'x', point: 9 });
    expect(ad).not.toHaveProperty('itemName');
    expect(ad).not.toHaveProperty('point');
    expect(sanitizeLiveEvent({ type: 'liveChanged', liveId: 'lv9', itemName: 'x', point: 9 })).not.toHaveProperty('itemName');
    const commentRow = { no: '7', at: 1000, name: 'u7', text: 'やあ', avatarUrl: '', userId: '107', kind: '' };
    expect(liveEventToMirrorRow(mirrorRowToLiveEvent({ ...commentRow, itemName: 'x', point: 9 }))).toEqual(commentRow);
  });

  it('★知らない欄・余計な欄は今まで通り捨てる', () => {
    const out = sanitizeLiveEvent({ ...oldGiftEvent, itemName: 'ロケット', point: 5000, html: '<b>x</b>', giftId: 'g', __proto__x: 1, extra: { a: 1 } });
    expect(Object.keys(out).sort()).toEqual(['at', 'avatarUrl', 'itemName', 'kind', 'name', 'no', 'point', 'text', 'type', 'userId']);
  });

  it('品名だけ・pt だけのギフトは、あるほうだけ付ける', () => {
    expect(sanitizeLiveEvent({ ...oldGiftEvent, itemName: 'ロケット' })).toEqual({ ...oldGiftEvent, itemName: 'ロケット' });
    expect(sanitizeLiveEvent({ ...oldGiftEvent, point: 100 })).toEqual({ ...oldGiftEvent, point: 100 });
  });

  it('本物の鏡を組む部品が作ったギフト行でも、新着で通した行が鏡の行と同じになる(効果音・通知の見分けが一致する)', () => {
    const snap = buildCommentTimelineMirrorSnapshot({
      liveId: 'lv1',
      comments: [],
      giftEvents: [{ at: 2000, kind: 'gift', nickname: '花子', userId: 'g1', itemName: 'ロケット', point: 5000 }],
      capturedAt: 10,
      resolveName: (c) => c.nickname
    });
    const mirrorGift = snap.rows.find((r) => r.kind === 'gift');
    expect(mirrorGift).toMatchObject({ itemName: 'ロケット', point: 5000 });
    expect(liveEventToMirrorRow(parseLiveEventsMessage(JSON.stringify({ liveId: 'lv1', events: [mirrorRowToLiveEvent(mirrorGift)] })).events[0])).toEqual(mirrorGift);
  });

  it('スマホが新着のギフト(品名と pt つき)を鏡に足しても、後から届く同じギフトの鏡で効果音・通知は1回だけ(品名と pt つき)', () => {
    let soundSeen = null;
    let noticeSeen = null;
    const notices = [];
    const sounds = [];
    const paint = (mirror) => {
      const rows = restoreCommentTimelineRows(mirror);
      const s = pickPhoneGiftSound({ rows, seen: soundSeen });
      soundSeen = s.seen;
      if (s.kind) sounds.push(s.kind);
      const n = pickNewGiftsForNotice({ rows, seen: noticeSeen });
      noticeSeen = n.seen;
      notices.push(...n.gifts);
    };
    const first = { no: '1', at: 1000, name: 'u1', text: 'はじめ', avatarUrl: '', userId: '101', kind: '' };
    paint({ liveId: 'lv1', capturedAt: 1, rows: [first], totalSeen: 1 });
    const fromRealtime = liveEventToMirrorRow(parseLiveEventsMessage(JSON.stringify({ liveId: 'lv1', events: [mirrorRowToLiveEvent(giftRow)] })).events[0]);
    paint(mergeLiveRowsIntoMirror({ liveId: 'lv1', capturedAt: 1, rows: [first], totalSeen: 1 }, [fromRealtime], { liveId: 'lv1' }));
    paint(mergeLiveRowsIntoMirror({ liveId: 'lv1', capturedAt: 3, rows: [first, giftRow], totalSeen: 2 }, [fromRealtime], { liveId: 'lv1' }));
    expect(notices).toEqual([{ name: '花子', itemName: 'ロケット', point: 5000 }]);
    expect(sounds).toHaveLength(1);
  });
});

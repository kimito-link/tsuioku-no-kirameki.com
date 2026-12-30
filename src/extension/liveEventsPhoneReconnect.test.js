/**
 * スマホの WEB版: Ably(SSE)の新着が切れてつながり直したとき・ポーリングの鏡と重なったときに、
 *   同じコメント・ギフトを2回出さない/鳴らさないこと。
 *
 * ★通る道は本物: app/live-view-realtime.js(SSE の受け取り)→ live-view.js の onRealtimeRows と同じ足し方
 *   (直近60件を取っておき、mergeLiveRowsIntoMirror で鏡に足す)→ 鏡の行を効果音・通知・会場の判定へ。
 *   live-view.js は読み込むと画面を起動するので、足し方だけをここで同じ形に組み、配線は文字で確かめる。
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createPhoneRealtime } from '../../app/live-view-realtime.js';
import { mergeLiveRowsIntoMirror } from '../lib/liveEvents.js';
import { restoreCommentTimelineRows } from '../lib/commentTimelineMirror.js';
import { pickPhoneGiftSound } from '../lib/phoneSoundCues.js';
import { pickNewGiftsForNotice } from '../lib/phoneNativeCues.js';
import { diffPhoneVenueEvents } from '../lib/phoneVenueModel.js';

const liveView = readFileSync(new URL('../../app/live-view.js', import.meta.url), 'utf8');

class FakeES {
  /** @type {FakeES|null} */
  static last = null;
  constructor(url) { this.url = url; this.handlers = {}; this.closed = false; FakeES.last = this; }
  addEventListener(n, fn) { this.handlers[n] = fn; }
  close() { this.closed = true; }
  emit(n, data) { this.handlers[n]?.({ data }); }
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const okJson = (j) => ({ ok: true, json: async () => j });
const msg = (liveId, events) => JSON.stringify({ id: 'x', name: 'events', data: JSON.stringify({ liveId, events }) });
const SSE = { ok: true, realtime: true, sseUrl: 'https://main.realtime.ably.net/sse?x', expires: 0 };

/** スマホの画面の代わり: live-view.js の onRealtimeRows / refresh と同じ足し方で、鏡と効果音・通知・会場を回す。 */
function mkPhone(shownLiveId = 'lv100') {
  const timers = [];
  let realtimeRows = [];
  let mirror = null;
  const soundKinds = [];
  const notices = [];
  const venueEvents = [];
  let soundSeen = null;
  let noticeSeen = null;
  let venueSeen = null;
  const paint = () => {
    const rows = restoreCommentTimelineRows(mirror);
    const s = pickPhoneGiftSound({ rows, seen: soundSeen });
    soundSeen = s.seen;
    if (s.kind) soundKinds.push(s.kind);
    const n = pickNewGiftsForNotice({ rows, seen: noticeSeen });
    noticeSeen = n.seen;
    notices.push(...n.gifts);
    const v = diffPhoneVenueEvents({ rows, seen: venueSeen });
    venueSeen = v.seen;
    venueEvents.push(...v.events);
  };
  const withRealtime = (snap) => (realtimeRows.length ? mergeLiveRowsIntoMirror(snap, realtimeRows, { liveId: shownLiveId }) : snap);
  const onRows = vi.fn((liveId, rows) => {
    if (liveId !== shownLiveId) return; // live-view.js と同じ: 映している配信の分だけ
    realtimeRows = [...realtimeRows, ...rows].slice(-60);
    mirror = withRealtime(mirror);
    paint();
  });
  const rt = createPhoneRealtime({
    token: 'tok123',
    onRows,
    onLiveChanged: () => {},
    fetchImpl: vi.fn(async () => okJson(SSE)),
    EventSourceImpl: FakeES,
    setTimeoutImpl: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeoutImpl: () => {},
    now: () => 1_000,
    isHidden: () => false
  });
  return {
    rt,
    timers,
    onRows,
    /** ポーリングで鏡が届いた(PC が書いた鏡)。 */
    poll(snap) { mirror = withRealtime(snap); paint(); },
    mirror: () => mirror,
    soundKinds,
    notices,
    venueEvents
  };
}

const c = (no, at, text, userId = 'u1') => ({ type: 'comment', no: String(no), at, name: `n${userId}`, text, userId });
const row = (no, at, text, userId = 'u1') => ({ at, name: `n${userId}`, text, avatarUrl: '', userId, kind: 'comment', no: String(no) });

describe('スマホ: 新着が切れてつながり直したとき(再送・順不同・鏡との重なり)', () => {
  it('つながり直した後に同じコメントがもう一度届いても、鏡と会場には1回だけ', async () => {
    const p = mkPhone();
    p.poll({ liveId: 'lv100', capturedAt: 1, rows: [row(1, 1000, 'はじめ')], totalSeen: 1 });
    p.rt.start();
    await flush();
    FakeES.last.emit('message', msg('lv100', [c(2, 2000, 'a'), c(3, 3000, 'b')]));
    FakeES.last.emit('error');
    p.timers.at(-1).fn();
    await flush();
    FakeES.last.emit('message', msg('lv100', [c(2, 2000, 'a'), c(3, 3000, 'b'), c(4, 4000, 'c')]));
    expect(p.mirror().rows.map((r) => r.no)).toEqual(['1', '2', '3', '4']);
    expect(p.venueEvents.map((e) => e.no)).toEqual(['2', '3', '4']);
  });

  it('順番が入れ替わって届いても、時刻順に並び、同じ行は増えない', async () => {
    const p = mkPhone();
    p.poll({ liveId: 'lv100', capturedAt: 1, rows: [row(1, 1000, 'はじめ')], totalSeen: 1 });
    p.rt.start();
    await flush();
    FakeES.last.emit('message', msg('lv100', [c(4, 4000, 'c')]));
    FakeES.last.emit('message', msg('lv100', [c(2, 2000, 'a'), c(3, 3000, 'b')]));
    expect(p.mirror().rows.map((r) => r.no)).toEqual(['1', '2', '3', '4']);
    p.poll({ liveId: 'lv100', capturedAt: 5, rows: [row(1, 1000, 'はじめ'), row(2, 2000, 'a'), row(3, 3000, 'b'), row(4, 4000, 'c')], totalSeen: 4 });
    expect(p.mirror().rows.map((r) => r.no)).toEqual(['1', '2', '3', '4']);
    expect(p.venueEvents.map((e) => e.no)).toEqual(['4', '2', '3']);
  });

  it('PC が別の番組へ移った後に前の番組の新着が届いても、映している鏡には足さない', async () => {
    const p = mkPhone('lv200');
    p.poll({ liveId: 'lv200', capturedAt: 1, rows: [row(1, 1000, '新しい番組')], totalSeen: 1 });
    p.rt.start();
    await flush();
    FakeES.last.emit('message', msg('lv100', [c(900, 2000, '前の番組')]));
    expect(p.onRows).toHaveBeenCalledWith('lv100', expect.any(Array));
    expect(p.mirror().rows.map((r) => r.text)).toEqual(['新しい番組']);
    // 鏡そのものが前の番組でも、新着の行は混ぜない
    expect(mergeLiveRowsIntoMirror({ liveId: 'lv100', rows: [] }, [row(1, 1, 'x')], { liveId: 'lv200' })).toEqual({ liveId: 'lv100', rows: [] });
  });

  it('★ギフトが新着で届き、同じギフトが品名と pt つきの鏡でも届いたとき、効果音・通知・会場の吹き出しは1回だけ(品名と pt つきで)', async () => {
    const p = mkPhone();
    p.poll({ liveId: 'lv100', capturedAt: 1, rows: [row(1, 1000, 'はじめ')], totalSeen: 1 });
    p.rt.start();
    await flush();
    // 古い PC(ストア版 0.1.2631 など)が送るギフトの形には品名と pt が無い。
    FakeES.last.emit('message', msg('lv100', [{ type: 'gift', at: 2000, name: '花子', text: '', userId: 'g1', kind: 'gift' }]));
    // 約5秒後のポーリングで、PC の鏡に同じギフトが品名と pt つきで載って届く。
    const gift = { at: 2000, name: '花子', text: '', avatarUrl: '', userId: 'g1', kind: 'gift', itemName: 'ロケット', point: 5000 };
    p.poll({ liveId: 'lv100', capturedAt: 3, rows: [row(1, 1000, 'はじめ'), gift], totalSeen: 2 });
    p.poll({ liveId: 'lv100', capturedAt: 3, rows: [row(1, 1000, 'はじめ'), gift], totalSeen: 2 });
    expect(p.mirror().rows.filter((r) => r.kind === 'gift')).toEqual([gift]);
    expect(p.notices).toEqual([{ name: '花子', itemName: 'ロケット', point: 5000 }]);
    expect(p.soundKinds).toHaveLength(1);
    expect(p.venueEvents.filter((e) => e.type === 'gift').map((e) => [e.itemName, e.point])).toEqual([['ロケット', 5000]]);
  });

  it('品名つきのギフトは、鏡を待たずに新着で出し、後から同じギフトの鏡が届いても1回だけ', async () => {
    const p = mkPhone();
    p.poll({ liveId: 'lv100', capturedAt: 1, rows: [row(1, 1000, 'はじめ')], totalSeen: 1 });
    p.rt.start();
    await flush();
    const gift = { at: 2000, name: '花子', text: '', avatarUrl: '', userId: 'g1', kind: 'gift', itemName: 'ロケット', point: 5000 };
    FakeES.last.emit('message', msg('lv100', [{ type: 'gift', ...gift }]));
    expect(p.notices).toEqual([{ name: '花子', itemName: 'ロケット', point: 5000 }]);
    p.poll({ liveId: 'lv100', capturedAt: 3, rows: [row(1, 1000, 'はじめ'), gift], totalSeen: 2 });
    expect(p.mirror().rows.filter((r) => r.kind === 'gift')).toHaveLength(1);
    expect(p.notices).toHaveLength(1);
    expect(p.soundKinds).toHaveLength(1);
    expect(p.venueEvents.filter((e) => e.type === 'gift').map((e) => [e.itemName, e.point])).toEqual([['ロケット', 5000]]);
  });

  it('つながり直しで同じコメントが何度届いても、鏡の件数(totalSeen)は増えない', async () => {
    const p = mkPhone();
    p.poll({ liveId: 'lv100', capturedAt: 1, rows: [row(1, 1000, 'はじめ')], totalSeen: 1 });
    p.rt.start();
    await flush();
    FakeES.last.emit('message', msg('lv100', [c(2, 2000, 'a')]));
    const seenOnce = p.mirror().totalSeen;
    for (let i = 0; i < 3; i += 1) {
      FakeES.last.emit('error');
      p.timers.at(-1).fn();
      await flush();
      FakeES.last.emit('message', msg('lv100', [c(2, 2000, 'a')]));
    }
    expect(p.mirror().totalSeen).toBe(seenOnce);
    expect(p.mirror().rows).toHaveLength(2);
  });

  it('配線: 画面は新着の行を映している配信の分だけ受け取り、ポーリングの鏡にも足し直す', () => {
    expect(liveView).toContain('createPhoneRealtime({ token, onRows: onRealtimeRows,');
    expect(liveView).toContain('_realtimeRows = [..._realtimeRows, ...rows].slice(-60);');
    expect(liveView).toContain('mergeLiveRowsIntoMirror(jsonBlob.commentTimelineMirror || null, _realtimeRows, { liveId: _shownLiveId });');
    expect(liveView).toContain("try { _soundPlayer.onRows(restoreCommentTimelineRows(jsonBlob.commentTimelineMirror || null)); }");
    expect(liveView).toContain("try { _venue.onRows(restoreCommentTimelineRows(jsonBlob.commentTimelineMirror || null)); }");
    expect(liveView).toContain("try { _native.onRows(restoreCommentTimelineRows(jsonBlob.commentTimelineMirror || null)); }");
  });
});

import { describe, it, expect, vi } from 'vitest';
import { buildStatCardsFromWatchSnapshot, createVenueStatSelfPoller, requestWatchSnapshotViaTabs, VENUE_STAT_SELF_INTERVAL_MS } from './venueStatCardsSelf.js';
import { buildVenueStatStripModel } from './venueStatStrip.js';

const NOW = 1_800_000_000_000;
const byKey = (m) => Object.fromEntries(m.items.map((i) => [i.key, i]));

/** ニコ生の視聴ページのスナップショット(公式の統計が取れている配信) */
const nicoSnap = (over = {}) => ({
  liveId: 'lv123',
  viewerCountFromDom: 3500,
  officialViewerCount: 3500,
  officialCommentCount: 567,
  officialStatsUpdatedAt: NOW - 10_000,
  streamAgeMin: 156,
  recentActiveUsers: 40,
  ...over
});
/** YouTube 等(ytNicoShim の ytSummaryToNicoSnapshot と同じ形: 同接は公式の直接値・延べの来場は無い) */
const ytSnap = (over = {}) => ({
  liveId: 'lv900000001',
  platform: 'youtube',
  officialViewersOnly: true,
  viewerCountFromDom: null,
  noVisitorTotal: true,
  recordedCountHint: 6352,
  officialViewerCount: 83448,
  officialStatsUpdatedAt: NOW - 5_000,
  streamAgeMin: 109,
  ...over
});

describe('buildStatCardsFromWatchSnapshot', () => {
  it('ニコ生: 来場者数・経過・本家コメが、パネルと同じ部品で出る', () => {
    const snap = buildStatCardsFromWatchSnapshot({ snapshot: nicoSnap(), recordedCount: 81 }, { liveId: 'lv123', nowMs: NOW });
    expect(snap).toBeTruthy();
    expect(snap.liveId).toBe('lv123');
    expect(snap.capturedAt).toBe(NOW);
    expect(snap.recordsText).toBe('81');
    expect(snap.visitor.text).toBe('3,500');
    expect(snap.official.comments.text).toBe('567');
    expect(snap.official.streamAge.isPlaceholder).toBe(false);
    // 帯に通すと「—」でなく数字が付く
    const k = byKey(buildVenueStatStripModel(null, { liveId: 'lv123', nowMs: NOW, selfSnap: snap }));
    expect(k.visitor.text).toBe('3,500');
    expect(k.records.text).toBe('81');
    expect(k.streamAge.text).not.toBe('—');
  });

  it('YouTube 等: 同接は直接値・記録はまとめの件数・同接を「来場」として出さない', () => {
    const snap = buildStatCardsFromWatchSnapshot({ snapshot: ytSnap() }, { liveId: 'lv900000001', nowMs: NOW });
    expect(snap.recordsText).toBe('6,352');
    expect(snap.concurrent.estText).toBe('83,448');
    expect(snap.concurrent.subText).toBe('人');
    expect(snap.official.viewers.text).toBe('—');
    expect(snap.official.streamAge.isPlaceholder).toBe(false);
  });

  it('別の配信のスナップショット・壊れた入力は null(取り違えない・落ちない)', () => {
    expect(buildStatCardsFromWatchSnapshot({ snapshot: nicoSnap() }, { liveId: 'lv999', nowMs: NOW })).toBeNull();
    expect(buildStatCardsFromWatchSnapshot(null, { liveId: 'lv123' })).toBeNull();
    expect(buildStatCardsFromWatchSnapshot({ snapshot: 'x' }, { liveId: 'lv123' })).toBeNull();
    expect(buildStatCardsFromWatchSnapshot({ snapshot: {} }, { liveId: 'lv123' })).toBeNull();
    // 数字が1つも無くても落ちずに「—」で返る
    const empty = buildStatCardsFromWatchSnapshot({ snapshot: { liveId: 'lv123' } }, { liveId: 'lv123', nowMs: NOW });
    expect(empty.recordsText).toBe('');
    expect(empty.recordsIsPlaceholder).toBe(true);
  });
});

describe('createVenueStatSelfPoller(重くしない)', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('15秒に1回まで・新しい鏡があるあいだは取りに行かない', async () => {
    const fetchSource = vi.fn(async () => ({ snapshot: nicoSnap() }));
    const onSnap = vi.fn();
    const p = createVenueStatSelfPoller({ fetchSource, onSnap });
    expect(p.tick(NOW, { liveId: 'lv123', mirrorFresh: true })).toBe(false);
    expect(fetchSource).toHaveBeenCalledTimes(0);
    expect(p.tick(NOW, { liveId: 'lv123', mirrorFresh: false, recordedCount: 5 })).toBe(true);
    await flush();
    expect(onSnap).toHaveBeenCalledTimes(1);
    expect(onSnap.mock.calls[0][0].recordsText).toBe('5');
    // 800ms ごとの見回りから何度呼ばれても、間隔内は取りに行かない
    for (let i = 1; i < 18; i += 1) p.tick(NOW + i * 800, { liveId: 'lv123', mirrorFresh: false });
    expect(fetchSource).toHaveBeenCalledTimes(1);
    expect(p.tick(NOW + VENUE_STAT_SELF_INTERVAL_MS, { liveId: 'lv123', mirrorFresh: false })).toBe(true);
    await flush();
    expect(p.diag().runs).toBe(2);
    expect(p.diag().built).toBe(2);
  });

  it('取り直した材料に付いた記録の数を、頼んだ時の古い数より先に使う', async () => {
    const onSnap = vi.fn();
    const p = createVenueStatSelfPoller({ fetchSource: async () => ({ snapshot: ytSnap({ recordedCountHint: 12 }) }), onSnap });
    p.tick(NOW, { liveId: 'lv900000001', mirrorFresh: false, recordedCount: 10 });
    await flush();
    expect(onSnap.mock.calls[0][0].recordsText).toBe('12');
  });

  it('取れなかった(例外・null)とき会場を止めず、次の間隔でまた試す', async () => {
    let n = 0;
    const fetchSource = vi.fn(async () => { n += 1; if (n === 1) throw new Error('x'); return null; });
    const onSnap = vi.fn();
    const p = createVenueStatSelfPoller({ fetchSource, onSnap });
    p.tick(NOW, { liveId: 'lv123', mirrorFresh: false });
    await flush();
    expect(p.diag().failed).toBe(1);
    expect(p.tick(NOW + VENUE_STAT_SELF_INTERVAL_MS, { liveId: 'lv123', mirrorFresh: false })).toBe(true);
    await flush();
    expect(onSnap).not.toHaveBeenCalled();
  });

  it('配信が分からないあいだは取りに行かない', () => {
    const fetchSource = vi.fn();
    const p = createVenueStatSelfPoller({ fetchSource, onSnap: () => {} });
    expect(p.tick(NOW, { liveId: '', mirrorFresh: false })).toBe(false);
    expect(fetchSource).not.toHaveBeenCalled();
  });
});

describe('requestWatchSnapshotViaTabs(別窓の会場)', () => {
  it('その配信の視聴タブにだけ、パネルと同じ問い合わせをする', async () => {
    const sendMessage = vi.fn(async (id) => (id === 7 ? { ok: true, snapshot: nicoSnap() } : { ok: false }));
    const chromeLike = {
      tabs: {
        query: async () => [{ id: 1, url: 'https://example.com/' }, { id: 5, url: 'https://live.nicovideo.jp/watch/lv999' }, { id: 7, url: 'https://live.nicovideo.jp/watch/lv123?ref=x' }, { url: undefined }],
        sendMessage
      }
    };
    const r = await requestWatchSnapshotViaTabs(chromeLike, 'LV123');
    expect(r.snapshot.liveId).toBe('lv123');
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0][1]).toEqual({ type: 'NLS_EXPORT_WATCH_SNAPSHOT' });
  });

  it('タブが無い・返事が無い・chrome.tabs が無いときは null', async () => {
    expect(await requestWatchSnapshotViaTabs({ tabs: { query: async () => [], sendMessage: async () => null } }, 'lv123')).toBeNull();
    expect(await requestWatchSnapshotViaTabs({ tabs: { query: async () => [{ id: 3, url: 'https://live.nicovideo.jp/watch/lv123' }], sendMessage: async () => { throw new Error('no receiver'); } } }, 'lv123')).toBeNull();
    expect(await requestWatchSnapshotViaTabs({}, 'lv123')).toBeNull();
  });
});

describe('createStatMirrorLiveness(パネルが本当に動いているか)', () => {
  const T = 1_800_000_000_000;
  it('1回書いたきりの鏡は動いていない', async () => {
    const { createStatMirrorLiveness } = await import('./venueStatCardsSelf.js');
    const l = createStatMirrorLiveness();
    expect(l.isLive(T, 'lv1')).toBe(false);
    l.observe({ liveId: 'lv1', capturedAt: T });
    l.observe({ liveId: 'lv1', capturedAt: T }); // 同じ鏡を何度見ても1回
    expect(l.isLive(T + 1000, 'lv1')).toBe(false);
  });
  it('間隔25秒以内で続けて書かれていれば動いている。途絶えたら動いていない', async () => {
    const { createStatMirrorLiveness } = await import('./venueStatCardsSelf.js');
    const l = createStatMirrorLiveness();
    l.observe({ liveId: 'LV1', capturedAt: T });
    l.observe({ liveId: 'lv1', capturedAt: T + 4000 });
    expect(l.isLive(T + 5000, 'lv1')).toBe(true);
    expect(l.isLive(T + 4000 + 25_001, 'lv1')).toBe(false);
    l.observe({ liveId: 'lv1', capturedAt: T + 64_000 }); // 1分ぶり(静かな配信の「経過」だけ)
    expect(l.isLive(T + 64_500, 'lv1')).toBe(false);
  });
  it('あとから届いた古い書き込み時刻では、動いている判定を戻さない', async () => {
    const { createStatMirrorLiveness } = await import('./venueStatCardsSelf.js');
    const l = createStatMirrorLiveness();
    l.observe({ liveId: 'lv888888888', capturedAt: T });
    l.observe({ liveId: 'lv888888888', capturedAt: T + 4000 });
    expect(l.isLive(T + 5000, 'lv888888888')).toBe(true);
    l.observe({ liveId: 'lv888888888', capturedAt: T - 60_000 });
    expect(l.isLive(T + 5000, 'lv888888888')).toBe(true);
  });
  it('別の配信に変わったら数え直す・壊れた鏡で落ちない', async () => {
    const { createStatMirrorLiveness } = await import('./venueStatCardsSelf.js');
    const l = createStatMirrorLiveness();
    l.observe({ liveId: 'lv1', capturedAt: T });
    l.observe({ liveId: 'lv1', capturedAt: T + 2000 });
    l.observe({ liveId: 'lv2', capturedAt: T + 3000 });
    expect(l.isLive(T + 3500, 'lv2')).toBe(false);
    expect(l.isLive(T + 3500, 'lv1')).toBe(false);
    l.observe(null); l.observe({ liveId: 'lv2' }); l.observe('x');
    expect(l.isLive(T + 3500, 'lv2')).toBe(false);
  });
});

describe('v0.1.2308: まだ一度も写しが作れていないあいだは 15 秒待たずに取り直す', () => {
  it('空振りのあとは retryMs で、作れたあとは intervalMs で取りに行く', async () => {
    let calls = 0;
    let ready = false;
    const snaps = [];
    const poller = createVenueStatSelfPoller({
      fetchSource: () => {
        calls += 1;
        return ready ? { snapshot: { liveId: 'lv1', viewerCount: 10 } } : null;
      },
      onSnap: (s) => snaps.push(s),
    });
    const flush = () => new Promise((r) => setTimeout(r, 0));
    expect(poller.tick(1_000, { liveId: 'lv1', mirrorFresh: false })).toBe(true);
    await flush();
    expect(poller.tick(2_000, { liveId: 'lv1', mirrorFresh: false })).toBe(false); // 2秒経っていない
    expect(poller.tick(3_000, { liveId: 'lv1', mirrorFresh: false })).toBe(true); // 空振りから2秒で取り直す(15秒待たない)
    await flush();
    ready = true;
    expect(poller.tick(5_000, { liveId: 'lv1', mirrorFresh: false })).toBe(true);
    await flush();
    expect(calls).toBe(3);
    if (snaps.length) {
      expect(poller.tick(7_000, { liveId: 'lv1', mirrorFresh: false })).toBe(false); // 作れたあとは15秒に1回まで
      expect(poller.tick(20_001, { liveId: 'lv1', mirrorFresh: false })).toBe(true);
    }
  });
});

describe('v0.1.2308: pokeIfSourceChanged は材料のキーが変わったときだけ取り直しを早める', () => {
  it('動画のカード・まとめなら true、関係ないキーなら false', () => {
    const p = createVenueStatSelfPoller({ fetchSource: () => null, onSnap: () => {} });
    expect(p.pokeIfSourceChanged({ yt_video_watch_card_v1: {} })).toBe(true);
    expect(p.pokeIfSourceChanged({ nls_vod_video_watch_card_v1: {} })).toBe(true);
    expect(p.pokeIfSourceChanged({ 'ytm:sum:v1:abc': {} })).toBe(true);
    expect(p.pokeIfSourceChanged({ other_key: {} })).toBe(false);
    expect(p.pokeIfSourceChanged(null)).toBe(false);
  });

  it('横の欄が開いていても、材料が変わったら1回だけ取る。取っている間に変わった分は次の見回りで取る', async () => {
    const fetchSource = vi.fn(async () => null);
    const p = createVenueStatSelfPoller({ fetchSource, onSnap: () => {} });
    const ctx = { liveId: 'lv1', mirrorFresh: true };
    expect(p.tick(1_000, ctx)).toBe(false);
    p.pokeIfSourceChanged({ 'sum:v1:tt.a.1': {} });
    expect(p.tick(1_100, ctx)).toBe(true);
    p.pokeIfSourceChanged({ 'sum:v1:tt.a.1': {} });
    expect(p.tick(1_200, ctx)).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(p.tick(60_000, ctx)).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(p.tick(120_000, ctx)).toBe(false);
  });

  it('次の動画へ移った直後に前の動画の材料が返っても、合図を使い切らず2秒で取り直す', async () => {
    let live = 'lv1';
    const p = createVenueStatSelfPoller({ fetchSource: async () => ({ snapshot: { liveId: live, recordedCountHint: 1 } }), onSnap: () => {} });
    const flush = () => new Promise((r) => setTimeout(r, 0));
    expect(p.tick(1_000, { liveId: 'lv1', mirrorFresh: false })).toBe(true);
    await flush();
    // 移った。横の欄は次の動画の鏡を書いているが、材料はまだ前の動画
    p.poke();
    const next = { liveId: 'lv2', mirrorFresh: true };
    expect(p.tick(2_000, next)).toBe(true);
    await flush();
    live = 'lv2';
    expect(p.tick(3_000, next)).toBe(false);
    expect(p.tick(4_000, next)).toBe(true);
    await flush();
    expect(p.tick(60_000, next)).toBe(false); // 取れたあとは鏡に任せる
  });
});

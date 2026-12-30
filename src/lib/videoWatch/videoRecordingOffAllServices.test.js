// 横の欄の「記録を ON / OFF」が、動画・録画のコメントの記録にも効くか(全サービスの動画・録画)。
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { videoRecordedCommentId } from './videoRecordedCard.js';
import { vodWatchPageFromUrl } from './vodWatchUrl.js';

const bag = {};
beforeEach(() => {
  vi.resetModules();
  globalThis.indexedDB = new IDBFactory();
  globalThis.IDBKeyRange = IDBKeyRange;
  for (const k of Object.keys(bag)) delete bag[k];
  globalThis.chrome = { storage: { local: {
    get: async (k) => {
      const keys = typeof k === 'string' ? [k] : Array.isArray(k) ? k : Object.keys(k || {});
      return Object.fromEntries(keys.map((x) => [x, bag[x]]));
    },
    set: async (v) => { Object.assign(bag, v); },
  } } };
});

const rows = (a, b) => Array.from({ length: b - a }, (_, i) => ({
  id: videoRecordedCommentId({ officialId: `fixture:${a + i}` }), channelId: `p${a + i}`, name: `p${a + i}`, text: `synthetic ${a + i}`, recordedAt: a + i + 1,
}));

// 本体に同梱した版のスイッチの置き場。試験では NL_YT_MERGED が無いので、他サービス版のスイッチは素のキーになる。
// ニコニコ動画はニコ生の横の欄のスイッチ(nls_recording_enabled)。
const PAGES = [
  ['twitch', 'https://www.twitch.tv/videos/2942148710'],
  ['kick', 'https://kick.com/xqc/videos/140060512'],
  ['twitcasting', 'https://twitcasting.tv/fixture/movie/843232645'],
  ['abema', 'https://abema.tv/video/episode/90-1888_s1_p1'],
  ['tiktok', 'https://www.tiktok.com/@example_user/video/7282612548646554922'],
  ['showroom', 'https://www.showroom-live.com/premium_live/room1/123'],
  ['mixch', 'https://mixch.tv/m/HNnBL3fV'],
  ['whowatch', 'https://whowatch.tv/archives/12345'],
  ['instagram', 'https://www.instagram.com/p/DAbcdefghij/'],
];

async function storeCard(url, list) {
  const p = vodWatchPageFromUrl(url);
  const { storeVideoRecordedCard } = await import('../../../extension-youtube/src/videoRecordedCardStore.js');
  return storeVideoRecordedCard({ wrap: { videoId: p.pageKey, card: { videoId: p.pageKey, platform: p.platform, kind: 'video' } }, rows: list }, { url });
}
async function idbCount(prefix) {
  const idb = await import('../../../extension-youtube/src/ytIdbStore.js');
  const scan = await idb.scanYtCommentsByVideoIdPrefix(prefix);
  return Object.values(scan.counts).reduce((n, c) => n + c, 0);
}

describe('動画・録画の記録は、横の欄の記録 OFF で止まる', () => {
  for (const [name, url] of PAGES) {
    it(`${name}: OFF の間は記録の箱に書かず、カードには印を付ける`, async () => {
      expect(vodWatchPageFromUrl(url)?.platform, url).toBe(name);
      bag.nls_recording_consent_v1 = 'agreed';
      bag.nls_recording_enabled = false;
      const res = await storeCard(url, rows(0, 20));
      expect(res.recording).toBe(false);
      expect(await idbCount('vrec:')).toBe(0);
      expect(bag.nls_vod_video_watch_card_v1?.recordingPaused).toBe(true);
      expect(bag.nls_vod_video_watch_card_v1?.videoId).toBe(vodWatchPageFromUrl(url).pageKey);
    });
    it(`${name}: ON なら今までどおり記録する`, async () => {
      bag.nls_recording_consent_v1 = 'agreed';
      const res = await storeCard(url, rows(0, 20));
      expect(res.recording).toBeUndefined();
      expect(await idbCount('vrec:')).toBeGreaterThan(0);
      expect(bag.nls_vod_video_watch_card_v1?.recordingPaused).toBeUndefined();
    });
  }

  it('OFF の間に出したカードは、ON に戻したあと控えを読んでも書き直さない', async () => {
    bag.nls_recording_consent_v1 = 'agreed';
    bag.nls_recording_enabled = false;
    await storeCard(PAGES[0][1], rows(0, 20));
    const arc = await import('../../../extension-youtube/src/ytVideoCommentArchive.js');
    const { videoArchiveFromCardWrap } = await import('./videoCommentArchive.js');
    const job = videoArchiveFromCardWrap(bag.nls_vod_video_watch_card_v1, { nowMs: Date.now() });
    bag.nls_recording_enabled = true;
    if (job) expect(await arc.readVideoCommentArchive(job.key)).toHaveLength(0);
    expect(await idbCount('vc:')).toBe(0);
  });

  it('OFF の間に出したカードの行を、ON に戻したあとの保存で記録の箱に取り込まない', async () => {
    bag.nls_recording_consent_v1 = 'agreed';
    bag.nls_recording_enabled = false;
    await storeCard(PAGES[0][1], rows(0, 20));
    bag.nls_vod_video_watch_card_v1.card.videoRows = rows(0, 20);
    bag.nls_recording_enabled = true;
    vi.resetModules();
    await storeCard(PAGES[0][1], rows(20, 23));
    const idb = await import('../../../extension-youtube/src/ytIdbStore.js');
    const scan = await idb.scanYtCommentsByVideoIdPrefix('vrec:');
    const key = Object.keys(scan.counts)[0];
    const stored = key ? (await idb.getYtStreamCommentsByVideoId(key)).filter((r) => r.id !== '__video_card__') : [];
    console.log('AFTER_ON stored=', stored.length, 'texts=', stored.map((r) => r.text).join('|'));
    expect(stored.map((r) => r.text)).not.toContain('synthetic 0');
  });

  it('控え(vc:)も OFF の間は足さない。ニコニコ動画はニコ生のスイッチを見る', async () => {
    bag.nls_recording_consent_v1 = 'agreed';
    const arc = await import('../../../extension-youtube/src/ytVideoCommentArchive.js');
    const list = rows(0, 5).map((r) => ({ ...r, commentId: r.id }));
    bag.nls_recording_enabled = false;
    await arc.queueVideoCommentArchive('vc:lv953139402609', list);
    await arc.queueVideoCommentArchive('vc:sm9', list);
    expect(await idbCount('vc:')).toBe(0);
    bag.nls_recording_enabled = true;
    await arc.queueVideoCommentArchive('vc:lv953139402609', list);
    await arc.queueVideoCommentArchive('vc:sm9', list);
    expect(await arc.readVideoCommentArchive('vc:lv953139402609')).toHaveLength(5);
    expect(await arc.readVideoCommentArchive('vc:sm9')).toHaveLength(5);
  });

  it('本体に同梱した版では、他サービスは他サービス版の横の欄のスイッチ(ytm:)を見る', async () => {
    globalThis.NL_YT_MERGED = true;
    try {
      bag.nls_recording_consent_v1 = 'agreed';
      bag.nls_recording_enabled = false; // ニコ生の横の欄だけ OFF
      bag['ytm:nls_recording_enabled'] = true;
      await storeCard(PAGES[0][1], rows(0, 5));
      expect(await idbCount('vrec:')).toBeGreaterThan(0);
      bag.nls_recording_enabled = true;
      bag['ytm:nls_recording_enabled'] = false; // 他サービス版の横の欄で OFF
      const before = await idbCount('vrec:');
      const res = await storeCard('https://kick.com/xqc/videos/140060512', rows(0, 5));
      expect(res.recording).toBe(false);
      expect(await idbCount('vrec:')).toBe(before);
    } finally {
      delete globalThis.NL_YT_MERGED;
    }
  });

  it('OFF の間に届いて順番待ちになった控えは、書く前に ON に戻しても書かない', async () => {
    bag.nls_recording_consent_v1 = 'agreed';
    const arc = await import('../../../extension-youtube/src/ytVideoCommentArchive.js');
    // 先に1件を順番待ちに入れて、OFF の間に届いた分がすぐには書かれないようにする
    const first = arc.queueVideoCommentArchive('vc:lv953139402609', rows(10, 11).map((r) => ({ ...r, commentId: r.id })));
    bag.nls_recording_enabled = false;
    const p1 = arc.queueVideoCommentArchive('vc:lv953139402609', rows(0, 5).map((r) => ({ ...r, commentId: r.id })));
    await new Promise((resolve) => setTimeout(resolve, 20)); // OFF の間に、届いたときの判定が読み終わる
    bag.nls_recording_enabled = true;
    await first;
    await p1;
    console.log('QUEUED_OFF vc=', await idbCount('vc:'));
    expect(await idbCount('vc:')).toBe(0);
  });

  it('同意の前(pending)も控えない', async () => {
    bag.nls_recording_consent_v1 = 'pending';
    const arc = await import('../../../extension-youtube/src/ytVideoCommentArchive.js');
    await arc.queueVideoCommentArchive('vc:sm9', rows(0, 5).map((r) => ({ ...r, commentId: r.id })));
    expect(await idbCount('vc:')).toBe(0);
  });

});

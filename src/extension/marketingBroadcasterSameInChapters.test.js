// @ts-nocheck
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { aggregationBroadcasterUserId, broadcasterUserIdForRows, excludeBroadcasterFromCommentEntries } from '../lib/excludeBroadcasterFromCommentEntries.js';
import { STREAM_PLATFORMS } from '../lib/platform/streamPlatform.js';
import { computePseudoLvForVideoId } from '../lib/youtube/ytPseudoLv.js';
import { isBroadcastId } from '../lib/broadcastUrl.js';
import { isNicoVideoMarketingId } from '../lib/niconico/nicoVideoMarketingSource.js';
import { isYtPseudoLvShape } from '../lib/youtube/ytPseudoLv.js';

const acorn = createRequire(import.meta.url)('acorn');
// マーケ分析レポートの集計・メディアキット・コメント記録の章が同じ配信者を本人として外す。
const src = readFileSync(new URL('./marketing-export-entry.js', import.meta.url), 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' });

describe('マーケ分析レポートの章ごとの配信者', () => {
  it('メディアキットへ、記録の行も見て決めた配信者を渡す', () => {
    const at = src.indexOf('buildMediaKitDocument({');
    expect(at).toBeGreaterThan(0);
    const body = src.slice(at, src.indexOf('}),', at));
    expect(body).toContain("broadcasterUserId: reportBroadcasterUid || String(snapshot?.broadcasterUserId || '').trim()");
  });

  it('コメント記録の章へ、記録の行も見て決めた配信者を渡す', () => {
    const at = src.indexOf('buildHtmlReportDocument(\n');
    expect(at).toBeGreaterThan(0);
    const body = src.slice(at, src.indexOf('resolveHtmlReportBuildTimeoutMs', at));
    expect(body).toContain('snapshotForHtmlReport,');
    expect(body).toContain('buildHtmlReportDeps(snapshotForHtmlReport, readFailures, videoAlign.isVideo)');
    expect(src).toMatch(/broadcasterUserId: reportBroadcasterUid \}\n\s*: snapshot;/);
  });
});

// 書き出し本体の実際の処理を切り出して動かす。直す前の #2441 の処理でも同じ試験を動かせる。
function compile(source) {
  const tree = source === src ? ast : acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  let block = null;
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'BlockStatement' && n.body.some((x) => x.type === 'VariableDeclaration' && x.declarations.some((d) => d.id.name === 'mediaKitHtml'))) block = n;
    for (const k of Object.keys(n)) walk(n[k]);
  })(tree);
  const wanted = ['reportDeps', 'readFailures', 'reportBroadcasterUid', 'report', 'mediaKitHtml', 'htmlReportHtml', 'snapshotBroadcasterUid', 'snapshotForHtmlReport'];
  const picked = block.body.filter((n) => {
    const t = source.slice(n.start, n.end);
    if (n.type === 'VariableDeclaration') return n.declarations.some((d) => wanted.includes(d.id.name));
    if (n.type === 'TryStatement') return t.includes('buildMediaKitDocument');
    if (n.type === 'IfStatement') return t.startsWith('if (!maskShareLabels)') && t.includes('buildHtmlReportDocument(');
    return false;
  });
  const fns = ['reportPartsFor', 'buildHtmlReportDeps'].map((name) => {
    const n = tree.body.find((x) => x.type === 'FunctionDeclaration' && x.id?.name === name);
    if (!n) throw new Error('関数がありません: ' + name);
    return source.slice(n.start, n.end);
  });
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const code = fns.join('\n') + '\nconst missingParts = [];\n' + picked.map((n) => source.slice(n.start, n.end)).join('\n') +
    '\nreturn { report, missingParts, readFailures };';
  return new AsyncFunction('scope', 'with (scope) {\n' + code + '\n}');
}
const runCurrent = compile(src);


async function run(snapshot, comments, { lid = 'lv123456', isVideo = false, masked = false, failOfficial = false, execute = runCurrent } = {}) {
  const captured = { media: null, chapter: null };
  const scope = {
    snapshot, comments, lid, contentKind: 'live', vposBaseAtMs: 0, maskShareLabels: masked,
    videoAlign: { isVideo }, followerSamples: [], currentLiveId: lid, reportProgramStartAtMs: 0,
    broadcasterUserIdForRows,
    aggregateMarketingReport: (rows, _lid, opts) => ({ broadcasterUserId: opts.broadcasterUserId }),
    chrome: { storage: { local: { get: async () => ({}) } } },
    readAllCommentsForLive: async () => [],
    withTimeout: (p) => p,
    normalizeUserCommentProfileMap: () => ({}),
    PROFILE_CACHE_KEYS: [],
    hasMediaKit: true, marketingView: null, programStartAtMs: 0,
    buildMediaKitDocument: async (opts) => { captured.media = opts; return { html: 'media' }; },
    buildHtmlReportDocument: async (rows, chapterSnapshot, _a, chapterLid, _b, _c, deps) => {
      const uid = aggregationBroadcasterUserId(chapterSnapshot);
      captured.chapter = {
        snapshot: chapterSnapshot,
        watch: deps.watchMetaSnapshot,
        uid,
        viewers: excludeBroadcasterFromCommentEntries(rows, uid).map((r) => r.userId)
      };
      await deps.readOfficialEventDomBundleFromStorage(chapterLid);
      return 'chapter';
    },
    readOfficialEventDomBundleFromStorage: async (_lid, status) => {
      if (failOfficial && status) status.failed = true;
      return null;
    },
    resolveBroadcasterProfileModel: async () => null,
    yieldToBrowserPaint: async () => {},
    getCachedAnonymousIdenticonDataUrl: () => '',
    isBroadcastId, isNicoVideoMarketingId, isYtPseudoLvShape,
    watchSnapshotStorageKey: () => '', resolveHtmlReportBuildTimeoutMs: () => 1000,
    setWaitStageText: () => {}, mktProf: { mark: () => {} }
  };
  const proxy = new Proxy(scope, {
    has(target, key) { return key !== Symbol.unscopables && (key in target || !(key in globalThis)); },
    get(target, key) {
      if (key === Symbol.unscopables) return undefined;
      if (key in target) return target[key];
      return globalThis[key];
    }
  });
  const out = await execute(proxy);
  expect(out.missingParts).toEqual([]);
  expect(captured.media).not.toBeNull();
  if (!masked) expect(captured.chapter).not.toBeNull();
  return { ...captured, ...out };
}

const rows = () => [
  { userId: '22222', badges: ['owner'] },
  { userId: '33333' },
  { userId: '44444' }
];

describe('スナップショットと記録の行で配信者 ID が食い違うとき', () => {
  const targets = [
    { name: 'ニコ生', platform: 'niconico', lid: 'lv123456', isVideo: false },
    { name: 'ニコニコ動画', platform: 'niconico', lid: 'sm123', isVideo: true },
    ...['youtube', ...Object.values(STREAM_PLATFORMS).map((p) => p.id)].flatMap((platform) =>
      [false, true].map((isVideo) => ({
        name: platform + (isVideo ? ' 動画' : ' ライブ'),
        platform,
        lid: computePseudoLvForVideoId(platform + '.streamer'),
        isVideo
      }))
    )
  ];

  for (const initial of ['8000000001', '']) {
    it('全サービスのライブ・動画で、3か所が記録の行の配信者にそろう（スナップショット: ' + (initial || 'IDなし') + '）', async () => {
      for (const t of targets) {
        const snapshot = { platform: t.platform, broadcasterUserId: initial, broadcasterName: '配信者' };
        const before = { ...snapshot };
        const r = await run(snapshot, rows(), t);
        expect(r.report.broadcasterUserId, t.name).toBe('22222');
        expect(r.media.broadcasterUserId, t.name).toBe('22222');
        expect(r.chapter.uid, t.name).toBe('22222');
        expect(r.chapter.watch.broadcasterUserId, t.name).toBe('22222');
        expect(r.chapter.viewers, t.name).toEqual(['33333', '44444']);
        expect(r.chapter.snapshot.broadcasterName, t.name).toBe('配信者');
        expect(r.chapter.snapshot.platform, t.name).toBe(t.platform);
        expect(snapshot, t.name).toEqual(before);
      }
    });
  }

  it('スナップショットが無くても、記録の行の配信者を両方の章へ渡す', async () => {
    const r = await run(null, rows(), { lid: computePseudoLvForVideoId('youtube-streamer'), platform: 'youtube' });
    expect(r.report.broadcasterUserId).toBe('22222');
    expect(r.media.broadcasterUserId).toBe('22222');
    expect(r.chapter.uid).toBe('22222');
    expect(r.chapter.viewers).toEqual(['33333', '44444']);
  });

  it('食い違っていないときは元のスナップショットをそのまま使う', async () => {
    for (const [snapshot, comments, expected] of [
      [{ broadcasterUserId: '22222' }, rows(), '22222'],
      [{ broadcasterUserId: '33333' }, rows(), '33333'],
      [{ broadcasterUserId: '8000000001' }, [{ userId: '33333' }], '8000000001']
    ]) {
      const r = await run(snapshot, comments);
      expect(r.report.broadcasterUserId).toBe(expected);
      expect(r.media.broadcasterUserId).toBe(expected);
      expect(r.chapter.snapshot).toBe(snapshot);
      expect(r.chapter.watch).toBe(snapshot);
    }
    const r = await run(null, [{ userId: '33333' }]);
    expect(r.media.broadcasterUserId).toBe('');
    expect(r.chapter.snapshot).toBeNull();
  });

  it('配信者 ID が食い違っても、コメント記録の章で公式イベントを読めなければ記録する', async () => {
    const r = await run({ broadcasterUserId: '8000000001' }, rows(), { lid: 'lv123456', failOfficial: true });
    expect(r.chapter.uid).toBe('22222');
    expect(r.readFailures.officialEvent).toBe(true);

    const other = await run({ platform: 'youtube', broadcasterUserId: '8000000001' }, rows(), {
      lid: computePseudoLvForVideoId('youtube-streamer'), failOfficial: true
    });
    expect(other.readFailures.officialEvent).toBe(false);
  });

  it('共有用に伏せるときは、コメント記録の章を作らない', async () => {
    const r = await run({ broadcasterUserId: '8000000001' }, rows(), { masked: true });
    expect(r.chapter).toBeNull();
    expect(r.media.broadcasterUserId).toBe('22222');
  });
});

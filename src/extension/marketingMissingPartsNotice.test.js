// @ts-nocheck
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { isBroadcastId } from '../lib/broadcastUrl.js';
import { broadcasterUserIdForRows } from '../lib/excludeBroadcasterFromCommentEntries.js';
import { isNicoVideoMarketingId } from '../lib/niconico/nicoVideoMarketingSource.js';
import { isYtPseudoLvShape, computePseudoLvForVideoId } from '../lib/youtube/ytPseudoLv.js';
import { STREAM_PLATFORMS } from '../lib/platform/streamPlatform.js';
import { broadcasterProfileStorageKey, eventDomStorageKey } from '../lib/storageKeys.js';
import { eventScoreRankingStorageKey } from '../lib/eventScoreRankingRelay.js';
import { NICO_USER_PROFILE_FETCH_MESSAGE_TYPE, normalizeNicoUserProfileResponse } from '../lib/nicoUserProfileApi.js';
import { normalizeBroadcasterProfileModel } from '../lib/broadcasterProfileCard.js';
import { followerEndedAtForExport, followerSamplesStorageKey, readStoredFollowerSamples } from '../lib/platform/followerSampleStore.js';

const require = createRequire(import.meta.url);
const acorn = require('acorn');
// 試験は書き出し本体の実際の処理を切り出して動かす。文字列の有無だけは見ない。
const src = readFileSync(new URL('./marketing-export-entry.js', import.meta.url), 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' });

function topFunction(name, optional = false) {
  const n = ast.body.find((x) => x.type === 'FunctionDeclaration' && x.id?.name === name);
  if (!n) {
    if (optional) return '';
    throw new Error('関数がありません: ' + name);
  }
  return src.slice(n.start, n.end);
}

let followerDecl = null;
let exportBlock = null;
(function walk(n) {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) { n.forEach(walk); return; }
  if (n.type === 'BlockStatement' && n.body.some((x) => x.type === 'VariableDeclaration' && x.declarations.some((d) => d.id.name === 'missingParts'))) {
    exportBlock = n;
  }
  if (n.type === 'VariableDeclaration' && n.declarations.some((d) => d.id.name === 'followerRead')) followerDecl = n;
  for (const k of Object.keys(n)) walk(n[k]);
})(ast);

const selected = exportBlock.body.filter((n) => {
  const t = src.slice(n.start, n.end);
  if (n.type === 'VariableDeclaration') {
    const names = n.declarations.map((d) => d.id.name || '');
    if (names.some((x) => ['missingParts', 'officialEventStatus', 'readFailures', 'reportDeps', 'reportParts', 'data', 'isPseudoLv', 'maskShareLabels', 'pastSameBroadcasterLiveIds', 'earlierBroadcasts', 'followerReadResult', 'followerSamples', 'mediaKitHtml', 'htmlReportHtml', 'noticeParts', 'snapshotBroadcasterUid', 'snapshotForHtmlReport'].includes(x))) return true;
    return /^const \[\s*,\s*sessionSummaryRows/.test(t);
  }
  if (n.type === 'TryStatement') {
    return t.includes('data = ') || t.includes('maskBag') || t.includes('buildMediaKitDocument');
  }
  if (n.type === 'IfStatement') {
    return t.startsWith('if (!maskShareLabels) {\n      setWaitStageText') || t.includes('officialEvent') || t.includes('followerSamplesReadFailed');
  }
  if (n.type === 'ExpressionStatement') {
    return t.startsWith('readFailures.follower') || t.startsWith('showDoneStage(');
  }
  return false;
});

const helperNames = [
  'readOfficialEventDomBundleFromStorage',
  'mergeBroadcasterProfileRaw',
  'fetchBroadcasterProfileFresh',
  'reportPartsFor',
  'resolveBroadcasterProfileModel',
  'collectMissingReportParts',
  'buildHtmlReportDeps',
  'followerSamplesForExport',
  'showDoneStage'
];
const legacyFollower = src.includes('let followerSamplesReadFailed') ? 'let followerSamplesReadFailed = false;\n' : '';
const body = legacyFollower +
  helperNames.map((n) => topFunction(n, true)).join('\n') +
  src.slice(followerDecl.start, followerDecl.end) +
  selected.map((n) => src.slice(n.start, n.end)).join('\n') +
  '\nreturn { broadcasterProfileForMkt };';

// コメント記録の章が実際に読む部分も、章の本体から切り出して動かす。
const chapterSrc = readFileSync(new URL('./popup/report/htmlReportDocument.js', import.meta.url), 'utf8');
let chapterPrep = null;
(function walk(n) {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) { n.forEach(walk); return; }
  if (n.type === 'VariableDeclarator' && n.id?.name === 'reportPrepPromise') chapterPrep = n;
  for (const k of Object.keys(n)) walk(n[k]);
})(acorn.parse(chapterSrc, { ecmaVersion: 'latest', sourceType: 'module' }));
const chapterReads = new Function(
  'liveId', 'snapshot', 'deps', 'isBroadcastId', 'buildYukkuriImageDataUrlMap', 'YUKKURI_REPORT_IMAGES', 'fetchExtensionPngAsDataUrl',
  'const lidForSummary = String(liveId || "").toLowerCase(); const embed = true; return ' + chapterSrc.slice(chapterPrep.init.start, chapterPrep.init.end) + ';'
);
const runChapterReads = (liveId, snapshot, deps) =>
  chapterReads(liveId, snapshot, deps, isBroadcastId, async () => ({}), {}, async () => '');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const compiled = new AsyncFunction('scope', 'with (scope) {\n' + body + '\n}');

async function run(o = {}) {
  const lid = o.lid || 'lv123456';
  const snapshot = 'snapshot' in o ? o.snapshot : { broadcasterUserId: '12345', broadcasterName: '元の配信者' };
  const stored = {};
  if (o.stored) stored[broadcasterProfileStorageKey(lid)] = o.stored;
  const fetches = [];
  const counts = { official: 0, profile: 0 };
  const chapterProfiles = [];
  let phase = 'main';
  const calls = { main: {}, chapter: {} };
  const hit = (kind, name) => {
    calls[phase][kind] = (calls[phase][kind] || 0) + 1;
    return Boolean(o.target && o.target.phase === phase && o.target.name === name);
  };
  const elements = {
    mktWaitStage: { style: {} },
    mktDoneStage: { classList: { add() {} } },
    mktDoneTitle: {},
    mktDoneText: {},
    mktRebuildBtn: { hidden: true }
  };
  const chrome = {
    storage: {
      local: {
        get: async (keys) => {
          const list = Array.isArray(keys) ? keys : [keys];
          if (o.giftStorageFail && list.includes('test_gift')) throw new Error('storage');
          if (o.maskFail && list.includes('test_mask')) throw new Error('mask');
          if (list.includes(eventDomStorageKey(lid)) && hit('official', '公式イベント')) throw new Error('official');
          if (list.includes(broadcasterProfileStorageKey(lid))) {
            const f1 = hit('profile', '保存プロフィール（IDなし）');
            if (f1 || (o.target && o.target.phase === phase && o.target.name === '保存プロフィール（IDあり）')) throw new Error('profile');
          }
          if (list.includes(eventScoreRankingStorageKey(lid)) && hit('ranking', 'イベント順位')) throw new Error('ranking');
          if (list.includes(followerSamplesStorageKey(lid)) && hit('follower', 'フォロワー')) throw new Error('follower');
          if (list.includes(eventDomStorageKey(lid))) {
            counts.official += 1;
            if (o.officialFail?.(counts.official)) throw new Error('official');
          }
          if (list.includes(broadcasterProfileStorageKey(lid))) {
            counts.profile += 1;
            if (o.profileReadFail?.(counts.profile)) throw new Error('profile');
          }
          if (o.followerFail && list.includes(followerSamplesStorageKey(lid))) throw new Error('follower');
          if (o.rankingFail && list.includes(eventScoreRankingStorageKey(lid))) throw new Error('ranking');
          if (list.includes('test_mask')) return { test_mask: Boolean(o.masked) };
          return Object.fromEntries(list.filter((k) => k in stored).map((k) => [k, stored[k]]));
        }
      }
    },
    runtime: {
      lastError: undefined,
      sendMessage(msg, cb) {
        if (msg.type === NICO_USER_PROFILE_FETCH_MESSAGE_TYPE) {
          fetches.push(msg.uid);
          const targetFetchFail = hit('profileFetch', '公式プロフィールの取得');
          const fail = typeof o.fetchFail === 'function' ? o.fetchFail(fetches.length) : o.fetchFail;
          cb(fail || targetFetchFail ? { ok: false } : { ok: true, json: { data: { user: { id: Number(msg.uid), nickname: 'ニコニコ公式の名前', description: 'ニコニコ公式の紹介' } } } });
          return undefined;
        }
        if (o.target && o.target.name === 'フォロワー') return Promise.reject(new Error('worker'));
        if (o.followerFail) return Promise.reject(new Error('worker'));
        return Promise.resolve(null);
      }
    }
  };
  const noop = () => {};
  const scope = {
    chrome, lid, snapshot, comments: [],
    videoAlign: { isVideo: Boolean(o.isVideo), followerCount: null },
    isBroadcastId, isNicoVideoMarketingId, isYtPseudoLvShape,
    broadcasterProfileStorageKey, eventDomStorageKey, eventScoreRankingStorageKey,
    NICO_USER_PROFILE_FETCH_MESSAGE_TYPE, normalizeNicoUserProfileResponse, normalizeBroadcasterProfileModel,
    followerEndedAtForExport, followerSamplesStorageKey, readStoredFollowerSamples,
    withTimeout: (p) => p,
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); timers.push(t); return t; },
    clearTimeout,
    gKey: 'test_gift', gArchKey: 'a', giftEventsKey: 'b', giftEventsArchKey: 'c', giftThrowsKey: 'd', giftSubKey: 'e', adObsKey: 'f', speechKey: 'g',
    INFLUENCE_CACHE_KEYS: [],
    KEY_MARKETING_EXPORT_MASK_LABELS: 'test_mask',
    normalizeMarketingExportMaskLabels: (v) => Boolean(v),
    report: { totalComments: 3, identifiedUsers: 2, followingListCoverage: null, allNumericCommenters: [] },
    attachCommenterFollowToReport: async () => {},
    openBroadcastSessionSummaryDb: async () => { if (o.summaryFail) throw new Error('summary'); return {}; },
    listBroadcastSessionSummaryForLive: async () => { if (o.target && o.target.name === '配信のまとめ一覧') throw new Error('summary'); return []; },
    latestBroadcastSessionRows: () => [],
    BROADCAST_SUMMARY_MAX_PER_LIVE: 10,
    hasMediaKit: true, heavyMkt: false, CHEERS_COMPARE_PAST_MAX: 1, marketingView: null,
    reportBroadcasterUid: broadcasterUserIdForRows(snapshot, []), hasBroadcasterKey: () => false,
    PAST_SAME_BROADCASTER_SCAN_LIMIT: 1,
    sortLiveIdsByFirstSeen: async (_db, ids) => ids,
    readEarlierBroadcasts: async () => { if (o.pastFail) throw new Error('past'); return []; },
    startedAtOfComments: () => 0,
    readAllCommentsForLive: async () => [],
    listRecentUniqueBroadcastLiveIds: async () => [],
    buildYukkuriImageDataUrlMap: async () => ({}),
    buildEventRankingReportModel: () => null,
    fetchKokenGiftHistoryViaExtension: async () => {
      if (hit('koken', 'ギフト履歴')) return { ok: false };
      if (o.target && o.target.name === 'ギフト履歴の例外') throw new Error('koken');
      if (o.koken === 'throw') throw new Error('koken');
      if (o.koken === 'notok') return { ok: false };
      return { ok: true, json: {} };
    },
    buildMediaKitDocument: async () => { if (o.mediaFail) throw new Error('media'); return { html: '' }; },
    PROFILE_CACHE_KEYS: [], normalizeUserCommentProfileMap: () => ({}),
    buildHtmlReportDocument: async (...args) => {
      phase = 'chapter';
      if (o.chapterFail) throw new Error('chapter');
      const deps = args[6];
      const [, profile] = await runChapterReads(lid, args[1], deps);
      chapterProfiles.push(profile);
      return '';
    },
    watchSnapshotStorageKey: () => '', resolveHtmlReportBuildTimeoutMs: () => 1000,
    setWaitStageText: noop, mktProf: { mark: noop }, FOLLOWER_AT_UNKNOWN: 0,
    mktFilename: 'report.html', readPartOnly: false, followTasteEligible: false,
    // 完了画面
    stopWaitCharCycle: noop, markTabFinished: noop,
    sessionStorage: { setItem: noop }, DONE_SESSION_KEY: 'done',
    document: { title: '', getElementById: (id) => elements[id] || null },
    marketingExportTabTitle: () => '', paintSupporterStatusNotice: noop,
    paintFollowTaste: async () => {}, rebuildReport: noop
  };
  const timers = [];
  const proxy = new Proxy(scope, {
    has(target, key) { return key !== Symbol.unscopables && (key in target || !(key in globalThis)); },
    get(target, key) {
      if (key === Symbol.unscopables) return undefined;
      if (key in target) return target[key];
      return globalThis[key];
    },
    set(target, key, value) { target[key] = value; return true; }
  });
  try {
    const out = await compiled(proxy);
    return {
      text: String(elements.mktDoneText.textContent || ''),
      rebuildVisible: elements.mktRebuildBtn.hidden === false,
      fetches,
      profile: out?.broadcasterProfileForMkt,
      chapterProfiles,
      calls
    };
  } finally {
    for (const t of timers) clearTimeout(t);
  }
}

const pseudo = computePseudoLvForVideoId('dQw4w9WgXcQ');
const otherPlatforms = ['youtube', ...Object.values(STREAM_PLATFORMS).map((p) => p.id)];
const all = () => true;

describe('マーケ分析レポートの欠けを完了の画面で知らせる', () => {
  it('元々データが無い・正常に読めたときは知らせず、作り直しボタンも出さない', async () => {
    for (const o of [
      { snapshot: null },
      { lid: 'ch123', snapshot: null },
      { lid: pseudo, snapshot: { platform: 'youtube', broadcasterUserId: '8000000001', broadcasterName: '配信者' } },
      { lid: pseudo, isVideo: true, snapshot: { platform: 'twitch', broadcasterUserId: '8000000001', broadcasterName: '配信者' } },
      {}
    ]) {
      const r = await run(o);
      expect(r.text).not.toContain('一部（');
      expect(r.rebuildVisible).toBe(false);
    }
  });

  it('疑似 lv と各サービスのライブ・動画では、数値 ID があってもニコニコの公式プロフィールを取りに行かない', async () => {
    for (const platform of otherPlatforms) {
      for (const isVideo of [false, true]) {
        const lid = computePseudoLvForVideoId(platform + '.streamer-' + isVideo);
        const r = await run({ lid, isVideo, snapshot: { platform, broadcasterUserId: '8000000001', broadcasterName: platform + ' の配信者' } });
        expect(r.fetches, platform + ' video=' + isVideo).toEqual([]);
        expect(r.profile?.nickname).toBe(platform + ' の配信者');
        expect(r.chapterProfiles[0]?.nickname).toBe(platform + ' の配信者');
        expect(r.text).not.toContain('配信者プロフィール');

        const failed = await run({ lid, isVideo, fetchFail: true, stored: { broadcasterUserId: '8000000002' }, snapshot: { platform, broadcasterUserId: '8000000001', broadcasterName: platform + ' の配信者' } });
        expect(failed.fetches).toEqual([]);
        expect(failed.text).not.toContain('配信者プロフィール');
      }
    }
  });

  it('スナップショットにサービス名が無くても、疑似 lv なら取りに行かない', async () => {
    const r = await run({ lid: pseudo, snapshot: { broadcasterUserId: '8000000001', broadcasterName: '配信者' } });
    expect(r.fetches).toEqual([]);
    expect(r.profile?.nickname).toBe('配信者');
  });

  it('ニコ生の番組・チャンネル放送・ニコ動では公式プロフィールを取る', async () => {
    for (const o of [
      { lid: 'lv123456' },
      { lid: 'ch123' },
      { lid: 'sm123', isVideo: true, snapshot: { platform: 'niconico', broadcasterUserId: '12345', broadcasterName: '元の配信者' } }
    ]) {
      const r = await run(o);
      expect(r.fetches.length).toBeGreaterThan(0);
      expect(r.profile?.nickname).toBe('ニコニコ公式の名前');
      expect(r.text).not.toContain('配信者プロフィール');
    }
  });

  it('公式イベントの読み込み失敗は、ニコ生の番組のときだけ知らせる', async () => {
    for (const lid of ['lv123456', 'ch123']) {
      const r = await run({ lid, officialFail: all });
      expect(r.text).toContain('公式イベント');
      expect(r.rebuildVisible).toBe(true);
    }
    for (const o of [{ lid: pseudo }, { lid: pseudo, masked: true }, { lid: 'sm123', isVideo: true, snapshot: { platform: 'niconico' } }]) {
      const r = await run({ ...o, officialFail: all });
      expect(r.text).not.toContain('公式イベント');
      expect(r.rebuildVisible).toBe(false);
    }
  });

  it('コメント記録の章だけで読み込みに失敗しても知らせる', async () => {
    const official = await run({ officialFail: (n) => n === 2 });
    expect(official.text).toContain('公式イベント');
    const profile = await run({ fetchFail: (n) => n === 2 });
    expect(profile.fetches).toHaveLength(2);
    expect(profile.text).toContain('配信者プロフィール');
  });

  it('保存したプロフィールを読めず、取得でも補えないときだけ知らせる', async () => {
    const noId = await run({ snapshot: { broadcasterName: '元の配信者' }, profileReadFail: all });
    expect(noId.fetches).toEqual([]);
    expect(noId.text).toContain('配信者プロフィール');

    const both = await run({ profileReadFail: all, fetchFail: true });
    expect(both.text).toContain('配信者プロフィール');

    const recovered = await run({ profileReadFail: all });
    expect(recovered.profile?.nickname).toBe('ニコニコ公式の名前');
    expect(recovered.text).not.toContain('配信者プロフィール');

    const fetchOnly = await run({ fetchFail: true });
    expect(fetchOnly.text).toContain('配信者プロフィール');

    const chapterOnly = await run({ snapshot: null, profileReadFail: (n) => n === 2 });
    expect(chapterOnly.text).toContain('配信者プロフィール');
  });

  it('ほかの読み込み・章の失敗も知らせ、作り直しボタンを出す', async () => {
    const cases = [
      [{ giftStorageFail: true }, 'ギフト・広告・発言・影響力'],
      [{ maskFail: true }, 'コメント記録（伏せる設定を読めなかったため）'],
      [{ summaryFail: true }, '配信のまとめ'],
      [{ pastFail: true }, '過去の配信との比較'],
      [{ rankingFail: true }, 'イベント順位'],
      [{ koken: 'notok' }, 'ギフト履歴'],
      [{ koken: 'throw' }, 'ギフト履歴'],
      [{ followerFail: true }, 'フォロワーの推移'],
      [{ mediaFail: true }, 'メディアキット'],
      [{ chapterFail: true }, 'コメント記録']
    ];
    for (const [o, label] of cases) {
      const r = await run(o);
      expect(r.text, label).toContain(label);
      expect(r.rebuildVisible, label).toBe(true);
    }
    const masked = await run({ masked: true });
    expect(masked.text).not.toContain('一部（');
    const other = await run({ lid: pseudo, koken: 'notok', snapshot: null });
    expect(other.text).not.toContain('ギフト履歴');
    const video = await run({ lid: pseudo, isVideo: true, followerFail: true, snapshot: null });
    expect(video.text).not.toContain('フォロワーの推移');
  });
});

describe('全サービス×ライブ・動画×章ごとの読み込み失敗', () => {
  const services = [
    { name: 'ニコ生（lv）', platform: 'niconico', live: 'lv123456', video: 'sm123', nico: true },
    { name: 'ニコ生（lv のタイムシフト）', platform: 'niconico', live: 'lv123456', video: 'lv123456', nico: true },
    { name: 'ニコ生（ch）', platform: 'niconico', live: 'ch123', video: 'ch123', nico: true },
    ...otherPlatforms.map((platform) => ({
      name: platform,
      platform,
      live: computePseudoLvForVideoId(platform + '.live'),
      video: computePseudoLvForVideoId(platform + '.video'),
      nico: false
    }))
  ];

  // 章: main = マーケ分析の並行読み込み、chapter = コメント記録の章
  const failures = [
    ['公式イベント', 'main', '公式イベント'],
    ['公式イベント', 'chapter', '公式イベント'],
    ['イベント順位', 'main', 'イベント順位'],
    ['ギフト履歴', 'main', 'ギフト履歴'],
    ['ギフト履歴の例外', 'main', 'ギフト履歴'],
    ['保存プロフィール（IDなし）', 'main', '配信者プロフィール'],
    ['保存プロフィール（IDなし）', 'chapter', '配信者プロフィール'],
    ['保存プロフィール（IDあり）', 'main', '配信者プロフィール'],
    ['保存プロフィール（IDあり）', 'chapter', '配信者プロフィール'],
    ['公式プロフィールの取得', 'main', '配信者プロフィール'],
    ['公式プロフィールの取得', 'chapter', '配信者プロフィール'],
    ['フォロワー', 'main', 'フォロワーの推移'],
    ['ギフト等の保存データ', 'main', 'ギフト・広告・発言・影響力'],
    ['伏せる設定', 'main', 'コメント記録（伏せる設定を読めなかったため）'],
    ['配信のまとめ', 'main', '配信のまとめ'],
    ['過去の配信との比較', 'main', '過去の配信との比較'],
    ['メディアキット', 'main', 'メディアキット'],
    ['コメント記録', 'chapter', 'コメント記録']
  ];

  // ○ = 知らせる、× = 知らせない。並びは上の failures と同じ。
  const expected = {
    nicoLive:     '○ ○ ○ ○ ○ ○ ○ × × ○ ○ ○ ○ ○ ○ ○ ○ ○',
    nicoTimeshift:'○ ○ ○ ○ ○ ○ ○ × × ○ ○ × ○ ○ ○ ○ ○ ○',
    nicoChannelLive:'○ ○ × × × ○ ○ × × ○ ○ ○ ○ ○ ○ ○ ○ ○',
    nicoChannelVideo:'○ ○ × × × ○ ○ × × ○ ○ × ○ ○ ○ ○ ○ ○',
    nicoVideo:    '× × × × × ○ ○ × × ○ ○ × ○ ○ ○ ○ ○ ○',
    otherLive:    '× × × × × ○ ○ ○ ○ × × ○ ○ ○ ○ ○ ○ ○',
    otherVideo:   '× × × × × × × × × × × × ○ ○ ○ ○ ○ ○'
  };
  const expectedKey = (s, isVideo) => {
    if (!s.nico) return isVideo ? 'otherVideo' : 'otherLive';
    const id = isVideo ? s.video : s.live;
    if (id.startsWith('sm')) return 'nicoVideo';
    if (id.startsWith('ch')) return isVideo ? 'nicoChannelVideo' : 'nicoChannelLive';
    return isVideo ? 'nicoTimeshift' : 'nicoLive';
  };
  const readKind = {
    '公式イベント': 'official',
    'イベント順位': 'ranking',
    'ギフト履歴': 'koken',
    'ギフト履歴の例外': 'koken',
    '保存プロフィール（IDなし）': 'profile',
    '保存プロフィール（IDあり）': 'profile',
    '公式プロフィールの取得': 'profileFetch',
    'フォロワー': 'follower'
  };

  for (const isVideo of [false, true]) {
    for (const s of services) {
      it(s.name + ' / ' + (isVideo ? '動画・録画' : 'ライブ'), async () => {
        const lid = isVideo ? s.video : s.live;
        const uid = s.nico ? '12345' : '8000000001';
        const marks = expected[expectedKey(s, isVideo)].split(' ');
        expect(marks).toHaveLength(failures.length);
        const mismatches = [];
        for (let i = 0; i < failures.length; i += 1) {
          const [name, phase, label] = failures[i];
          const notified = marks[i] === '○';
          const snapshot = {
            platform: s.platform,
            broadcasterName: '元の配信者',
            ...(name === '保存プロフィール（IDなし）' ? {} : { broadcasterUserId: uid })
          };
          const common = {
            'ギフト等の保存データ': { giftStorageFail: true },
            '伏せる設定': { maskFail: true },
            '配信のまとめ': { target: { name: '配信のまとめ一覧', phase: 'main' } },
            '過去の配信との比較': { pastFail: true },
            'メディアキット': { mediaFail: true },
            'コメント記録': { chapterFail: true }
          };
          const r = await run({
            lid, isVideo, snapshot,
            ...(common[name] || { target: { name, phase } })
          });
          const m = r.text.match(/一部（(.*?)）を読み込めなかったか/);
          const actual = m ? [m[1]] : [];
          const want = notified ? [label] : [];
          const where = s.name + ' / ' + (isVideo ? '動画' : 'ライブ') + ' / ' + phase + ' / ' + name;
          if (JSON.stringify(actual) !== JSON.stringify(want)) mismatches.push(where + ': 知らせ ' + JSON.stringify(actual) + '、期待 ' + JSON.stringify(want));
          if (r.rebuildVisible !== notified) mismatches.push(where + ': 作り直しボタン ' + r.rebuildVisible);

          const kind = readKind[name];
          if (kind) {
            const calls = r.calls[phase][kind] || 0;
            let shouldRead = notified;
            // ニコニコは保存側を読めなくても、ID があれば公式プロフィールの取得で補える
            if (name === '保存プロフィール（IDあり）') shouldRead = !( !s.nico && isVideo);
            if ((calls > 0) !== shouldRead) mismatches.push(where + ': ' + phase + ' の呼び出し ' + calls + '回、期待 ' + (shouldRead ? 'あり' : 'なし'));
            if (phase === 'chapter') {
              const mainCalls = r.calls.main[kind] || 0;
              if ((mainCalls > 0) !== shouldRead) mismatches.push(where + ': main の呼び出し ' + mainCalls + '回、期待 ' + (shouldRead ? 'あり' : 'なし'));
            }
            if (!s.nico && (r.calls.main.profileFetch || r.calls.chapter.profileFetch)) {
              mismatches.push(where + ': ニコニコ以外で公式プロフィールを取得した');
            }
          }
        }
        expect(mismatches).toEqual([]);
      });
    }
  }
});

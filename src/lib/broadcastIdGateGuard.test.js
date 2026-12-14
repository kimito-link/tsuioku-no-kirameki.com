/**
 * broadcastIdGateGuard.test.js — 「lv だけを通す手書きの判定」が新しく増えたら CI で落とす見張り。
 *
 * ■ なぜ要るか
 *   チャンネル放送の watch URL は `live.nicovideo.jp/watch/ch…`。2026-12 に PR #1297〜#1324 で
 *   約10件の不具合を直したが、原因はすべて同じだった:
 *   その場で書いた `/^lv\d+$/` や `startsWith('lv')` が ch… を弾いていた。
 *   正本は src/lib/broadcastUrl.js の isBroadcastId / extractLiveIdFromUrl /
 *   readBroadcastIdParam / buildWatchUrlFromBroadcastId。
 *
 * ■ 仕組み
 *   src/(テスト・dist を除く)と extension/background.js を行ごとに読み、
 *   下の PATTERNS に当たる数を「ファイル × 型」で数える。ALLOWLIST の数より多ければ落ちる
 *   (許可済みのファイルに 1 個足しても落ちる)。少なくなったら(直した)ALLOWLIST の数も減らす。
 *   行頭が `*` / `//` / `/*` の注釈行は数えない。
 *
 * ■ わざと lv だけにしている所(残す)
 *   koken・nicoad・audition/イベントのランキングやギフト履歴の API、`/live/lv…` `/live/publish/lv…` の
 *   ギフトのパス、タイムシフトの `/watch/lv…`、YouTube の擬似 lv、数字に lv を付ける補助、サーバ側の集計など。
 *   理由は各行に 1 行で書く。
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** 型ごとの検出(ソース文字列に対する正規表現)。`\d` と `[0-9]` の両方を拾う。 */
const PATTERNS = Object.freeze({
  /** `/^lv\d…/` のように先頭を lv に固定した判定 */
  anchoredLv: /\^lv(?:\\d|\[0-9\])/g,
  /** `startsWith('lv')` / `startsWith("lv")` / startsWith(`lv`) */
  startsWithLv: /startsWith\(\s*['"`]lv['"`]\s*\)/g,
  /** `(lv\d{1,15})` のように lv だけを取り出す捕獲(`(lv\d+|ch\d+)` は数えない) */
  lvOnlyCapture: /\(lv(?:\\d|\[0-9\])[^|()]*\)/g,
  /** `\blv\d…` */
  wordBoundaryLv: /\\blv(?:\\d|\[0-9\])/g,
  /** `\/lv\d…`(`/watch/lv…` など、パスの中の lv 固定) */
  slashLv: /\\\/lv(?:\\d|\[0-9\])/g
});

const R_API = '外部 API(koken/nicoad/audition/イベント)が lv しか受けない';
const R_UNCHECKED = 'ch 対応は未確認(読む保存キー・外部 API・他経路を確かめてから別 PR)';
const R_SAME_BUG = 'ch も通すべき(同じ不具合)。動きが変わるので実機確認つきの別 PR で isBroadcastId に寄せる';

/**
 * 許可一覧。file はリポジトリ直下からの相対パス、count はそのファイルでその型が現れてよい数。
 * @type {ReadonlyArray<{ file: string, pattern: keyof typeof PATTERNS, count: number, reason: string }>}
 */
const ALLOWLIST = Object.freeze([
  // ── 外部 API の書式(lv 必須) ──
  { file: 'src/lib/kokenContributionRankingApi.js', pattern: 'anchoredLv', count: 1, reason: R_API },
  { file: 'src/lib/kokenGiftHistoryApi.js', pattern: 'anchoredLv', count: 1, reason: R_API },
  { file: 'src/lib/kokenGiftHistoryFetchClient.js', pattern: 'anchoredLv', count: 1, reason: R_API },
  { file: 'src/lib/nicoadContributionRankingApi.js', pattern: 'anchoredLv', count: 1, reason: R_API },
  { file: 'src/lib/auditionEventRankingApi.js', pattern: 'anchoredLv', count: 1, reason: R_API },
  { file: 'src/lib/eventScoreRankingRelay.js', pattern: 'anchoredLv', count: 2, reason: 'イベントのスコアランキング(API とその保存キー)が lv 単位' },
  { file: 'src/lib/liveRankingView.js', pattern: 'anchoredLv', count: 1, reason: 'ニコ生ランキング API の番組 ID(lv)' },
  { file: 'src/lib/nicoliveRankingPick.js', pattern: 'anchoredLv', count: 1, reason: 'ニコ生ランキング API の番組 ID(lv)' },
  { file: 'src/lib/rankingPatrolMessages.js', pattern: 'anchoredLv', count: 1, reason: 'ランキング巡回(公式ランキングの lv)' },
  // ── ギフトのパス ──
  { file: 'src/lib/giftItemsMirror.js', pattern: 'lvOnlyCapture', count: 1, reason: 'ギフトの /live/lv… パスから番組 ID を取る' },
  { file: 'src/lib/nicoEngineBoot.js', pattern: 'slashLv', count: 1, reason: 'nicoad の /live/publish/lv… パス' },
  // ── タイムシフト・YouTube 擬似 lv・数字に lv を付ける補助 ──
  { file: 'src/lib/niconico/nicoTimeshift.js', pattern: 'lvOnlyCapture', count: 1, reason: 'タイムシフトの /watch/lv… 専用' },
  { file: 'src/lib/niconico/nicoTimeshift.js', pattern: 'anchoredLv', count: 1, reason: 'タイムシフトの /watch/lv… 専用' },
  { file: 'src/lib/platform/platformMetrics.js', pattern: 'anchoredLv', count: 1, reason: 'YouTube の擬似 lv(lv9…)とニコ生の見分け' },
  { file: 'src/lib/youtube/ytPanelStreamDiag.js', pattern: 'lvOnlyCapture', count: 1, reason: 'YouTube パネルの診断(擬似 lv の見分け)' },
  { file: 'src/lib/youtube/ytShimCommentWrites.js', pattern: 'lvOnlyCapture', count: 1, reason: 'YouTube の擬似 lv の保存キー(キーは変えない)' },
  { file: 'src/shared/niconico/liveId.js', pattern: 'startsWithLv', count: 1, reason: '数字だけの ID に lv を付ける補助' },
  { file: 'src/lib/userLaneDiagSnapshot.js', pattern: 'startsWithLv', count: 1, reason: '数字だけの ID に lv を付ける補助' },
  { file: 'src/lib/backfillRemoveRecommendedLivePollution.js', pattern: 'anchoredLv', count: 1, reason: 'おすすめ番組の lv が利用者 ID に混ざった汚染の掃除' },
  // ── サーバ側・保存キー ──
  { file: 'src/server/streamerTotals.js', pattern: 'anchoredLv', count: 1, reason: 'サーバ側の集計(受け取る書式を変えない)' },
  { file: 'src/server/supporterTotals.js', pattern: 'anchoredLv', count: 3, reason: 'サーバ側の集計(受け取る書式を変えない)' },
  { file: 'src/lib/liveEvents.js', pattern: 'anchoredLv', count: 1, reason: 'サーバの配信イベント中継(受け取る書式を変えない)' },
  { file: 'src/lib/phonePost.js', pattern: 'anchoredLv', count: 1, reason: 'スマホ投稿のサーバ API(受け取る書式を変えない)' },
  { file: 'src/lib/phoneStartLink.js', pattern: 'anchoredLv', count: 1, reason: '貼られた放送 URL の受け口(サーバ・スマホと共通の書式)' },
  { file: 'src/lib/laneMirrorKey.js', pattern: 'lvOnlyCapture', count: 1, reason: 'レーン鏡の保存キーの書式(キーは変えない)' },
  // ── 拡張の画面・背景(まとめて) ──
  {
    file: 'src/extension/content-entry.js',
    pattern: 'anchoredLv',
    count: 14,
    reason: 'koken/nicoad/audition/イベント参加の API・配信者プロフィール(nvapi 数値 uid)・フォロー取得・較正ログ・演出 DOM・終了印(storageTriggerPolicy も要対応)'
  },
  { file: 'src/extension/content-entry.js', pattern: 'slashLv', count: 1, reason: 'おすすめリンクの並べ替えで lv の watch を優先する点数' },
  { file: 'src/extension/content-entry.js', pattern: 'lvOnlyCapture', count: 1, reason: 'nicoad の /live/publish/lv… パス' },
  {
    file: 'src/extension/popup-entry.js',
    pattern: 'anchoredLv',
    count: 13,
    reason: '北極星レーン(イベント/広告ランキング・時間切れ監視・スコアキー)・koken 同期・配信者プロフィール・フォロー再取得・cdb 要約(コメント IDB 停止中)ほか。速報の 3 秒要求(lidPoll)は同じ不具合で別 PR'
  },
  { file: 'src/extension/popup-entry.js', pattern: 'slashLv', count: 1, reason: 'おすすめリンクの並べ替えで lv の watch を優先する点数' },
  { file: 'src/extension/popup/eventLiveBoardPopup.js', pattern: 'anchoredLv', count: 1, reason: 'イベントのスコアランキングの保存キーが lv 単位' },
  { file: 'src/extension/popup/report/htmlReportDocument.js', pattern: 'anchoredLv', count: 4, reason: R_UNCHECKED },
  { file: 'src/extension/marketing-export-entry.js', pattern: 'anchoredLv', count: 4, reason: 'YouTube 擬似 lv の見分け・イベントスコアの保存キー・書き出しの番組 ID(ch は未確認)' },
  { file: 'src/extension/offscreen-entry.js', pattern: 'anchoredLv', count: 1, reason: 'コメント IDB の経路(停止中)' },
  { file: 'src/extension/comeview-entry.js', pattern: 'anchoredLv', count: 1, reason: 'コメビュー経路一式(背景・comeviewLivePush と同時に直す必要がある)' },
  { file: 'src/lib/comeviewLivePush.js', pattern: 'anchoredLv', count: 2, reason: 'コメビュー経路一式(背景・comeview-entry と同時に直す必要がある)' },
  { file: 'src/extension/venueBar.js', pattern: 'lvOnlyCapture', count: 1, reason: R_UNCHECKED },
  { file: 'src/lib/commenterFollowCache.js', pattern: 'anchoredLv', count: 2, reason: R_UNCHECKED },
  { file: 'src/lib/anonNumberLedger.js', pattern: 'anchoredLv', count: 1, reason: '匿名番号の台帳の保存キー(ch 対応は保存量の確認が要る)' },
  { file: 'src/lib/liveEventSender.js', pattern: 'anchoredLv', count: 1, reason: 'サーバの配信イベント中継へ送る書式(liveEvents.js と揃える)' },
  { file: 'src/lib/marketingOperatorReport.js', pattern: 'anchoredLv', count: 1, reason: '運営向け集計の種類分け(ch は未確認)' },
  { file: 'src/lib/watchLink.js', pattern: 'anchoredLv', count: 1, reason: R_UNCHECKED },
  { file: 'src/lib/panelMetricsExport.js', pattern: 'anchoredLv', count: 1, reason: R_SAME_BUG },
  { file: 'src/lib/commentMirrorPublishGate.js', pattern: 'anchoredLv', count: 1, reason: R_SAME_BUG },
  {
    file: 'extension/background.js',
    pattern: 'anchoredLv',
    count: 9,
    reason: '手書きで部品を読めない背景。koken/nicoad/audition の API・コメント IDB(停止中)・巡回・遡り取得・コメビュー'
  },
  { file: 'extension/background.js', pattern: 'slashLv', count: 1, reason: 'nicoad の /live/publish/lv… パス' },
  { file: 'extension/background.js', pattern: 'lvOnlyCapture', count: 4, reason: '巡回タブの掃除・診断・遡り取得の前面タブ・次の放送(ch は未確認)' }
]);

/** @param {string} dir @param {string[]} out */
function walk(dir, out) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === 'dist') continue;
      walk(p, out);
    } else if (/\.(?:m?js|ts)$/.test(e.name) && !/\.(?:test|spec)\./.test(e.name) && !e.name.endsWith('.d.ts')) {
      out.push(p);
    }
  }
  return out;
}

/**
 * ソース 1 本の型ごとの数と、当たった行。
 * @param {string} text
 */
function scanBroadcastIdGates(text) {
  /** @type {Record<string, number>} */
  const counts = {};
  /** @type {Array<{ line: number, pattern: string, text: string }>} */
  const hits = [];
  String(text).split(/\r?\n/).forEach((ln, i) => {
    const t = ln.trim();
    if (t.startsWith('*') || t.startsWith('//') || t.startsWith('/*')) return;
    for (const [name, re] of Object.entries(PATTERNS)) {
      const n = (ln.match(re) || []).length;
      if (!n) continue;
      counts[name] = (counts[name] || 0) + n;
      hits.push({ line: i + 1, pattern: name, text: t.slice(0, 120) });
    }
  });
  return { counts, hits };
}

/** @type {ReturnType<typeof scanRepoUncached> | null} */
let _scanCache = null;
function scanRepo() {
  if (!_scanCache) _scanCache = scanRepoUncached();
  return _scanCache;
}

function scanRepoUncached() {
  const files = [...walk(path.join(repoRoot, 'src'), []), path.join(repoRoot, 'extension/background.js')];
  /** @type {Map<string, { count: number, hits: Array<{ line: number, pattern: string, text: string }> }>} */
  const found = new Map();
  for (const f of files) {
    const rel = path.relative(repoRoot, f).split(path.sep).join('/');
    const { counts, hits } = scanBroadcastIdGates(readFileSync(f, 'utf8'));
    for (const [pattern, count] of Object.entries(counts)) {
      found.set(`${rel}\t${pattern}`, { count, hits: hits.filter((h) => h.pattern === pattern) });
    }
  }
  return found;
}

describe('scanBroadcastIdGates — 検出そのもの', () => {
  it('lv だけを通す手書きの判定を拾う', () => {
    const src = [
      "if (!/^lv\\d{1,15}$/.test(lid)) return;",
      "if (id.startsWith('lv')) ok();",
      'if (id.startsWith("lv")) ok();',
      "const m = url.match(/\\/watch\\/(lv\\d{1,15})/);",
      // `\\b` をそのまま書くと UNC パス検査に当たるので連結で作る
      'const re = /' + '\\' + 'blv\\d+/;',
      "const re2 = /^lv[0-9]+$/;"
    ].join('\n');
    const { counts } = scanBroadcastIdGates(src);
    expect(counts).toEqual({ anchoredLv: 2, startsWithLv: 2, lvOnlyCapture: 1, wordBoundaryLv: 1 });
  });

  it('lv と ch の両方を通す書き方・共通部品・注釈行は数えない', () => {
    const src = [
      "if (!isBroadcastId(lid)) return;",
      "const re = /^(lv|ch)\\d{1,15}$/;",
      "const m = /\\/watch\\/((?:lv|ch)\\d{1,15})/.exec(u);",
      "const m2 = p.match(/^\\/(?:watch|embed)\\/(lv\\d+|ch\\d+)/i);",
      " * 例: /^lv\\d+$/ はチャンネル放送を落とす",
      "// startsWith('lv') は使わない"
    ].join('\n');
    expect(scanBroadcastIdGates(src).counts).toEqual({});
  });
});

describe('放送 ID の判定は共通部品を使う(lv だけの手書き判定を増やさない)', () => {
  it('許可一覧の外に lv だけの判定が増えていない', () => {
    const found = scanRepo();
    const allowed = new Map(ALLOWLIST.map((a) => [`${a.file}\t${a.pattern}`, a]));
    /** @type {string[]} */
    const problems = [];
    for (const [key, { count, hits }] of found) {
      const a = allowed.get(key);
      const max = a ? a.count : 0;
      if (count <= max) continue;
      const [file, pattern] = key.split('\t');
      problems.push(
        `${file}: 型 ${pattern} が ${count} 個(許可 ${max} 個)\n` +
          hits.map((h) => `    ${file}:${h.line}  ${h.text}`).join('\n')
      );
    }
    expect(
      problems,
      [
        'lv だけを通す手書きの放送 ID 判定が増えました。チャンネル放送(watch/ch…)を弾く不具合の元です。',
        '→ src/lib/broadcastUrl.js の isBroadcastId(取り出しは extractLiveIdFromUrl / readBroadcastIdParam、',
        '  URL 作りは buildWatchUrlFromBroadcastId)を使ってください。',
        '→ API やパスが本当に lv しか受けないなら、broadcastIdGateGuard.test.js の ALLOWLIST に',
        '  ファイル・型・数と 1 行の理由を足してください。',
        '',
        ...problems
      ].join('\n')
    ).toEqual([]);
  });

  it('許可一覧に古い行が残っていない(直したら数を減らす)', () => {
    const found = scanRepo();
    const stale = ALLOWLIST.filter((a) => (found.get(`${a.file}\t${a.pattern}`)?.count || 0) < a.count).map(
      (a) => `${a.file} ${a.pattern}: 許可 ${a.count} 個 / 実際 ${found.get(`${a.file}\t${a.pattern}`)?.count || 0} 個`
    );
    expect(stale, `直った分だけ ALLOWLIST の count を減らすか行を消してください:\n${stale.join('\n')}`).toEqual([]);
  });

  it('許可一覧の各行に理由があり、重複が無い', () => {
    const keys = ALLOWLIST.map((a) => `${a.file}\t${a.pattern}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const a of ALLOWLIST) {
      expect(Object.keys(PATTERNS)).toContain(a.pattern);
      expect(a.reason.trim().length).toBeGreaterThan(0);
      expect(a.count).toBeGreaterThan(0);
    }
  });
});

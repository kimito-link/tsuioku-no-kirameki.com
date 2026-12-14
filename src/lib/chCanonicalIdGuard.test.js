/**
 * chCanonicalIdGuard.test.js — タブの URL から放送 ID を「そのまま」取り出している場所の棚卸し(2026-12-14・PR A)。
 *
 * ■ なぜ要るか
 *   `watch/ch…` は毎回そのチャンネルの【今の】番組を出すので、同じ ch… が毎週別の番組(lv…)を指す。
 *   次の段階(PR B)で content の保存 ID を「番組が分かったら lv…」に切り替えるとき、URL から ch… を取って
 *   保存キーを組み立てている読み手が 1 か所でも残ると、その画面だけ空になる・別の回と混ざる。
 *   読み手は broadcastUrl.js の canonicalBroadcastId(ch… → 今の lv…)を通す。
 *
 * ■ 仕組み
 *   src/(テスト・dist を除く・broadcastUrl.js 自身を除く)と extension/background.js を行ごとに読み、
 *   `extractLiveIdFromUrl(` の呼び出しと、watch パスから `(?:lv|ch)` / `(lv\d…|ch\d…)` を自前で取る正規表現を
 *   「ファイル × 型」で数える。INVENTORY と【ちょうど同じ数】でなければ落ちる。
 *   - 増えた: 新しい場所。保存キーに使うなら canonicalBroadcastId を通す。タブの照合だけなら理由を書いて INVENTORY に足す。
 *   - 減った: 直した。INVENTORY の数も減らす(PR B はこの表を「タブの照合だけ」の行まで減らすのが目標)。
 *   行頭が `*` / `//` / `/*` の注釈行は数えない。
 *
 * ■ role
 *   storage  … 取り出した ID を保存キー・表示する配信の決定に使う(PR B で canonicalBroadcastId を通す)
 *   tabMatch … URL 同士・タブ同士の照合だけ(URL の ID のまま比べるのが正しい。canonical にするとずれる)
 *   mixed    … 同じファイルに両方ある(note に関数名)
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const PATTERNS = Object.freeze({
  /** `extractLiveIdFromUrl(` の呼び出し */
  extractCall: /\bextractLiveIdFromUrl\(/g,
  /** watch パスから lv/ch を自前で取る正規表現(`(?:lv|ch)` / `(lv\d…|ch\d…)`)。`watch` を含む行だけ数える。 */
  ownWatchRegex: /(?:\(\?:lv\|ch\)|\(lv\\d[^|()]*\|ch\\d)/g
});

/**
 * @type {ReadonlyArray<{ file: string, pattern: keyof typeof PATTERNS, count: number, role: 'storage' | 'tabMatch' | 'mixed', note: string }>}
 */
const INVENTORY = Object.freeze([
  // ── content(保存 ID の正本) ──
  {
    file: 'src/extension/content-entry.js',
    pattern: 'extractCall',
    count: 8,
    role: 'mixed',
    note:
      'storage: syncLiveIdFromLocation(正本・PR B で lv に切り替える所)・inline パネルの &lv=(ownLv)・calibration log・' +
      'buildWatchSnapshot の liveId・自動バックアップの watchUrl / tabMatch: SPA 遷移の同一判定・buildGiftDiagnosticsBundle の aligned'
  },
  {
    file: 'src/extension/page-intercept-entry.js',
    pattern: 'ownWatchRegex',
    count: 2,
    role: 'tabMatch',
    note: 'extractLiveIdFromHref: ページ 1 回分の NDGR 重複除け(ページを開き直すと消える=週をまたがない)'
  },
  // ── popup / インラインパネル ──
  {
    file: 'src/extension/popup-entry.js',
    pattern: 'extractCall',
    count: 7,
    role: 'mixed',
    note:
      'storage: currentPassiveSurfaceLiveId・refresh(resolvedLv / lv=表示と読むキー)・collectDataBackedWatchLvs・' +
      'initPopup(書き込み失敗の lid・スクショのファイル名・WEB版の送り先 INLINE_OWN_WATCH_URL)'
  },
  // ── 状態の画面 ──
  {
    file: 'src/extension/status-entry.js',
    pattern: 'ownWatchRegex',
    count: 2,
    role: 'mixed',
    note: 'storage: enumerateActiveLives(lvList) / tabMatch: queryWatchTabMap(放送 ID → タブ。PR B は lv 側を canonical にして突き合わせる)'
  },
  // ── サイドパネル ──
  { file: 'src/lib/sidePanelLvFromTabs.js', pattern: 'ownWatchRegex', count: 1, role: 'storage', note: 'pickLvFromTabs / lvFromWatchUrl / pickPanelLv(パネルが映す配信)' },
  { file: 'src/lib/sidePanelPrearm.js', pattern: 'ownWatchRegex', count: 1, role: 'storage', note: 'decidePrearm(開く前に用意する配信)' },
  { file: 'extension/background.js', pattern: 'ownWatchRegex', count: 1, role: 'storage', note: 'handleBrowserActionClick の lvFromTab(サイドパネルの path)' },
  // ── ギフト・コメント投稿・スナップショット ──
  { file: 'src/lib/giftRelayStorageLiveId.js', pattern: 'extractCall', count: 1, role: 'storage', note: 'resolveGiftRelayStorageLiveId(frameUrl は gift.nicovideo.jp/live/lv… なので lv。content の liveId が先)' },
  {
    file: 'src/lib/watchSnapshotAlignment.js',
    pattern: 'extractCall',
    count: 7,
    role: 'tabMatch',
    note: 'responseAlignedWithWatchUrl / snapshotLooksAlignedWithWatchUrl: 応答の liveId(PR B 後は lv)と watch URL(ch)を比べる=両辺を canonical にしないと全部「別の配信」で捨てる'
  },
  { file: 'src/lib/commentPostWatchTarget.js', pattern: 'extractCall', count: 1, role: 'tabMatch', note: 'resolveCommentPostWatchTarget: currentLiveId(lv)と候補タブ URL(ch)のタイブレーク' },
  { file: 'src/lib/watchTabPrioritize.js', pattern: 'extractCall', count: 2, role: 'tabMatch', note: 'prioritizeWatchTabCandidates: watch URL 同士の照合(URL のまま)' },
  { file: 'src/lib/watchFrameRank.js', pattern: 'extractCall', count: 2, role: 'tabMatch', note: 'prioritizeWatchFramesForWatchUrl: watch URL とフレーム URL の照合(URL のまま)' },
  { file: 'src/lib/popupWatchUrlResolveMultiTab.js', pattern: 'extractCall', count: 1, role: 'storage', note: 'pickWatchUrlFromMultipleSources: liveIdsWithData(保存済みの ID)との突き合わせ' },
  // ── その他の画面 ──
  { file: 'src/lib/laneTickProbe.js', pattern: 'extractCall', count: 1, role: 'storage', note: 'resolveLaneTickLiveId(INLINE_OWN_WATCH_URL → 描く配信)' },
  { file: 'src/lib/comeviewLivePush.js', pattern: 'extractCall', count: 1, role: 'mixed', note: 'storage: comeviewLiveIdFromUrl(nls_last_watch_url → コメビュの読むキー) / tabMatch: pickWatchTabIdForLive' },
  { file: 'src/lib/viewerBehaviorMatch.js', pattern: 'extractCall', count: 1, role: 'storage', note: 'pageKeysForWatchUrl(ボードの保存キー照合)' },
  { file: 'src/lib/watchContext.js', pattern: 'extractCall', count: 1, role: 'storage', note: 'resolveWatchPageContext(content の liveId の元)' },
  { file: 'src/extension/phonePostRelay.js', pattern: 'extractCall', count: 1, role: 'tabMatch', note: 'findLiveTabs(lv): スマホの送り先 ID(PR B 後は lv)とタブ URL(ch)を比べる' }
]);

/** @param {string} dir @param {string[]} out */
function walk(dir, out) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'dist' || e.name === 'node_modules') continue;
      walk(p, out);
    } else if (/\.m?js$/.test(e.name) && !/\.test\.m?js$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

function countAll() {
  const files = walk(path.join(repoRoot, 'src'), []);
  const bg = path.join(repoRoot, 'extension/background.js');
  if (existsSync(bg)) files.push(bg);
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const f of files) {
    const rel = path.relative(repoRoot, f).split(path.sep).join('/');
    if (rel === 'src/lib/broadcastUrl.js') continue;
    const lines = readFileSync(f, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const t = line.trim();
      if (t.startsWith('*') || t.startsWith('//') || t.startsWith('/*')) continue;
      for (const [name, re] of Object.entries(PATTERNS)) {
        if (name === 'ownWatchRegex' && !line.includes('watch')) continue;
        const n = (line.match(re) || []).length;
        if (n) counts.set(`${rel}::${name}`, (counts.get(`${rel}::${name}`) || 0) + n);
      }
    }
  }
  return counts;
}

describe('タブの URL から放送 ID をそのまま取る場所の棚卸し(ch… → lv… の切り替え前)', () => {
  const counts = countAll();

  it('棚卸しに無い新しい場所が無い(保存キーに使うなら canonicalBroadcastId を通す)', () => {
    const allowed = new Set(INVENTORY.map((r) => `${r.file}::${r.pattern}`));
    const extra = [...counts.keys()].filter((k) => !allowed.has(k));
    expect(extra, `新しい場所: ${extra.join(', ')}`).toEqual([]);
  });

  it('各ファイルの数が棚卸しとちょうど同じ(増えたら理由を・減ったら表の数も減らす)', () => {
    const diffs = [];
    for (const r of INVENTORY) {
      const got = counts.get(`${r.file}::${r.pattern}`) || 0;
      if (got !== r.count) diffs.push(`${r.file} ${r.pattern}: 表=${r.count} 実際=${got}`);
    }
    expect(diffs).toEqual([]);
  });

  it('表の各行に役割と説明がある', () => {
    for (const r of INVENTORY) {
      expect(['storage', 'tabMatch', 'mixed']).toContain(r.role);
      expect(r.note.length, r.file).toBeGreaterThan(10);
    }
  });
});

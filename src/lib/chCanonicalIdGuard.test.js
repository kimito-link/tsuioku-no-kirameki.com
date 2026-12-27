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
 *   storage  … 取り出した ID をそのまま保存キー・表示する配信の決定に使う(=まだ直していない。PR B1 で 0 行にした)
 *   resolved … 取り出した生の ID を、読む ID(src/lib/chProgramReadId.js: 今の番組の lv… に新しいデータがあれば lv…、
 *              無ければ ch…)に通してから保存キーに使う(PR B1)
 *   writer   … content の保存 ID を URL の ID のまま決める側(PR B2 で「番組が分かったら lv…」に切り替えて 0 行にした)
 *   tabMatch … URL 同士・タブ同士の照合だけ。ID はそのまま取り、比べるときだけ両辺を引き直す
 *              (sameBroadcastAcrossChAlias)か、URL 同士のまま比べる。片側だけ引き直すとずれる
 *   label    … ファイル名などの表示だけ
 *   unused   … 製品のコードから呼ばれていない
 *   mixed    … 同じファイルに複数ある(note に role: 関数名)
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readDirEntriesIfPresent, readSourceIfPresent } from '../../tests/helpers/scanSourceFs.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const PATTERNS = Object.freeze({
  /** `extractLiveIdFromUrl(` の呼び出し */
  extractCall: /\bextractLiveIdFromUrl\(/g,
  /** watch パスから lv/ch を自前で取る正規表現(`(?:lv|ch)` / `(lv\d…|ch\d…)`)。`watch` を含む行だけ数える。 */
  ownWatchRegex: /(?:\(\?:lv\|ch\)|\(lv\\d[^|()]*\|ch\\d)/g
});

/**
 * @type {ReadonlyArray<{ file: string, pattern: keyof typeof PATTERNS, count: number, role: 'storage' | 'resolved' | 'writer' | 'tabMatch' | 'label' | 'unused' | 'mixed', note: string }>}
 */
const INVENTORY = Object.freeze([
  // ── content(保存 ID の正本=書く側。PR B2 で「番組が分かれば lv…」に切り替えた: src/lib/chStorageLiveId.js) ──
  {
    file: 'src/extension/content-entry.js',
    pattern: 'extractCall',
    count: 8,
    role: 'mixed',
    note:
      'resolved: buildGiftDiagnosticsBundle の aligned(URL の ID を storageIdForUrlId で保存 ID に通して比べる) / ' +
      'tabMatch: SPA 遷移の同一判定(URL 同士)・inline パネルの &lv=(URL の ID のまま。読むキーはパネルが決める)・' +
      'collectWatchPageSnapshot の liveId(応答の ID を URL と生で照合できるよう URL の ID のまま)・自動バックアップの覚えた URL と liveId の照合・' +
      'syncLiveIdFromLocation の iframe 分岐(watch URL でない枠。watch/ch… は上の分岐で resolveContentStorageLiveId を通る) / ' +
      'label: calibration log(lv… の URL だけの開発用の記録)'
  },
  {
    file: 'src/extension/page-intercept-entry.js',
    pattern: 'ownWatchRegex',
    count: 2,
    role: 'tabMatch',
    note: 'extractLiveIdFromHref: ページ 1 回分の NDGR 重複除け(ページを開き直すと消える=週をまたがない)'
  },
  // ── popup / インラインパネル(PR B1 で読む ID に通した) ──
  {
    file: 'src/extension/popup-entry.js',
    pattern: 'extractCall',
    count: 6,
    role: 'mixed',
    note:
      'resolved: refresh(resolvedLv=lv=resolvePopupReadLiveId)・collectDataBackedWatchLvs(chProgramReadIdCandidates で lv… のキーも見る)・' +
      '書き込み失敗の lid(popupChReadIdFor)・currentPassiveSurfaceLiveId(鏡は passiveLaneMirrorReadIds で探し、照合は popupChAliasCtx で両辺) / ' +
      'label: スクショのファイル名(content の liveId が先) / tabMatch: WEB版の送り先(URL の ID をスマホの送り先に。PC 側 findLiveTabs が両辺を引き直す)'
  },
  // ── 状態の画面 ──
  {
    file: 'src/extension/status-entry.js',
    pattern: 'ownWatchRegex',
    count: 2,
    role: 'mixed',
    note: 'resolved: enumerateActiveLives(lvList は resolveStatusReadLvList を通す) / tabMatch: queryWatchTabMap(URL の ID のまま+引き直した lv… の鍵も足す)'
  },
  // ── サイドパネル(配信を URL の ID のまま選んで popup の ?lv= に渡すだけ。読むキーは popup の refresh が決める) ──
  { file: 'src/lib/sidePanelLvFromTabs.js', pattern: 'ownWatchRegex', count: 1, role: 'tabMatch', note: 'pickLvFromTabs / lvFromWatchUrl / pickPanelLv: URL の ID のまま選び、currentLv(前に選んだ URL の ID)と比べる。保存キーには使わない' },
  { file: 'src/lib/sidePanelPrearm.js', pattern: 'ownWatchRegex', count: 1, role: 'unused', note: 'decidePrearm: テストだけが読む仕様(製品からは呼ばれない)。パネルの path(?lv=URL の ID)を決めるだけで保存キーには使わない' },
  {
    file: 'extension/background.js',
    pattern: 'ownWatchRegex',
    count: 2,
    role: 'tabMatch',
    note:
      'handleBrowserActionClick の lvFromTab: 計器(hasLv)に使うだけ。保存キーには使わない / ' +
      'foregroundWatchLiveIds(PR B2 で足した 1 個): 前面タブの URL の ID のまま+ch… は対応表の今の lv… も足す(遡り取得の hb の lid と両辺で照合)'
  },
  // ── ギフト・コメント投稿・スナップショット ──
  { file: 'src/lib/giftRelayStorageLiveId.js', pattern: 'extractCall', count: 1, role: 'resolved', note: 'resolveGiftRelayStorageLiveId: content の liveId(PR B2 で ch のタブも番組の lv…)が先。liveId が無い(番組を待っている)間だけ frameUrl(gift.nicovideo.jp/live/lv…=本当の lv)' },
  {
    file: 'src/lib/watchSnapshotAlignment.js',
    pattern: 'extractCall',
    count: 7,
    role: 'tabMatch',
    note: 'responseAlignedWithWatchUrl / snapshotLooksAlignedWithWatchUrl: ID はそのまま取り、比べるときだけ aliasCtx で両辺を引き直す(sameBroadcastAcrossChAlias)'
  },
  { file: 'src/lib/commentPostWatchTarget.js', pattern: 'extractCall', count: 1, role: 'tabMatch', note: 'resolveCommentPostWatchTarget: 候補タブ URL の ID と currentLiveId を、そのまま一致→aliasCtx で両辺を引き直して一致、の順でタイブレーク' },
  { file: 'src/lib/watchTabPrioritize.js', pattern: 'extractCall', count: 2, role: 'tabMatch', note: 'prioritizeWatchTabCandidates: watch URL 同士の照合(URL のまま)' },
  { file: 'src/lib/watchFrameRank.js', pattern: 'extractCall', count: 2, role: 'tabMatch', note: 'prioritizeWatchFramesForWatchUrl: watch URL とフレーム URL の照合(URL のまま)' },
  { file: 'src/lib/popupWatchUrlResolveMultiTab.js', pattern: 'extractCall', count: 1, role: 'tabMatch', note: 'pickWatchUrlFromMultipleSources: liveIdsWithData は「データのある URL の生の ID」の集合(lv… のキーも見て決めるのは popup の collectDataBackedWatchLvs)' },
  // ── その他の画面 ──
  { file: 'src/lib/laneTickProbe.js', pattern: 'extractCall', count: 1, role: 'resolved', note: 'resolveLaneTickLiveId: URL の生の ID を readIdFor(popup の popupChReadIdFor)に通してから描く' },
  { file: 'src/lib/comeviewLivePush.js', pattern: 'extractCall', count: 1, role: 'mixed', note: 'resolved: comeviewLiveIdFromUrl(生の ID。コメビュの resolveComeviewReadId が読む ID に通す) / tabMatch: pickWatchTabIdForLive(aliasCtx で両辺)' },
  { file: 'src/lib/viewerBehaviorMatch.js', pattern: 'extractCall', count: 1, role: 'unused', note: 'pageKeysForWatchUrl: 製品のコードからは呼ばれていない(テストだけ)。使い始めるなら読む ID に通す' },
  { file: 'src/lib/watchContext.js', pattern: 'extractCall', count: 1, role: 'resolved', note: 'resolveWatchPageContext: URL の ID。content は withStorageLiveId で保存 ID(chStorageLiveId.js の decideChStorageLiveId)に差し替えてから使う(PR B2)' },
  { file: 'src/lib/platform/topLiveLink.js', pattern: 'extractCall', count: 1, role: 'tabMatch', note: 'topLiveId: ニコ生のトップで押した番組と、開いたページの URL 同士の照合だけ(URL の ID のまま。保存キーには使わない)' }
]);

/** @param {string} dir @param {string[]} out */
function walk(dir, out) {
  // 走査中に消えたもの(他のテストの一時ファイルなど)は対象外として飛ばす
  for (const e of readDirEntriesIfPresent(dir)) {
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
    const text = readSourceIfPresent(f);
    if (text === null) continue;
    const lines = text.split(/\r?\n/);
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
      expect(['storage', 'resolved', 'writer', 'tabMatch', 'label', 'unused', 'mixed']).toContain(r.role);
      expect(r.note.length, r.file).toBeGreaterThan(10);
    }
  });

  it('PR B1: 読む ID に通していない読み手(role=storage)は 0 行(mixed の note にも storage: が無い)', () => {
    const left = INVENTORY.filter((r) => r.role === 'storage' || /(^|[ /])storage:/.test(r.note)).map((r) => r.file);
    expect(left).toEqual([]);
  });

  it('PR B2: content の保存 ID を URL の ID のまま決める所(role=writer)は 0 行(mixed の note にも writer: が無い)', () => {
    const left = INVENTORY.filter((r) => r.role === 'writer' || /(^|[ /])writer[:(]/.test(r.note)).map((r) => r.file);
    expect(left).toEqual([]);
  });
});

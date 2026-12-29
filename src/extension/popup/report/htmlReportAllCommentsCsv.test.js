/** @vitest-environment happy-dom */
// 「レポート」ボタンの HTML の「コメント記録」の章: コメントが 2,500 件を超える配信でも、
//   保存コメント一覧の「CSV をダウンロード」で全件を取り出せる(2026-12-29)。
//   以前は CSV のボタンごと消え、「拡張パネルから JSON/マーケ分析の CSV」へ案内していたが、その書き出しはもう無い。
//   本物の buildHtmlReportDocument(マーケの1章として作るのと同じ embedForMarketing)→ sectionHtmlReportChapter → happy-dom で、
//   章の中の script を動かしてボタンを押し、落ちてくる CSV を読む。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildHtmlReportDocument } from './htmlReportDocument.js';
import { sectionHtmlReportChapter } from '../../../lib/htmlReportEmbed.js';
import { buildReportCommentsCsv } from '../../../lib/reportCommentsCsv.js';
import { excludeBroadcasterFromCommentEntries } from '../../../lib/excludeBroadcasterFromCommentEntries.js';
import { HTML_REPORT_HEAVY_COMMENT_THRESHOLD } from '../../../lib/reportCommentsTableSection.js';
import { REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS as CHUNK_ROWS, normalizeLikeHtmlText } from '../../../lib/reportAllCommentsCsv.js';
import { escapeHtml } from '../../../shared/html/escape.js';

const T0 = Date.parse('2026-12-28T12:00:00.000Z');
const SNAPSHOT = {
  url: 'https://live.nicovideo.jp/watch/lv1',
  title: '全件 CSV の確かめ',
  broadcastTitle: '全件 CSV の確かめ',
  broadcasterName: '配信者',
  broadcasterUserId: '999',
  tags: [],
  metas: [],
  noopenerLinks: [],
  links: [],
  scripts: []
};

/** 保存された行の形(ID なし・184・自分のコメント・応援・配信者・引用符や改行入りの本文が混ざる)。 @param {number} n */
function storedRows(n) {
  return Array.from({ length: n }, (_, i) => {
    /** @type {Record<string, unknown>} */
    const row = {
      liveId: 'lv1',
      commentNo: String(i + 1),
      userId: i % 11 === 0 ? null : i % 7 === 0 ? `a:hash${i % 50}` : String(10_000 + (i % 400)),
      nickname: `なまえ${i % 400}`,
      text: i % 13 === 0 ? `"引用", と改行\nを含む ${i}` : i % 17 === 0 ? `=SUM(A1) ${i}` : `コメント${i}`,
      vpos: i * 100,
      capturedAt: T0 + i * 500
    };
    if (i % 101 === 0) Object.assign(row, { ytKind: 'paid', ytAmount: 500, ytCurrency: 'JPY', ytPlatform: 'youtube' });
    if (i % 997 === 0) row.selfPosted = true;
    if (i === 5) row.userId = '999'; // 配信者本人の行(レポートは外して数える)
    return row;
  });
}

function installChromeStub() {
  vi.stubGlobal('chrome', {
    runtime: {
      getURL: (/** @type {string} */ p) => `chrome-extension://fake/${p}`,
      sendMessage: (/** @type {unknown} */ _m, /** @type {unknown} */ cb) => { if (typeof cb === 'function') cb(null); },
      lastError: undefined
    },
    storage: { local: { get: async () => ({}), set: async () => {} } }
  });
  vi.stubGlobal('fetch', async () => ({ ok: false }));
}

/** @param {Record<string, unknown>[]} rows */
async function buildChapter(rows) {
  const yields = vi.fn(async () => {});
  const html = await buildHtmlReportDocument(rows, SNAPSHOT, '', 'lv1', 'https://live.nicovideo.jp/watch/lv1', null, {
    readOfficialEventDomBundleFromStorage: async () => null,
    resolveBroadcasterProfileModel: async () => null,
    withTimeout: (/** @type {Promise<unknown>} */ p) => p,
    readAllCommentsForLive: async () => [],
    yieldToBrowserPaint: yields,
    getCachedAnonymousIdenticonDataUrl: () => '',
    watchMetaSnapshot: null,
    inlinePassive: false,
    embedForMarketing: true,
    watchSnapshotStorageKey: (/** @type {string} */ lid) => `watch_snapshot_${lid}`
  });
  return { chapter: sectionHtmlReportChapter(html), yields: yields.mock.calls.length };
}

/** 章を文書に入れ、章の中の script を本物の順で動かす。押したときにできた Blob を返す関数を返す。 @param {string} chapter */
function mountChapter(chapter) {
  document.body.innerHTML = chapter;
  /** @type {Blob[]} */
  const blobs = [];
  /** @type {string[]} */
  const filenames = [];
  const createObjectURL = vi.fn((/** @type {Blob} */ b) => { blobs.push(b); return `blob:fake/${blobs.length}`; });
  vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL, revokeObjectURL: () => {} }));
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function click() { filenames.push(this.download); };
  for (const s of Array.from(document.querySelectorAll('#mkt-html-report script'))) {
    // ブラウザと同じく、データの script(type="application/json")は動かさない
    if (s.getAttribute('type') && s.getAttribute('type') !== 'text/javascript') continue;
    new Function(String(s.textContent || ''))();
  }
  return {
    blobs,
    filenames,
    restore: () => { HTMLAnchorElement.prototype.click = origClick; }
  };
}

describe('コメント記録の章: 2,500 件を超えても CSV で全件を取り出せる', () => {
  beforeEach(() => installChromeStub());
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('30,000 件: 「CSV をダウンロード」が出て、押すと全件(レポートの CSV と同じ列・同じ中身)が落ちる', async () => {
    const n = 30_000;
    const rows = storedRows(n);
    const { chapter } = await buildChapter(rows);
    const mounted = mountChapter(chapter);
    try {
      const btn = /** @type {HTMLButtonElement|null} */ (document.getElementById('nlReportCsvDownloadBtn'));
      expect(btn, 'CSV のボタンが出ていない').not.toBeNull();
      expect(btn?.textContent).toBe('CSV をダウンロード');
      btn?.click();
      btn?.click(); // 組み立て中にもう一度押しても二重に落とさない
      // 5,000 行ずつ手を返しながら組み立てるので、落ちるまで待つ
      await vi.waitFor(() => expect(mounted.blobs).toHaveLength(1), { timeout: 20_000 });
      await new Promise((r) => setTimeout(r, 50));
      expect(mounted.blobs).toHaveLength(1);
      expect(mounted.filenames).toEqual(['tsuioku-comments-lv1.csv']);
      const text = await mounted.blobs[0].text();
      expect(text.startsWith('\ufeff')).toBe(true);
      // 2,500 件以下のときと同じ組み立て(配信者本人の行を外した全件)。列・順・書き方まで一致する。
      //   前は CSV の字を <pre> に入れて textContent を落としていたので、本物のブラウザでは HTML の決まりで改行が LF にそろっていた
      //   (tests/e2e/report-all-comments-csv.spec.js)。小さな JSON から組み立てる今も、その字と1バイトも変わらない
      const forReport = excludeBroadcasterFromCommentEntries(rows, '999');
      expect(forReport).toHaveLength(n - 1);
      expect(text.slice(1)).toBe(normalizeLikeHtmlText(buildReportCommentsCsv(forReport)));
      const lines = text.slice(1).split('\n').filter((l, i, all) => i < all.length - 1 || l !== '');
      expect(lines[0]).toBe('#,commentNo,userId,nickname,text,vpos,is184,selfPosted,capturedAtIso,種類,金額,単位');
      // 最後の行の # が全件の数(途中で切れていない)
      expect(lines[lines.length - 1].split(',')[0]).toBe(String(n - 1));
      expect(text).toContain(`,${n},`); // 最後のコメント番号まで入っている
    } finally {
      mounted.restore();
    }
  }, 120_000);

  it('案内の文が、もう無い「拡張パネルから JSON/マーケ分析の CSV」ではなく、この章の CSV を指す', async () => {
    const n = HTML_REPORT_HEAVY_COMMENT_THRESHOLD + 500;
    const { chapter } = await buildChapter(storedRows(n));
    document.body.innerHTML = chapter;
    const section = document.getElementById('sec-all-comments');
    const said = String(section?.textContent || '').replace(/\s+/g, ' ');
    expect(said).not.toContain('JSON/マーケ分析の CSV');
    expect(said).not.toContain('全件 CSV は省略');
    expect(said).not.toContain('全件 CSV 埋め込みを省略');
    // 展開ボタンが無いのに「先頭 1580 件まで表示可能」と書かない
    expect(section?.querySelector('#nl-report-comments-more-btn')).toBeNull();
    expect(said).not.toContain('展開ボタン対象外');
    expect(said).toContain(`コメントが ${n - 1} 件あるため、表は先頭 80 件だけにしています。全 ${n - 1} 件は「CSV をダウンロード」で取り出せます。`);
    expect(said).toContain('のうち、先頭 80 件を表示しています。残りは CSV で全件取得できます。');
  }, 60_000);

  it('30,000 件: 全件の CSV のために章へ足す大きさは、CSV の字をそのまま埋めたときの半分以下(レポートが重くなりすぎない)', async () => {
    const rows = storedRows(30_000);
    const { chapter } = await buildChapter(rows);
    const csvAsText = Buffer.byteLength(escapeHtml(buildReportCommentsCsv(excludeBroadcasterFromCommentEntries(rows, '999'))));
    const embedded = /<pre id="nlReportCsvData" hidden>([\s\S]*?)<\/pre>|<script type="application\/json" id="nlReportCsvRows">([\s\S]*?)<\/script>/.exec(chapter);
    expect(embedded, '全件の CSV のデータが章に無い').not.toBeNull();
    const added = Buffer.byteLength(String(embedded?.[1] ?? embedded?.[2] ?? ''));
    expect(added).toBeLessThan(csvAsText * 0.5);
  }, 120_000);

  it('全件の CSV は 5,000 行ずつ作り、その間に手を返す(書き出しの画面を固めない)', async () => {
    const small = await buildChapter(storedRows(HTML_REPORT_HEAVY_COMMENT_THRESHOLD + 10));
    const large = await buildChapter(storedRows(30_000));
    const extraChunks = Math.ceil((30_000 - 1) / CHUNK_ROWS) - 1;
    expect(large.yields - small.yields).toBeGreaterThanOrEqual(extraChunks);
  }, 120_000);
});

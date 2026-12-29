/** @vitest-environment happy-dom */
// コメントが 2,500 件を超える配信の「全件の CSV」: 埋め込みを CSV の字から小さな JSON に変えても、
//   押して落ちる CSV は前と1バイトも変わらないこと(2026-12-29)。
//   前の CSV = escapeHtml(buildReportCommentsCsv(…)) を <pre> に入れ、ブラウザが読んだ字(textContent)。
//   happy-dom は文字参照(&amp; など)は戻すが、HTML の決まりの「改行を LF にそろえる・NUL を捨てる」はしないので、
//   その決まり(normalizeLikeHtmlText)は手で足す。本物のブラウザでそうなることは tests/e2e/report-all-comments-csv.spec.js が確かめている。
import { describe, expect, it, vi } from 'vitest';
import {
  REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS,
  REPORT_ALL_COMMENTS_CSV_ROWS_JS,
  buildReportAllCommentsCsvJson,
  normalizeLikeHtmlText
} from './reportAllCommentsCsv.js';
import { buildReportCommentsCsv } from './reportCommentsCsv.js';
import { escapeHtml } from '../shared/html/escape.js';

/** HTML に書いた JSON を読み、押したときの script と同じ字(REPORT_ALL_COMMENTS_CSV_ROWS_JS)を同じ 5,000 行ずつで動かす。 @param {string} json */
function csvFromEmbeddedJson(json) {
  document.body.innerHTML = `<script type="application/json" id="d">${json}</script>`;
  const text = String(document.getElementById('d')?.textContent || '');
  return new Function('d', `${REPORT_ALL_COMMENTS_CSV_ROWS_JS}
    var n=d.r.length/6,st={no:0,vp:0,at:0},out=[];
    if(!n)return rows(d,st,0,0);
    for(var from=0;from<n;from+=${REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS})out.push(rows(d,st,from,Math.min(n,from+${REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS})));
    return out.join('');`)(JSON.parse(text));
}

/** 前のやり方で落ちた CSV(<pre> に入れた字をブラウザが読んだもの)。 @param {unknown[]} list */
function csvFromOldPre(list) {
  document.body.innerHTML = `<pre id="p" hidden>${escapeHtml(buildReportCommentsCsv(/** @type {any} */ (list)))}</pre>`;
  return normalizeLikeHtmlText(String(document.getElementById('p')?.textContent || ''));
}

/** 落ちるファイルと同じ UTF-8 のバイト(BOM 付き。壊れたサロゲートは U+FFFD になる)。 @param {string} s */
const fileBytes = (s) => Buffer.from(`\ufeff${s}`, 'utf8');

/** 決まった乱数。 @param {number} a */
function rand(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 本物に近い保存行: 数値 ID+名前 / 184(a:+22字・名前なし)、日本語の本文、vpos、時刻、まれに応援・自分のコメント。 @param {number} n */
function realisticRows(n) {
  const r = rand(7);
  const kana = 'あいうえおかきくけこさしすせそたちつてとなにぬねのアイウエオカキクケコー草神曲歌声今日最高好可愛笑配信見初来待頑張';
  const b64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const pick = (/** @type {string} */ s, /** @type {number} */ len) => Array.from({ length: len }, () => s[Math.floor(r() * s.length)]).join('');
  const users = Array.from({ length: Math.round(n / 15) }, () =>
    r() < 0.55 ? { userId: `a:${pick(b64, 22)}`, nickname: '' } : { userId: String(10_000_000 + Math.floor(r() * 90_000_000)), nickname: pick(kana, 2 + Math.floor(r() * 7)) });
  let t = Date.parse('2026-12-28T11:00:00.000Z');
  let vpos = 0;
  return Array.from({ length: n }, (_, i) => {
    const gap = 20 + Math.floor(r() * 900);
    t += gap;
    vpos += Math.floor(gap / 10);
    const u = users[Math.floor(Math.pow(r(), 2.2) * users.length)];
    const roll = r();
    const text = roll < 0.12 ? 'w'.repeat(1 + Math.floor(r() * 8))
      : roll < 0.19 ? `"${pick(kana, 4)}", ${pick(kana, 3)}`
        : roll < 0.2 ? `${pick(kana, 5)}\r\n${pick(kana, 4)}`
          : roll < 0.21 ? `=${pick(kana, 3)}`
            : pick(kana, 1 + Math.floor(r() * r() * 40));
    /** @type {Record<string, unknown>} */
    const row = { liveId: 'lv1', commentNo: String(i + 1), userId: u.userId, nickname: u.nickname, text, vpos, capturedAt: t };
    if (u.userId.startsWith('a:')) row.is184 = true;
    if (r() < 0.004) Object.assign(row, { ytKind: 'gift', ytGiftName: '花火', ytAmount: 500, ytCurrency: 'NICO_PT', ytPlatform: 'niconico' });
    if (r() < 0.002) row.selfPosted = true;
    return row;
  });
}

/** 字の端の行: 改行(CRLF・CR・LF)、NUL、壊れたサロゲート、</script>、引用符、式に見える頭、変わった番号・vpos・時刻、応援の種類。 */
function edgeRows() {
  const nasty = ['a\r\nb', 'a\rb', 'a\nb', 'x\r\0\ny', '\0lead', 'nul\0mid', 'tail\r', '\r', '\ud800lone', 'emoji😀', '</script><!-- x', '<pre>&amp;</pre>', '"q"', 'a,b', '=1+2', '+x', '-x', '@x', '\tx', '\u2028\u2029', '', '   ', ' src="data:image/svg+xml,abc"'];
  /** @type {Record<string, unknown>[]} */
  const rows = nasty.map((text, k) => ({
    commentNo: String(k + 1),
    userId: k % 3 === 0 ? null : k % 3 === 1 ? `id\r\n${k}` : `a:${text}`,
    nickname: nasty[(k + 5) % nasty.length],
    text,
    vpos: k * 10,
    capturedAt: 1_767_000_000_000 + k * 1000
  }));
  rows.push(
    { commentNo: 'abc', vpos: 1.5, capturedAt: 1_767_000_000_000.5 },
    { commentNo: '007', vpos: -20 },
    { commentNo: 2 ** 64, vpos: Number.MAX_SAFE_INTEGER, capturedAt: 0 },
    { commentNo: 42, vpos: null, capturedAt: 253_402_300_799_999 - 9 * 3_600_000 + 5 },
    { commentNo: '', vpos: -0, capturedAt: 1 },
    { commentNo: '-5', ytKind: 'membership_gift', ytGiftCount: 3, ytPlatform: 'youtube' },
    { ytKind: 'tw_raid', ytAmount: 12, ytPlatform: 'twitch', is184: true, userId: null },
    { ytKind: 'text', ytGiftName: '花火\r\n', ytPlatform: 'showroom', selfPosted: true },
    { ytKind: 'paid', ytAmount: 5, ytCurrency: 'usd' },
    {}
  );
  return rows;
}

describe('normalizeLikeHtmlText(ブラウザが HTML の字を読むときの決まり)', () => {
  it('CRLF・CR を LF にそろえ、そのあと NUL を捨てる(順番も決まりのとおり)', () => {
    expect(normalizeLikeHtmlText('a\r\nb\rc\nd')).toBe('a\nb\nc\nd');
    expect(normalizeLikeHtmlText('x\r\0\ny')).toBe('x\n\ny');
    expect(normalizeLikeHtmlText('\0a\0')).toBe('a');
  });
});

describe('buildReportAllCommentsCsvJson(2,500 件を超える配信の全件 CSV の元データ)', () => {
  it('押して組み立てた CSV が、前の <pre> の字から落ちた CSV と1バイトも違わない(字の端の行・小分けの切れ目)', async () => {
    const list = edgeRows();
    for (const chunkRows of [1, 3, 7, 5000]) {
      const json = await buildReportAllCommentsCsvJson(list, { yieldFn: async () => {}, chunkRows });
      expect(json).not.toContain('<');
      expect(fileBytes(csvFromEmbeddedJson(json)).equals(fileBytes(csvFromOldPre(list)))).toBe(true);
    }
    // 0 件は見出しだけ
    expect(csvFromEmbeddedJson(await buildReportAllCommentsCsvJson([], { yieldFn: async () => {} }))).toBe(csvFromOldPre([]));
  });

  it('本物に近い 30,000 件: 落ちる CSV は前と同じバイトで、埋め込む大きさは前の半分以下', async () => {
    const list = realisticRows(30_000);
    const json = await buildReportAllCommentsCsvJson(list, { yieldFn: async () => {} });
    const oldCsv = csvFromOldPre(list);
    const newCsv = csvFromEmbeddedJson(json);
    expect(newCsv.length).toBe(oldCsv.length);
    expect(newCsv === oldCsv).toBe(true);
    expect(fileBytes(newCsv).equals(fileBytes(oldCsv))).toBe(true);
    const oldEmbedded = Buffer.byteLength(escapeHtml(buildReportCommentsCsv(/** @type {any} */ (list))));
    const newEmbedded = Buffer.byteLength(json);
    expect(newEmbedded).toBeLessThan(oldEmbedded * 0.5);
  }, 120_000);

  it('5,000 行ずつ作り、1回ごとに手を返す(1回に作る行は 5,000 行まで)', async () => {
    const n = REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS * 2 + 1;
    const list = realisticRows(n);
    /** @type {number[]} */
    const seenAtYield = [];
    // 手を返すたびに、それまでに読まれた行(何番目か)の数を数える
    const touched = new Set();
    const watched = list.map((r, i) => new Proxy(r, { get(t, k) { touched.add(i); return Reflect.get(t, k); } }));
    const yieldFn = vi.fn(async () => { seenAtYield.push(touched.size); });
    const json = await buildReportAllCommentsCsvJson(watched, { yieldFn });
    expect(yieldFn).toHaveBeenCalledTimes(3);
    expect(seenAtYield).toEqual([0, REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS, REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS * 2]);
    expect(touched.size).toBe(n);
    expect(csvFromEmbeddedJson(json)).toBe(csvFromOldPre(list));
  }, 60_000);
});

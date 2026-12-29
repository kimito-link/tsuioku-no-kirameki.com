/**
 * 【層】L0 判定層(chrome.* / DOM 非依存。待ち方は呼ぶ側から yieldFn でもらう)
 * 【この箱に入るもの】コメントの多い配信(2,500 件超)のレポートに載せる「全件の CSV」の元データを小さく作る関数と、
 *   押したときにそこから CSV を組み立てて落とす script
 * 【この箱に入らないもの】CSV の列・書き方(正本は reportCommentsCsv.js)、ボタンや案内の HTML(reportCommentsTableSection.js)
 * 【書けるstorageキー】なし
 *
 * 2026-12-29: 「レポート」ボタンの HTML の「コメント記録」の章で、コメントが 2,500 件を超える配信は
 *   「CSV をダウンロード」が消え、表も先頭 80 件だけで、全件を取り出す手が無かった
 *   (案内していた「拡張パネルから JSON/マーケ分析の CSV」はもう無い)。
 *
 * ★なぜ HTML に埋め込むか: レポートは保存した1枚の HTML を file:// で開くので、開いた後に拡張の記録を読めない。
 *   表に出しているのは先頭 80 件だけなので、全件はどこかに載せておくしかない。
 * ★なぜ CSV の字のままでなく小さな JSON か(2026-12-29): CSV の字をそのまま埋めると1件およそ 120 バイトで、
 *   3 万件の配信でレポートが約 3.5MB、10 万件で約 12MB 増えた。同じ人の ID・名前を毎行くり返し、
 *   時刻(29 字)・番号も毎行まるごと書いていたため。ここでは
 *   - ID と名前の組・応援の3列は表に1回だけ置き、行には何番目かだけを書く
 *   - コメント番号・vpos・時刻は前の行との差だけを書く(押したときに足し戻し、同じ字になるときだけ差にする)
 *   - `#` は位置から、is184・selfPosted は2つの印で書く
 *   セルの中身(エスケープ・引用符)は buildReportCommentsCsvRowCells が作ったものをそのまま入れる=列・中身は変わらない。
 * ★落ちる CSV は前と1バイトも変えない: 前は <pre> の字を読んでいたので、ブラウザが HTML を読むときの決まりで
 *   改行(CRLF・CR)が LF になり、NUL は消えていた(tests/e2e/report-all-comments-csv.spec.js が本物のブラウザで確かめている)。
 *   ここでも同じ形(LF・NUL なし)を作る。normalizeLikeHtmlText がその決まりの写し。
 * ★なぜ小分けか: 10 万件をまとめて作ると、書き出しの画面が約 0.6 秒(遅い PC ではその数倍)固まる。
 *   作るときは 5,000 行ずつ yieldFn で手を返す。押したときも 5,000 行ずつ組み立て、その間に手を返す。
 * ★外すとき: この箱と、htmlReportDocument.js の呼び出し・reportCommentsTableSection.js の allCommentsCsvJson を消せば元に戻る。
 *   保存した記録には何も書かない(読むだけ)。
 */

import { REPORT_COMMENTS_CSV_HEADER, buildReportCommentsCsvRowCells } from './reportCommentsCsv.js';

/** 全件の CSV を作る1回ぶんの行数。 */
export const REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS = 5000;

/** 埋め込む JSON の形の版。 */
export const REPORT_ALL_COMMENTS_CSV_SCHEMA = 1;

/** 1行ぶんの欄の数(コメント番号・人・本文・vpos・印・時刻)。 */
const SLOTS = 6;

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const PLAIN_JST_ISO = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}\+09:00$/;
const PLAIN_INT = /^(?:0|-?[1-9]\d*)$/;

/**
 * ブラウザが HTML の字を読むときの決まり(CRLF・CR → LF、そのあと本文の NUL は捨てる)。
 *   前の <pre> の字から落ちた CSV と同じにするために使う。順番(改行が先)も決まりのとおり。
 * @param {string} s
 */
export function normalizeLikeHtmlText(s) {
  return s.replace(/\r\n?/g, '\n').replace(/\0/g, '');
}

/** 押したときの script と同じ計算で、時刻の数から CSV の時刻の字を作る。 @param {number} ms */
function jstIsoFromMs(ms) {
  return `${new Date(ms + JST_OFFSET_MS).toISOString().slice(0, 23)}+09:00`;
}

/** @param {string} cell */
const intFromCell = (cell) => (PLAIN_INT.test(cell) ? Number(cell) : NaN);
/** @param {string} cell */
const msFromIsoCell = (cell) => (PLAIN_JST_ISO.test(cell) ? Date.parse(cell) : NaN);

/**
 * 前の値との差で書けるならその差、書けなければセルの字そのもの。足し戻して同じ字になるときだけ差にする。
 * @param {string} cell
 * @param {number} prev
 * @param {(n: number) => string} toCell
 * @param {(cell: string) => number} fromCell
 * @returns {{ slot: number | string, next: number }}
 */
function deltaOrLiteral(cell, prev, toCell, fromCell) {
  const n = fromCell(cell);
  if (Number.isSafeInteger(n) && Number.isSafeInteger(n - prev) && toCell(prev + (n - prev)) === cell) {
    return { slot: n - prev, next: n };
  }
  return { slot: normalizeLikeHtmlText(cell), next: prev };
}

/**
 * 保存コメント全件の CSV の元データを、HTML の <script type="application/json"> に入れられる JSON の字にして、小分けに作る。
 *   押したときの組み立て(REPORT_ALL_COMMENTS_CSV_ROWS_JS)で、normalizeLikeHtmlText(buildReportCommentsCsv(comments))
 *   =前の <pre> の字からブラウザが落としていた CSV と同じ字になる。
 * @param {import('./reportCommentsCsv.js').CsvCommentInput[] | null | undefined} comments
 * @param {{ yieldFn: () => Promise<unknown>, chunkRows?: number }} opts
 * @returns {Promise<string>}
 */
export async function buildReportAllCommentsCsvJson(comments, opts) {
  const list = Array.isArray(comments) ? comments : [];
  const chunkRows = Math.max(1, Math.floor(Number(opts?.chunkRows) || REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS));
  /** @type {string[]} */ const users = [];
  /** @type {Map<string, number>} */ const userIndex = new Map();
  /** @type {string[]} */ const supports = [',,'];
  /** @type {Map<string, number>} */ const supportIndex = new Map([[',,', 0]]);
  /** @param {string[]} table @param {Map<string, number>} index @param {string} key */
  const indexOf = (table, index, key) => {
    let at = index.get(key);
    if (at === undefined) {
      at = table.length;
      table.push(key);
      index.set(key, at);
    }
    return at;
  };
  let prevNo = 0;
  let prevVpos = 0;
  let prevAt = 0;
  /** @type {string[]} */ const chunks = [];
  for (let from = 0; from < list.length; from += chunkRows) {
    await opts.yieldFn();
    const to = Math.min(list.length, from + chunkRows);
    /** @type {Array<number | string>} */ const slots = [];
    for (let i = from; i < to; i++) {
      const [no, uid, nick, text, vpos, is184, self, at, kind, amount, unit] = buildReportCommentsCsvRowCells(list[i] || {});
      const noSlot = deltaOrLiteral(no, prevNo, String, intFromCell);
      prevNo = noSlot.next;
      const vposSlot = deltaOrLiteral(vpos, prevVpos, String, intFromCell);
      prevVpos = vposSlot.next;
      const atSlot = deltaOrLiteral(at, prevAt, jstIsoFromMs, msFromIsoCell);
      prevAt = atSlot.next;
      const support = indexOf(supports, supportIndex, normalizeLikeHtmlText(`${kind},${amount},${unit}`));
      slots.push(
        noSlot.slot,
        indexOf(users, userIndex, normalizeLikeHtmlText(`${uid},${nick}`)),
        normalizeLikeHtmlText(text),
        vposSlot.slot,
        (is184 === 'true' ? 1 : 0) + (self === 'true' ? 2 : 0) + support * 4,
        atSlot.slot
      );
    }
    chunks.push(scriptSafeJson(slots).slice(1, -1));
  }
  const head = scriptSafeJson({ v: REPORT_ALL_COMMENTS_CSV_SCHEMA, h: REPORT_COMMENTS_CSV_HEADER, u: users, s: supports }).slice(0, -1);
  return `${head},"r":[${chunks.join(',')}]}`;
}

/**
 * </script> や <!-- で script が途中で切れないように < を書き換えた JSON(JSON.parse で元に戻る)。小分けのうちに済ませる。
 * @param {unknown} value
 */
function scriptSafeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/**
 * 行を組み立てる本体(押したときの script にそのまま入る。ES5 の字だけ)。
 *   rows(d, st, from, to) が [from, to) 行の CSV(各行末 LF)を返す。from が 0 なら見出しから。
 *   前の行の値は st({no:0,vp:0,at:0} から)に持つので、0 から順に続けて呼ぶ。試験はこの字を動かして、元の CSV と見比べる。
 */
export const REPORT_ALL_COMMENTS_CSV_ROWS_JS = `function iso(ms){return new Date(ms+${JST_OFFSET_MS}).toISOString().slice(0,23)+'+09:00';}
function rows(d,st,from,to){
  var r=d.r,u=d.u,s=d.s,out=from===0?[d.h]:[],k,f,a,b,c;
  for(var i=from;i<to;i++){
    k=i*${SLOTS};a=r[k];b=r[k+3];c=r[k+5];f=r[k+4];
    if(typeof a==='number'){st.no+=a;a=String(st.no);}
    if(typeof b==='number'){st.vp+=b;b=String(st.vp);}
    if(typeof c==='number'){st.at+=c;c=iso(st.at);}
    out.push((i+1)+','+a+','+u[r[k+1]]+','+r[k+2]+','+b+','+(f&1?'true':'false')+','+(f&2?'true':'false')+','+c+','+s[Math.floor(f/4)]);
  }
  return out.length?out.join('\\n')+'\\n':'';
}`;

/**
 * 「CSV をダウンロード」を押したときの script(2,500 件を超える配信だけ)。JSON を読み、5,000 行ずつ手を返しながら
 *   CSV を組み立てて、前と同じ名前・同じ形(UTF-8 BOM 付き)で落とす。組み立て中にもう一度押しても二重にしない。
 * @param {string} filename
 * @returns {string}
 */
export function reportAllCommentsCsvScriptHtml(filename) {
  return `<script>
(function(){
  var btn=document.getElementById('nlReportCsvDownloadBtn');
  var dataEl=document.getElementById('nlReportCsvRows');
  if(!btn||!dataEl)return;
  ${REPORT_ALL_COMMENTS_CSV_ROWS_JS}
  var busy=false;
  btn.addEventListener('click',function(){
    if(busy)return;
    busy=true;
    try{
      var d=JSON.parse(dataEl.textContent||'{}');
      var n=Array.isArray(d.r)?d.r.length/${SLOTS}:0;
      var parts=['\\ufeff'],from=0,st={no:0,vp:0,at:0};
      var step=function(){
        try{
          var to=Math.min(n,from+${REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS});
          parts.push(rows(d,st,from,to));
          from=to;
          if(from<n){setTimeout(step,0);return;}
          var url=URL.createObjectURL(new Blob(parts,{type:'text/csv;charset=utf-8'}));
          var a=document.createElement('a');
          a.href=url;
          a.download=${JSON.stringify(String(filename)).replace(/</g, '\\u003c')};
          a.click();
          setTimeout(function(){URL.revokeObjectURL(url);},15000);
        }catch(e){console.warn('csv download failed',e);}
        busy=false;
      };
      step();
    }catch(e){busy=false;console.warn('csv download failed',e);}
  });
})();
</script>`;
}

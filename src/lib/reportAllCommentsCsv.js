/**
 * 【層】L0 判定層(chrome.* / DOM 非依存。待ち方は呼ぶ側から yieldFn でもらう)
 * 【この箱に入るもの】コメントの多い配信(2,500 件超)のレポートに載せる「全件の CSV」を、小分けに作る1関数
 * 【この箱に入らないもの】CSV の列・書き方(正本は reportCommentsCsv.js)、ボタンや案内の HTML(reportCommentsTableSection.js)
 * 【書けるstorageキー】なし
 *
 * 2026-12-29: 「レポート」ボタンの HTML の「コメント記録」の章で、コメントが 2,500 件を超える配信は
 *   「CSV をダウンロード」が消え、表も先頭 80 件だけで、全件を取り出す手が無かった
 *   (案内していた「拡張パネルから JSON/マーケ分析の CSV」はもう無い)。
 *
 * ★なぜ HTML に埋め込むか: レポートは保存した1枚の HTML を file:// で開くので、開いた後に拡張の記録を読めない。
 *   表に出しているのは先頭 80 件だけなので、全件はどこかに載せておくしかない。2,500 件以下と同じ <pre> に、
 *   同じ組み立て(buildReportCommentsCsvLines)で入れる=列・中身は 2,500 件以下と1字も変わらない。
 *   大きさは本文の長さしだいで1件およそ 100〜200 バイト(3 万件で約 3〜6MB、10 万件で約 10〜19MB)。表示しない <pre> の文字なので、開いた後の重さは小さい。
 * ★なぜ小分けか: 10 万件をまとめて作ると、書き出しの画面が約 0.6 秒(遅い PC ではその数倍)固まる。
 *   5,000 行ずつ作り、その間に yieldFn で手を返す。HTML 用の書き換え(& < > " ')も小分けのうちに済ませる。
 *   書き換えは1字ずつなので、切れ目で分けて書き換えても、まとめて書き換えたものと同じになる。
 * ★外すとき: この箱と、htmlReportDocument.js の呼び出し・reportCommentsTableSection.js の allCommentsCsvHtml を消せば元に戻る。
 *   保存した記録には何も書かない(読むだけ)。
 */

import { REPORT_COMMENTS_CSV_HEADER, buildReportCommentsCsvLines } from './reportCommentsCsv.js';
import { escapeHtml } from '../shared/html/escape.js';

/** 全件の CSV を作る1回ぶんの行数。 */
export const REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS = 5000;

/**
 * 保存コメント全件の CSV を、HTML に埋め込める形(escapeHtml 済み)で、小分けに作る。
 *   escapeHtml(buildReportCommentsCsv(comments)) と同じ文字列になる。
 * @param {import('./reportCommentsCsv.js').CsvCommentInput[] | null | undefined} comments
 * @param {{ yieldFn: () => Promise<unknown>, chunkRows?: number }} opts
 * @returns {Promise<string>}
 */
export async function buildReportAllCommentsCsvHtml(comments, opts) {
  const list = Array.isArray(comments) ? comments : [];
  const chunkRows = Math.max(1, Math.floor(Number(opts?.chunkRows) || REPORT_ALL_COMMENTS_CSV_CHUNK_ROWS));
  const parts = [escapeHtml(`${REPORT_COMMENTS_CSV_HEADER}\r\n`)];
  for (let from = 0; from < list.length; from += chunkRows) {
    await opts.yieldFn();
    const lines = buildReportCommentsCsvLines(list, from, Math.min(list.length, from + chunkRows));
    parts.push(escapeHtml(`${lines.join('\r\n')}\r\n`));
  }
  return parts.join('');
}

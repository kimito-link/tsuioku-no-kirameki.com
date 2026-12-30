/**
 * HTML レポート「保存コメント一覧」セクション。
 * コメント数が多い配信では DOM 行数がスクロール負荷の主因になるため、
 * 初期表示を絞り、残りは JSON + ボタン展開（または CSV）に委ねる。
 * 2,500 件を超える配信は展開ボタンを出さず、全件を CSV(reportAllCommentsCsv.js)で取り出す。
 */

import { isBroadcasterRow } from './commentPerson.js';
import { isViewerCommentRow } from './viewerCommentPace.js';
import { faceOnErrorAttr } from './faceOnError.js';
import { escapeAttr, escapeHtml } from './htmlEscape.js';
import { displayUserLabel, UNKNOWN_USER_KEY } from './userRooms.js';
import { buildUserProfileLinkedLabelHtml } from './userProfileLinkHtml.js';
import { resolveReportUserThumbSrc } from './reportUserThumb.js';
import { reportAllCommentsCsvScriptHtml } from './reportAllCommentsCsv.js';

/**
 * @typedef {import('./reportCommentsCsv.js').CsvCommentInput & {
 *   liveId?: unknown,
 *   avatarUrl?: unknown
 * }} ReportCommentTableRowInput
 */

/** ブラウザ表示の初期行数（マーケ分析コメンター一覧 40 より多め。本文確認用）。 */
export const HTML_REPORT_COMMENTS_TABLE_INITIAL_ROWS = 80;

/**
 * これを超えると overflow JSON(展開ボタン)を省略し、全件 CSV は reportAllCommentsCsv.js が小分けに作る。
 * 数万件で文字列生成が DL 開始まで画面を固めるのを防ぐ。
 */
export const HTML_REPORT_HEAVY_COMMENT_THRESHOLD = 2500;

/** overflow JSON に載せる最大行数（超過分は CSV 案内のみ）。 */
export const HTML_REPORT_OVERFLOW_JSON_MAX_ROWS = 1500;

/** heavy 時のユーザー別集計ルーム上限（全件スキャンはするが表示・表は cap）。 */
export const HTML_REPORT_AGGREGATE_ROOM_CAP = 500;

/**
 * @param {number} ms
 * @param {(ms: number) => string} formatDateTime
 */
function formatCapturedAt(ms, formatDateTime) {
  return escapeHtml(formatDateTime(typeof ms === 'number' && Number.isFinite(ms) ? ms : 0));
}

/**
 * @param {ReportCommentTableRowInput} c
 * @param {number} idx
 * @param {{
 *   userKeyToResolvedThumb: Map<string, string>,
 *   identiconResolver?: (uid: string) => string,
 *   formatDateTime: (ms: number) => string,
 *   includeInSearch?: boolean
 * }} ctx
 * @returns {string}
 */
export function buildReportCommentTableRowHtml(c, idx, ctx) {
  const commentNo = String(c.commentNo || '').trim();
  const text = String(c.text || '').trim();
  const userId = c.userId ? String(c.userId) : '';
  const userKey = userId || UNKNOWN_USER_KEY;
  const userLabel = displayUserLabel(userKey, String(c.nickname || ''));
  const userLabelHtml = buildUserProfileLinkedLabelHtml(userId, userLabel);
  const search = escapeAttr(
    `${commentNo} ${text} ${userId} ${userLabel} ${String(c.liveId || '')}`.toLowerCase()
  );
  let avatarSrc = ctx.userKeyToResolvedThumb.get(userKey);
  if (avatarSrc === undefined) {
    avatarSrc = resolveReportUserThumbSrc({
      userId: userKey,
      avatarUrl: String(c.avatarUrl || ''),
      identiconResolver: ctx.identiconResolver
    });
  }
  const avatarInlineHtml = avatarSrc
    ? `<img class="report-comment-av" src="${escapeAttr(avatarSrc)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" ${faceOnErrorAttr(avatarSrc, userKey)}>`
    : '<span class="report-comment-av report-comment-av--empty"></span>';
  const searchClass =
    ctx.includeInSearch === false ? 'nl-comment-row nl-comment-row--overflow' : 'search-item nl-comment-row';
  return `
      <tr class="${searchClass}" data-search="${search}">
        <td>${idx + 1}</td>
        <td>${escapeHtml(commentNo || '-')}</td>
        <td><span class="report-user-cell">${avatarInlineHtml}<span class="report-user-cell__label">${userLabelHtml}</span></span></td>
        <td>${escapeHtml(text || '-')}</td>
        <td>${formatCapturedAt(Number(c.capturedAt) || 0, ctx.formatDateTime)}</td>
      </tr>
    `;
}

/**
 * 展開用 JSON（アバターなし・軽量行）。
 * @param {ReportCommentTableRowInput[]} comments
 * @param {number} fromIndex
 * @param {(ms: number) => string} formatDateTime
 * @param {number} [toIndex]
 */
function buildOverflowCommentRowsPayload(comments, fromIndex, formatDateTime, toIndex) {
  const end = Math.min(
    comments.length,
    typeof toIndex === 'number' && Number.isFinite(toIndex) ? toIndex : comments.length
  );
  const rows = [];
  for (let i = fromIndex; i < end; i += 1) {
    const c = comments[i] || {};
    const userId = c.userId ? String(c.userId) : '';
    const userKey = userId || UNKNOWN_USER_KEY;
    const userLabel = displayUserLabel(userKey, String(c.nickname || ''));
    rows.push([
      i + 1,
      String(c.commentNo || '').trim(),
      userId,
      userLabel,
      String(c.text || '').trim(),
      formatDateTime(typeof c.capturedAt === 'number' && Number.isFinite(c.capturedAt) ? c.capturedAt : 0)
    ]);
  }
  return JSON.stringify({ schemaVersion: 1, rows }).replace(/</g, '\\u003c');
}

/**
 * @returns {string}
 */
function reportCommentsExpandScriptHtml() {
  return `<script>
(function(){
  var btn=document.getElementById('nl-report-comments-more-btn');
  var tbody=document.getElementById('nl-report-comments-tbody');
  var dataEl=document.getElementById('nl-report-comments-overflow-v1');
  if(!btn||!tbody||!dataEl||btn.disabled)return;
  function cellText(value){
    var td=document.createElement('td');
    td.textContent=value==null?'':String(value);
    return td;
  }
  btn.addEventListener('click',function(){
    if(btn.disabled)return;
    var payload;
    try{payload=JSON.parse(dataEl.textContent||'{}');}
    catch(e){btn.textContent='残りコメントを読めません';return;}
    var rows=Array.isArray(payload.rows)?payload.rows:[];
    if(!rows.length){btn.remove();return;}
    var frag=document.createDocumentFragment();
    rows.forEach(function(row){
      if(!Array.isArray(row)||row.length<6)return;
      var tr=document.createElement('tr');
      tr.className='nl-comment-row nl-comment-row--overflow';
      tr.setAttribute('data-search-scope','comments-overflow');
      tr.appendChild(cellText(row[0]));
      tr.appendChild(cellText(row[1]||'-'));
      var userTd=document.createElement('td');
      var uid=String(row[2]||'');
      var label=String(row[3]||'');
      var userWrap=document.createElement('span');
      userWrap.className='report-user-cell';
      var labelWrap=document.createElement('span');
      labelWrap.className='report-user-cell__label';
      if(/^\\d+$/.test(uid)){
        var a=document.createElement('a');
        a.className='nl-user-profile-link';
        a.href='https://nicovideo.jp/user/'+encodeURIComponent(uid);
        a.target='_blank';
        a.rel='noopener noreferrer';
        a.textContent=label;
        labelWrap.appendChild(a);
      }else{
        labelWrap.textContent=label;
      }
      userWrap.appendChild(labelWrap);
      userTd.appendChild(userWrap);
      tr.appendChild(userTd);
      tr.appendChild(cellText(row[4]||'-'));
      tr.appendChild(cellText(row[5]||'-'));
      frag.appendChild(tr);
    });
    tbody.appendChild(frag);
    btn.disabled=true;
    btn.textContent='残り '+rows.length+' 件を表示しました';
    var wrap=btn.closest('.nl-report-comments-more-wrap');
    if(wrap){wrap.style.opacity='.85';}
    dataEl.textContent='';
  });
})();
</script>`;
}

/**
 * @param {{
 *   comments?: ReportCommentTableRowInput[],
 *   ownRowCount?: number,
 *   initialRows?: number,
 *   userKeyToResolvedThumb?: Map<string, string>,
 *   identiconResolver?: (uid: string) => string,
 *   formatDateTime: (ms: number) => string,
 *   reportCommentsCsv: string,
 *   allCommentsCsvJson?: string,
 *   csvFilename?: string,
 *   postedBy?: string
 * }} input
 * @returns {string}
 */
export function buildReportCommentsTableSectionHtml(input) {
  const comments = Array.isArray(input?.comments) ? input.comments : [];
  const heavyExport = comments.length > HTML_REPORT_HEAVY_COMMENT_THRESHOLD;
  const initialRows = Math.max(
    1,
    typeof input?.initialRows === 'number' ? input.initialRows : HTML_REPORT_COMMENTS_TABLE_INITIAL_ROWS
  );
  const userKeyToResolvedThumb =
    input?.userKeyToResolvedThumb instanceof Map ? input.userKeyToResolvedThumb : new Map();
  const formatDateTime = input.formatDateTime;
  const reportCommentsCsv = heavyExport ? '' : String(input.reportCommentsCsv || '');
  // 2,500 件を超える配信の全件 CSV の元データ(reportAllCommentsCsv.js が小分けに作った、< を書き換え済みの JSON)。
  //   押したときにそこから CSV を組み立てる(CSV の字のまま埋めるより約 6 割小さい)。2,500 件以下は使わない(出力は前と同じ)
  const allCommentsCsvJson = heavyExport ? String(input.allCommentsCsvJson || '') : '';
  const csvPreHtml = reportCommentsCsv ? escapeHtml(reportCommentsCsv) : '';
  const csvDataHtml = csvPreHtml
    ? `<pre id="nlReportCsvData" hidden>${csvPreHtml}</pre>`
    : allCommentsCsvJson
      ? `<script type="application/json" id="nlReportCsvRows">${allCommentsCsvJson}</script>${reportAllCommentsCsvScriptHtml(String(input.csvFilename || 'tsuioku-comments-unknown.csv'))}`
      : '';
  const rowCtx = {
    userKeyToResolvedThumb,
    identiconResolver: input.identiconResolver,
    formatDateTime
  };

  const visibleComments = comments.slice(0, initialRows);
  const hiddenCount = Math.max(0, comments.length - visibleComments.length);
  const commentRows = visibleComments.map((c, idx) =>
    buildReportCommentTableRowHtml(c, idx, { ...rowCtx, includeInSearch: true })
  );

  const overflowFromIndex = initialRows;
  const overflowCap = Math.min(
    hiddenCount,
    HTML_REPORT_OVERFLOW_JSON_MAX_ROWS
  );
  const overflowOmitted = hiddenCount - overflowCap;
  const canEmbedOverflowJson = hiddenCount > 0 && !heavyExport && overflowCap > 0;

  const overflowScript = canEmbedOverflowJson
    ? `<script type="application/json" id="nl-report-comments-overflow-v1">${buildOverflowCommentRowsPayload(
        comments,
        overflowFromIndex,
        formatDateTime,
        overflowFromIndex + overflowCap
      )}</script>${reportCommentsExpandScriptHtml()}`
    : '';

  const moreHtml =
    hiddenCount > 0 && canEmbedOverflowJson
      ? `<p class="nl-report-comments-more-wrap"><button type="button" id="nl-report-comments-more-btn" class="nl-report-comments-more-btn">残り ${overflowCap} 件を表示（スクロール軽量化のため折りたたみ中）</button></p>`
      : '';

  // 以前の「拡張パネルから JSON/マーケ分析の CSV」はもう無い。全件はこの章の CSV で取り出す(2026-12-29)
  const heavyNote = heavyExport
    ? `<p class="guide-lead nl-report-comments-heavy-note">コメントが ${comments.length} 件あるため、表は先頭 ${visibleComments.length} 件だけにしています。${allCommentsCsvJson ? `全 ${comments.length} 件は「CSV をダウンロード」で取り出せます。` : ''}</p>`
    : '';
  // 2,500 件を超えると展開ボタン自体が無いので、「展開ボタン対象外」の案内も出さない
  const overflowOmittedNote =
    overflowOmitted > 0 && !heavyExport
      ? `<p class="guide-lead">残り ${overflowOmitted} 件は HTML サイズ制限のため展開ボタン対象外です（先頭 ${visibleComments.length + overflowCap} 件まで表示可能）。</p>`
      : '';

  // postedBy = 投稿のレポートで、投稿した人の呼び方
  // 呼ぶ側が先に外した、配信者本人の行の数
  const own = Number(input.ownRowCount) || 0;
  // ほかの章の「コメント」の件数と違って見える理由(ギフトや配信者の発言などの行)を、同じ数え方(isViewerCommentRow)で添える
  const speech = comments.filter((c) => isViewerCommentRow(c) && !isBroadcasterRow(c, '')).length;
  const others = input.postedBy
    ? (own > 0 ? 'お知らせ' : `${input.postedBy}の発言`)
    : (own > 0 ? 'ギフトやお知らせ' : 'ギフトや配信者の発言');
  const breakdown = speech < comments.length ? `（コメント ${speech} 件・${others}など ${comments.length - speech} 件）` : '';
  const lead = own > 0
    ? `記録した ${comments.length + own} 件から、${input.postedBy || '配信者'}本人の ${own} 件を除いた ${comments.length} 件`
    : `記録した ${comments.length} 件`;
  const displayNote =
    hiddenCount > 0
      ? `<p class="guide-lead">${lead}${breakdown}のうち、先頭 ${visibleComments.length} 件を表示しています。${canEmbedOverflowJson ? '残りはボタンで展開するか、CSV で全件取得できます。' : allCommentsCsvJson ? '残りは CSV で全件取得できます。' : ''}</p>`
      : `<p class="guide-lead">${lead}${breakdown}を表示しています。</p>`;

  return `
      <section class="card nl-report-comments-section" id="sec-all-comments" style="margin-top:12px;">
        <h2>保存コメント一覧</h2>
        ${heavyNote}
        ${displayNote}
        ${overflowOmittedNote}
        ${
          csvDataHtml
            ? `<p class="guide-lead">
          <button type="button" id="nlReportCsvDownloadBtn" class="nl-report-csv-btn">CSV をダウンロード</button>
          <span class="nl-report-csv-hint">Excel / Google Sheets で開けるのだ（UTF-8 BOM 付き）。</span>
        </p>
        ${csvDataHtml}`
            : ''
        }
        <div class="nl-report-comments-table-wrap">
          <table>
            <thead><tr><th>#</th><th>番号</th><th>ユーザー</th><th>コメント</th><th>時刻</th></tr></thead>
            <tbody id="nl-report-comments-tbody">${commentRows.join('') || '<tr><td colspan="5">コメントなし</td></tr>'}</tbody>
          </table>
        </div>
        ${moreHtml}
        ${overflowScript}
      </section>
    `;
}

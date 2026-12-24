/**
 * marketingExportGate.js — マーケHTMLのボタンを押せるかの理由。v0.1.2265
 *   配信が決まっていないとき、またはコメントが0件と分かっているときは押せない。
 *   まだ件数が分からないあいだは、配信 id があれば押せる(読み込み中に一度消して点滅させない)。
 * v0.1.2291: ツイキャスなどの録画も同じ。動画・録画のページ(YouTube 以外)は「カードがあり、行が1件以上」のときだけ押せる。
 *   押せない見た目も disabled だけで決める(録画の印の CSS で別に押せなくしていたのをやめた・viewerBehaviorBoardPaint.js)。
 * v0.1.2317: YouTube の動画(ショートも)も、横の欄にコメントの行が無いうちは押せない(同じ理由の文)。
 * v0.1.2290: 「押せるか」を決めるのはここだけ。前面のページがニコ動の動画なら、その動画ID を対象にする
 *   (marketingExportLidForPanel・ボタンが開くのと同じ ID)。以前は横の欄が後から押せるようにし、
 *   描画のたびにここが liveId='' で押せないに戻して取り合っていた(ニコ動の動画でボタンが押せなかった)。
 */

import { marketingExportLidForPanel } from './niconico/nicoVideoMarketingSource.js';
import { videoPageWordFor } from './platform/marketingPlatformPlan.js';
import { identitySurfaceCount } from './videoWatch/videoSurfaceRoster.js';

/**
 * 動画・録画のページを対象にしているときのボタンの説明(押せるとき)。word は「動画」「録画」「VOD」等。
 * @param {string} [word]
 */
export function videoMarketingTitle(word = '動画') {
  return `この${word}のマーケ分析レポートを別のタブで開きます（横の欄に出ているコメントと公式の数を使います）`;
}
/** ニコ動の動画のときの説明(v0.1.2290) */
export const NICO_VIDEO_MARKETING_TITLE = videoMarketingTitle('動画');
/**
 * 動画・録画のページで、カードのコメントの行がまだ無いときの理由(押せない)。
 * @param {string} [word]
 */
export function videoMarketingNotReadyReason(word = '動画') {
  return `この${word}のコメントが、まだ横の欄に出ていません`;
}

/**
 * @param {{ liveId?: unknown, commentCount?: unknown, commentsKnown?: unknown }} p
 * @returns {string} 空なら押せる。理由があれば押せない。
 */
export function marketingExportDisabledReason(p = {}) {
  if (!String(p.liveId || '').trim()) return '配信が決まっていません';
  if (p.commentsKnown === true && !(Number(p.commentCount) > 0)) return 'コメントが0件です。';
  return '';
}

/**
 * refresh 冒頭の早期有効化を行ってよいか。
 * 同じ配信(liveId)に対して applyMarketingExportGate が既に無効(記録0件など)と確定している間は
 * 冒頭で disabled=false に戻さない(毎回の更新でボタンが点滅する不具合の防止)。
 * 対象 ID(nlMktGateLv)が横の欄の liveId と違う録画のページでも、ゲートが判断したときの liveId(nlMktGatePanelLv)で止める。
 * 録画・ニコ動のページでは、そのページのコメントが横の欄に出ているときだけ。横の欄の liveId が前に見ていた配信から
 *   切り替わる途中で、コメント0件の録画のボタンが一度押せるに戻っていた(#1079・Kick の録画)。
 * @param {HTMLButtonElement | null | undefined} btn
 * @param {unknown} liveId
 * @param {{ service?: string, key?: string, card?: any } | null} [pageIdentity] 前面の動画ページの身元
 * @returns {boolean}
 */
export function shouldEarlyEnableMarketingButton(btn, liveId, pageIdentity = null) {
  if (!btn) return false;
  if (!marketingExportLidForPanel(liveId, '', pageIdentity)) return false;
  const lv = String(liveId || '').trim().toLowerCase();
  if (!lv) return false;
  if (btn.dataset?.nlMktGateDisabled !== '1') return true;
  const locked = String(btn.dataset?.nlMktGateLv || '').trim().toLowerCase();
  if (locked && locked === lv) return false;
  // 録画のページ(YouTube 以外)ではゲートの対象 ID が ''(カードの行なし)や動画の ID になり、横の欄の liveId と一致しない。
  //   ゲートが同じ横の欄の liveId で押せないと決めたあいだは戻さない(更新のたびに一瞬押せて、押しても何も開かなかった)
  const judged = String(btn.dataset?.nlMktGatePanelLv || '').trim().toLowerCase();
  if (judged && judged === lv) return false;
  return true;
}

/**
 * 塗った動画カードの人数。顔があるのに displayCount だけが 0 のとき、ボタンを 0 件扱いにしない。
 * @param {Document | null | undefined} doc
 * @returns {number}
 */
function paintedSurfaceCount(doc) {
  const el = doc?.getElementById?.('nlsb-viewer-behavior-board');
  const n = Number(el?.dataset?.nlSurfacePeople);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * v0.1.2265: 2つのマーケボタン(クイック・内訳の中)へ同じ理由を当てる。内訳(details)が閉じていても毎回の描画で呼ぶ。
 *   件数が分かっているのは、コメント配列を読めたとき(storage_ok / fallback_cached / summary)と commentsKnown のとき。
 *   pageIdentity: 横の欄が照合している前面の動画ページの身元(videoPageIdentityForSidePanel・v0.1.2290)。
 * @param {Document} doc
 * @param {{ liveId?: unknown, displayCount?: unknown, storageCount?: unknown, commentReadState?: unknown, commentsKnown?: unknown, pageIdentity?: { service?: string, key?: string, card?: any } | null }} p
 * @returns {string} 対象の ID(押せないときも返す。空なら対象なし)
 */
export function applyMarketingExportGate(doc, p = {}) {
  const identity = p.pageIdentity && typeof p.pageIdentity === 'object' ? p.pageIdentity : null;
  const targetId = marketingExportLidForPanel(p.liveId, '', identity);
  /** どの横の欄の liveId で判断したか(早期有効化が同じ liveId のあいだ戻さないため) */
  const panelLv = String(p.liveId || '').trim().toLowerCase();
  // 動画・録画のページ(YouTube 以外)。ライブの lv では開かない(marketingExportLidForPanel)
  const videoService = identity && identity.service && identity.service !== 'youtube' ? String(identity.service) : '';
  const word = videoService ? videoPageWordFor(videoService) : '';
  const rs = p.commentReadState;
  const fromSurface = Math.max(identitySurfaceCount(identity), paintedSurfaceCount(doc));
  const rowCount = Math.max(Number(p.displayCount) || Number(p.storageCount) || 0, fromSurface);
  let commentCount = rowCount;
  let ytVideoNoRows = false;
  let commentsKnown = p.commentsKnown === true || rs === 'storage_ok' || rs === 'fallback_cached' || rs === 'summary';
  // 動画のパネル(YouTube・ニコ動など)は、コメント欄をまだ読んでいないだけで記録が0件のことがある。
  //   0件と言ってよいのは、ページに出ている総数(「コメント 0 件」)が0のときだけ(プレミア公開前・コメント無効など)。
  if (doc?.documentElement?.getAttribute?.('data-nl-video-watch') === '1') {
    // 横の欄では一番上の札「コメント N 件」(videoTopStats.js)が総数。札が無いときはカードの1行を読む
    const facts = String((doc.querySelector?.('[data-nl-video-metric="comments"]')
      || doc.querySelector?.('.nlsb-video-watch-card__facts'))?.textContent || '');
    const total = facts.match(/コメント\s*([\d,]+)\s*件/);
    commentsKnown = !!total;
    if (total) commentCount = Number(total[1].replace(/,/g, '')) || 0;
    // v0.1.2317: YouTube の動画(ショートも)で、横の欄にコメントが1件も出ていないときは押せない(押すとエラーの画面になっていた)。
    //   TikTok・ニコ動の動画と同じ「まだ横の欄に出ていません」。ページの総数が0のときは今までどおり「0件です」
    ytVideoNoRows = !videoService && rowCount === 0 && !(commentsKnown && commentCount === 0);
  }
  const reason = (videoService && !targetId) || ytVideoNoRows
    ? videoMarketingNotReadyReason(word || '動画')
    : marketingExportDisabledReason({ liveId: targetId, commentCount, commentsKnown });
  for (const id of ['devMonitorExportMarketingBtn', 'exportMarketingQuickBtn']) {
    const b = /** @type {HTMLButtonElement | null} */ (doc?.getElementById?.(id) || null);
    if (!b) continue;
    if (b.dataset.nlMktTitle == null) b.dataset.nlMktTitle = b.title || '';
    // 同じ値なら書かない(横の欄の見回りのたびに title を書き直していた・0.1.2375)
    const nextDisabled = !!reason;
    if (b.disabled !== nextDisabled) b.disabled = nextDisabled;
    const nextGateFlag = nextDisabled ? '1' : '';
    if (b.dataset.nlMktGateDisabled !== nextGateFlag) b.dataset.nlMktGateDisabled = nextGateFlag;
    if (b.dataset.nlMktGateLv !== targetId) b.dataset.nlMktGateLv = targetId;
    if (b.dataset.nlMktGatePanelLv !== panelLv) b.dataset.nlMktGatePanelLv = panelLv;
    const title = reason || (videoService ? videoMarketingTitle(word) : b.dataset.nlMktTitle);
    if (b.title !== title) b.title = title;
  }
  return targetId;
}

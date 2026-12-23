/**
 * 通常動画のサムネイルを押したとき、横の欄の中にその人の行動を出す。
 * ライブ配信のタイル（配信モードの列）には配線しない。発言一覧は詳細の中のリンクだけが開く。
 * wireLaneUserDetailOpen.js は触らない（ライブのクリックは master のまま）。
 */
import { buildComeviewUserDetailPath, laneTileUserDetailTarget } from '../lib/comeviewUserDetailLink.js';
import { buildViewerBehaviorPersonDetail, viewerBehaviorPersonDetailInnerHtml } from '../lib/viewerBehavior.js';
import { buildCommentTopicLabeler } from '../lib/commentTopicLabel.js';
import { videoAuthorFaceInitial } from '../lib/videoWatch/videoReplyAuthor.js';

/**
 * @param {any} box 動画カード（.nlsb-video-watch-card またはその器）
 * @param {{ board?: any, document?: Document }} [opts]
 */
export function wireVideoLanePersonDetail(box, opts = {}) {
  if (!box || typeof box.addEventListener !== 'function') return;
  if (box.getAttribute('data-nlsb-video-detail-wired') === '1') {
    // v0.1.2263: 録画のチャット再生などでカードが描き直されても、開いていた人の詳細を開いたままにする
    if (opts.board) box.__nlsbBoard = opts.board;
    reopenVideoLanePersonDetail(box);
    return;
  }
  box.setAttribute('data-nlsb-video-detail-wired', '1');
  if (opts.board) box.__nlsbBoard = opts.board;

  // キャプチャ段階で止める。document の live 用リスナー（wireLaneUserDetailOpen）が窓を開かないようにする。
  box.addEventListener('error', (/** @type {Event} */ ev) => {
    const img = /** @type {HTMLImageElement|null} */ (ev.target);
    // 返信した人・本人の顔(videoReplyAuthor.js)が 404 のときは頭文字にする
    if (!img?.matches?.('img.nl-reply-author__face')) return;
    const fallback = img.ownerDocument.createElement('span');
    fallback.className = 'nl-reply-author__face';
    fallback.setAttribute('aria-hidden', 'true');
    fallback.textContent = videoAuthorFaceInitial(img.closest?.('.nl-reply-author')?.querySelector?.('.nl-reply-author__name')?.textContent);
    img.replaceWith(fallback);
  }, true);
  box.addEventListener('click', (/** @type {any} */ ev) => {
    if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
    // instanceof Element は、happy-dom の Window と Node のグローバルが違うと外れる。closest の有無で見る。
    const t = ev.target && typeof ev.target.closest === 'function' ? ev.target : null;
    if (!t || (typeof box.contains === 'function' && !box.contains(t))) return;

    const openBtn = t.closest('[data-open-comeview]');
    if (openBtn && box.contains(openBtn)) {
      ev.preventDefault();
      ev.stopPropagation();
      const uid = String(openBtn.getAttribute('data-user-id') || '').trim();
      const uname = String(openBtn.getAttribute('data-user-name') || '').trim();
      if (!uid) return;
      openComeviewUserDetail(uid, uname, box.ownerDocument || opts.document);
      return;
    }

    const tile = t.closest(LANE_TILE);
    if (!tile || !box.contains(tile)) return;
    ev.preventDefault();
    ev.stopPropagation();
    // 顔が入れ替わって別の人の上で離れたときは、下の pointerup が押した人を開く
    if (ev.detail > 0 && pressed && pressed.id !== laneTileId(tile)) return;
    pressed = null;
    showVideoLanePersonDetail(box, tile, laneTileId(tile), box.__nlsbBoard || opts.board);
  }, true);

  // 長い録画を読んでいる間は顔の段が描き直され、押してから離すまでに顔の要素が外れると click が来ない。
  //   押した人を覚えておき、click が来なかったときも開く。
  /** @type {{ id: string, x: number, y: number } | null} */
  let pressed = null;
  box.addEventListener('pointerdown', (/** @type {any} */ ev) => {
    const tile = typeof ev.target?.closest === 'function' ? ev.target.closest(LANE_TILE) : null;
    const plain = ev.button === 0 && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey;
    pressed = tile && plain ? { id: laneTileId(tile), x: ev.clientX, y: ev.clientY } : null;
  }, true);
  box.addEventListener('pointercancel', () => { pressed = null; }, true);
  box.addEventListener('pointerup', (/** @type {any} */ ev) => {
    const press = pressed;
    if (!press) return;
    if (Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > PRESS_MOVE_PX) {
      pressed = null;
      return;
    }
    setTimeout(() => {
      if (pressed !== press) return;
      pressed = null;
      const tile = findLaneTile(box, press.id);
      if (tile) showVideoLanePersonDetail(box, tile, press.id, box.__nlsbBoard || opts.board);
    }, 0);
  }, true);
}

const LANE_TILE = '.nl-story-userlane-cell[data-user-key^="u:"]';
/** 押してから離すまでにこれ以上動いたら、押したのではなくなぞっただけ。 */
const PRESS_MOVE_PX = 6;

/** @param {any} tile */
function laneTileId(tile) {
  const userKey = tile.getAttribute('data-user-key') || '';
  return laneTileUserDetailTarget({ userKey, title: tile.getAttribute('title') || '' })?.uid || userKey.replace(/^u:/, '');
}

/** @param {any} box @param {string} id */
function findLaneTile(box, id) {
  return [...box.querySelectorAll(LANE_TILE)].find((tile) => laneTileId(tile) === id) || null;
}

/**
 * @param {any} box
 * @param {any} tile
 * @param {string} id
 * @param {any} board
 */
function showVideoLanePersonDetail(box, tile, id, board) {
  const detailEl = box.querySelector('.nlsb-viewer-behavior__detail');
  if (!detailEl || !id) return;
  const row = Array.isArray(board?.rows) ? board.rows.find((/** @type {any} */ r) => String(r.id) === id) : null;
  const uname = laneTileUserDetailTarget({ userKey: tile?.getAttribute?.('data-user-key') || '', title: tile?.getAttribute?.('title') || '' })?.uname || '';
  const detail = /** @type {any} */ (buildViewerBehaviorPersonDetail(row || { id, name: uname }));
  // 返信を読めるのは YouTube だけ。ほかのサービスの動画・録画では返信の欄を出さない
  const platform = String(board?.platform || '').trim();
  if (platform && platform !== 'youtube') detail.repliesUnknown = true;
  detailEl.hidden = false;
  // v0.1.2369: コメントごとの話題(動画で読んだ全員の本文から・このPCの中だけ)。出せなくても詳細は出す
  /** @type {(t: string) => string} */
  let topicOf = () => '';
  try {
    const texts = [];
    for (const r of Array.isArray(board?.rows) ? board.rows : []) for (const c of Array.isArray(r?.comments) ? r.comments : []) if (c && c.text) texts.push(String(c.text));
    topicOf = buildCommentTopicLabeler(texts);
  } catch { /* 話題が無いだけ */ }
  const html = viewerBehaviorPersonDetailInnerHtml(detail, { topicOf, platform: platform || 'youtube' });
  if (detailEl.innerHTML !== html) detailEl.innerHTML = html;
  box.__nlsbOpenDetailId = id;
  const selected = box.querySelectorAll('.nl-story-userlane-cell[aria-expanded="true"]');
  for (let i = 0; i < selected.length; i += 1) selected[i].setAttribute('aria-expanded', 'false');
  tile?.setAttribute?.('aria-expanded', 'true');
}

/**
 * 描き直しのあと、開いていた人の詳細を同じ行の最新の値で開き直す。その人のタイルが消えたら閉じたまま。
 * @param {any} box
 */
export function reopenVideoLanePersonDetail(box) {
  const id = String(box?.__nlsbOpenDetailId || '');
  if (!id) return;
  const detailEl = box.querySelector('.nlsb-viewer-behavior__detail');
  if (!detailEl || !detailEl.hidden) return;
  const tile = findLaneTile(box, id);
  if (!tile) return;
  showVideoLanePersonDetail(box, tile, id, box.__nlsbBoard);
}

/**
 * 既存の発言一覧窓と同じ口。ライブのタイルクリック経路は使わない。
 * @param {string} uid
 * @param {string} uname
 * @param {Document | null | undefined} doc
 */
export function openComeviewUserDetail(uid, uname, doc) {
  const path = buildComeviewUserDetailPath(uid, uname);
  const g = (doc && doc.defaultView) || (typeof window !== 'undefined' ? window : globalThis);
  const chromeObj = /** @type {any} */ (g && g.chrome) || (typeof chrome !== 'undefined' ? chrome : null);
  const url = chromeObj?.runtime?.getURL ? chromeObj.runtime.getURL(path) : path;
  try {
    if (chromeObj?.windows?.create) {
      void chromeObj.windows.create({ url, type: 'popup', width: 420, height: 640 });
      return;
    }
  } catch {
    /* 窓 API が無ければ window.open */
  }
  if (g && typeof g.open === 'function') g.open(url, '_blank', 'width=420,height=640');
}

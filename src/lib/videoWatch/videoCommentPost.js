/**
 * 【層】L2 ページの欄へ書く層(渡された doc の入力欄へ文字を入れてボタンを押すだけ・通信・storage なし)
 * 【この箱に入るもの】動画・録画のページで、どのサービスの動画にコメントを書けるか・どの欄へどう書くか
 * 【この箱に入らないもの】fetch / storage / chrome.* / ライブのチャット欄への送信
 * 【書けるstorageキー】なし
 * 【正本宣言】動画のコメント欄へ書けるサービスの判断根拠はこのファイルのみ
 *
 * videoCommentPost.js — 会場の「ここから発言」と横の欄の「コメント送信」を、動画ではその動画のコメント欄へ書く。
 *   ライブはチャット欄へ送る(従来どおり)。動画にはチャット欄が無いので、2026-12-19 まで「チャット欄が見つかりません」で止まっていた。
 *   書けるのは公式の画面にコメント欄があるサービスだけ(2026-12-19 りんくの Chrome で実ページを確認):
 *     YouTube 動画・ライブのアーカイブ : 下のコメント欄(「コメントする...」→ 入力 → コメント)
 *     ニコニコ動画                     : 動画の下の「コメントを入力」(75 文字まで・再生位置に流れる)
 *     TikTok 動画                      : 右のコメント欄(閉じていれば吹き出しのボタンで開く)
 *     Instagram 投稿・リール            : コメント欄の入力(ログインしていないと「ログインすると…コメントができます」とログインへのリンクになる)
 *   書けない(公式に欄が無い): Twitch・Kick・ツイキャスの録画、ABEMA、SHOWROOM プレミアム、ミクチャ・ふわっちのアーカイブ。
 *     これらの動画ページでは会場に入力欄を出さない。
 */

import { chatInputIsUsable, insertTextIntoChatEditableAsync } from '../chat/slateEditableInsert.js';
import { isIgReelsUrl } from '../instagram/igParse.js';
import { igReelCommentButton } from '../instagram/igReelComments.js';
import { withRevealedVenueOfficialComposer } from '../venueRevealOfficialComposer.js';

/** @typedef {{ ok: boolean, reason?: string }} PostResult */
/** @typedef {(ms: number) => Promise<unknown>} Sleep */

/** 動画のコメント欄へ書けるサービス */
export const VIDEO_COMMENT_SERVICES = Object.freeze(['youtube', 'niconico', 'tiktok', 'instagram']);

/**
 * @param {string | null | undefined} service videoIdentity の service
 * @returns {boolean}
 */
export function canPostVideoComment(service) {
  return VIDEO_COMMENT_SERVICES.includes(String(service || ''));
}

/** ニコニコ動画のコメントの上限(公式の欄の maxlength) */
export const NICO_VIDEO_COMMENT_MAX = 75;

const defaultSleep = /** @type {Sleep} */ ((ms) => new Promise((r) => setTimeout(r, ms)));

/**
 * 欄が出るまで待つ。
 * @param {() => Element | null} find
 * @param {Sleep} sleep
 * @param {number} [timeoutMs]
 * @returns {Promise<Element | null>}
 */
async function waitFor(find, sleep, timeoutMs = 3000) {
  for (let t = 0; t <= timeoutMs; t += 150) {
    const el = find();
    if (el) return el;
    await sleep(150);
  }
  return null;
}

/**
 * 押したあと、欄が空になったら届いた(公式は送ると欄を空にする)。
 * @param {() => string} readText
 * @param {Sleep} sleep
 */
async function waitCleared(readText, sleep) {
  for (let t = 0; t <= 4000; t += 200) {
    await sleep(200);
    if (!readText().trim()) return true;
  }
  return false;
}

/** @param {Element | null} b */
function isDisabled(b) {
  return !b || /** @type {HTMLButtonElement} */ (b).disabled === true || b.getAttribute('aria-disabled') === 'true';
}

/**
 * YouTube: 下のコメント欄。まだ読み込まれていなければ、欄の位置まで送って読ませ、元の位置へ戻す。
 * @param {Document} doc
 * @param {string} text
 * @param {Sleep} sleep
 * @returns {Promise<PostResult>}
 */
async function postYoutube(doc, text, sleep) {
  const win = doc.defaultView;
  if (!doc.querySelector('#avatar-btn, ytd-topbar-menu-button-renderer img#img')) return { ok: false, reason: 'not-signed-in' };
  const comments = doc.querySelector('ytd-comments#comments');
  if (!comments) return { ok: false, reason: 'video-no-comment-box' };
  const findBox = () => comments.querySelector('ytd-comment-simplebox-renderer #simplebox-placeholder');
  let placeholder = findBox();
  if (!placeholder && win) {
    // YouTube はコメント欄が画面に入ったときに読み込む
    const y = win.scrollY;
    comments.scrollIntoView({ block: 'start' });
    placeholder = await waitFor(findBox, sleep, 4000);
    win.scrollTo(0, y);
  }
  if (!placeholder) {
    return { ok: false, reason: comments.querySelector('ytd-message-renderer, #message.ytd-message-renderer') ? 'video-comments-off' : 'video-no-comment-box' };
  }
  /** @type {HTMLElement} */ (placeholder).click();
  const editor = /** @type {HTMLElement | null} */ (await waitFor(() => comments.querySelector('ytd-commentbox #contenteditable-root'), sleep, 2000));
  if (!editor) return { ok: false, reason: 'no-input' };
  const inserted = await insertTextIntoChatEditableAsync(editor, text, { sleep, allowHidden: true });
  if (!inserted.ok) return { ok: false, reason: ('reason' in inserted && inserted.reason) || 'value-not-set' };
  const btn = await waitFor(() => {
    const b = comments.querySelector('ytd-commentbox #submit-button button');
    return b && !isDisabled(b) ? b : null;
  }, sleep, 1500);
  if (!btn) return { ok: false, reason: 'send-disabled' };
  /** @type {HTMLElement} */ (btn).click();
  const ok = await waitCleared(() => String(editor.textContent || ''), sleep);
  return ok ? { ok: true } : { ok: false, reason: 'still-in-box' };
}

/**
 * ニコニコ動画: 動画の下の「コメントを入力」。今の再生位置にコメントが付く。
 * @param {Document} doc
 * @param {string} text
 * @param {Sleep} sleep
 * @returns {Promise<PostResult>}
 */
async function postNiconico(doc, text, sleep) {
  if (text.length > NICO_VIDEO_COMMENT_MAX) return { ok: false, reason: 'too-long' };
  const input = /** @type {HTMLTextAreaElement | null} */ (await waitFor(() => doc.querySelector('textarea[placeholder="コメントを入力"]'), sleep, 2000));
  const signedOut = () => !!doc.querySelector('a[href*="account.nicovideo.jp/login"]');
  if (!input) return { ok: false, reason: signedOut() ? 'not-signed-in' : 'no-input' };
  if (input.disabled || input.readOnly) return { ok: false, reason: 'send-disabled' };
  const inserted = await insertTextIntoChatEditableAsync(input, text, { sleep, allowHidden: true });
  if (!inserted.ok) return { ok: false, reason: ('reason' in inserted && inserted.reason) || 'value-not-set' };
  const btn = await waitFor(() => {
    const b = doc.querySelector('button[aria-label="コメント投稿ボタン"]');
    // 押せないときは見た目だけ変わる(class に cursor_not-allowed)
    return b && !isDisabled(b) && !/cursor_not-allowed/.test(String(b.className)) ? b : null;
  }, sleep, 1500);
  // ログインしていなくても欄には書けて、ボタンだけが押せない(2026-12-28 会社PC・sm9)
  if (!btn) return { ok: false, reason: signedOut() ? 'not-signed-in' : 'send-disabled' };
  /** @type {HTMLElement} */ (btn).click();
  const ok = await waitCleared(() => String(input.value || ''), sleep);
  return ok ? { ok: true } : { ok: false, reason: 'still-in-box' };
}

/**
 * TikTok 動画: 右のコメント欄。閉じていれば吹き出しのボタンで開く。
 * @param {Document} doc
 * @param {string} text
 * @param {Sleep} sleep
 * @returns {Promise<PostResult>}
 */
async function postTiktok(doc, text, sleep) {
  const findEditor = () => {
    for (const el of doc.querySelectorAll('[data-e2e="comment-input"] [contenteditable="true"]')) {
      if (chatInputIsUsable(el)) return el;
    }
    return null;
  };
  let editor = findEditor();
  if (!editor) {
    const icon = [...doc.querySelectorAll('[data-e2e="comment-icon"]')].find((e) => chatInputIsUsable(e));
    if (icon) /** @type {HTMLElement} */ (icon).click();
    editor = await waitFor(findEditor, sleep, 3000);
  }
  if (!editor) {
    return { ok: false, reason: doc.querySelector('[data-e2e="top-login-button"]') ? 'not-signed-in' : 'video-no-comment-box' };
  }
  const box = /** @type {HTMLElement} */ (editor);
  const inserted = await insertTextIntoChatEditableAsync(box, text, { sleep });
  if (!inserted.ok) return { ok: false, reason: ('reason' in inserted && inserted.reason) || 'value-not-set' };
  const btn = await waitFor(() => {
    const b = doc.querySelector('[data-e2e="comment-post"]');
    return b && !isDisabled(b) ? b : null;
  }, sleep, 1500);
  if (!btn) return { ok: false, reason: 'send-disabled' };
  /** @type {HTMLElement} */ (btn).click();
  const ok = await waitCleared(() => String(box.textContent || ''), sleep);
  return ok ? { ok: true } : { ok: false, reason: 'still-in-box' };
}


/** Instagram のコメント入力欄の呼び名(日本語・英語) */
const IG_COMMENT_LABEL = /コメントを追加|add a comment/i;

/** Instagram の投稿・リールの住所から shortcode を取る(/p/<code>/・/reel/<code>/・/reels/<code>/・/<user>/p/<code>/ など) */
const IG_SHORTCODE = /\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/;

/**
 * @param {string | null | undefined} href
 * @returns {string} shortcode。無ければ ''
 */
function igShortcodeOf(href) {
  const m = IG_SHORTCODE.exec(String(href || ''));
  return m ? m[1] : '';
}

/**
 * 欄が入っている投稿のまとまり(開いた投稿の窓、無ければ article、無ければ form)。
 * @param {Element} box
 * @returns {Element}
 */
function igPostContainer(box) {
  return box.closest('[role="dialog"]') || box.closest('article') || box.closest('form') || box.parentElement || box;
}

/**
 * そのまとまりの中のリンクが指す投稿の shortcode。
 * @param {Element} container
 * @returns {Set<string>}
 */
function igContainerCodes(container) {
  /** @type {Set<string>} */
  const codes = new Set();
  for (const a of container.querySelectorAll('a[href]')) {
    const c = igShortcodeOf(a.getAttribute('href'));
    if (c) codes.add(c);
  }
  return codes;
}

/**
 * 欄や窓が見えているか。chatInputIsUsable に加えて、祖先の display:none / visibility:hidden / hidden も見る
 *   (レイアウトの無い試験の DOM では chatInputIsUsable が大きさを見ないため)。
 * @param {Element} el
 * @returns {boolean}
 */
function igShown(el) {
  if (!chatInputIsUsable(el)) return false;
  const view = el.ownerDocument && el.ownerDocument.defaultView;
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    if (e.hasAttribute('hidden') || e.getAttribute('aria-hidden') === 'true') return false;
    if (view && typeof view.getComputedStyle === 'function') {
      const cs = view.getComputedStyle(e);
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    }
  }
  return true;
}

/**
 * Instagram の、いま開いている投稿のコメント入力欄を選ぶ。
 *   別の投稿へ書かない: 見えている欄だけを見て、コメント欄を持つ開いた投稿の窓([role="dialog"])があればその中だけを見る。
 *     住所の shortcode が分かるときは、その投稿のリンクを含むまとまりの欄だけを選ぶ。1つに決まらなければ書かない。
 * @param {Document} doc
 * @returns {{ box: HTMLElement | null, ambiguous: boolean, hiddenOnly: boolean }}
 */
function findInstagramBox(doc) {
  const all = [...doc.querySelectorAll('textarea, [contenteditable="true"]')].filter((el) =>
    IG_COMMENT_LABEL.test((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('placeholder') || '')),
  );
  const dialogs = [...doc.querySelectorAll('[role="dialog"]')].filter((d) => igShown(d));
  const dialogHasBox = dialogs.some((d) => all.some((el) => d.contains(el)));
  const inScope = dialogHasBox ? all.filter((el) => dialogs.some((d) => d.contains(el))) : all;
  const usable = inScope.filter((el) => igShown(el));
  if (!usable.length) return { box: null, ambiguous: false, hiddenOnly: inScope.length > 0 };
  const want = igShortcodeOf(doc.defaultView && doc.defaultView.location ? doc.defaultView.location.href : '');
  if (want) {
    const matched = usable.filter((el) => igContainerCodes(igPostContainer(el)).has(want));
    if (matched.length === 1) return { box: /** @type {HTMLElement} */ (matched[0]), ambiguous: false, hiddenOnly: false };
    if (matched.length > 1) return { box: null, ambiguous: true, hiddenOnly: false };
    // どのまとまりも住所の投稿を指していない。欄が1つだけで、別の投稿を指してもいなければそれを使う
    if (usable.length === 1 && igContainerCodes(igPostContainer(usable[0])).size === 0) {
      return { box: /** @type {HTMLElement} */ (usable[0]), ambiguous: false, hiddenOnly: false };
    }
    return { box: null, ambiguous: true, hiddenOnly: false };
  }
  if (usable.length === 1) return { box: /** @type {HTMLElement} */ (usable[0]), ambiguous: false, hiddenOnly: false };
  return { box: null, ambiguous: true, hiddenOnly: false };
}

/**
 * Instagram: 投稿・リールのコメント入力欄へ書き、同じ form の「投稿」を押す。
 *   ログインしていないページには入力欄が無く、同じ場所がログインへのリンク(source=post_comment_input)になる(2026-12-27 headless の実ページで確認)。
 *   関係ないボタンを押さない: 欄が form の中に無ければ押さない。隠れた欄には書かない(allowHidden を付けない)。
 * @param {Document} doc
 * @param {string} text
 * @param {Sleep} sleep
 * @returns {Promise<PostResult>}
 */
async function postInstagram(doc, text, sleep) {
  /** @type {{ box: HTMLElement | null, ambiguous: boolean, hiddenOnly: boolean }} */
  let found = { box: null, ambiguous: false, hiddenOnly: false };
  const find = () => (found = findInstagramBox(doc)).box;
  // リールは、コメントボタンを押すまで入力欄が無い
  const opener = !find() && isIgReelsUrl(doc.location?.href) ? igReelCommentButton(doc) : null;
  opener?.click();
  await waitFor(find, sleep, opener ? 5000 : 2000);
  const box = found.box;
  if (!box) {
    if (found.ambiguous) return { ok: false, reason: 'no-input' };
    if (found.hiddenOnly) return { ok: false, reason: 'input-hidden' };
    const signedOut = doc.querySelector('a[href*="source=post_comment_input"], a[href^="/accounts/login"]');
    return { ok: false, reason: signedOut ? 'not-signed-in' : 'video-no-comment-box' };
  }
  const form = box.closest('form');
  if (!form) return { ok: false, reason: 'send-disabled' };
  const readText = () => (box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement ? String(box.value || '') : String(box.textContent || ''));
  const inserted = await insertTextIntoChatEditableAsync(box, text, { sleep });
  if (!inserted.ok) return { ok: false, reason: ('reason' in inserted && inserted.reason) || 'value-not-set' };
  const btn = await waitFor(() => {
    const cands = [...form.querySelectorAll('button, [role="button"]')];
    const b = cands.find((c) => /^(投稿(する)?|Post)$/i.test(String(c.textContent || '').trim()))
      || cands.find((c) => c.getAttribute('type') === 'submit');
    return b && !isDisabled(b) ? b : null;
  }, sleep, 1500);
  if (!btn) return { ok: false, reason: 'send-disabled' };
  /** @type {HTMLElement} */ (btn).click();
  const ok = await waitCleared(readText, sleep);
  return ok ? { ok: true } : { ok: false, reason: 'still-in-box' };
}

/**
 * 動画のコメント欄へ 1 件書く。
 * @param {Document} doc
 * @param {string | null | undefined} service videoIdentity の service
 * @param {string} text
 * @param {{ sleep?: Sleep }} [opts]
 * @returns {Promise<PostResult>}
 */
export async function postVideoComment(doc, service, text, opts = {}) {
  const t = String(text || '').trim();
  if (!t) return { ok: false, reason: 'empty' };
  if (!canPostVideoComment(service)) return { ok: false, reason: 'video-no-comment-box' };
  const sleep = opts.sleep || defaultSleep;
  return withRevealedVenueOfficialComposer(doc, async () => {
    if (service === 'youtube') return postYoutube(doc, t, sleep);
    if (service === 'niconico') return postNiconico(doc, t, sleep);
    if (service === 'instagram') return postInstagram(doc, t, sleep);
    return postTiktok(doc, t, sleep);
  });
}

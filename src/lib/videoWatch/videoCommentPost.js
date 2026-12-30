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

import { chatInputIsUsable, clearChatEditableAsync, insertTextIntoChatEditableAsync } from '../chat/slateEditableInsert.js';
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

/**
 * Instagram のパスから shortcode を取る(/p/<code>/・/reel/<code>/・/reels/<code>/・/<user>/p/<code>/・コメント /c/<番号>/)
 * @param {string} path
 */
function igCodeFromPath(path) {
  const m = /^\/(?:(?:[A-Za-z0-9._]{1,30})\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)(?:\/c\/\d+(?:\/r\/\d+)?)?\/?$/.exec(path);
  const direct = /^\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)(?:\/c\/\d+(?:\/r\/\d+)?)?\/?$/.exec(path);
  const found = direct || m;
  if (!found) return '';
  // /reels/audio/<番号>/ はリールの音源で、投稿ではない
  if (found[1] === 'reels' && found[2] === 'audio') return '';
  return found[2];
}

/**
 * リンクが指す Instagram の投稿。パスだけを見て、? と # の後ろは見ない。
 * 相対リンクと Instagram 自身の住所だけを数える。
 * @param {string | null | undefined} href
 * @returns {string}
 */
function igShortcodeOf(href) {
  const h = String(href || '').trim();
  if (!h) return '';
  // 先頭に / の無い相対リンクは、今のページからの相対になるので根拠にしない
  if (!h.startsWith('/') && !/^https?:\/\//i.test(h)) return '';
  try {
    const u = new URL(h, 'https://www.instagram.com/');
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    if (u.username || u.password || u.port) return '';
    if (u.hostname !== 'www.instagram.com' && u.hostname !== 'instagram.com') return '';
    return igCodeFromPath(u.pathname);
  } catch {
    return '';
  }
}

/**
 * いま開いているページのパスが示す投稿。
 * @param {Document} doc
 * @returns {string}
 */
function igPageCode(doc) {
  try {
    const u = new URL(String(doc.defaultView?.location?.href || doc.location?.href || ''));
    return u.protocol === 'https:' || u.protocol === 'http:' ? igCodeFromPath(u.pathname) : '';
  } catch {
    return '';
  }
}

/**
 * 欄が入っている投稿のまとまり(開いた投稿の窓、無ければ article)。
 *   どちらも無ければ form から親へたどり、投稿のリンクを含む最初の要素にする。
 *   2026-12-30 の実ページ(投稿・リール)は article も dialog も無く、日時のリンクは入力欄の form の外側の div にあった。
 * @param {Element} box
 * @returns {Element}
 */
function igPostContainer(box) {
  const boundary = box.closest('[role="dialog"]') || box.closest('article');
  if (boundary) return boundary;
  const base = box.closest('form') || box.parentElement || box;
  const doc = box.ownerDocument;
  for (let e = /** @type {Element | null} */ (base); e && e !== doc.body && e !== doc.documentElement; e = e.parentElement) {
    if (igContainerCodes(e).size) return e;
  }
  return base;
}

/**
 * そのまとまりの中のリンクが指す投稿の shortcode。
 * @param {Element} container
 * @returns {Set<string>}
 */
function igContainerCodes(container, includeUntimed = false) {
  /** @type {Set<string>} */
  const codes = new Set();
  for (const a of container.querySelectorAll('a[href]')) {
    // 追憶自身の会場にあるリンクは、どの投稿の欄かの根拠にしない
    if (a.closest('#nlsb-venue-root')) continue;
    // 投稿自身の日時リンクだけを根拠にする。隠れたリンクとコメント form の中のリンクは数えない
    if (!includeUntimed && !a.querySelector('time')) continue;
    if (a.closest('form')) continue;
    if (!igShown(a)) continue;
    const c = igShortcodeOf(a.getAttribute('href'));
    if (c) codes.add(c);
  }
  return codes;
}

/**
 * 欄が、いま開いている投稿1件だけのまとまりにあるか。
 * 欄を選ぶとき・「投稿」を押す直前・送信後の確認は、すべてこの判定を使う。
 * @param {Element} el
 * @param {string} code
 * @returns {boolean}
 */
function igIsOpenPostBox(el, code, includeUntimed = false) {
  if (!code || !el.isConnected) return false;
  if (igPageCode(el.ownerDocument) !== code) return false;
  const codes = igContainerCodes(igPostContainer(el), includeUntimed);
  return codes.size === 1 && codes.has(code);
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
 *     住所の投稿1件だけを指すまとまりの欄を選ぶ。住所に投稿の番号が無いときや、1つに決まらなければ書かない。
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
  const want = igPageCode(doc);
  if (!want) return { box: null, ambiguous: true, hiddenOnly: false };
  const matched = usable.filter((el) => igIsOpenPostBox(el, want));
  if (matched.length === 1) return { box: /** @type {HTMLElement} */ (matched[0]), ambiguous: false, hiddenOnly: false };
  // 住所の投稿だと確かめられない欄には書かない
  return { box: null, ambiguous: true, hiddenOnly: false };
}

/** 会場と横の欄の両方から来ても、同じページの Instagram へ同時に送らない */
/** @type {WeakSet<Document>} */
const IG_SENDING = new WeakSet();
/** 追憶が書いたが、押す前に止めて欄に残った文(利用者の下書きとは分ける) */
/** @type {WeakMap<Element, string>} */
const IG_UNSENT = new WeakMap();

/** @param {string} s */
const igNorm = (s) => String(s || '').replace(/[\u200B\uFEFF]/g, '').replace(/\s+/g, ' ').trim();

/** @param {Element} box */
function igReadText(box) {
  if (box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement) return String(box.value || '');
  if (!box.querySelector('[data-slate-placeholder]')) return String(box.textContent || '');
  const clone = /** @type {Element} */ (box.cloneNode(true));
  for (const ph of clone.querySelectorAll('[data-slate-placeholder]')) ph.remove();
  return String(clone.textContent || '');
}

/** textarea の値を React にも伝わる形で変える。
 * @param {HTMLTextAreaElement} box
 * @param {string} value
 */
function igSetTextarea(box, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  if (setter) setter.call(box, value);
  else box.value = value;
  const view = box.ownerDocument.defaultView;
  if (view) box.dispatchEvent(new view.Event('input', { bubbles: true }));
}

/** 押す前にやめたとき、自分が書いた文だけを取り除く。利用者が書き直した文には触らない。
 * @param {HTMLElement} box
 * @param {string} text
 * @param {Sleep} sleep
 * @param {{ partial?: boolean, original?: string }} [opts]
 */
async function igDropUnsent(box, text, sleep, opts = {}) {
  const now = igNorm(igReadText(box));
  const want = igNorm(text);
  if (!now) {
    // 最初から利用者が同じ文を書いていた場合でも、利用者が消した文は戻さない
    return;
  }
  // 最初からあった利用者の下書きがそのまま残っていれば、消したり入れ直したりしない(メンションなどの書式も残す)
  if (opts.original && now === igNorm(opts.original)) {
    IG_UNSENT.delete(box);
    return;
  }
  const partial = !!opts.partial && (want.startsWith(now) || now === want + want);
  if (now !== want && !partial) return;
  if (box instanceof HTMLTextAreaElement && box.isConnected) {
    igSetTextarea(box, opts.original || '');
    if (opts.original) {
      IG_UNSENT.delete(box);
      return;
    }
  } else if (box.isConnected) {
    await clearChatEditableAsync(box, sleep);
    if (opts.original && box.isConnected && !igNorm(igReadText(box))) {
      await insertTextIntoChatEditableAsync(box, opts.original, { sleep, allowHidden: true });
    }
  }
  const left = igNorm(igReadText(box));
  if (left && left === now) IG_UNSENT.set(box, left);
  else IG_UNSENT.delete(box);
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
  const startCode = igPageCode(doc);
  // 投稿の番号が無い住所(/reels/ や一覧)では、どこへ送るか決められない
  if (!startCode) {
    const signedOut = doc.querySelector('a[href*="source=post_comment_input"], a[href^="/accounts/login"]');
    return { ok: false, reason: signedOut ? 'not-signed-in' : 'no-input' };
  }
  const moved = () => igPageCode(doc) !== startCode;
  /** @type {{ box: HTMLElement | null, ambiguous: boolean, hiddenOnly: boolean }} */
  let found = { box: null, ambiguous: false, hiddenOnly: false };
  const find = () => (found = findInstagramBox(doc)).box;
  // リールは、コメントボタンを押すまで入力欄が無い
  const opener = !find() && isIgReelsUrl(doc.location?.href) ? igReelCommentButton(doc) : null;
  opener?.click();
  await waitFor(() => (moved() ? doc.documentElement : find()), sleep, opener ? 5000 : 2000);
  if (moved()) return { ok: false, reason: 'video-page-changed' };
  const box = found.box;
  if (!box) {
    if (found.ambiguous) return { ok: false, reason: 'no-input' };
    if (found.hiddenOnly) return { ok: false, reason: 'input-hidden' };
    const signedOut = doc.querySelector('a[href*="source=post_comment_input"], a[href^="/accounts/login"]');
    return { ok: false, reason: signedOut ? 'not-signed-in' : 'video-no-comment-box' };
  }
  const form = box.closest('form');
  if (!form) return { ok: false, reason: 'send-disabled' };
  const readText = () => igReadText(box);
  const beforeRaw = readText();
  const before = igNorm(beforeRaw);
  const ownUnsent = IG_UNSENT.has(box) && before === igNorm(IG_UNSENT.get(box) || '');
  if (before && before !== igNorm(text) && !ownUnsent) return { ok: false, reason: 'video-existing-draft' };
  // 利用者が最初から同じ文を書いていたなら、押す前にやめたときにその下書きを戻す
  const original = before && !ownUnsent ? beforeRaw : '';

  /** 押す直前まで、同じ投稿の同じ欄が見えていて、送る文が入っているかを確かめる */
  const targetProblem = () => {
    if (moved()) return 'video-page-changed';
    if (!box.isConnected || !igShown(box)) return 'input-hidden';
    if (!igIsOpenPostBox(box, startCode)) return 'video-page-changed';
    if (box.closest('form') !== form || findInstagramBox(doc).box !== box) return 'no-input';
    return '';
  };

  let clicked = false;
  let insertionFailed = true;
  try {
    // 利用者の下書きが同じ文なら、書き換えずにそのまま使う
    /** @type {Awaited<ReturnType<typeof insertTextIntoChatEditableAsync>>} */
    const inserted = original ? { ok: true, via: 'value' } : await insertTextIntoChatEditableAsync(box, text, { sleep });
    if (!inserted.ok) {
      const problem = targetProblem();
      return { ok: false, reason: problem || ('reason' in inserted && inserted.reason) || 'value-not-set' };
    }
    insertionFailed = false;
    IG_UNSENT.delete(box);
    const btn = await waitFor(() => {
      if (moved()) return doc.documentElement;
      const cands = [...form.querySelectorAll('button, [role="button"]')];
      const b = cands.find((c) => /^(投稿(する)?|Post)$/i.test(String(c.textContent || '').trim()))
        || cands.find((c) => c.getAttribute('type') === 'submit');
      return b && !isDisabled(b) ? b : null;
    }, sleep, 1500);
    const problem = targetProblem();
    if (problem) return { ok: false, reason: problem };
    const now = igNorm(readText());
    // こちらが押す前に欄が空になった。利用者が Instagram 側で送った可能性がある
    if (!now) return { ok: false, reason: 'video-send-unconfirmed' };
    if (now !== igNorm(text)) return { ok: false, reason: 'video-existing-draft' };
    if (!btn || !form.contains(btn)) return { ok: false, reason: 'send-disabled' };
    if (!igShown(btn)) return { ok: false, reason: 'input-hidden' };

    clicked = true;
    try {
      /** @type {HTMLElement} */ (btn).click();
    } catch {
      return { ok: false, reason: 'video-send-unconfirmed' };
    }

    // 押したあとは押し直さない。同じ投稿の欄が空になったときだけ、送れたとする
    for (let t = 0; t <= 4000; t += 200) {
      await sleep(200);
      if (moved()) return { ok: false, reason: 'video-send-unconfirmed' };
      if (box.isConnected) {
        // 押した同じ欄が残り、住所の投稿も変わらず、欄が空なら送れたとする。
        // 関連リンクが後から増えても、同じ欄が空になったことは送信の証拠として扱う
        if (!igNorm(readText())) return { ok: true };
        if (!igIsOpenPostBox(box, startCode)) return { ok: false, reason: 'video-send-unconfirmed' };
      } else {
        // Instagram が送信後に同じ投稿の欄を作り直すことがある。
        // 同じ投稿1件だけだと確かめられる欄だけを見る
        const next = findInstagramBox(doc).box;
        if (next) {
          if (igIsOpenPostBox(next, startCode, true) && !igNorm(igReadText(next))) return { ok: true };
        }
      }
    }
    return { ok: false, reason: 'video-send-unconfirmed' };
  } finally {
    if (!clicked) await igDropUnsent(box, text, sleep, { partial: insertionFailed, original });
  }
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
  // Instagram の会場と横の欄は、どちらも yt-venue-inline.js の同じ入口から送る。
  // 送信中なら、送信中の会場の表示に触らず断る。
  if (service === 'instagram') {
    if (IG_SENDING.has(doc)) return { ok: false, reason: 'video-send-busy' };
    IG_SENDING.add(doc);
    try {
      return await withRevealedVenueOfficialComposer(doc, () => postInstagram(doc, t, sleep));
    } finally {
      IG_SENDING.delete(doc);
    }
  }
  return withRevealedVenueOfficialComposer(doc, async () => {
    if (service === 'youtube') return postYoutube(doc, t, sleep);
    if (service === 'niconico') return postNiconico(doc, t, sleep);
    return postTiktok(doc, t, sleep);
  });
}

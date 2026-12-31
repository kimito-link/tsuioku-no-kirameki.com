// tcPageInfo.js — ツイキャスの配信ページに出ている数と配信の情報を読む(ページの文字を読むだけ・通信しない)
// @layer L1 — DOM の読み取り(書き込みなし)
//
// 形は 2026-11-12 の PC 実測(本物・ログインなし):
//   - 現在/累計の視聴者: #viewer-counter .tw-fraction の「3485/67462」(左=現在・右=累計・4秒おきに変わる)
//   - コメント数: #comment-count a > span(配信全体の公式の数)
//   - 開始時刻: #updatetimer[data-started-at](ms)。data-live-type が配信中は live・終わると movie
//   - 配信者: #comment-list-app の data-broadcaster-name / -profile-image、data-account-type="not_logged_in" で未ログイン
//   - 題: meta og:title(テロップは og:description)
//   ページの数はそのまま使う(推定は出さない)。読めない数は入れない。

import { isTcUser, safeTcImageUrl } from './tcParse.js';
import { parseFollowerCountText } from '../platform/followerCountSample.js';

/**
 * 録画ページがメンバーシップ限定の鍵で閉じているか(入会していない人には動画もコメントも出ない)。
 *   形は 2026-12-04 の PC 実測(本物・ログインなし): main の .tw-player-page-lock-membership-gate(中に「メンバーシップ限定」)。
 *   このときページ自身のコメント一覧(userajax.php?c=list)は {"comments":[]} を返す。見られる録画には無い。
 * @param {ParentNode | null | undefined} doc
 */
export function tcMovieMembersOnly(doc) {
  return !!doc?.querySelector?.('.tw-player-page-lock-membership-gate');
}

/**
 * 録画ページが合言葉の鍵で閉じているか。形は 2026-12-31 の PC 実測(本物・ログインなし)。一覧(c=list)は {"comments":[]} を返す。
 * @param {ParentNode | null | undefined} doc
 */
export function tcMoviePasscodeLocked(doc) {
  return !!doc?.querySelector?.('.tw-player-page-lock-empty-state input[name="password"]');
}

/** 「3,485」→ 3485(数でなければ null) @param {unknown} s */
export function tcIntOf(s) {
  const t = String(s ?? '').replace(/[,，\s]/g, '');
  if (!/^\d{1,12}$/.test(t)) return null;
  return Number(t);
}

/** 「3485/67462」→ { current, total }(形が違えば null) @param {unknown} s */
export function tcFractionOf(s) {
  const m = /^\s*([\d,]{1,15})\s*\/\s*([\d,]{1,15})\s*$/.exec(String(s ?? ''));
  if (!m) return null;
  const current = tcIntOf(m[1]);
  const total = tcIntOf(m[2]);
  return current == null || total == null ? null : { current, total };
}

/**
 * ツイキャスの配信・録画ページに表示されている MP（ムービーポイント）を DOM から読む。
 * 読めないときは null（推定しない）。
 * @param {ParentNode | null | undefined} doc
 * @returns {number | null}
 */
export function tcMpFromDoc(doc) {
  if (!doc || typeof doc.querySelector !== 'function') return null;
  const directSels = [
    '[data-mp]',
    '.tw-movie-mp',
    '.tw-player-mp',
    '[class*="movie-point" i]',
    '[class*="mp-count" i]',
    '[class*="mp-value" i]',
  ];
  for (const sel of directSels) {
    try {
      const el = doc.querySelector(sel);
      if (!el) continue;
      const attr = tcIntOf(el.getAttribute?.('data-mp'));
      if (attr != null) return attr;
      const m = /(?:^|\bMP\s*)([\d,]{1,12})\b/i.exec(String(el.textContent || '').replace(/\s+/g, ' ').trim());
      if (m) {
        const n = tcIntOf(m[1]);
        if (n != null) return n;
      }
    } catch { /* 次の候補 */ }
  }
  try {
    const scope = doc.querySelector('.tw-player-meta, .tw-movie-info, .tw-player-footer, main') || doc;
    const nodes = scope.querySelectorAll('a, button, span, div');
    for (let i = 0; i < Math.min(nodes.length, 250); i += 1) {
      const t = String(nodes[i]?.textContent || '').replace(/\s+/g, ' ').trim();
      if (t.length > 24) continue;
      const m = /^MP\s*[:：]?\s*([\d,]{1,12})$/i.exec(t);
      if (m) {
        const n = tcIntOf(m[1]);
        if (n != null) return n;
      }
    }
  } catch { /* 読めなければ null */ }
  return null;
}

/**
 * @param {Document} doc
 * @param {string} user
 * @returns {{ title: string, telop: string, name: string, iconUrl: string, startedAtMs: number, liveType: string,
 *   viewers: number | null, signedOut: boolean | null, movieId: string, stats: Record<string, number> }}
 */
export function readTcPageInfo(doc, user) {
  const q = (/** @type {string} */ sel) => {
    try {
      return doc.querySelector(sel);
    } catch {
      return null;
    }
  };
  const meta = (/** @type {string} */ prop) => String(q(`meta[property="${prop}"]`)?.getAttribute('content') || '').trim();
  const app = q('#comment-list-app');
  const timer = q('#updatetimer');
  const frac = tcFractionOf(q('#viewer-counter .tw-fraction')?.textContent);
  const movieId = String(app?.getAttribute('data-movie-id') || '') || /\/movie\/(\d{1,20})/.exec(String(doc.location?.href || ''))?.[1] || '';
  // 録画のページには #viewer-counter・#comment-count が無く、「総視聴者: 206」の印と、この録画のコメント一覧へのリンクに数がある(2026-12-29 実測)
  const total = frac ? frac.total : tcIntOf(/^(?:総視聴者|total view\w*)\s*[:：]\s*([\d,]+)$/i.exec(String(q('.tw-player-meta__status_item[aria-label^="総視聴者"], .tw-player-meta__status_item[aria-label^="Total view" i]')?.getAttribute('aria-label') || '').trim())?.[1]);
  const comments = tcIntOf(q('#comment-count a > span')?.textContent) ?? (/^\d{1,20}$/.test(movieId) ? tcIntOf(q(`a[href$="/moviecomment/${movieId}"] > span`)?.textContent) : null);
  const mp = tcMpFromDoc(doc);
  const started = Number(timer?.getAttribute('data-started-at'));
  /** @type {Record<string, number>} */
  const stats = {};
  if (total != null) stats.totalViews = total;
  if (comments != null) stats.commentTotal = comments;
  if (mp != null) stats.moviePoint = mp;
  // 配信者の名前は comment-list-app の印が確か(同じページの題に「(@id) さんのライブ」が付く)
  const sameUser = String(app?.getAttribute('data-broadcaster-screen-name') || app?.getAttribute('data-broadcaster-id') || '').toLowerCase();
  const own = !sameUser || sameUser === String(user || '').toLowerCase();
  const accountType = String(app?.getAttribute('data-account-type') || '');
  const mid = String(app?.getAttribute('data-movie-id') || '');
  return {
    title: meta('og:title').slice(0, 200),
    telop: meta('og:description').slice(0, 200),
    name: own ? String(app?.getAttribute('data-broadcaster-name') || '').trim().slice(0, 120) : '',
    iconUrl: own ? safeTcImageUrl(app?.getAttribute('data-broadcaster-profile-image')) : '',
    startedAtMs: Number.isFinite(started) && started > 1e12 ? Math.floor(started) : 0,
    liveType: String(timer?.getAttribute('data-live-type') || '').slice(0, 20),
    viewers: frac ? frac.current : null,
    signedOut: accountType ? accountType === 'not_logged_in' : null,
    movieId: /^\d{1,20}$/.test(mid) ? mid : '',
    stats,
  };
}

/**
 * ページの上の欄のサポーター数が、どの配信者のものかを示す印(配信者の id・小文字)。
 *   #comment-list-app の data-broadcaster-screen-name と、欄の「サポーター」のリンク先 /<user>/backers/(2026-12-18 実測)。
 *   ページ内で配信者を移った直後は、どちらもまだ前の配信者を指していることがある。印が無ければ [](決めつけない)。
 * @param {ParentNode | null | undefined} doc
 * @returns {string[]}
 */
export function tcFollowerOwnerMarks(doc) {
  /** @type {string[]} */
  const marks = [];
  const add = (/** @type {unknown} */ raw) => {
    let s = String(raw ?? '').trim();
    try {
      s = decodeURIComponent(s);
    } catch {
      /* そのまま */
    }
    if (s) marks.push(s.toLowerCase());
  };
  try {
    add(doc?.querySelector?.('#comment-list-app')?.getAttribute('data-broadcaster-screen-name'));
    /** @type {ArrayLike<Element>} */
    const links = doc?.querySelectorAll?.('.tw-user-nav-stat a[href*="/backers"], .tw-user-nav2-secondary-item a[href*="/backers"], a.tw-user-nav2-secondary-item[href*="/backers"]') || [];
    for (const a of Array.from(links).slice(0, 4)) add(/^\/([^/?#]+)\/backers\/?(?:[?#]|$)/.exec(String(a.getAttribute('href') || ''))?.[1]);
  } catch {
    /* 印が読めなければ [] */
  }
  return marks;
}

/**
 * 配信者のサポーターランキング(/<user>/supporter・サーバーが描いた HTML)→ 公式の順位表の行。
 *   形は 2026-11-12 の PC 実測(ログインなし・fetch で同じ行が読める):
 *   上位3人 section.tw-top-supporters > div.tw-top-supporter[data-rank]・4位から div.tw-supporter-row(.tw-supporter-number)。
 *   数は .tw-supporter-point-stat-current(「現在のレベルのアイテムスコア」・この順で並ぶ)と -total(累計スコア)。
 *   見出し .tw-supporter-ranking-summary-title は「現在のレベル: 85」。
 * @param {ParentNode} doc
 * @returns {{ level: number | null, rows: { rank: number, name: string, xp: number, total: number | null, iconUrl: string, login: string }[] }}
 */
export function parseTcSupporterDoc(doc) {
  /** @type {{ rank: number, name: string, xp: number, total: number | null, iconUrl: string, login: string }[]} */
  const rows = [];
  const all = (/** @type {string} */ sel) => {
    try {
      return Array.from(doc.querySelectorAll(sel));
    } catch {
      return [];
    }
  };
  const cells = [...all('section.tw-top-supporters .tw-top-supporter'), ...all('.tw-supporter-ranking .tw-supporter-row')];
  for (const el of cells) {
    // 空き枠(サポーターが3人未満のとき公式ページは data-is-empty="true" の「0・-」の枠を出す)は人ではないので並べない(2026-11-12 PC 実測)
    if (el.getAttribute('data-is-empty') === 'true' || el.querySelector('[data-is-empty="true"]')) continue;
    const rank = tcIntOf(el.getAttribute('data-rank') || el.querySelector('.tw-supporter-number')?.textContent);
    const name = String(el.querySelector('.tw-supporter-user-name span, .tw-supporter-user-name')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const xp = tcIntOf(el.querySelector('.tw-supporter-point-stat-current')?.textContent);
    // 1件の形が違っても、その行だけ捨てる(AGENTS.md §3.6)
    if (rank == null || rank < 1 || !name || name === '-' || xp == null) continue;
    const link = el.querySelector('a.tw-user-name-icon[data-user-id]') || el.querySelector('[data-user-id]');
    const login = String(link?.getAttribute('data-user-id') || '').trim().slice(0, 60);
    const img = String(el.querySelector('a.tw-user-name-icon img, img.tw-user-name-icon, img')?.getAttribute('src') || '');
    rows.push({ rank, name, xp, total: tcIntOf(el.querySelector('.tw-supporter-point-stat-total')?.textContent), iconUrl: safeTcImageUrl(img), login: /^(?:[a-z]{1,3}:)?[A-Za-z0-9_]{1,40}$/.test(login) ? login : '' });
    if (rows.length >= 100) break;
  }
  rows.sort((a, b) => a.rank - b.rank);
  const m = /(\d{1,4})/.exec(String(all('.tw-supporter-ranking-summary-title')[0]?.textContent || ''));
  return { level: m ? Number(m[1]) : null, rows };
}

/** サポーターランキングのページの URL(0 ページ目) @param {string} user */
export function tcSupporterUrl(user) {
  return /^(?:[a-z]{1,3}:)?[a-z0-9_]{1,40}$/i.test(String(user || '')) ? `https://twitcasting.tv/${String(user).toLowerCase()}/supporter` : '';
}

/**
 * 視聴者の公開プロフィールページの URL（ログイン不要）。匿名仮 ID（c:tw*・twitcastinguest・予約語）は ''。
 * @param {unknown} user
 */
export function tcUserProfileUrl(user) {
  const s = String(user || '').trim().replace(/^@/, '').toLowerCase();
  if (!isTcUser(s) || s === 'twitcastinguest' || /^c:tw\d{1,3}$/.test(s)) return '';
  return `https://twitcasting.tv/${encodeURIComponent(s).replace(/%3A/gi, ':')}`;
}

/**
 * ツイキャス公開プロフィール HTML（https://twitcasting.tv/<screen>）から、本人照合のうえサポーター数を読む。
 *   実測（2026-12-18・ログイン不要）:
 *     `<a href="/<screen>/backers/">サポーター<span class='tw-user-nav-list-count'>28,807.0k</span></a>`
 *     英語 UI: `<a href="/<screen>/backers/">Fans<span class='tw-user-nav-list-count'>28,807.0k</span></a>`
 *   リンク先の user が問い合わせた expectedUser と一致しない場合は別人扱いとして null（数は作らない）。
 * @param {unknown} html
 * @param {unknown} expectedUser
 * @returns {number | null}
 */
export function supporterCountFromTcProfileHtml(html, expectedUser) {
  const body = typeof html === 'string' ? html : '';
  const want = String(expectedUser || '').trim().replace(/^@/, '').toLowerCase();
  if (!body || !isTcUser(want) || want === 'twitcastinguest' || /^c:tw\d{1,3}$/.test(want)) return null;
  // 1) 新ナビ: <a href="/<user>/backers/">...<span class='tw-user-nav-list-count'>...</span></a>
  const backersRe = /<a\b[^>]*\bhref=["']\/([^/"'?#]+)\/backers\/?(?:[?#][^"']*)?["'][^>]*>([\s\S]{0,400}?)<\/a>/gi;
  let m;
  while ((m = backersRe.exec(body)) !== null) {
    let hrefUser = m[1];
    try { hrefUser = decodeURIComponent(hrefUser); } catch { /* そのまま */ }
    if (hrefUser.trim().toLowerCase() !== want) continue;
    const countSpan = /class=["'][^"']*tw-user-nav-list-count[^"']*["'][^>]*>([^<]{1,40})</i.exec(m[2]);
    const rawText = countSpan ? countSpan[1] : m[2].replace(/<[^>]+>/g, ' ');
    const parsed = parseFollowerCountText(rawText);
    if (parsed && Number.isInteger(parsed.count) && parsed.count >= 0) return parsed.count;
  }
  // 2) 旧ナビ（.tw-user-nav-stat）のフォールバック。本人のページである印を必ず確認する
  const bcAttr = /\bdata-broadcaster-(?:screen-name|id)=["']([^"']+)["']/i.exec(body);
  const navUser = /class=["'][^"']*tw-user-nav2-user[^"']*["'][^>]*href=["']\/([^/"'?#]+)["']/i.exec(body);
  let claimed = (bcAttr?.[1] || navUser?.[1] || '').trim();
  try { claimed = decodeURIComponent(claimed); } catch { /* そのまま */ }
  if (claimed.toLowerCase() !== want) return null;
  const statBlock = /class=["'][^"']*tw-user-nav-stat[^"']*["'][^>]*>([\s\S]{0,1500}?)<\/ul>/i.exec(body);
  if (statBlock) {
    const liRe = /<li\b[^>]*>([\s\S]{0,300}?)<\/li>/gi;
    let li;
    while ((li = liRe.exec(statBlock[1])) !== null) {
      const text = li[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 60 || !text.includes('サポーター') || text.includes('サポート中')) continue;
      const parsed = parseFollowerCountText(text);
      if (parsed && Number.isInteger(parsed.count) && parsed.count >= 0) return parsed.count;
    }
  }
  return null;
}

/**
 * 放送開始からのコメント一覧(配信中でも読める・ログイン不要・2026-11-16 PC 実測):
 *   GET /<user>/moviecomment/<movieId>-<page>(page 0 が最新・1ページ20件・古い方へ進む)。
 *   範囲外・読めない配信は .tw-empty-state(「Comments are not available for this video」)でコメント0件。
 *   ★ログインなしで読めるのは最新から51ページ(約1020件)まで。コメントが数千件の配信では page 1 以降が読めず page 0 だけのこともある
 *   (1,147件・1,882件の配信は51ページまで、4,109件・9,364件の配信は page 0 だけ・2026-11-16 実測。ログイン中に増えるかは未確認)。
 * @param {string} user @param {string} movieId @param {number} page
 */
export function tcMovieCommentUrl(user, movieId, page) {
  const u = String(user || '').toLowerCase();
  const p = Number(page);
  if (!/^(?:[a-z]{1,3}:)?[a-z0-9_]{1,40}$/.test(u) || !/^\d{1,20}$/.test(String(movieId || '')) || !Number.isInteger(p) || p < 0) return '';
  return `https://twitcasting.tv/${u}/moviecomment/${movieId}-${p}`;
}

/**
 * コメント一覧のページ → ソケットと同じ形の生データ(parseTcEvent にそのまま渡せる)。壊れた1件だけ捨てる。
 *   1件: .tw-comment-history-item[data-comment-id] > __content__text(本文)・__details__user-link(href=/<screen>・名前)・
 *        img.tw-comment-history-item__user__icon・time[datetime]。匿名は href=/c:tw1〜3。
 * @param {Document} doc
 * @returns {{ rows: Record<string, any>[], empty: boolean }}
 */
export function parseTcMovieCommentDoc(doc) {
  /** @type {Record<string, any>[]} */
  const rows = [];
  /** @type {Element[]} */
  let items = [];
  try {
    items = Array.from(doc.querySelectorAll('.tw-comment-history-item[data-comment-id]'));
  } catch {
    items = [];
  }
  for (const el of items) {
    const id = String(el.getAttribute('data-comment-id') || '');
    if (!/^\d{1,20}$/.test(id)) continue;
    const message = String(el.querySelector('.tw-comment-history-item__content__text')?.textContent || '').replace(/\s+/g, ' ').trim();
    const link = el.querySelector('.tw-comment-history-item__details__user-link') || el.querySelector('.tw-comment-history-item__info__user a[href]');
    let screen = String(link?.getAttribute('href') || '').replace(/^\/+/, '').split(/[/?#]/)[0];
    try {
      screen = decodeURIComponent(screen);
    } catch {
      screen = '';
    }
    if (!message || !/^(?:[a-z]{1,3}:)?[A-Za-z0-9_]{1,40}$/.test(screen)) continue;
    const name = String(link?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const img = String(el.querySelector('img.tw-comment-history-item__user__icon')?.getAttribute('src') || '');
    const createdAt = Date.parse(String(el.querySelector('time[datetime]')?.getAttribute('datetime') || ''));
    rows.push({
      type: 'comment',
      id: Number(id),
      message,
      createdAt: Number.isFinite(createdAt) ? createdAt : 0,
      author: { id: screen, name: name || screen, screenName: screen, profileImage: img },
      isAnonymous: /^c:tw\d{1,3}$/i.test(screen),
    });
  }
  let empty = false;
  try {
    empty = !!doc.querySelector('.tw-empty-state');
  } catch {
    empty = false;
  }
  return { rows, empty };
}

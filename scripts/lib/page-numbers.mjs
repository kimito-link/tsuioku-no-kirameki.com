/**
 * page-numbers.mjs — ページ自身が見せている数(いいね・コメント数・フォロワー・視聴者数・ギフト)と、追憶が出す数を突き合わせる部品。
 * 2026-12-29 りんく「何か数字がちゃんととれてないきがします。他のプラットフォームも全部データが撮れてるか計器入れたほうが確実」。
 * 会場と POP をくらべるだけ(venue-pop-compare.mjs)では、両方が同じように取りこぼした数を見つけられない。
 *
 * 【正本】どのサービスのどの数を・ページのどこで見て・追憶のどの見出しとくらべるかは、下の PAGE_NUMBER_ROWS の1か所だけ。
 * ページの読み取りは拡張の読み取りを使わない(同じ間違いをすると気づけないため)。見えている文字だけを読む。
 * サービスを足すときは PAGE_NUMBER_ROWS に行を足す。くらべ方(judgePageNumbers)は触らない。
 */

/**
 * @typedef {object} PageNumberRow
 * @property {string} key 数の種類(viewers / views / comments / likes / followers / gifts / ads …)
 * @property {string} label 結果に出す名前
 * @property {string[]} at ページの CSS セレクタ(上から順に、数が読めた最初の物を使う)
 * @property {string} [take] 文の中から数を取り出す正規表現(1つめの括弧が数。無ければ文の最初の数)
 * @property {string[]} shown 追憶の見出し(会場の帯か POP のどちらかにあればよい)
 * @property {boolean} [join] 当たった要素の文を全部つなげて1つの数として読む(1桁ずつ別の要素のとき)
 * @property {boolean} [live] 見ている間に動く数(ずれを 10% まで許す。既定 2%)
 * @property {boolean} [must] ページに必ず出る数。読めなければ計器の側が古いので赤にする
 */

const FOLLOWERS = ['フォロワー', 'チャンネル登録者', 'サポーター', 'ファン'];
const VIEWERS = ['同時視聴者数', '視聴者数', '推定同時接続', '視聴数'];
const VIEWS = ['再生数', '再生回数', '再生', '累計視聴'];
const LIKES = ['高評価', 'いいね', 'ナイス'];
/** 数と、縮めて書くときの単位(「1.2万」「44.2k」) */
const NUM = '([\\d,.]+\\s*[万億kKmM]?)';

/** @type {Record<string, PageNumberRow[]>} */
export const PAGE_NUMBER_ROWS = {
  // 広告の欄は、すぐ隣の「700ptごとに…」の札と文がつながるので、桁区切りの付いた頭の数だけを読む
  'niconico-live': [
    { key: 'visitors', label: '来場者数', at: ['[class*="watch-count"]'], shown: ['来場者数'], live: true, must: true },
    { key: 'comments', label: 'コメント数', at: ['[class*="comment-count"]'], shown: ['公式コメント'], live: true, must: true },
    { key: 'ads', label: '広告ポイント', at: ['[class*="nicoad"][class*="count"]', '[class*="ad-point"]'], take: '^(\\d{1,3}(?:,\\d{3})+|\\d{1,3})', shown: ['広告pt'], live: true },
    { key: 'gifts', label: 'ギフトポイント', at: ['[class*="gift"][class*="point"]', '[class*="gift"][class*="count"]'], shown: ['ギフトpt'], live: true },
  ],
  'niconico-video': [
    { key: 'views', label: '再生数', at: ['div:has(> time) > div:nth-of-type(1) > span'], take: `^${NUM}$`, shown: VIEWS, must: true },
    { key: 'comments', label: 'コメント数', at: ['div:has(> time) > div:nth-of-type(2) > span'], take: `^${NUM}$`, shown: ['コメント'], must: true },
    { key: 'likes', label: 'いいね', at: ['button'], take: `^いいね[!！]?\\s*${NUM}$`, shown: LIKES, must: true },
  ],
  'youtube-live': [
    { key: 'viewers', label: '視聴中', at: ['ytd-watch-info-text #view-count', 'ytd-watch-info-text #info', '#view-count'], take: `${NUM}\\s*人が視聴中`, shown: VIEWERS, live: true, must: true },
    { key: 'likes', label: '高評価', at: ['like-button-view-model button', 'segmented-like-dislike-button-view-model button'], shown: LIKES, live: true },
    { key: 'followers', label: '登録者数', at: ['ytd-watch-metadata #owner-sub-count', '#owner-sub-count'], shown: FOLLOWERS, must: true },
  ],
  // コメント数は下まで送らないとページに出ない
  'youtube-video': [
    { key: 'views', label: '再生数', at: ['ytd-watch-info-text #view-count', 'ytd-watch-info-text #info'], take: `${NUM}\\s*回視聴`, shown: VIEWS, must: true },
    { key: 'comments', label: 'コメント数', at: ['ytd-comments-header-renderer #count'], shown: ['コメント'] },
    { key: 'likes', label: '高評価', at: ['like-button-view-model button', 'segmented-like-dislike-button-view-model button'], shown: LIKES, must: true },
    { key: 'followers', label: '登録者数', at: ['ytd-watch-metadata #owner-sub-count', '#owner-sub-count'], shown: FOLLOWERS, must: true },
  ],
  'twitch-live': [
    { key: 'viewers', label: '視聴者数', at: ['[data-a-target="animated-channel-viewers-count"]'], shown: VIEWERS, live: true, must: true },
    { key: 'followers', label: 'フォロワー', at: ['main p', 'main div'], take: `^${NUM}\\s*人のフォロワー$`, shown: FOLLOWERS },
  ],
  'twitch-video': [
    { key: 'views', label: '再生数', at: ['p'], take: `^視聴回数\\s*${NUM}\\s*回$`, shown: VIEWS, must: true },
    { key: 'followers', label: 'フォロワー', at: ['main div'], take: `(?:^|人の視聴者)${NUM}\\s*人のフォロワー$`, shown: FOLLOWERS },
  ],
  // 視聴者数は1桁ずつ別の要素で回るので、つなげて読む
  'kick-live': [
    { key: 'viewers', label: '視聴者数', at: ['span.relative.inline-block.overflow-x-visible > span.text-transparent'], join: true, shown: VIEWERS, live: true, must: true },
  ],
  'kick-video': [
    { key: 'views', label: '再生数', at: ['span:has(> span[title])'], take: `^${NUM}\\s*回視聴$`, shown: VIEWS, must: true },
    { key: 'followers', label: 'フォロワー', at: ['span'], take: `^${NUM}\\s*フォロワー$`, shown: FOLLOWERS, must: true },
  ],
  'twitcasting-live': [
    { key: 'viewers', label: '視聴者数', at: ['.tw-viewer-indicator__number'], take: '^([\\d,]+)\\s*/', shown: VIEWERS, live: true, must: true },
    { key: 'views', label: '累計視聴', at: ['.tw-viewer-indicator__number'], take: '/\\s*([\\d,]+)', shown: VIEWS, live: true, must: true },
    { key: 'comments', label: 'コメント数', at: ['#comment-count'], shown: ['コメント'], live: true, must: true },
    { key: 'mp', label: 'MP', at: ['.tw-item-box-mp-value'], shown: ['MP'], live: true },
    { key: 'followers', label: 'サポーター', at: ['a[href*="/backers"]'], take: `^サポーター\\s*${NUM}`, shown: FOLLOWERS, must: true },
  ],
  'twitcasting-video': [
    { key: 'views', label: '総視聴者', at: ['.tw-player-meta__status_item'], take: `^総視聴者\\s*[:：]\\s*${NUM}`, shown: VIEWS, must: true },
    { key: 'comments', label: 'コメント数', at: ['.tw-player-meta__status a[href*="/moviecomment/"]', '#comment-count'], shown: ['コメント'], must: true },
    { key: 'followers', label: 'サポーター', at: ['a[href*="/backers"]'], take: `^サポーター\\s*${NUM}`, shown: FOLLOWERS, must: true },
  ],
  // コラボ中は相手の欄(<collabo-user-list>)にも同じ形のフォロワー数がある
  'whowatch-live': [
    { key: 'viewers', label: '視聴者数', at: ['div.count'], take: '^([\\d,]+)\\s*人\\s*/', shown: VIEWERS, live: true, must: true },
    { key: 'views', label: '合計の視聴', at: ['div.count'], take: '合計\\s*([\\d,]+)', shown: VIEWS, live: true, must: true },
    { key: 'comments', label: 'コメント数', at: ['.comment-count'], shown: ['コメント'], live: true, must: true },
    { key: 'likes', label: 'ナイス', at: ['.nice-count'], shown: LIKES, live: true, must: true },
    { key: 'followers', label: 'フォロワー', at: ['.follower > .number:not(collabo-user-list *)'], shown: FOLLOWERS },
  ],
  'whowatch-video': [
    { key: 'views', label: '再生数', at: ['.playtime-info'], shown: VIEWS, must: true },
    { key: 'comments', label: 'コメント数', at: ['.archive-info p:has([*|href="#icon-comment-balloon"]) > span'], shown: ['コメント'], must: true },
    { key: 'items', label: 'アイテム数', at: ['.archive-info p:has([*|href="#icon-present-box-filled"]) > span'], shown: ['アイテム'], must: true },
    { key: 'followers', label: 'フォロワー', at: ['.follower > .number:not(collabo-user-list *)'], shown: FOLLOWERS, must: true },
  ],
  'showroom-live': [
    { key: 'viewers', label: '視聴者数', at: ['.st-viewnum'], shown: VIEWERS, live: true, must: true },
  ],
  // 名前の下の3つ(イベントのポイント・ライブスコア・コメント数)には印の文字が無いので、並びの3つめをコメント数として読む。視聴者数は画面に出ていない
  'mixch-live': [
    { key: 'comments', label: 'コメント数', at: ['div:has(> button + span + span) > span:nth-of-type(2)'], take: `^${NUM}$`, shown: ['コメント'], live: true },
    { key: 'followers', label: 'ファン', at: ['span'], take: `^ファン\\s*${NUM}\\s*人$`, shown: FOLLOWERS, must: true },
    { key: 'superfans', label: 'ガチファン', at: ['span'], take: `^ガチファン\\s*${NUM}\\s*人$`, shown: ['ガチファン'] },
    { key: 'liverRank', label: 'ライバーランクのポイント', at: ['.rank-score'], shown: ['ライバーランクpt'] },
  ],
  'mixch-video': [
    { key: 'likes', label: 'いいね', at: ['button:has(> svg[viewBox="0 0 32 27"]) > div'], take: `^${NUM}$`, shown: LIKES, must: true },
    { key: 'followers', label: 'ファン', at: ['span'], take: `^ファン\\s*${NUM}\\s*人$`, shown: FOLLOWERS, must: true },
  ],
  // いいねを隠した投稿があるので must は付けない
  'instagram-video': [
    { key: 'likes', label: 'いいね', at: ['section div:has(svg[aria-label="いいね！"], svg[aria-label="Like"])'], take: `^(?:いいね[!！]|Like)?\\s*${NUM}$`, shown: LIKES },
    { key: 'comments', label: 'コメント数', at: ['section div:has(svg[aria-label="コメント"], svg[aria-label="Comment"])'], take: `^(?:コメント|Comment)?\\s*${NUM}$`, shown: ['コメント'] },
    { key: 'reposts', label: '再投稿', at: ['section div:has(svg[aria-label="再投稿"], svg[aria-label="Repost"])'], take: `^(?:再投稿|Repost)?\\s*${NUM}$`, shown: ['再投稿'] },
    { key: 'shares', label: 'シェア', at: ['section div:has(svg[aria-label="シェアする"], svg[aria-label="Share"])'], take: `^(?:シェアする|Share)?\\s*${NUM}$`, shown: ['シェア'] },
  ],
  'tiktok-live': [
    { key: 'viewers', label: '視聴者数', at: ['[data-e2e="live-people-count"]'], shown: VIEWERS, live: true },
    { key: 'followers', label: 'フォロワー', at: ['[data-e2e="live-follower-count"]', '[data-e2e*="follower-count"]'], shown: FOLLOWERS },
  ],
  'abema-live': [
    { key: 'comments', label: 'コメント数', at: ['.com-tv-LinearFooterCommentButton__text'], shown: ['コメント'], live: true, must: true },
  ],
  'abema-video': [
    { key: 'views', label: '視聴数', at: ['.com-video-EpisodeTitleBlock__supplement-item'], take: `^${NUM}\\s*視聴$`, shown: VIEWS, must: true },
  ],
};

/**
 * 文の中の最初の数。「1.2万」「1万2345」「12.3K」「1,234」を読む。step は書いてある桁の細かさ(「1.2万」なら 1000)。
 * @param {unknown} text
 * @returns {{ value: number, step: number } | null}
 */
export function readCount(text) {
  const s = String(text ?? '').normalize('NFKC').replace(/(\d),(?=\d{3})/g, '$1');
  const UNIT = /** @type {Record<string, number>} */ ({ 兆: 1e12, 億: 1e8, 万: 1e4, 千: 1e3, k: 1e3, m: 1e6, b: 1e9 });
  const m = /\d+(?:\.\d+)?/.exec(s);
  if (!m) return null;
  let rest = s.slice(m.index);
  let value = 0;
  let step = 1;
  let last = Infinity;
  for (;;) {
    const p = /^(\d+)(?:\.(\d+))?\s*(?:([兆億万千])|([kmb])(?![a-z]))?/i.exec(rest);
    if (!p) break;
    const unit = UNIT[(p[3] || p[4] || '').toLowerCase()] || 1;
    if (unit >= last) break;
    const decimals = p[2]?.length || 0;
    value += Number(`${p[1]}${p[2] ? `.${p[2]}` : ''}`) * unit;
    step = Math.max(1, unit / 10 ** decimals);
    last = unit;
    rest = rest.slice(p[0].length);
    // 「1万2345」のように下の位が続くときだけ読み足す。「1.2万 345件」は別の数
    if (unit === 1 || decimals || p[4] || !/^\d/.test(rest)) break;
  }
  return { value: Math.round(value), step };
}

/** 縮めた表記(step>1)が指せる範囲。切り捨て [value, value+step) と四捨五入 [value-step/2, value+step/2) の和。「1.2万」なら 11,500 以上 13,000 未満。 */
function compactWindowCovers(/** @type {{value:number,step:number}} */ shown, /** @type {{value:number,step:number}} */ other) {
  if (!(shown.step > 1)) return false;
  return other.value >= shown.value - shown.step / 2 && other.value < shown.value + shown.step;
}

/** 同じ数とみなすか。縮めた数はその範囲に入るときだけ同じとし、外はずれ幅(2%、ライブは 10%)だけ。片方だけが 0 の録画は違う。 */
function sameCount(/** @type {{value:number,step:number}} */ a, /** @type {{value:number,step:number}} */ b, live = false) {
  if (!live && (a.value === 0) !== (b.value === 0)) return false;
  if (compactWindowCovers(a, b) || compactWindowCovers(b, a)) return true;
  const drift = Math.max(2, Math.max(a.value, b.value) * (live ? 0.1 : 0.02));
  return Math.abs(a.value - b.value) <= drift;
}

/**
 * ページの数と追憶の数を、同じ時に何度か読んだ組でくらべる。1度でも合えば「合っている」(ライブは動き続けるため)。
 * @param {PageNumberRow[]} rows
 * @param {{ page: Record<string, string>, shown: Record<string, string> }[]} samples page は key ごとの文、shown は見出しごとの文
 * @returns {{ mark: '○'|'×'|'—', detail: string, rows: { key: string, label: string, verdict: 'same'|'missing'|'differs'|'notOnPage'|'reader', page: string, shown: string }[] }}
 */
export function judgePageNumbers(rows, samples) {
  const out = rows.map((row) => {
    let page = '';
    let shown = '';
    let same = false;
    for (const s of samples) {
      const p = readCount(s.page?.[row.key]);
      const label = row.shown.find((l) => readCount(s.shown?.[l]));
      const x = label ? readCount(s.shown[label]) : null;
      if (p) page = String(s.page[row.key]);
      if (x && label) shown = `${label} ${s.shown[label]}`;
      if (p && x && sameCount(p, x, row.live)) same = true;
    }
    const verdict = same ? 'same' : page && shown ? 'differs' : page ? 'missing' : row.must ? 'reader' : 'notOnPage';
    return { key: row.key, label: row.label, verdict: /** @type {'same'|'missing'|'differs'|'notOnPage'|'reader'} */ (verdict), page, shown };
  });
  const say = {
    same: (/** @type {any} */ r) => `${r.label} 合っている(ページ ${r.page} / 追憶 ${r.shown})`,
    differs: (/** @type {any} */ r) => `${r.label} ずれている(ページ ${r.page} / 追憶 ${r.shown})`,
    missing: (/** @type {any} */ r) => `${r.label} 取れていない(ページ ${r.page} / 追憶 出ていない)`,
    notOnPage: (/** @type {any} */ r) => `${r.label} ページに出ていない${r.shown ? `(追憶 ${r.shown})` : ''}`,
    reader: (/** @type {any} */ r) => `${r.label} ページから読めない=PAGE_NUMBER_ROWS の読む所が古い${r.shown ? `(追憶 ${r.shown})` : ''}`,
  };
  const bad = out.filter((r) => r.verdict === 'differs' || r.verdict === 'missing' || r.verdict === 'reader');
  const compared = out.some((r) => r.verdict !== 'notOnPage');
  return { mark: bad.length ? '×' : compared ? '○' : '—', detail: [...bad, ...out.filter((r) => !bad.includes(r))].map((r) => say[r.verdict](r)).join('、') || 'くらべる数の表が無い', rows: out };
}

/** @param {string} targetId demo-check-targets.mjs の id */
export const pageNumberRowsFor = (targetId) => PAGE_NUMBER_ROWS[targetId] || [];

/**
 * 表の通りにページの数を読む。拡張が足した物は読まない。
 * @param {import('playwright').Page} page @param {PageNumberRow[]} rows @returns {Promise<Record<string, string>>}
 */
export function readPageNumbers(page, rows) {
  return page.evaluate((list) => {
    const own = (/** @type {Element} */ e) => !!e.closest('[class*="nlsb-"]:not(html, body), [id^="nls-"], [id^="nl-"], [class^="nls-"]');
    /** @type {Record<string, string>} */
    const out = {};
    for (const { key, at, take, join } of list) {
      if (join) {
        // 同じ数がページの2か所にあり、隠れている側は止まったまま(Kick の広い幅用と狭い幅用)。見えている1か所の分だけをつなげる
        const hits = [...document.querySelectorAll(at.join(','))].filter((e) => !own(e));
        const first = hits.find((e) => e.getBoundingClientRect().width > 0) || hits[0];
        const text = hits.filter((e) => e.parentElement?.parentElement === first.parentElement?.parentElement).map((e) => String(e.textContent || '').trim()).join('');
        if (/^\d/.test(text)) out[key] = text;
        continue;
      }
      find: for (const sel of at) {
        for (const el of document.querySelectorAll(sel)) {
          if (own(el)) continue;
          for (const raw of [el.getAttribute('aria-label'), el.getAttribute('title'), el.textContent]) {
            const text = String(raw || '').replace(/\s+/g, ' ').trim();
            if (!text || text.length > 200) continue;
            const hit = take ? new RegExp(take, 'i').exec(text) : /\d/.exec(text) ? [text, text] : null;
            if (hit?.[1] && /\d/.test(hit[1])) { out[key] = hit[1].trim(); break find; }
          }
        }
      }
    }
    return out;
  }, rows.map(({ key, at, take, join }) => ({ key, at, take, join })));
}

/**
 * ページの見えている数を全部書き出す(表に行を足すとき・読む所が古くなったときの手がかり)。
 * @param {import('playwright').Page} page
 */
export function dumpPageNumbers(page, max = 160) {
  return page.evaluate((limit) => {
    const own = (/** @type {Element} */ e) => !!e.closest('[class*="nlsb-"]:not(html, body), [id^="nls-"], [id^="nl-"], [class^="nls-"]');
    const nameOf = (/** @type {Element | null} */ e) => {
      if (!e) return '';
      const data = [...e.attributes].filter((a) => /^data-(e2e|a-target|testid|test-selector|name|type)$|^itemprop$/.test(a.name)).map((a) => `[${a.name}="${a.value}"]`).join('');
      const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).slice(0, 3).map((c) => `.${c}`).join('') : '';
      return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${data}${cls}`.slice(0, 140);
    };
    const seen = new Set();
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      if (out.length >= limit) break;
      if (own(el) || /^(SCRIPT|STYLE|NOSCRIPT|SVG|PATH)$/i.test(el.tagName)) continue;
      const label = `${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''}`.trim();
      const direct = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').trim();
      const text = [/\d/.test(label) ? label : '', /\d/.test(direct) ? direct : ''].filter(Boolean).join(' | ').replace(/\s+/g, ' ');
      if (!text || text.length > 90 || !el.getClientRects().length) continue;
      const at = `${nameOf(el.parentElement)} > ${nameOf(el)}`;
      const near = String(el.parentElement?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (seen.has(`${at}|${text}`)) continue;
      seen.add(`${at}|${text}`);
      out.push({ text, at, near });
    }
    return out;
  }, max);
}

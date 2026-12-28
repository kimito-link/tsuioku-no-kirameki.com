/**
 * live-total-entry.js — `/live/total/` 総合ランキング(ニコ生・ギフト/広告/コメント)の描画。
 *
 * データは /api/live-ranking?total=1(足し算は src/server/supporterTotals.js)。
 * 配信者を選ぶと ?total=1&streamer=<ID>(src/server/streamerTotals.js)。選んだ配信者は URL の ?streamer= に、
 * 今月・全期間は ?period= に残す(シェアされた URL を開いた人が、本文と同じ期間を見るため)。
 * ここに残るのは DOM だけ: 取得・期間と配信者の切り替え・組み立て・画像失敗時の差し替え。
 */

import { escapeHtml as esc, formatNumberJa as num } from '../lib/htmlText.js';
import { deriveAvatarUrlFromUid } from '../lib/deriveAvatarUrlFromUid.js';
import { nicoUserPageUrl } from '../lib/nicoUserPage.js';
import { NICONICO_OFFICIAL_DEFAULT_USERICON_HTTPS as NICO_BLANK_ICON } from '../lib/supportGrowthTileSrc.js';
import { streamerRankingShareUrl, periodFromQuery } from '../lib/streamerRankingShare.js';
import { streamerTotalHeadline } from '../lib/streamerTotalOgHtml.js';
import { supportRowText } from '../lib/supportAmount.js';
import { totalPeriodNote, totalPageHeading, totalSinceDay, totalLastAggregated } from '../lib/totalPeriodNote.js';

const elRoot = /** @type {HTMLElement} */ (document.getElementById('total-root'));
const elMeta = /** @type {HTMLElement} */ (document.getElementById('meta'));
const elPeriod = /** @type {HTMLFormElement} */ (document.getElementById('period'));
const elStreamer = /** @type {HTMLSelectElement|null} */ (document.getElementById('streamer'));
const elShare = document.getElementById('total-share');
const elShareLink = /** @type {HTMLAnchorElement|null} */ (document.getElementById('total-share-x'));
/** 大見出し「総合ランキング」の文字の部分(下の小さい字は残す)。 */
const elHeadingText = document.querySelector('h1')?.firstChild || null;
const STREAMER_ID_RE = /^[1-9]\d{0,17}$/;
/** タブ名の末尾(index.html の <title> と同じ)。 */
const TITLE_SUFFIX = '― 追憶のきらめき';

const IMG_BASE = '/extension/images/yukkuri-charactore-english/';
/** @type {{ kind: import('../lib/supportAmount.js').SupportKind, title: string, face: string }[]} */
const COLS = [
  { kind: 'gift', title: 'ギフト貢献度', face: IMG_BASE + 'konta/kitsune-yukkuri-smile-mouth-open.thumb128.png' },
  { kind: 'ad', title: '広告', face: IMG_BASE + 'tanunee/tanuki-yukkuri-normal-mouth-open.thumb128.png' },
  { kind: 'comment', title: 'コメント', face: IMG_BASE + 'link/link-yukkuri-smile-mouth-open.thumb128.png' }
];
const EMPTY_FACE = IMG_BASE + 'tanunee/tanuki-yukkuri-half-eyes-mouth-closed.thumb128.png';
/** @type {Record<string, string>} */
const PERIOD_TEXT = { week: '今週', month: '今月', all: '全期間' };

/** @type {any|null} */
let data = null;
/** いま見ている配信者(全体なら '')。 */
let streamerId = '';
/** 読み込みの番号。遅れて返ってきた古い応答で描き直さない。 */
let loadSeq = 0;

/** @param {string} period @param {any} board */
function periodNote(period, board) {
  return totalPeriodNote(period, board && board.key, data.since, data.at, Date.now());
}

/** @param {{ rank: number, uid: string, name: string, value: number }} r @param {import('../lib/supportAmount.js').SupportKind} kind */
function rowHtml(r, kind) {
  const ava = deriveAvatarUrlFromUid(r.uid);
  const img = ava
    ? `<img class="ava" src="${esc(ava)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : `<img class="ava" src="${NICO_BLANK_ICON}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
  const inner = `<span class="no${r.rank <= 3 ? ' top' : ''}">${r.rank}</span>${img}`
    + `<span class="nm">${esc(r.name || r.uid)}</span><span class="pt">${supportRowText(kind, r.value)}</span>`;
  const url = nicoUserPageUrl(r.uid);
  return `<li>${url ? `<a class="rank-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner}</li>`;
}

/** @param {string} period */
function render(period) {
  const cols = COLS.map((c) => {
    const board = data.boards[c.kind][period];
    const head = `<h3><img src="${esc(c.face)}" alt="" loading="lazy" decoding="async">${c.title}`
      + `<span class="sum">${num(board.people)}人</span></h3>`;
    const body = board.rows.length
      ? `<ol class="rank">${board.rows.map((/** @type {any} */ r) => rowHtml(r, c.kind)).join('')}</ol>`
      : `<p class="empty"><img src="${esc(EMPTY_FACE)}" alt="" loading="lazy" decoding="async">まだいません</p>`;
    return `<div class="col">${head}${body}</div>`;
  }).join('');
  const first = data.boards.gift[period];
  const who = data.streamer ? streamerHeadHtml(data.streamer) : '';
  elRoot.innerHTML = `<section class="live"><h2 class="total-head">${who}${PERIOD_TEXT[period]}<small>${esc(periodNote(period, first))}</small></h2>`
    + `<div class="cols">${cols}</div></section>`;
  for (const img of /** @type {NodeListOf<HTMLImageElement>} */ (elRoot.querySelectorAll('img.ava'))) {
    // アイコン未設定の人は CDN が 404 を返す。空の丸ではなく、ニコニコ本家と同じ未設定の灰色アイコンにする。
    img.addEventListener('error', () => { img.src = NICO_BLANK_ICON; }, { once: true });
  }
  updateShare(period);
}

/**
 * 配信者を選んでいるときだけ「この順位を X でシェア」を出す(配信者が応援者へお礼を言う入口)。
 * 文言は HTML(live/total/index.html)にあり、ここは href と表示だけ切り替える。
 * href は X の投稿画面(xIntentUrl 経由)だけ。押しても当サイトは何も記録しない。
 * @param {string} period
 */
function updateShare(period) {
  // タブ名・ブックマーク・端末の共有シートにも誰の順位かが出るように(見出しはカードと同じ文)。
  const who = data && data.streamer ? (data.streamer.name || data.streamer.id) : '';
  document.title = `${streamerTotalHeadline(who)}${TITLE_SUFFIX}`;
  if (elHeadingText && elHeadingText.nodeType === 3) elHeadingText.nodeValue = totalPageHeading(who);
  if (!elShare || !elShareLink) return;
  const href = data && data.streamer ? streamerRankingShareUrl(data, period) : '';
  elShare.hidden = !href;
  if (href) elShareLink.href = href;
}

/** @param {{ id: string, name: string, icon: string }} st */
function streamerHeadHtml(st) {
  const icon = /^https:\/\//.test(String(st.icon || ''))
    ? `<img class="sicon" src="${esc(st.icon)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  return `${icon}${esc(st.name || st.id)}の応援者 ― `;
}

function currentPeriod() {
  return String(new FormData(elPeriod).get('period') || 'week');
}

/** @param {string} id */
function totalUrl(id) {
  return id ? `/api/live-ranking?total=1&streamer=${encodeURIComponent(id)}` : '/api/live-ranking?total=1';
}

async function load() {
  const seq = ++loadSeq;
  const id = streamerId;
  const res = await fetch(totalUrl(id));
  if (seq !== loadSeq) return;
  if (res.status === 404) {
    data = null;
    updateShare('');
    elMeta.textContent = id
      ? 'この配信者はまだ数えていません。配信が一覧に載ると、次の集計（5分おき）から数え始めます。'
      : 'まだ数え始めていません。最初の集計まで少し待ってください（5〜15分）。';
    elRoot.innerHTML = '';
    return;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const next = await res.json();
  if (seq !== loadSeq) return;
  data = next;
  const now = Date.now();
  elMeta.innerHTML = `<b>${esc(totalSinceDay(data.since, data.at, now))}</b>から数えています。最後の集計 ${esc(totalLastAggregated(data.at, now))}`;
  render(currentPeriod());
  nameStreamerOption();
}

/**
 * 一覧(最近見た200人)に居ない配信者の URL で開くと、選択肢は「ID …」で足される。
 * 順位と一緒に届いた名前があれば、その選択肢を名前にする(見出しと選択欄で同じ人に見えるように)。
 * 一覧と順位はどちらが先に届くか決まっていないので、両方から呼ぶ。
 */
function nameStreamerOption() {
  const st = data && data.streamer;
  const name = st ? String(st.name || '').trim() : '';
  if (!elStreamer || !name) return;
  for (const opt of elStreamer.options) {
    if (opt.value === String(st.id) && opt.textContent === `ID ${opt.value}`) opt.textContent = name;
  }
}

function showLoadError() {
  data = null;
  updateShare('');
  elMeta.textContent = '読み込めませんでした。少し待ってから開き直してください。';
  elRoot.innerHTML = '';
}

/** 読み込んで、失敗したら案内を出す。後から選んだ人の読み込みが始まっていたら、古い失敗は出さない。 */
function reload() {
  const pending = load();
  const seq = loadSeq;
  pending.catch(() => { if (seq === loadSeq) showLoadError(); });
}

/** 配信者の一覧を選択肢に入れる。URL で選ばれた人が一覧に無くても選択肢に足す。 */
async function loadStreamers() {
  if (!elStreamer) return;
  /** @type {{ id: string, name: string }[]} */
  let list = [];
  try {
    const res = await fetch('/api/live-ranking?total=1&streamers=1');
    if (res.ok) list = ((await res.json()).streamers || []).filter((/** @type {any} */ s) => STREAMER_ID_RE.test(String(s && s.id)));
  } catch { /* 一覧が無くても全体は見られる */ }
  if (streamerId && !list.some((s) => s.id === streamerId)) list.unshift({ id: streamerId, name: '' });
  for (const s of list) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.name || `ID ${s.id}`;
    elStreamer.append(opt);
  }
  elStreamer.value = streamerId;
  nameStreamerOption();
}

function initStreamerFromUrl() {
  const q = new URLSearchParams(location.search).get('streamer') || '';
  streamerId = STREAMER_ID_RE.test(q) ? q : '';
}

/** URL の ?period= から期間を選ぶ(今週は既定)。 */
function initPeriodFromUrl() {
  const p = periodFromQuery(new URLSearchParams(location.search).get('period'));
  const input = /** @type {HTMLInputElement|null} */ (elPeriod.querySelector(`input[name="period"][value="${p}"]`));
  if (input) input.checked = true;
}

/** 選んだ期間を URL に残す(今週なら消す)。履歴は増やさない。 */
function syncPeriodToUrl() {
  const p = periodFromQuery(currentPeriod());
  const url = new URL(location.href);
  if (p === 'week') url.searchParams.delete('period');
  else url.searchParams.set('period', p);
  history.replaceState(null, '', url);
}

elPeriod.addEventListener('change', () => {
  syncPeriodToUrl();
  if (data) render(currentPeriod());
});

if (elStreamer) {
  elStreamer.addEventListener('change', () => {
    streamerId = STREAMER_ID_RE.test(elStreamer.value) ? elStreamer.value : '';
    const url = new URL(location.href);
    if (streamerId) url.searchParams.set('streamer', streamerId);
    else url.searchParams.delete('streamer');
    history.replaceState(null, '', url);
    data = null;
    updateShare('');
    elMeta.textContent = '読み込み中…';
    // 前の人の表を残すと、見出しや選択欄と別の人の順位に見える。
    elRoot.innerHTML = '';
    reload();
  });
}

initStreamerFromUrl();
initPeriodFromUrl();
reload();
loadStreamers();

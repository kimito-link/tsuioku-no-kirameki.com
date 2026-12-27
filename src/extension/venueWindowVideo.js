// venueWindowVideo.js — 別ウィンドウの会場の映像の枠と、そのボタン。出せるサービスと並びは lib の venueWindowVideo.js。
import { VENUE_OWN_WINDOW_CLASS, VENUE_WINDOW_VIDEO_CLASS, YOUTUBE_PLAYER_PAGE } from '../lib/venueWindowVideo.js';
import { KEY_VENUE_WINDOW_VIDEO } from '../lib/storageKeys.js';
import { createInFlightJoinByKey } from '../lib/inFlightJoinByKey.js';
import { matchedTabUrl } from '../lib/tabUrlMatch.js';

/** 中継ページから何も言ってこないときに、出せなかったと決めるまでの時間。 */
const REPORT_WAIT_MS = 15_000;

/** 開く途中の URL ごとに 1 本だけ走らせる */
const joinByUrl = createInFlightJoinByKey();

/**
 * 開いているタブのうち、その配信のものを前に出す。無ければ新しいタブで開く。
 * 2026-12-26: 「探す(tabs.query)→無ければ開く(tabs.create)」の間に await があるため、
 *   続けて押すと 2 回目も「タブなし」と見て 2 枚開いていた。同じ URL の処理が走っている間は
 *   2 回目以降は新しく探さず、1 回目の Promise を待つ(マーケ分析タブと同じ直し方)。
 * @param {string} url
 * @param {(url: string) => boolean} matches
 * @returns {Promise<void>}
 */
export function focusOrOpenWatchTab(url, matches) {
  if (!url) return focusOrOpenWatchTabOnce(url, matches); // 開き先が無いときは前に出すだけなので合流しない
  return joinByUrl(url, () => focusOrOpenWatchTabOnce(url, matches));
}

/**
 * @param {string} url
 * @param {(url: string) => boolean} matches
 */
async function focusOrOpenWatchTabOnce(url, matches) {
  // YouTube 系の画面ではタブの url がニコ生の形に写されていて、本物は __ytUrl にある
  const tabs = /** @type {Array<chrome.tabs.Tab & { __ytUrl?: string }>} */ (await chrome.tabs.query({}));
  // 開いたばかりで読み込み中のタブは url が空で pendingUrl にだけ行き先がある(2026-12-27)
  const hit = tabs.find((t) => (t.__ytUrl ? matches(t.__ytUrl) : matchedTabUrl(t, matches) !== ''));
  if (hit?.id === undefined) {
    if (url) await chrome.tabs.create({ url });
    return;
  }
  await chrome.tabs.update(hit.id, { active: true });
  await chrome.windows.update(hit.windowId, { focused: true });
}

/**
 * @param {HTMLElement} root 会場の土台(.nlsb-root)
 * @param {{
 *   page: { openWatch: () => Promise<void>, videoEmbed?: () => Promise<import('../lib/venueWindowVideo.js').VenueVideoEmbed | null> },
 *   maximize: { button: HTMLElement, isMaximized: () => boolean, restore: () => void }
 * }} opts
 */
export function createVenueWindowVideo(root, { page, maximize }) {
  root.classList.add(VENUE_OWN_WINDOW_CLASS);
  const pickupSlot = document.createElement('div');
  pickupSlot.className = 'nlsb-pickup-slot';
  const safeArea = document.createElement('div');
  safeArea.className = 'nlsb-safe-area';

  const button = (/** @type {string} */ text, /** @type {string} */ title) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'nlsb-comeview-btn';
    b.textContent = text;
    b.title = title;
    return b;
  };
  const openButton = button('元のタブへ', 'この配信を開いているタブを前に出します(無ければ新しいタブで開きます)');
  openButton.addEventListener('click', () => { void page.openWatch(); });
  const videoButton = button('映像を出す', '');
  videoButton.classList.add('nlsb-window-video-btn');
  videoButton.hidden = true;

  /** @type {import('../lib/venueWindowVideo.js').VenueVideoEmbed | null} */
  let embed = null;
  let waiting = 0;
  const showing = () => root.classList.contains(VENUE_WINDOW_VIDEO_CLASS);
  const paint = () => {
    videoButton.textContent = showing() ? '映像をしまう' : '映像を出す';
    videoButton.title = showing() ? '映像をしまって、席を広げます' : 'この窓にも映像を出します(音は消した状態で始まります)';
    window.dispatchEvent(new Event('resize')); // PICK UP と吹き出しを置き直す
  };
  const hide = () => {
    clearTimeout(waiting);
    safeArea.replaceChildren();
    root.classList.remove(VENUE_WINDOW_VIDEO_CLASS);
    paint();
  };
  const refuse = () => {
    hide();
    videoButton.disabled = true;
    videoButton.textContent = '映像を出せません';
    videoButton.title = 'この配信は、別の窓での再生が許可されていないか、読み込めませんでした';
  };
  const show = () => {
    if (!embed || showing()) return;
    const frame = document.createElement('iframe');
    frame.className = 'nlsb-window-video';
    frame.title = '配信の映像';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.src = embed.src;
    safeArea.replaceChildren(frame);
    root.classList.add(VENUE_WINDOW_VIDEO_CLASS);
    if (embed.reports) waiting = window.setTimeout(refuse, REPORT_WAIT_MS);
    paint();
  };
  const playerOrigin = new URL(YOUTUBE_PLAYER_PAGE).origin;
  window.addEventListener('message', (e) => {
    const frame = safeArea.querySelector('iframe');
    if (!frame || e.origin !== playerOrigin || e.source !== frame.contentWindow) return;
    if (e.data?.type === 'ready') clearTimeout(waiting);
    if (e.data?.type === 'error') refuse();
  });

  videoButton.addEventListener('click', () => {
    const next = !showing();
    if (next) {
      maximize.restore(); // 最大化は席だけの形
      show();
    } else hide();
    void chrome.storage.local.set({ [KEY_VENUE_WINDOW_VIDEO]: next });
  });
  // 見えない映像を鳴らし続けない
  maximize.button.addEventListener('click', () => { if (maximize.isMaximized() && showing()) hide(); });

  void (async () => {
    embed = (await page.videoEmbed?.()) || null;
    if (!embed) return;
    videoButton.hidden = false;
    paint();
    const bag = await chrome.storage.local.get(KEY_VENUE_WINDOW_VIDEO);
    if (bag[KEY_VENUE_WINDOW_VIDEO] === true && !maximize.isMaximized()) show();
  })();

  return { pickupSlot, safeArea, buttons: [videoButton, openButton] };
}

/**
 * スマホの開始画面(/phone・iPhone アプリが最初に開くページ)。
 *   PC の拡張の「📱 スマホへ送信」で出たリンクを貼ると、この端末で覚えて次から自動で開く。
 *   PC が無くても「デモを見る」で中身を試せる(/live-view?v=demo・作り物の配信)。
 *   v0.1.1764: PC が無くても「いま配信中の応援ランキング」(/live・app/live.html)を見られる。
 *   2026-12-22: 放送中の番組の一覧から選んで開ける(phone-live-list.js)。
 *   v0.1.1822: PC が無い人はニコ生の放送の URL を貼れば、その配信の応援を見られる(/live?lv=)。
 *
 * @module phone-start
 */
import { PHONE_START_LINK_KEY, parseNicoliveWatchLink, parseViewerLink, savedViewerPath, viewerPathFor } from '../src/lib/phoneStartLink.js';
import { mountAppUpdateNotice } from './app-update-notice.js';
import { mountLiveList } from './phone-live-list.js';

/** 覚えたリンクを自動で開くまでの待ち(ms)。その間に「リンクを変える」を押せる。 */
const AUTO_OPEN_MS = 1_500;

function readSaved() {
  try { return savedViewerPath(localStorage.getItem(PHONE_START_LINK_KEY)); } catch { return ''; }
}
/** @param {string} path */
function writeSaved(path) {
  try {
    if (path) localStorage.setItem(PHONE_START_LINK_KEY, path);
    else localStorage.removeItem(PHONE_START_LINK_KEY);
  } catch {
    /* 覚えられなくても今回は開ける */
  }
}

function boot() {
  const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const input = /** @type {HTMLInputElement} */ ($('linkInput'));
  const msg = $('linkMsg');
  const resume = $('resumeCard');
  let autoTimer = 0;

  /** @param {string} path */
  const go = (path) => {
    clearTimeout(autoTimer); // 選んだ先が開くまでの間に、前回の配信へ飛ばない
    location.assign(path);
  };
  const openFrom = (/** @type {string} */ raw, /** @type {string} */ emptyMsg = 'リンクを入力欄に貼ってから「開く」を押してください。') => {
    // 空のまま押したときに「このリンクは開けません」と出すと、リンクが悪いのかと迷う。
    if (!String(raw || '').trim()) {
      msg.textContent = emptyMsg;
      msg.dataset.kind = 'error';
      return;
    }
    // ★ニコ生の放送の URL を先に見る(lv だけの文字列は拡張のトークンの形にも合ってしまうため)。
    const lv = parseNicoliveWatchLink(raw);
    if (lv) {
      go(`/live?lv=${encodeURIComponent(lv)}`);
      return;
    }
    const link = parseViewerLink(raw);
    if (!link) {
      msg.textContent = 'このリンクは開けません。ニコ生の放送の URL(live.nicovideo.jp/watch/lv…)か、PC の拡張の「📱 スマホへ送信」で出たリンクを貼ってください。';
      msg.dataset.kind = 'error';
      return;
    }
    writeSaved(`/live-view?v=${encodeURIComponent(link.token)}`);
    go(viewerPathFor(link));
  };

  $('openBtn').addEventListener('click', () => openFrom(input.value));
  // 日本語入力の変換を確定する Enter では開かない(確定のつもりが、打ちかけのまま「開けません」になる)。
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229) openFrom(input.value); });
  $('pasteBtn').addEventListener('click', async () => {
    clearTimeout(autoTimer); // 貼り付けの許可を待つ間に前のページへ飛ばない
    try {
      const text = await navigator.clipboard.readText();
      input.value = String(text || '').trim();
      openFrom(input.value, 'コピーされたリンクがありません。PC の拡張の「📱 スマホへ送信」で出たリンクか、ニコ生の放送の URL をコピーしてから押してください。');
    } catch {
      msg.textContent = '貼り付けできませんでした。入力欄を長押しして「ペースト」を選んでください。';
      msg.dataset.kind = 'error';
    }
  });
  $('demoBtn').addEventListener('click', () => go('/live-view?v=demo'));
  $('rankingBtn').addEventListener('click', () => go('/live'));

  mountLiveList({ list: $('liveList'), msg: $('liveListMsg') });
  $('liveList').addEventListener('click', () => clearTimeout(autoTimer));
  void mountAppUpdateNotice();

  const saved = readSaved();
  if (saved && !new URLSearchParams(location.search).has('change')) {
    resume.hidden = false;
    autoTimer = window.setTimeout(() => go(saved), AUTO_OPEN_MS);
    // 入力欄に触れたら別のリンクを貼るつもり=自動で開かない(打っている途中で前のページへ飛ばない)。
    input.addEventListener('focus', () => clearTimeout(autoTimer), { once: true });
    $('resumeChange').addEventListener('click', () => {
      clearTimeout(autoTimer);
      resume.hidden = true;
      writeSaved('');
      input.focus();
    });
    $('resumeOpen').addEventListener('click', () => go(saved));
    $('resumeRanking').addEventListener('click', () => go('/live'));
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
else boot();

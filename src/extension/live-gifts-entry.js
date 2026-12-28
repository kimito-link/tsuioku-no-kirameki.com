/**
 * live-gifts-entry.js — `/live/gifts/` 新しく出たギフト(ニコ生)の画面。
 * データは /api/live-ranking?newgifts=1。条件と HTML の正本は src/lib/newGifts.js。
 */
import { newGiftsListHtml } from '../lib/newGifts.js';
import { newGiftsMeta } from '../lib/newGiftsMeta.js';

const elRoot = /** @type {HTMLElement} */ (document.getElementById('gifts-root'));
const elMeta = /** @type {HTMLElement} */ (document.getElementById('meta'));

// 絵が読めなかったギフトは、壊れた絵の印を出さない。
elRoot.addEventListener('error', (ev) => { /** @type {HTMLElement} */ (ev.target).style.visibility = 'hidden'; }, true);

async function load() {
  const res = await fetch('/api/live-ranking?newgifts=1');
  if (res.status === 404) {
    elMeta.textContent = 'まだ記録を始めていません。最初の集計まで少し待ってください（5〜15分）。';
    return;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const meta = newGiftsMeta(data.since, data.at, Date.now());
  elMeta.textContent = meta.text;
  // 集計が止まっていたら /live/ と同じ注意を添え、最後の集計のときの「放送中」は出さない。
  if (meta.staleText) {
    const warn = document.createElement('span');
    warn.className = 'stale';
    warn.textContent = meta.staleText;
    elMeta.append('・', warn);
  }
  if (data.gifts.length) elRoot.innerHTML = newGiftsListHtml(data.gifts, { stale: !!meta.staleText });
  else elRoot.textContent = 'この7日に新しく出たギフトは、まだ見つかっていません。';
}

load().catch(() => { elMeta.textContent = '読み込めませんでした。少し待ってから開き直してください。'; });

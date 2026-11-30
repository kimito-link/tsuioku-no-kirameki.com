// ytVenueVideoFallback.js — 別窓の会場の真ん中(映像の枠)に置く、YouTube の埋め込みの代わり。
// v0.1.2294(りんく 11-30「この動画は再生できません (152-4)」のまま放置しない):
//   YouTube は拡張の画面(chrome-extension://)からの埋め込みを、どの動画でも 152-4 で止める
//   (2026-11-30 テスト用プロファイルで実測: dQw4w9WgXcQ・YouTube 公式の確認用 M7lc1UVf-VE・jNQXAC9IVRw の3本すべて)。
//   埋め込みを試してエラー画面を見せるのをやめ、最初から「元のタブで見る」の案内を出す。
//   押すと、その動画を開いているタブを前に出す(無ければ新しいタブで開く)。新しい権限・通信・タイマー・Observer は無い
//   (タブを探すのは押したときだけ。サムネは横の欄でも使っている YouTube のサムネの住所)。
import { pickYtWatchTabForVideoId, ytWatchUrlForVideoId } from '../../src/lib/youtube/ytVenueStandaloneVideo.js';
import { youtubeHqThumbnailUrl } from '../../src/lib/youtube/youtubeThumbnailUrl.js';

const FALLBACK_STYLE_ID = 'ytVenueVideoFallbackStyle';
const FALLBACK_CSS = `
.yt-venue-video-fallback{position:relative;box-sizing:border-box;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:16px;border-radius:12px;overflow:hidden;background:#0e131b;color:#f4f1ea;text-align:center;pointer-events:auto}
.yt-venue-video-fallback__thumb{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.35;pointer-events:none}
.yt-venue-video-fallback__msg{position:relative;margin:0;font-size:13px;font-weight:700;line-height:1.5;text-shadow:0 1px 3px rgba(0,0,0,.8)}
.yt-venue-video-fallback__btn{position:relative;padding:8px 18px;border:0;border-radius:999px;background:#fff;color:#0f0f0f;font-size:14px;font-weight:700;cursor:pointer}
.yt-venue-video-fallback__btn:focus-visible{outline:3px solid #ffd88a;outline-offset:2px}
`;

/**
 * その動画を開いているタブを前に出す。無ければ新しいタブで開く。
 * @param {string} videoId
 * @returns {Promise<boolean>} 出せたか
 */
export async function focusOrOpenYtWatchTab(videoId) {
  const url = ytWatchUrlForVideoId(videoId);
  if (!url) return false;
  try {
    const tabs = await chrome.tabs.query({ url: ['*://www.youtube.com/*', '*://m.youtube.com/*'] });
    const hit = pickYtWatchTabForVideoId(tabs, videoId);
    if (hit && typeof hit.id === 'number') {
      await chrome.tabs.update(hit.id, { active: true });
      if (typeof hit.windowId === 'number') await chrome.windows.update(hit.windowId, { focused: true });
      return true;
    }
    await chrome.tabs.create({ url });
    return true;
  } catch {
    try {
      window.open(url, '_blank', 'noopener');
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * 埋め込みの代わりの箱を作る。YouTube の動画 id でなければ null(呼び出し側は枠ごと外す)。
 * @param {Document} doc
 * @param {string} videoId
 * @returns {HTMLElement | null}
 */
export function buildYtVenueVideoFallback(doc, videoId) {
  const id = String(videoId || '').trim();
  if (!ytWatchUrlForVideoId(id)) return null;
  if (!doc.getElementById(FALLBACK_STYLE_ID)) {
    const st = doc.createElement('style');
    st.id = FALLBACK_STYLE_ID;
    st.textContent = FALLBACK_CSS;
    (doc.head || doc.documentElement).appendChild(st);
  }
  const box = doc.createElement('div');
  box.className = 'yt-venue-video-fallback';
  box.dataset.videoId = id;
  const thumb = doc.createElement('img');
  thumb.className = 'yt-venue-video-fallback__thumb';
  thumb.alt = '';
  thumb.referrerPolicy = 'no-referrer';
  thumb.addEventListener('error', () => thumb.remove(), { once: true });
  thumb.src = youtubeHqThumbnailUrl(id, { platform: 'youtube' });
  const msg = doc.createElement('p');
  msg.className = 'yt-venue-video-fallback__msg';
  msg.textContent = 'YouTube の映像は、この別窓には映せません。映像は元のタブで見てね。コメントの席はこのまま動きます。';
  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = 'yt-venue-video-fallback__btn';
  btn.textContent = '▶ 元のタブで見る';
  btn.title = 'この動画を開いているタブを前に出します（無ければ新しいタブで開きます）';
  btn.addEventListener('click', () => { void focusOrOpenYtWatchTab(id); });
  box.append(thumb, msg, btn);
  return box;
}

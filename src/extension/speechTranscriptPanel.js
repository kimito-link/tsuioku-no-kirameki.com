/**
 * 横の欄「話した内容を文字にする」(全サービス共通・既定 OFF)。
 * 押したときだけ配信タブへ dist/speech-capture.js を入れて始め、もう一度押すと止める。
 * 文字は配信ごとの nls_speech_<lid>(形の正本は speechTranscript.js)。音は保存しない。
 */

import { SPEECH_STATE_KEY as STATE_KEY, SPEECH_STORAGE_PREFIX, readSpeechLog, speechStorageKey } from '../lib/platform/speechTranscript.js';
import { jstParts } from '../lib/kouhaku/time.js';

/** 差し込んだ側は4秒おきに状態を書く。これより古ければ止まったとみなす(タブを閉じた・移った)。 */
const STATE_STALE_MS = 15_000;
const LIST_MAX = 50;

/** 話した時刻(日本時間。PC の時間帯によらない) @param {number} at */
export function speechLineClock(at) {
  const d = jstParts(new Date(at));
  return [d.hour, d.minute, d.second].map((n) => String(n).padStart(2, '0')).join(':');
}

/** @param {string} a @param {string} b */
function samePage(a, b) {
  const norm = (/** @type {string} */ u) => {
    try {
      const x = new URL(u);
      return `${x.origin}${x.pathname.replace(/\/$/, '')}`;
    } catch {
      return '';
    }
  };
  const na = norm(a);
  return Boolean(na) && na === norm(b);
}

/**
 * 配信のタブ。前面のタブを先に見る。
 * @param {string} watchUrl
 * @returns {Promise<number | null>}
 */
async function findTabId(watchUrl) {
  const tabs = await chrome.tabs.query({});
  const hit = tabs
    .filter((t) => t.id != null && typeof t.url === 'string' && samePage(t.url, watchUrl))
    .sort((a, b) => Number(b.active) - Number(a.active) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return hit[0]?.id ?? null;
}

/**
 * @param {{ getLiveId: () => string, getWatchUrl: () => string }} deps
 */
export function wireSpeechTranscriptPanel(deps) {
  const details = /** @type {HTMLDetailsElement | null} */ (document.getElementById('speechTranscriptDetails'));
  const btn = /** @type {HTMLButtonElement | null} */ (document.getElementById('speechTranscriptToggle'));
  const stateEl = document.getElementById('speechTranscriptState');
  const statusEl = document.getElementById('speechTranscriptStatus');
  const listEl = document.getElementById('speechTranscriptList');
  if (!details || !btn || !stateEl || !statusEl || !listEl) return;

  /** @type {{ running: boolean, tabId: number | null }} */
  const local = { running: false, tabId: null };
  let lastListSig = '';

  const lid = () => String(deps.getLiveId() || '').trim().toLowerCase();

  /** @param {Record<string, any>} bag */
  const paint = (bag) => {
    const id = lid();
    const st = bag[STATE_KEY];
    const fresh = st && st.lid === id && Date.now() - Number(st.at || 0) < STATE_STALE_MS;
    local.running = Boolean(fresh && st.running);
    stateEl.textContent = local.running ? '文字にしています' : 'OFF';
    btn.textContent = local.running ? '止める' : '文字にする';
    btn.disabled = !id;
    if (!id) statusEl.textContent = '配信を開くと使えます。';
    else if (fresh && st.error) statusEl.textContent = st.error;
    else if (local.running) statusEl.textContent = st.hint || `${Number(st.count || 0).toLocaleString('ja-JP')}件`;
    else statusEl.textContent = '';
    if (!details.open) return;
    const log = readSpeechLog(id ? bag[speechStorageKey(id)] : null);
    const rows = log.segments.slice(-LIST_MAX);
    const sig = `${id}|${log.segments.length}|${rows.at(-1)?.at || 0}`;
    if (sig === lastListSig) return;
    lastListSig = sig;
    listEl.replaceChildren(...rows.map((s) => {
      const li = document.createElement('li');
      const t = document.createElement('time');
      t.dateTime = new Date(s.at).toISOString();
      t.textContent = speechLineClock(s.at);
      li.append(t, s.text);
      return li;
    }));
    if (!rows.length) {
      const li = document.createElement('li');
      li.textContent = 'まだありません。';
      listEl.append(li);
    }
  };

  const refresh = async () => {
    const id = lid();
    const keys = id ? [STATE_KEY, speechStorageKey(id)] : [STATE_KEY];
    try {
      paint(await chrome.storage.local.get(keys));
    } catch {
      // 拡張の入れ替え直後
    }
  };

  btn.addEventListener('click', () => {
    void (async () => {
      const id = lid();
      if (!id) return;
      btn.disabled = true;
      try {
        if (local.running) {
          const tabId = local.tabId ?? await findTabId(deps.getWatchUrl());
          if (tabId != null) {
            await chrome.scripting.executeScript({ target: { tabId }, func: () => Boolean(globalThis.__NLS_SPEECH__?.stop()) });
          }
        } else {
          const tabId = await findTabId(deps.getWatchUrl());
          if (tabId == null) {
            statusEl.textContent = '配信のタブが見つかりません。配信のページを開いてから押してください。';
            return;
          }
          local.tabId = tabId;
          /** @type {'page' | 'mic'} */
          const src = /** @type {HTMLInputElement | null} */ (document.querySelector('input[name="speechSource"]:checked'))?.value === 'mic' ? 'mic' : 'page';
          await chrome.scripting.executeScript({ target: { tabId }, files: ['dist/speech-capture.js'] });
          await chrome.scripting.executeScript({
            target: { tabId },
            func: (opts) => {
              globalThis.__NLS_SPEECH__?.start(opts);
              return true;
            },
            args: [{ lid: id, src }],
          });
        }
      } catch {
        statusEl.textContent = 'このページでは使えませんでした。ページを読み込み直してから押してください。';
      } finally {
        btn.disabled = false;
        setTimeout(() => {
          void refresh();
        }, 500);
      }
    })();
  });

  details.addEventListener('toggle', () => {
    lastListSig = '';
    void refresh();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (Object.keys(changes).some((k) => k.startsWith(SPEECH_STORAGE_PREFIX))) void refresh();
  });
  // 差し込んだ側が止まった(タブを閉じた)ことは書かれないので時々見直す。配信が替わったときも描き直す
  let lastLid = lid();
  setInterval(() => {
    const now = lid();
    if (local.running || now !== lastLid) {
      lastLid = now;
      lastListSig = '';
      void refresh();
    }
  }, 2000);
  void refresh();
  return { refresh };
}

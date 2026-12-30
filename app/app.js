// @ts-nocheck
/**
 * スマホ閲覧用 status Web 版。
 *
 *   - URL の ?v=<token> を読み、GET /api/status?v=<token> で概要 jsonBlob を取得。
 *   - 拡張の status ページと同じ整形(statusFormat.js を共用)で描画。
 *   - 60 秒ポーリングで自動更新(document.hidden 時は休む)。
 *
 * 拡張に依存しない純 Web。データは PC 拡張が「スマホへ送信」した時点のスナップショット。
 *
 * @module app
 */

import { buildOverviewText, buildLiveBlockText } from '../src/lib/statusFormat.js';
import { extrapolateLiveForDisplay } from '../src/lib/liveElapsedExtrapolate.js';
import { phoneFetchErrorText, PHONE_BAD_DATA_TEXT } from '../src/lib/phoneFetchErrorText.js';
import { createResponseOrder } from '../src/lib/responseOrder.js';

const POLL_INTERVAL_MS = 60_000;
let _timerId = null;
/** 最後に表示できた内容の送信時刻の文言(未表示なら空) */
let _lastShownAt = '';
/** 定期の取得と画面に戻ったときの取得が重なっても、遅れて届いた古い数に戻さない */
const _order = createResponseOrder();

bootstrap();

function bootstrap() {
  const token = new URLSearchParams(location.search).get('v') || '';
  if (!token) {
    showNoToken();
    return;
  }
  wireLiveViewLink(token);
  refresh(token);
  startPolling(token);
}

/** リンクの後ろが欠けたまま開いた人に、ここで何ができるかと次の行き先を出す。 */
function showNoToken() {
  showError('ここは、パソコンの拡張から「スマホへ送信」したリンクで開く画面です。拡張で出たリンクを、もう一度そのまま開いてください。');
  for (const id of ['livesLane', 'statusNote', 'metaLastUpdate']) {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  }
  const link = document.getElementById('liveViewLink');
  if (!link) return;
  link.href = '/phone';
  link.textContent = '配信の URL を貼って応援を見る →';
  link.hidden = false;
  document.getElementById('overviewBody')?.closest('section')?.after(link);
}

/** 共有診断から応援ライブビュー(ちくらん)へ飛ぶリンクを、同じ閲覧トークンで張る。 */
function wireLiveViewLink(token) {
  const link = document.getElementById('liveViewLink');
  if (!link) return;
  link.href = `/live-view?v=${encodeURIComponent(token)}`;
  link.hidden = false;
}

function startPolling(token) {
  if (_timerId != null) return;
  _timerId = window.setInterval(() => {
    if (document.hidden) return;
    refresh(token).catch(() => {});
  }, POLL_INTERVAL_MS);
  // 裏から戻ったら(スマホの画面を点けた直後など)すぐ取り直す。次の 60 秒を待つと古い数のまま見える。
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh(token).catch(() => {});
  });
}

async function refresh(token) {
  const no = _order.begin();
  try {
    const res = await fetch(`/api/status?v=${encodeURIComponent(token)}`, {
      cache: 'no-store'
    });
    const json = res.ok ? await res.json() : null;
    if (!_order.accept(no)) return;
    if (res.status === 404) {
      showError('まだデータがありません。PC の拡張の status ページから「スマホへ送信」してください。');
      return;
    }
    if (!res.ok) {
      showError(phoneFetchErrorText(res.status));
      return;
    }
    const data = json?.data;
    if (!data || typeof data !== 'object') {
      showError(PHONE_BAD_DATA_TEXT);
      return;
    }
    render(data);
  } catch (err) {
    if (!_order.accept(no)) return;
    // 「Failed to fetch」のような英語は出さない。60 秒ごとに取り直すので、待てば戻ると伝える。
    showError('通信できませんでした。電波のよい所で少し待つと、自動で取り直します。');
  }
}

function render(jsonBlob) {
  // v0.1.1738: 「経過」「最終取り込み」は送った時刻からの分を足して見せる(PC は時刻だけの変化では送らない)。
  const now = Date.now();
  const lives = (Array.isArray(jsonBlob.lives) ? jsonBlob.lives : []).map((l) => extrapolateLiveForDisplay(l, jsonBlob.generatedAt, now));

  // 概要
  const overviewEl = document.getElementById('overviewBody');
  if (overviewEl) {
    const overviewText = buildOverviewText(lives);
    if (overviewText) {
      overviewEl.textContent = overviewText;
      overviewEl.classList.remove('empty-note');
    } else {
      overviewEl.textContent = '視聴中の配信はありません。';
      overviewEl.classList.add('empty-note');
    }
  }

  // 配信ごと
  const livesEl = document.getElementById('livesBody');
  if (livesEl) {
    if (!lives.length) {
      livesEl.className = 'empty-note';
      livesEl.textContent = '視聴中の配信が見つかりませんでした。';
    } else {
      livesEl.className = '';
      livesEl.innerHTML = '';
      for (const live of lives) {
        const pre = document.createElement('pre');
        pre.textContent = buildLiveBlockText(live);
        const wrap = document.createElement('div');
        wrap.className = 'live-block';
        wrap.appendChild(pre);
        livesEl.appendChild(wrap);
      }
    }
  }

  // 最終更新(送信時刻 generatedAt)
  const metaEl = document.getElementById('metaLastUpdate');
  if (metaEl) {
    const gen = jsonBlob.generatedAt ? new Date(jsonBlob.generatedAt) : null;
    if (gen && !Number.isNaN(gen.getTime())) {
      const hh = String(gen.getHours()).padStart(2, '0');
      const mm = String(gen.getMinutes()).padStart(2, '0');
      metaEl.textContent = `送信時刻 ${hh}:${mm}`;
    } else {
      metaEl.textContent = '送信時刻 —';
    }
    _lastShownAt = metaEl.textContent;
  }
}

function showError(msg) {
  // 一度でも表示できていたら、通信が一時的に失敗しても前の内容は消さない(電車などで電波が途切れたとき)。
  const metaEl = document.getElementById('metaLastUpdate');
  if (_lastShownAt && metaEl) {
    metaEl.textContent = `${_lastShownAt} · 更新できませんでした`;
    return;
  }
  const overviewEl = document.getElementById('overviewBody');
  if (overviewEl) {
    overviewEl.textContent = msg;
    overviewEl.classList.add('empty-note');
  }
  const livesEl = document.getElementById('livesBody');
  if (livesEl) {
    livesEl.className = 'empty-note';
    livesEl.textContent = '';
  }
}

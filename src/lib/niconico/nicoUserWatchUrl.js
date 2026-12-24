import { isBroadcastId } from '../broadcastUrl.js';

/**
 * 【層】L1 純関数。配信者ごとの watch URL(/watch/user/<数字>)を、その番組の watch URL(/watch/lv…)へ引き直す。
 *
 * ニコ生は /watch/user/<数字> のまま最新の放送(終わっていればタイムシフト)を表示する。追憶は URL の lv で
 * 記録・数字・送信先を決めるので、このままだと全部「この配信は未取得」になる(2026-12-24 実例)。
 * 読み込んだ直後の埋め込みデータは今のページの番組なので、その番組 ID を使う(公式の canonical と同じ URL になる)。
 */
const USER_WATCH_PATH_RE = /^\/watch\/user\/\d+\/?$/;

/**
 * @param {string} href 今のページの URL
 * @param {any} props 埋め込みデータ
 * @returns {string} 番組の watch URL(検索部・ハッシュは残す)。引き直さないときは ''
 */
export function programWatchUrlFromUserWatch(href, props) {
  let u;
  try { u = new URL(href); } catch { return ''; }
  if (!['live.nicovideo.jp', 'sp.live.nicovideo.jp'].includes(u.hostname) || !USER_WATCH_PATH_RE.test(u.pathname)) return '';
  const id = String(props?.program?.nicoliveProgramId || '');
  if (!isBroadcastId(id)) return '';
  u.pathname = `/watch/${id}`;
  return u.href;
}

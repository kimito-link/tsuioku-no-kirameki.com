/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】popup の保存通知(onChanged)で「描き直しの引き金にしてよいか」の分類の一部
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*(import も禁止)
 * 【書けるstorageキー】なし
 * 【正本宣言】「間引き側に回すキー」の一覧はこのファイルのみ
 *
 * 設計 V3(docs/handoff/stable-update-model-IMPLEMENTATION-HANDOFF.md)の一部。
 *
 * ★なぜ要るか(2026-10-12 実測・同じ配信を60秒)
 *   サイドパネルの描き直し 214 回のうち、`allHighFreq=false`(= 450ms 間引きを素通りして即時実行)
 *   になった storage_changed の主犯は、描き直しに使われない診断キーと、書き込みが多いデータキーだった:
 *     nls_backfill_live_metric_v1 ×9 / nls_user_comment_profile_v1 ×8 / nls_gift_* ×5 / nls_instant_push_diag_v1 ×3 …
 *   ・診断キーは selfWrittenStorageKeys.js(=描き直さない)へ(そちらに追加済み)。
 *   ・データキーは「描き直しは要るが、1回ごとに即時でなくてよい」=間引き側(throttle)へ。ここで判定する。
 *
 * 未知のキーは従来どおり即時側(設定トグルの即時反映を壊さない)。ここに足すのは実測で名指しされたものだけ。
 */
import { INFLUENCE_CACHE_KEYS } from './influentialViewer.js';

const THROTTLED_EXTRA_PATTERNS = Object.freeze([
  // 全員分のプロフィール表(約330KB)。popup 自身も書くため、変更のたびの即時描き直しは不要。
  /^nls_user_comment_profile_(?:new_)?v\d+$/i,
  // 匿名の人が1人増えるたびに書く番号の台帳(100秒の計測で140回)。名前の札は 450ms 遅れても支障がない。
  /^nls_anon_numbers_(?:new_)?v\d+_lv\d{1,15}$/i,
  // content がギフトの度に書く。表示は 450ms 遅れても支障がない。
  /^nls_gift_history_throws_lv\d{1,15}$/i,
  /^nls_gift_subapp_history_lv\d{1,15}$/i,
  /*
   * ★v0.1.1952: YouTube 系(YouTube・Twitch・Kick・ふわっち・SHOWROOM・ミクチャ・TikTok)の記録係は、コメントの束ごとに
   *   yt_stream_summaries・yt_voice_*・yt_active_video_id を1回で書く(extension-youtube/src/background-entry.js YT_CHAT_ITEMS)。
   *   ニコ生版で同じ役の nls_cdb_summary_<lv> は間引き側なのに、こちらは未知のキー=即時側を素通りし、
   *   横の欄が束ごとに描き直していた(PC 実測 0.1.1951: SHOWROOM/TikTok/ふわっち/YouTube 前面で tabs.query 毎秒21〜29回・
   *   storage の変化の最多が yt_stream_summaries と yt_voice_state)。ニコ生版と同じ間引き側へ。
   */
  /^yt_stream_summaries$/i,
  /^yt_voice_state$/i,
  /^yt_voice_assignments$/i,
  /^yt_voice_queue$/i,
  /^yt_active_video_id$/i,
  // 2026-12-27: 小分けにしたコメントの本体(nls_cchunk_<lv>_<番号>)と、小分けへ移した印。本体の一覧(index)だけが間引き側だった。
  /^nls_cchunk_/i
]);

/**
 * 高頻度に書かれるが即時でなくてよい(間引き側へ回す)キーか。
 * @param {unknown} key
 * @returns {boolean}
 */
export function isThrottledExtraStorageKey(key) {
  const k = String(key == null ? '' : key);
  if (!k) return false;
  return THROTTLED_EXTRA_PATTERNS.some((re) => re.test(k));
}

/*
 * ★v0.1.1604(設計V3b): 「描き直しは要るが、1回が重いので 3 秒に1回で足りる」キー(=遅い側)。
 *   実データ入り(実機の保存データ 43MB を複製した環境)で、サイドパネルの safeRefresh が 30 秒に 74 回(2.5回/秒)。
 *   描き直し1回=約 0.35 秒(保存データの読み込み約 40 回を含む)なので、メインスレッドの 87% を使い切っていた。
 *   主犯(30秒): score_announce_diag ×14 / report_preview ×14 / live_broadcaster_ctx ×12 / live_ended ×7 / event_dom ×6。
 *   前2者は診断・自己書き込み(selfWrittenStorageKeys.js へ)。残りは描画が読むが、最後の1回が 3 秒以内に
 *   必ず描かれれば足りる(コメント本文は別経路=高頻度側のまま 450ms)。演出(event_dom)は別の即時経路で反映済み。
 */
const SLOW_PATTERNS = Object.freeze([
  /^nls_live_broadcaster_ctx_v\d+$/i,
  // チャンネル放送(ch…)の終了の印も同じ扱い(lv だけだと ch の印が高頻度側に回る)。
  /^nls_live_ended_(?:lv|ch)\d{1,15}$/i,
  // 最後に視聴した URL(複数タブで書き合う・実機で698回/46分)。パネルの URL 解決は別経路でも追従する=3秒に1回で足りる。
  /^nls_last_watch_url$/i,
  // 演出 DOM もチャンネル放送(ch…)のタブは ch… のキーで書かれる(lv だけだと ch のキーが即時側に回る)。
  /^nls_event_dom_(?:lv|ch)\d{1,15}$/i,
  // 2026-12-14: チャンネル放送(ch…)→ 今の番組(lv…)の対応表。content が ch のタブで番組が変わったとき・6時間ごとに書く。
  //   描き直しの材料になるのは次の段階(読み手を canonicalBroadcastId にそろえてから)。未知のキー=即時側に回すと、
  //   ch のタブを開くたびにパネルが即時に丸ごと描き直すので、終了の印(nls_live_ended_ch…)と同じ遅い側へ。
  /^nls_ch_program_alias_v\d+$/i
]);

/**
 * 遅い側(3 秒に1回)でよいキーか。
 * @param {unknown} key
 * @returns {boolean}
 */
export function isSlowStorageKey(key) {
  const k = String(key == null ? '' : key);
  if (!k) return false;
  return SLOW_PATTERNS.some((re) => re.test(k));
}

/**
 * 影響力の人数の控え。顔の印だけが読むので、これだけ変わってもパネル全体は描き直さない。
 * 全体を描き直すと、最下部を見ている人の位置がずれる。
 * @param {unknown} key
 * @returns {boolean}
 */
export function isInfluenceCacheStorageKey(key) {
  return INFLUENCE_CACHE_KEYS.includes(String(key == null ? '' : key));
}

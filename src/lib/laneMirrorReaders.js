/**
 * 【層】L1 配線(storage を引数で受ける)
 * 【この箱に入るもの】応援レーンの鏡を、いま見ている画面(会場・応援プレビュー・状態ページ)があるか
 * 【この箱に入らないもの】鏡の中身・書く間隔(laneMirrorPublishPace.js)
 * 【書けるstorageキー】nls_lane_mirror_seen_v1
 *
 * laneMirrorReaders.js — 誰も見ていない鏡を、顔ぶれが変わるたびに書かないための印。
 *   storage に書くと、前と後の全文が開いている全部の画面とタブへ配られる。2026-12-25 の計測(配信7本)では
 *   鏡だけで30秒に約1,250万文字だった。会場を開いていない人にも、この分がかかっていた。
 */
import { KEY_VENUE_LIVE_OPEN, isVenueLiveOpen } from './venueLiveOpenFlag.js';

/** 応援プレビューと状態ページが、見えているあいだ押し直す印。会場は venueLiveOpenFlag.js の印を使う。 */
export const KEY_LANE_MIRROR_SEEN = 'nls_lane_mirror_seen_v1';
const BEAT_MS = 30_000;

/**
 * 鏡を見る画面の側: 見えているあいだ印を押す。閉じたら90秒で切れる。
 * @param {{ storage?: any, doc?: any, now?: () => number, every?: (fn: () => void, ms: number) => unknown }} [deps]
 */
export function announceLaneMirrorReader(deps = {}) {
  const storage = deps.storage || globalThis.chrome?.storage?.local;
  const doc = deps.doc || globalThis.document;
  const now = deps.now || (() => Date.now());
  const every = deps.every || ((fn, ms) => setInterval(fn, ms));
  const beat = () => {
    if (doc?.hidden) return;
    try {
      void Promise.resolve(storage.set({ [KEY_LANE_MIRROR_SEEN]: { open: true, at: now() } })).catch(() => {});
    } catch { /* 拡張が入れ替わった */ }
  };
  beat();
  every(beat, BEAT_MS);
  doc?.addEventListener?.('visibilitychange', beat);
}

/**
 * 鏡を書く側: 見ている画面があるか。storage を読み終えるまでと、読めないときは「ある」とする(今までどおり書く)。
 * @param {{ storage?: any, onChanged?: any, now?: () => number, onOpen: () => void }} deps onOpen = 見る画面が新しく開いた
 * @returns {() => boolean}
 */
export function watchLaneMirrorReaders(deps) {
  const storage = deps.storage || globalThis.chrome?.storage?.local;
  const onChanged = deps.onChanged || globalThis.chrome?.storage?.onChanged;
  const now = deps.now || (() => Date.now());
  const keys = [KEY_VENUE_LIVE_OPEN, KEY_LANE_MIRROR_SEEN];
  /** @type {Record<string, unknown> | null} */
  let marks = null;
  const has = () => !marks || keys.some((key) => isVenueLiveOpen(/** @type {Record<string, unknown>} */ (marks)[key], now()));
  try {
    onChanged.addListener((/** @type {any} */ changes, /** @type {string} */ area) => {
      const hit = area === 'local' ? keys.filter((key) => key in changes) : [];
      if (!hit.length) return;
      const before = has();
      marks = { ...marks };
      for (const key of hit) marks[key] = changes[key].newValue;
      if (!before && has()) deps.onOpen();
    });
    void storage.get(keys).then((/** @type {any} */ bag) => { marks = { ...bag, ...marks }; }).catch(() => {});
  } catch { /* 読めなければ、見ている画面があるものとして書く */ }
  return has;
}

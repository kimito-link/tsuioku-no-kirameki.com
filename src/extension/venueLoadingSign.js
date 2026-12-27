// venueLoadingSign.js — 会場の「読み込み中」。見た目は lib の loadingMark.js、ここは出す・消すの決まりと置き場所だけ。
//   まだ誰も並んでいない → 席の真ん中に大きく。もう並んでいて続きを読んでいる → 一番上の行に小さく+下端に流れる線。
// 新しいタイマーは作らない。数字の帯を描くとき(約1秒おき)と、席・コメントの読み込みが変わったときに paint を呼ぶ。
import { createLoadingMark, setTextWithLoading } from '../lib/loadingMark.js';
import { setHiddenIfChanged, setTextIfChanged } from '../lib/domWriteIfChanged.js';
import { videoLoadProgressText } from '../lib/videoWatch/videoTopStats.js';
import { INITIAL_ZERO_SETTLE_GRACE_MS } from '../lib/pickCountToShow.js';

/** 記録や動画のコメントがあるはずなのに誰も出ないとき、待つ上限。過ぎたら空の案内に戻す(回り続けない) */
export const VENUE_LOADING_MAX_MS = 15_000;
/** 動画・録画のコメントを実際に読んでいる最中の上限。長い録画は20秒ほどかかる(実測)ので長めに待つ */
export const VENUE_FEED_LOADING_MAX_MS = 60_000;
/** 続きを1ページずつ読む合間に、出たり消えたりさせない */
export const VENUE_LOADING_LINGER_MS = 1_500;

/**
 * @typedef {{
 *   video: boolean, unread?: boolean, seats: boolean, elapsedMs: number, readDone?: boolean, recordedCount?: number | null, paused?: boolean,
 *   feed?: { loading?: unknown, done?: unknown, full?: unknown, error?: unknown, loaded?: unknown, total?: unknown, needsOpen?: unknown } | null,
 * }} VenueLoadingInput
 */

/**
 * @param {VenueLoadingInput} s unread=コメントを読む仕組みが無いサービスの動画 / elapsedMs は会場を開いてから(配信を移ったら、移ってから)の時間
 * @returns {{ mode: '' | 'empty' | 'more', percent: string }}
 */
export function venueLoadingState(s) {
  const none = { mode: /** @type {const} */ (''), percent: '' };
  if (s.paused && !s.seats) return none;
  if (s.unread) return none;
  if (s.video) {
    const feed = s.feed || null;
    if (feed?.loading === true) {
      if (!s.seats && s.elapsedMs >= VENUE_FEED_LOADING_MAX_MS) return none;
      const loaded = Number(feed.loaded) || 0;
      const total = Number(feed.total) || 0;
      const label = loaded > 0 && total > 0
        ? videoLoadProgressText({ commentFeed: feed }, { recorded: loaded, officialComments: total }).label
        : '';
      return { mode: s.seats ? 'more' : 'empty', percent: /\d+%/.exec(label)?.[0] || '' };
    }
    if (s.seats || feed?.done === true || feed?.full === true || feed?.error || feed?.needsOpen === true) return none;
    return s.elapsedMs < VENUE_LOADING_MAX_MS ? { mode: 'empty', percent: '' } : none;
  }
  if (s.seats) return none;
  const waiting = s.elapsedMs < INITIAL_ZERO_SETTLE_GRACE_MS
    || (s.elapsedMs < VENUE_LOADING_MAX_MS && (s.readDone !== true || Number(s.recordedCount) > 0));
  return waiting ? { mode: 'empty', percent: '' } : none;
}

export const VENUE_LOADING_SIGN_CSS = `
  .nlsb-root { --nl-loading-color: #ffd88a; }
  .nlsb-loading-center {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    place-items: center;
    pointer-events: none;
    container-type: size;
    &[hidden] { display: none; }
  }
  .nlsb-seats.nlsb-is-loading :is(.nlsb-empty-message, .nlsb-story-diag, .nlsb-vgrid-empty) { display: none; }
  /* 「続きを見る」は輪の真下に来る。画面に入ると続きを読む目印でもあるので、場所は残して見えなくする */
  .nlsb-seats.nlsb-is-loading .nlsb-vgrid-more { visibility: hidden; }
  /* 席が無いと会場の箱が1行まで縮むので、読み込み中の表示が入る高さを取る */
  .nlsb-seats.nlsb-is-loading {
    overflow: hidden;
    /* min-height にすると、低い窓で箱からはみ出して切れる。中身の高さにして、足りなければ縮ませる */
    &::before {
      content: '';
      display: block;
      height: 140px;
    }
  }
  @container (height <= 130px) {
    .nlsb-loading-center > [data-nl-loading='panel']::before {
      display: inline-block;
      width: 20px;
      height: 20px;
      margin: 0 8px 0 0;
      border-width: 3px;
      vertical-align: -4px;
    }
  }
  .nlsb-bar { position: relative; }
  .nlsb-loading-more {
    flex: none;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
  }
`;

/**
 * @param {{ title: HTMLElement, seatsHost: HTMLElement, read: () => Omit<VenueLoadingInput, 'elapsedMs'>, now?: () => number }} deps
 */
export function createVenueLoadingSign(deps) {
  const doc = deps.seatsHost.ownerDocument;
  const now = deps.now || Date.now;
  const center = doc.createElement('div');
  center.className = 'nlsb-loading-center';
  const panel = createLoadingMark(doc, 'panel', 'コメントを読み込み中');
  center.append(panel);
  const more = createLoadingMark(doc, 'text');
  more.className = 'nlsb-loading-more';
  const line = createLoadingMark(doc, 'line');
  center.hidden = more.hidden = line.hidden = true;
  deps.seatsHost.append(center);
  deps.title.after(more);
  deps.title.parentElement?.append(line);
  let since = now();
  let moreSeenAt = 0;
  const paint = () => {
    const at = now();
    const s = venueLoadingState({ ...deps.read(), elapsedMs: at - since });
    if (s.mode === 'more') moreSeenAt = at;
    const showMore = s.mode === 'more' || (s.mode === '' && moreSeenAt > 0 && at - moreSeenAt < VENUE_LOADING_LINGER_MS);
    const empty = s.mode === 'empty';
    setHiddenIfChanged(center, !empty);
    deps.seatsHost.classList.toggle('nlsb-is-loading', empty);
    setHiddenIfChanged(more, !showMore);
    setHiddenIfChanged(line, !showMore && !empty);
    if (empty) setTextIfChanged(panel, `コメントを読み込み中${s.percent && ` ${s.percent}`}`);
    if (s.mode === 'more') setTextWithLoading(more, `読み込み中${s.percent && ` ${s.percent}`}`);
  };
  return {
    paint,
    /** 会場を開いた・別の配信へ移った */
    restart: () => { since = now(); moreSeenAt = 0; paint(); },
  };
}

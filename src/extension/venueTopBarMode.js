/**
 * 会場の上の帯「応援／影響力」の切り替え(2026-12-25 りんく決定: 帯の高さは変えず中身だけ入れ替える)。
 * 影響力の並べ方はレポート・横の欄と同じ(venueInfluenceTop → influenceRanking.js)。
 * コメントした人のフォロワー数が分からないサービスは、影響力を押してもずっと空になる(2026-12-27 Instagram)。
 *   その場所には、コメントに付いたいいねの順を出す。いいねも無い所(ABEMA)はボタンを出さない。
 */
import { VENUE_TOP_SUPPORTERS_BAR } from '../lib/venueSeats.js';
import { rankVideoCommentLikes } from '../lib/videoWatch/videoTopSupporters.js';
import { onVenueInfluenceChange, venueInfluenceTop } from './venueInfluenceMark.js';

/** @typedef {'support' | 'influence' | 'likes'} VenueTopBarMode */

/**
 * 「応援」の隣に出す順位。
 * @param {unknown} platformId
 * @param {boolean} video 動画・投稿のページか
 * @returns {{ mode: VenueTopBarMode, text: string } | null}
 */
export function venueSecondRanking(platformId, video) {
  const id = String(platformId || '');
  if (id === 'abema') return null;
  if (id === 'instagram') return { mode: 'likes', text: 'いいね' };
  // ニコニコ動画のコメントは誰が書いたかが暗号の番号で届き、本人のページに結べない
  if (id === 'niconico' && video) return { mode: 'likes', text: 'ニコる' };
  return { mode: 'influence', text: '影響力' };
}

/**
 * @param {HTMLElement} label 帯の左の見出し(ここにボタンを2つ置く)
 * @param {() => void} repaint 切り替えたとき・影響力の並びが変わりうるときに帯を描き直す
 * @param {{ uid: () => unknown, source?: () => unknown }} [broadcaster] 配信者(会場の席には座るが、影響力の順位には入れない。横の欄・レポートと同じ)。
 *   source は会場の数字の帯と同じ材料(ニコ生は同期・ほかのサービスは Promise)で、その snapshot の配信者の欄を使う
 * @param {unknown} [platformId]
 */
export function wireVenueTopBarMode(label, repaint, broadcaster = { uid: () => '' }, platformId = '') {
  /** @type {VenueTopBarMode} */
  let mode = 'support';
  let second = venueSecondRanking(platformId, false);
  for (const [value, text] of [['support', '応援'], [second?.mode || '', second?.text || '']]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nlsb-topbar-mode';
    btn.dataset.mode = value;
    btn.textContent = text;
    btn.setAttribute('aria-pressed', String(value === mode));
    btn.hidden = !value;
    label.appendChild(btn);
  }
  const secondBtn = /** @type {HTMLButtonElement} */ (label.lastElementChild);
  /** @param {VenueTopBarMode} next */
  const setMode = (next) => {
    mode = next;
    for (const el of label.children) el.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (el).dataset.mode === mode));
  };
  /** 配信から動画へ移ると、出せる順位が変わることがある @param {boolean} video */
  const syncSecond = (video) => {
    const next = venueSecondRanking(platformId, video);
    if (next?.mode === second?.mode && next?.text === second?.text) return;
    if (mode === second?.mode) setMode('support');
    second = next;
    secondBtn.hidden = !next;
    secondBtn.dataset.mode = next?.mode || '';
    secondBtn.textContent = next?.text || '';
  };
  label.addEventListener('click', (ev) => {
    const btn = ev.target instanceof Element ? ev.target.closest('.nlsb-topbar-mode') : null;
    const next = btn instanceof HTMLElement ? btn.dataset.mode : '';
    if ((next !== 'support' && next !== second?.mode) || next === mode) return;
    setMode(/** @type {VenueTopBarMode} */ (next));
    if (mode === 'influence') readCaster();
    repaint();
  });
  /** @type {BroadcasterHint['snapshot']} */
  let casterSnap = null;
  let casterReadAt = 0;
  // 配信者の欄は配信が変わらない限り同じなので、影響力を出している間だけ 30 秒に1回まで読み直す
  const readCaster = () => {
    if (!broadcaster.source || Date.now() - casterReadAt < 30_000) return;
    casterReadAt = Date.now();
    Promise.resolve(broadcaster.source()).then((src) => {
      casterSnap = /** @type {any} */ (src)?.snapshot || null;
      if (mode === 'influence') repaint();
    }, () => {});
  };
  // 影響力の並びは人数が届くたびに変わる。まとめて1秒に1回だけ並べ直す
  let timer = 0;
  onVenueInfluenceChange(() => {
    if (mode !== 'influence' || timer) return;
    timer = window.setTimeout(() => { timer = 0; if (mode === 'influence') { readCaster(); repaint(); } }, 1_000);
  });
  /** @type {any[]} */
  let support = [];
  /** @type {() => any[]} */
  let pool = () => [];
  return {
    mode: () => mode,
    /**
     * @param {unknown} supportList 応援の順
     * @param {() => any[]} [poolOf] 会場に来た人(配信者は入れない)。影響力・いいねの順はここから並べる
     * @param {boolean} [video] 動画・投稿のページか
     */
    setSource(supportList, poolOf, video = false) {
      syncSecond(video);
      support = Array.isArray(supportList) ? supportList : [];
      if (poolOf) pool = poolOf;
    },
    /** いまの切り替えで帯に出す人。 */
    list: () => {
      if (mode === 'likes') return rankVideoCommentLikes(pool());
      return mode === 'influence' ? venueInfluenceTop(withoutBroadcaster(pool(), { uid: broadcaster.uid(), snapshot: casterSnap }), VENUE_TOP_SUPPORTERS_BAR) : support;
    },
  };
}

/**
 * @typedef {{ uid?: unknown, snapshot?: { broadcasterUserId?: unknown, broadcasterName?: unknown, broadcasterPageUrl?: unknown } | null }} BroadcasterHint
 */

/** 配信者ページの URL の最後の部分(ツイキャス twitcasting.tv/<名前>・YouTube /@名前 など)。 */
const lastSegment = (/** @type {unknown} */ url) => String(url ?? '').replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop()?.replace(/^@/, '').toLowerCase() || '';
const clean = (/** @type {unknown} */ v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/**
 * 配信者本人を外す。会場の ID の形はサービスごとに違う(ツイキャスの名前・ふわっちの w:名前・仮の番号)ので、
 * ID・配信者ページの名前・表示名のどれかが合えば本人とみなす(横の欄の inferBroadcasterUserIdFromComments も表示名で探す)。
 * @template {{ userId?: unknown, key?: unknown, name?: unknown, login?: unknown, channelId?: unknown }} P
 * @param {readonly P[]} people
 * @param {BroadcasterHint} hint
 */
export function withoutBroadcaster(people, hint) {
  const snap = hint?.snapshot || {};
  const ids = new Set([hint?.uid, snap.broadcasterUserId].map(clean).filter(Boolean));
  const seg = lastSegment(snap.broadcasterPageUrl);
  const login = seg.length >= 3 ? seg : '';
  const name = clean(snap.broadcasterName);
  if (!ids.size && !login && !name) return people;
  /** @param {P} p */
  const ownLogins = (p) => [p.login, p.userId, p.channelId].map((v) => clean(v).toLowerCase().replace(/^[a-z]{2}:/, '').replace(/^@/, ''));
  return people.filter((p) => !(
    ids.has(clean(p.userId)) || ids.has(clean(p.key))
    || (login && ownLogins(p).includes(login))
    || (name && clean(p.name) === name)
  ));
}

/** 切り替えた順位に出せる人がいないときの一言。 @param {VenueTopBarMode} mode */
export function venueTopBarEmpty(mode) {
  const empty = document.createElement('p');
  empty.className = 'nlsb-topbar-empty';
  empty.textContent = mode === 'likes' ? 'コメントに反応が付いた人はまだいません' : 'フォロワー・登録者の人数が分かった人はまだいません';
  return empty;
}

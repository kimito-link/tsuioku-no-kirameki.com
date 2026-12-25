/**
 * 会場の上の帯「応援／影響力」の切り替え(2026-12-25 りんく決定: 帯の高さは変えず中身だけ入れ替える)。
 * 影響力の並べ方はレポート・横の欄と同じ(venueInfluenceTop → influenceRanking.js)。
 */
import { VENUE_TOP_SUPPORTERS_BAR } from '../lib/venueSeats.js';
import { onVenueInfluenceChange, venueInfluenceTop } from './venueInfluenceMark.js';

/**
 * @param {HTMLElement} label 帯の左の見出し(ここにボタンを2つ置く)
 * @param {() => void} repaint 切り替えたとき・影響力の並びが変わりうるときに帯を描き直す
 * @param {() => unknown[]} [broadcasterIds] 配信者の ID(会場の席には座るが、影響力の順位には入れない。横の欄・レポートと同じ)
 */
export function wireVenueTopBarMode(label, repaint, broadcasterIds = () => []) {
  /** @type {'support' | 'influence'} */
  let mode = 'support';
  for (const [value, text] of [['support', '応援'], ['influence', '影響力']]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nlsb-topbar-mode';
    btn.dataset.mode = value;
    btn.textContent = text;
    btn.setAttribute('aria-pressed', String(value === mode));
    label.appendChild(btn);
  }
  label.addEventListener('click', (ev) => {
    const btn = ev.target instanceof Element ? ev.target.closest('.nlsb-topbar-mode') : null;
    const next = btn instanceof HTMLElement ? btn.dataset.mode : '';
    if ((next !== 'support' && next !== 'influence') || next === mode) return;
    mode = next;
    for (const el of label.children) el.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (el).dataset.mode === mode));
    repaint();
  });
  // 影響力の並びは人数が届くたびに変わる。まとめて1秒に1回だけ並べ直す
  let timer = 0;
  onVenueInfluenceChange(() => {
    if (mode !== 'influence' || timer) return;
    timer = window.setTimeout(() => { timer = 0; if (mode === 'influence') repaint(); }, 1_000);
  });
  /** @type {any[]} */
  let support = [];
  /** @type {() => any[]} */
  let pool = () => [];
  return {
    mode: () => mode,
    /**
     * @param {unknown} supportList 応援の順
     * @param {() => any[]} [poolOf] 会場に来た人(配信者は入れない)。影響力の順はここから並べる
     */
    setSource(supportList, poolOf) {
      support = Array.isArray(supportList) ? supportList : [];
      if (poolOf) pool = poolOf;
    },
    /** いまの切り替えで帯に出す人。 */
    list: () => (mode === 'influence' ? venueInfluenceTop(withoutBroadcaster(pool(), broadcasterIds()), VENUE_TOP_SUPPORTERS_BAR) : support),
  };
}

/**
 * @template {{ userId?: unknown, key?: unknown }} P
 * @param {readonly P[]} people
 * @param {unknown[]} ids
 */
export function withoutBroadcaster(people, ids) {
  const own = new Set(ids.map((id) => String(id ?? '').trim()).filter(Boolean));
  if (!own.size) return people;
  return people.filter((p) => !own.has(String(p.userId ?? '').trim()) && !own.has(String(p.key ?? '').trim()));
}

/** 影響力に切り替えたのに人数の分かる人がいないときの一言。 */
export function venueTopBarInfluenceEmpty() {
  const empty = document.createElement('p');
  empty.className = 'nlsb-topbar-empty';
  empty.textContent = 'フォロワー・登録者の人数が分かった人はまだいません';
  return empty;
}

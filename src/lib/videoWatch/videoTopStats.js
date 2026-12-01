/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】横の欄の動画ページの一番上に出す「記録・再生数」の2枚の札と、その下の小さな数字の並び(HTML)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 新しい Observer / タイマー
 * 【書けるstorageキー】なし
 *
 * v0.1.2313(りんく 12-01「全体のコメント数と再生数でてない」「ベースはこれですよ」= ライブの横の欄の上):
 *   動画ページでも、ライブと同じ形(大きい札2枚 → 小さい数字の並び)で一番上に出す。
 *   見た目はライブの部品の class をそのまま使う(新しい札の種類・新しいデザインは作らない)。
 *   数はカードが既に持っている値だけ(作らない・通信しない)。読めていない数は「—」(0 にしない)。
 *   id は付けない(ライブの札 #liveStatCards とぶつけない)。印は data-nl-video-top-stats。
 */

export const VIDEO_TOP_STATS_ATTR = 'data-nl-video-top-stats';

/** @param {unknown} s */
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** @param {unknown} v @returns {number | null} */
function count(v) {
  if (v == null || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** @param {number | null} n */
function fmt(n) {
  return n == null ? '—' : n.toLocaleString('ja-JP');
}

/**
 * @param {string} key @param {string} label @param {number | string | null} value @param {string} [unit]
 */
function chip(key, label, value, unit = '') {
  const text = typeof value === 'number' ? fmt(value) : (value ? String(value) : '—');
  const ph = text === '—';
  return (
    `<div class="nl-official-nico-stats__chip" data-nl-video-metric="${esc(key)}">` +
    `<span class="nl-official-nico-stats__label">${esc(label)}</span>` +
    `<span class="nl-official-nico-stats__val${ph ? ' is-placeholder' : ''}">${esc(text)}</span>` +
    (unit && !ph ? `<span class="nl-official-nico-stats__unit">${esc(unit)}</span>` : '') +
    `</div>`
  );
}

/**
 * 動画のカード(YouTube・ニコ動・録画のどれでも)から、一番上の数字を決める。
 * @param {any} card
 * @returns {{ recorded: number | null, officialComments: number | null, views: number | null, chips: { key: string, label: string, value: number | string | null, unit?: string }[] } | null}
 */
export function videoTopStatsModel(card) {
  if (!card || typeof card !== 'object') return null;
  const f = card.facts && typeof card.facts === 'object' ? card.facts : {};
  const b = card.behavior && typeof card.behavior === 'object' ? card.behavior : {};
  // v0.1.2319: 記録は「読み込んだコメントの行の数」(card.readComments)を正にする。投稿者ごとの合計は 80 人で止まり、
  //   同じ人が二重に入ると倍になっていた(PqJNc9KVIZE 実測: 80 件で 160)。行の数が無いカード(録画・ニコ動・古いカード)は今までどおり
  const read = count(card.readComments);
  const recordedRaw = read != null && read > 0 ? read : count(b.commentsTotal);
  // 0 件は「まだ読めていない」ことが多い(ページの下のコメント欄が描かれる前)。公式が 0 件と分かっているときだけ 0 と出す
  const officialComments = count(f.commentTotal);
  const recorded = recordedRaw != null && (recordedRaw > 0 || officialComments === 0) ? recordedRaw : null;
  const views = count(card.viewCount);
  /** @type {{ key: string, label: string, value: number | string | null, unit?: string }[]} */
  const chips = [{ key: 'comments', label: 'コメント', value: officialComments, unit: '件' }];
  const extra = [
    ['likes', '高評価'],
    ['hype', 'ハイプ'],
    ['bookmarks', 'マイリスト'],
    ['gifts', 'ギフト'],
    ['ads', 'ニコニ広告'],
    ['shares', 'シェア'],
    ['supporters', 'サポーター'],
    ['items', 'アイテム'],
    ['teaBombs', 'お茶爆'],
  ];
  for (const [key, label] of extra) {
    const n = count(f[key]);
    if (n != null) chips.push({ key, label, value: n });
  }
  chips.push({ key: 'published', label: '投稿', value: String(f.publishedText || '') || null });
  if (f.lengthText) chips.push({ key: 'length', label: '長さ', value: String(f.lengthText) });
  return { recorded, officialComments, views, chips };
}

/**
 * ライブの横の欄の上と同じ形の HTML。カードが無ければ ''。
 * @param {any} card
 * @returns {string}
 */
export function videoTopStatsHtml(card) {
  const m = videoTopStatsModel(card);
  if (!m) return '';
  const official = m.officialComments != null
    ? `<div class="nl-live-stat-sub nl-live-stat-sub--official">公式 ${esc(fmt(m.officialComments))} 件</div>`
    : '';
  return (
    `<div class="nl-live-stat-cards" ${VIDEO_TOP_STATS_ATTR}="1" role="group" aria-label="この動画の数字">` +
    `<div class="nl-live-stat-card nl-live-stat-card--comments" title="この動画のページから、このPCに読み込んだコメントの件数です。下へ読み進めるか「全部読む」で増えます。">` +
    `<img class="nl-live-stat-icon" src="images/yukkuri-charactore-english/link/link-yukkuri-smile-mouth-open.png" alt="" decoding="async" />` +
    `<div class="nl-live-stat-label">記録</div>` +
    `<div class="nl-live-stat-value${m.recorded == null ? ' is-placeholder' : ''}">${esc(fmt(m.recorded))}</div>` +
    `<div class="nl-live-stat-unit">コメント</div>` +
    official +
    `</div>` +
    `<div class="nl-live-stat-card nl-live-stat-card--concurrent" title="動画のページが出している公式の再生回数です。">` +
    `<img class="nl-live-stat-icon" src="images/yukkuri-charactore-english/konta/kitsune-yukkuri-smile-mouth-open.png" alt="" decoding="async" />` +
    `<div class="nl-live-stat-label">再生数</div>` +
    `<div class="nl-live-stat-value${m.views == null ? ' is-placeholder' : ''}">${esc(fmt(m.views))}</div>` +
    `<div class="nl-live-stat-unit">回</div>` +
    `</div>` +
    `<div class="nl-official-nico-stats__row" role="group" aria-label="この動画の公式の数字">` +
    m.chips.map((c) => chip(c.key, c.label, c.value, c.unit)).join('') +
    `</div>` +
    `</div>`
  );
}

/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】追憶のきらめき独自の「場の空気バランス」を、コメントの本文と発言者から決める。
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 新しい Observer / タイマー / 外部 AI / 新しい辞書
 * 【書けるstorageキー】なし
 * 【正本宣言】場の空気の帯・参加の広がり・次の一手ヒントの決まりはこのファイルだけ。
 *   気持ちの種類は commentEmotionHeatmap.js の 8 種類を再利用する(新しい判定辞書は作らない)。
 *
 * 独自性:
 *   文字数や「短い反応」などの汎用集計ではなく、配信者が「今の場の空気」と
 *   「次に拾うと伸びること」を一瞬で掴める、振り返り・応援・再訪問向けの指標。
 *   外部 AI には送らない。決まった言葉と絵文字だけの目安。
 *
 * @module atmosphereBalance
 */

import { classifyCommentEmotion } from './commentEmotionHeatmap.js';
import { isAnonymousViewer } from './viewerBehavior.js';

/** 空気の帯の順(左から。気になる声は件数があるときだけ出す)。 */
export const ATMOSPHERE_BAND_IDS = Object.freeze(['cheer', 'fun', 'daily', 'ask', 'harsh']);

/** @type {Readonly<Record<string, { id: string, label: string, color: string, optional?: boolean }>>} */
export const ATMOSPHERE_BANDS = Object.freeze({
  cheer: Object.freeze({ id: 'cheer', label: '応援・称賛', color: '#e53935' }),
  fun: Object.freeze({ id: 'fun', label: '笑い・盛り上がり', color: '#f4b942' }),
  daily: Object.freeze({ id: 'daily', label: '共感・日常', color: '#c9b8a0' }),
  ask: Object.freeze({ id: 'ask', label: '質問・反応', color: '#5b7cba' }),
  harsh: Object.freeze({ id: 'harsh', label: '気になる声', color: '#1a237e', optional: true }),
});

/** 既存 8 種類 → 空気の帯。新しい辞書は作らず、同じ判定結果を束ねるだけ。 */
export const EMOTION_TO_ATMOSPHERE_BAND = Object.freeze({
  cheer: 'cheer',
  moved: 'cheer',
  wow: 'fun',
  fun: 'fun',
  plain: 'daily',
  sad: 'daily',
  ask: 'ask',
  harsh: 'harsh',
});

export const ATMOSPHERE_PRIVACY_NOTE =
  '手元のブラウザ内だけでキーワードから目安を集計（外部AIへの送信なし）';

/** POP・会場の再計算で見る本文の上限(低スペックでも重くしない)。レポートは呼び出し側が渡した件数を全部見る。 */
export const ATMOSPHERE_LIVE_TEXT_CAP = 500;

/**
 * @typedef {{
 *   text: string,
 *   userId: string,
 *   name: string,
 *   isAnonymous: boolean,
 *   relation?: 'regular' | 'new' | 'unknown' | '',
 * }} AtmosphereComment
 *
 * @typedef {{
 *   id: string,
 *   label: string,
 *   color: string,
 *   count: number,
 *   ratio: number,
 * }} AtmosphereBand
 *
 * @typedef {{
 *   total: number,
 *   classified: number,
 *   bands: AtmosphereBand[],
 *   top3Share: number | null,
 *   top3ShareText: string,
 *   perPersonAvg: number | null,
 *   perPersonAvgText: string,
 *   uniquePeople: number,
 *   namedPeople: number,
 *   anonymousComments: number,
 *   anonymousRate: number | null,
 *   anonymousRateText: string,
 *   newShare: number | null,
 *   spreadLabel: string,
 *   hint: string,
 *   privacyNote: string,
 *   sig: string,
 * }} AtmosphereBalance
 */

/** @param {unknown} v */
function str(v) {
  return v == null ? '' : String(v);
}

/** @param {unknown} row */
function commentTextOf(row) {
  if (row == null) return '';
  if (typeof row === 'string') return row.replace(/\s+/g, ' ').trim();
  if (typeof row !== 'object') return '';
  const o = /** @type {any} */ (row);
  return str(o.text ?? o.body ?? o.message ?? o.comment ?? '').replace(/\s+/g, ' ').trim();
}

/** @param {unknown} id @param {unknown} name */
function isAnon(id, name) {
  try {
    return isAnonymousViewer(id, name);
  } catch {
    return !str(id).trim();
  }
}

/**
 * レーンの鏡・横の欄の人ごとの行・マーケHTMLのコメント列など、形の違う入力を同じ行にそろえる。
 * @param {unknown} source
 * @returns {AtmosphereComment[]}
 */
export function normalizeAtmosphereComments(source) {
  /** @type {AtmosphereComment[]} */
  const out = [];
  try {
    const walk = (/** @type {unknown} */ input, /** @type {string} */ inheritedId, /** @type {string} */ inheritedName, /** @type {boolean | null} */ inheritedAnon, /** @type {string} */ inheritedRelation) => {
      if (input == null) return;
      if (Array.isArray(input)) {
        for (const item of input) walk(item, inheritedId, inheritedName, inheritedAnon, inheritedRelation);
        return;
      }
      if (typeof input === 'string') {
        const text = commentTextOf(input);
        if (!text && !inheritedId) return;
        out.push(rowOf(text, inheritedId, inheritedName, inheritedAnon, inheritedRelation));
        return;
      }
      if (typeof input !== 'object') return;
      const o = /** @type {any} */ (input);

      // レーンの鏡(5段のセル)
      if (o.link || o.gift || o.konta || o.tanu || o.ad) {
        for (const tier of ['link', 'gift', 'ad', 'konta', 'tanu']) {
          if (Array.isArray(o[tier])) walk(o[tier], '', '', null, '');
        }
        return;
      }

      // 横の欄のボード
      if (Array.isArray(o.rows)) {
        walk(o.rows, '', '', null, '');
        return;
      }

      const userId = str(o.userId ?? o.uid ?? o.id ?? inheritedId).trim();
      const name = str(o.name ?? o.nameLine ?? o.title ?? inheritedName).replace(/\s+/g, ' ').trim();
      const relation = str(o.relation ?? inheritedRelation).trim();
      const anon = o.isAnonymous === true || o.isAnonymous === false
        ? o.isAnonymous === true
        : (inheritedAnon != null ? inheritedAnon : isAnon(userId, name));

      if (Array.isArray(o.recentTexts) || Array.isArray(o.comments)) {
        const texts = Array.isArray(o.recentTexts) ? o.recentTexts : o.comments;
        const before = out.length;
        walk(texts, userId, name, anon, relation);
        const added = out.length - before;
        // 件数だけ分かって本文が少ないときは、広がりの人数に使う空の行を足さない
        // (本文がある行だけで空気と人数を揃える)。stats.c は参考にしない。
        if (added === 0) {
          const n = Number(o.commentCount);
          if (Number.isFinite(n) && n > 0 && userId) {
            // 本文がまだ無い人は、参加の広がりだけに使う(空気の帯には入れない)
            for (let i = 0; i < Math.min(Math.floor(n), 40); i += 1) {
              out.push(rowOf('', userId, name, anon, relation));
            }
          }
        }
        return;
      }

      const text = commentTextOf(o);
      if (text || userId) out.push(rowOf(text, userId, name, anon, relation));
    };
    walk(source, '', '', null, '');
  } catch {
    return [];
  }
  return out;
}

/**
 * @param {string} text
 * @param {string} userId
 * @param {string} name
 * @param {boolean} isAnonymous
 * @param {string} relation
 * @returns {AtmosphereComment}
 */
function rowOf(text, userId, name, isAnonymous, relation) {
  const rel = relation === 'regular' || relation === 'new' || relation === 'unknown' ? relation : '';
  return { text, userId, name, isAnonymous: !!isAnonymous, relation: rel };
}

/** @param {number} n */
function pctText(n) {
  if (n == null || !Number.isFinite(n)) return '';
  const p = Math.round(n * 1000) / 10;
  return `${p % 1 === 0 ? String(p.toFixed(0)) : String(p)}%`;
}

/**
 * @param {unknown} source
 * @param {{ maxTexts?: number, includeHint?: boolean }} [opts]
 * @returns {AtmosphereBalance}
 */
export function computeAtmosphereBalance(source, opts = {}) {
  const empty = emptyBalance();
  let comments;
  try {
    comments = normalizeAtmosphereComments(source);
  } catch {
    return empty;
  }
  const total = comments.length;
  if (total === 0) return empty;

  const maxTexts = Number.isFinite(Number(opts.maxTexts)) && Number(opts.maxTexts) > 0
    ? Math.floor(Number(opts.maxTexts))
    : Infinity;

  /** @type {Record<string, number>} */
  const bandCounts = { cheer: 0, fun: 0, daily: 0, ask: 0, harsh: 0 };
  let classified = 0;
  const textRows = comments.filter((c) => c.text);
  const start = textRows.length > maxTexts ? textRows.length - maxTexts : 0;
  for (let i = start; i < textRows.length; i += 1) {
    let kind = 'plain';
    try {
      kind = classifyCommentEmotion(textRows[i].text).kind;
    } catch {
      kind = 'plain';
    }
    const band = Object.prototype.hasOwnProperty.call(EMOTION_TO_ATMOSPHERE_BAND, kind)
      ? EMOTION_TO_ATMOSPHERE_BAND[/** @type {keyof typeof EMOTION_TO_ATMOSPHERE_BAND} */ (kind)]
      : 'daily';
    bandCounts[band] += 1;
    classified += 1;
  }

  const bands = ATMOSPHERE_BAND_IDS.map((id) => {
    const meta = ATMOSPHERE_BANDS[id];
    const count = bandCounts[id] || 0;
    return {
      id,
      label: meta.label,
      color: meta.color,
      count,
      ratio: classified > 0 ? count / classified : 0,
    };
  }).filter((b) => !ATMOSPHERE_BANDS[b.id].optional || b.count > 0);

  /** @type {Map<string, { count: number, named: boolean, isAnonymous: boolean, relation: string }>} */
  const people = new Map();
  let anonymousComments = 0;
  let newComments = 0;
  let relationKnown = 0;
  for (let i = 0; i < comments.length; i += 1) {
    const c = comments[i];
    const anon = c.isAnonymous === true || isAnon(c.userId, c.name);
    if (anon) anonymousComments += 1;
    if (c.relation === 'new' || c.relation === 'regular') {
      relationKnown += 1;
      if (c.relation === 'new') newComments += 1;
    }
    const key = anon
      ? (genericAnonId(c.userId) ? `anon#${i}` : `anon:${c.userId || c.name || i}`)
      : (c.userId || `named:${c.name || i}`);
    const cur = people.get(key);
    if (cur) cur.count += 1;
    else people.set(key, { count: 1, named: !anon, isAnonymous: anon, relation: c.relation || '' });
  }

  const uniquePeople = people.size;
  const namedPeople = [...people.values()].filter((p) => p.named).length;
  const namedCounts = [...people.values()].filter((p) => p.named).map((p) => p.count).sort((a, b) => b - a);
  const top3 = namedCounts.slice(0, 3).reduce((s, n) => s + n, 0);
  const top3Share = namedPeople > 0 && total > 0 ? top3 / total : null;
  const perPersonAvg = uniquePeople > 0 ? Math.round((total / uniquePeople) * 10) / 10 : null;
  const anonymousRate = total > 0 && anonymousComments > 0 ? anonymousComments / total : null;
  const newShare = relationKnown > 0 ? newComments / relationKnown : null;

  const spreadLabel = pickSpreadLabel({
    total,
    classified,
    uniquePeople,
    top3Share,
    anonymousRate,
    newShare,
    bands,
  });
  const includeHint = opts.includeHint !== false;
  const hint = includeHint ? pickHint({ spreadLabel, bands, classified, newShare, top3Share, anonymousRate }) : '';

  const sig = [
    classified,
    total,
    uniquePeople,
    bands.map((b) => `${b.id}:${b.count}`).join(','),
    spreadLabel,
    hint,
  ].join('|');

  return {
    total,
    classified,
    bands,
    top3Share,
    top3ShareText: top3Share == null ? '' : `上位3人 ${pctText(top3Share)}`,
    perPersonAvg,
    perPersonAvgText: perPersonAvg == null ? '' : `1人あたり ${formatAvg(perPersonAvg)}件`,
    uniquePeople,
    namedPeople,
    anonymousComments,
    anonymousRate,
    anonymousRateText: anonymousRate == null ? '' : `匿名 ${pctText(anonymousRate)}`,
    newShare,
    spreadLabel,
    hint,
    privacyNote: ATMOSPHERE_PRIVACY_NOTE,
    sig,
  };
}

/** @param {string} userId */
function genericAnonId(userId) {
  const i = str(userId).trim();
  return !i || i === '184' || i === 'anonymous' || /^(__anon_|anon:|a:)/i.test(i);
}

/** @param {number} n */
function formatAvg(n) {
  return n % 1 === 0 ? String(n) : n.toFixed(1);
}

/** @returns {AtmosphereBalance} */
function emptyBalance() {
  return {
    total: 0,
    classified: 0,
    bands: ATMOSPHERE_BAND_IDS.filter((id) => !ATMOSPHERE_BANDS[id].optional).map((id) => ({
      id,
      label: ATMOSPHERE_BANDS[id].label,
      color: ATMOSPHERE_BANDS[id].color,
      count: 0,
      ratio: 0,
    })),
    top3Share: null,
    top3ShareText: '',
    perPersonAvg: null,
    perPersonAvgText: '',
    uniquePeople: 0,
    namedPeople: 0,
    anonymousComments: 0,
    anonymousRate: null,
    anonymousRateText: '',
    newShare: null,
    spreadLabel: 'まだコメントなし',
    hint: '',
    privacyNote: ATMOSPHERE_PRIVACY_NOTE,
    sig: 'empty',
  };
}

/**
 * @param {{
 *   total: number,
 *   classified: number,
 *   uniquePeople: number,
 *   top3Share: number | null,
 *   anonymousRate: number | null,
 *   newShare: number | null,
 *   bands: AtmosphereBand[],
 * }} m
 */
function pickSpreadLabel(m) {
  if (m.total <= 0) return 'まだコメントなし';
  const ratio = (/** @type {string} */ id) => {
    const b = m.bands.find((x) => x.id === id);
    return b && m.classified > 0 ? b.ratio : 0;
  };
  if (m.classified >= 4 && ratio('ask') >= 0.25) return '質問が多め';
  if (m.newShare != null && m.newShare >= 0.45 && m.uniquePeople >= 4) return '初参加が広がっています';
  if (m.top3Share != null && m.uniquePeople >= 4 && m.top3Share >= 0.6) return '常連が牽引中';
  if (m.uniquePeople >= 5 && (m.top3Share == null || m.top3Share <= 0.4)) return '広く参加中';
  if (m.classified >= 4 && ratio('fun') >= 0.3) return '盛り上がり中';
  if (m.classified >= 4 && ratio('cheer') >= 0.35) return '応援の空気';
  if (m.classified >= 3 && ratio('harsh') >= 0.2) return '気になる声あり';
  if (m.uniquePeople >= 3 && (m.top3Share == null || m.top3Share <= 0.5)) return '広く参加中';
  return '落ち着いた空気';
}

/**
 * @param {{
 *   spreadLabel: string,
 *   bands: AtmosphereBand[],
 *   classified: number,
 *   newShare: number | null,
 *   top3Share: number | null,
 *   anonymousRate: number | null,
 * }} m
 */
function pickHint(m) {
  if (m.classified <= 0) return 'コメントが集まると、次に拾うと伸びる一手が見えてきます。';
  const ratio = (/** @type {string} */ id) => {
    const b = m.bands.find((x) => x.id === id);
    return b && m.classified > 0 ? b.ratio : 0;
  };
  if (m.spreadLabel === '質問が多め' || ratio('ask') >= 0.25) {
    return '質問が多いので、拾って返すと場が伸びます。';
  }
  if (m.spreadLabel === '初参加が広がっています' || (m.newShare != null && m.newShare >= 0.45)) {
    return '初参加・広がりが強いので、挨拶が効果的です。';
  }
  if (m.spreadLabel === '広く参加中') {
    return '参加の幅が広いので、名前を少し拾うと次の来訪につながります。';
  }
  if (m.spreadLabel === '常連が牽引中' || (m.top3Share != null && m.top3Share >= 0.6)) {
    return '常連が場を支えています。名前を呼ぶと、さらに温まります。';
  }
  if (ratio('fun') >= 0.3) {
    return '笑いが跳ねています。この流れを少し伸ばすと、山場になります。';
  }
  if (ratio('cheer') >= 0.35) {
    return '応援が厚いので、お礼の一言が次の来訪につながります。';
  }
  if (ratio('harsh') > 0) {
    return '気になる声もあります。受け止めて場を整えると、安心感が出ます。';
  }
  return 'いまの空気を大切にすると、続きやすくなります。';
}

/**
 * 参加の広がりを 1 行にまとめる(空の項目は出さない)。
 * @param {AtmosphereBalance} bal
 */
export function atmosphereSummaryLine(bal) {
  if (!bal || bal.total <= 0) return bal?.spreadLabel || 'まだコメントなし';
  const parts = [bal.spreadLabel, bal.top3ShareText, bal.perPersonAvgText, bal.anonymousRateText].filter(Boolean);
  return parts.join(' ・ ');
}

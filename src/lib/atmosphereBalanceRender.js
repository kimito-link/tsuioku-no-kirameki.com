/**
 * 【層】L1 描画ヘルパ(DOM は渡された document だけ・chrome / fetch / 新規タイマー / Observer なし)
 * 【この箱に入るもの】「場の空気バランス」の HTML と、既存の描画周期に乗せる軽い再描画
 * 【この箱に入らないもの】新しい辞書・課金関所・popup-entry.js / venueBar.js への行の追加前提の大きなカード
 * 【正本宣言】場の空気バランスの見た目(細い帯+1行 / レポートの章 / 時間帯ごとの空気の変化)はこのファイル。
 *
 * @module atmosphereBalanceRender
 */

import { emotionColorOf, emotionMetaOf, scoreToHeatColor, MOOD_THERMO_CSS } from './commentEmotionHeatmap.js';
import { escapeHtml } from './htmlEscape.js';
import { reusedRuntimeUrl } from './intlReuse.js';
import { getMoodPrefs, negativeVisibilitySig } from './moodPrefs.js';
import { negativeLeaningPeople } from './moodPeople.js';
import { moderationPlanOf, MODERATION_TIMEOUT_MIN } from './moderationActions.js';
import { moderationTargetOf } from './moderationTarget.js';
import {
  ATMOSPHERE_BAND_MEMBERS,
  ATMOSPHERE_BANDS,
  ATMOSPHERE_LIVE_TEXT_CAP,
  ATMOSPHERE_PRIVACY_NOTE,
  atmosphereSummaryLine,
  computeAtmosphereBalance,
  computeAtmosphereTimeline,
  formatAtmosphereVoiceLine,
  normalizeAtmosphereComments,
  recentAtmosphereRows,
} from './atmosphereBalance.js';
import {
  COMMENT_TOPICS_CSS,
  commentTopicsInnerHtml,
  extractCommentTopics,
  topicsFromAtmosphereSource,
  keywordCategoryCommentCounts,
} from './commentTopics.js';

export const ATMOSPHERE_SECTION_ID = 'mkt-atmosphere-balance';
export const ATMOSPHERE_SECTION_LABEL = '場の空気バランス';
export const ATMOSPHERE_HOST_ATTR = 'data-atmosphere-host';

const STYLE_ID = 'nlsb-atm-style';

/**
 * 温度計の両端と真ん中。フル画像は重いので thumb128 だけ。
 * こん太は笑顔でない半目、りんくは口を閉じた普通、たぬ姉は笑顔。
 */
export const MOOD_THERMO_FACES = Object.freeze({
  neg: 'images/yukkuri-charactore-english/konta/kitsune-yukkuri-half-eyes-mouth-closed.thumb128.png',
  mid: 'images/yukkuri-charactore-english/link/link-yukkuri-normal-mouth-closed.thumb128.png',
  pos: 'images/yukkuri-charactore-english/tanunee/tanuki-yukkuri-smile-mouth-open.thumb128.png',
});

/** 温度計の顔と、今の言葉の位置。POP・会場・レポートで同じ文字列を使う。 */
const MOOD_THERMO_FACE_CSS = `
  .nlsb-atm__thermo { position: relative; height: 22px; margin: 2px 0 0; }
  .nlsb-atm__track {
    position: absolute;
    left: 11px;
    right: 11px;
    top: 7px;
    height: 8px;
    border-radius: 99px;
  }
  .nlsb-atm__needle {
    position: absolute;
    top: 1px;
    /* 帯の両端(顔の中心)を 0 と 1 にする。帯は左右 11px 内側にある */
    left: calc(11px + var(--nl-needle, 0.5) * (100% - 22px));
    z-index: 3;
    width: 4px;
    height: 20px;
    margin-left: -2px;
    border-radius: 2px;
    background: #fff;
    box-shadow: 0 0 0 1.5px rgb(0 0 0 / 75%);
    transition: left 1.5s ease;
  }
  .nlsb-atm__face {
    position: absolute;
    top: 0;
    z-index: 2;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background-position: center;
    background-size: cover;
    background-repeat: no-repeat;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 35%);
  }
  .nlsb-atm__face.is-neg { left: 0; }
  .nlsb-atm__face.is-mid { left: 50%; margin-left: -11px; }
  .nlsb-atm__face.is-pos { right: 0; }
  .nlsb-atm__temp { flex: 0 0 auto; font-weight: 800; white-space: nowrap; }
  .nlsb-atm__temp.is-neg { color: #7ea8f5; }
  .nlsb-atm__temp.is-mid { color: #cbd5e1; }
  .nlsb-atm__temp.is-pos { color: #f2545b; }
  .nlsb-atm--light .nlsb-atm__temp.is-pos, .mkt-shell--warm .nlsb-atm__temp.is-pos { color: #c8323a; }
  .nlsb-atm--light .nlsb-atm__temp.is-neg, .mkt-shell--warm .nlsb-atm__temp.is-neg { color: #2f6fe0; }
  .nlsb-atm--light .nlsb-atm__temp.is-mid, .mkt-shell--warm .nlsb-atm__temp.is-mid { color: #5a4a32; }
  .nlsb-atm--slim .nlsb-atm__temp { font-size: 11px; }
  .nlsb-atm.nlsb-atm--slim { flex-wrap: wrap; }
  .nlsb-atm--slim .nlsb-atm__thermo { flex: 1 1 220px; width: auto; min-width: min(100%, 168px); height: 22px; margin: 0; }
  .mkt-atm-mood + .nlsb-atm__thermo { margin: 0 0 .7rem; }
`;

/**
 * POP・会場に足す細い帯の CSS。VENUE_STAT_STRIP_CSS に連結しても、単体で注入してもよい。
 */
export const ATMOSPHERE_COMPACT_CSS = `
  .nlsb-atm {
    flex: 1 1 100%;
    order: 11;
    box-sizing: border-box;
    min-width: 0;
    margin: 2px 0 0;
    padding: 5px 8px 6px;
    border: 1px solid rgba(255, 216, 138, 0.28);
    border-radius: 10px;
    background: rgba(20, 29, 42, 0.72);
    color: #e8eef6;
  }
  .nlsb-atm[hidden] { display: none !important; }
  .nlsb-atm__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin: 0 0 4px;
    font-size: 10px;
    line-height: 1.3;
  }
  .nlsb-atm__head .nlsb-atm__temp { margin-right: auto; font-size: 11px; }
  .nlsb-atm__head strong {
    font-weight: 800;
    letter-spacing: 0.04em;
    color: #ffe3a3;
  }
  .nlsb-atm__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #f3efe6;
    font-weight: 700;
  }
  .nlsb-atm__bar {
    display: flex;
    width: 100%;
    height: 7px;
    overflow: hidden;
    border-radius: 99px;
    background: rgba(14, 19, 27, 0.65);
  }
  .nlsb-atm__seg {
    display: block;
    min-width: 0;
    height: 100%;
  }
  .nlsb-atm__seg.is-empty { display: none; }
  .nlsb-atm__sum {
    margin: 4px 0 0;
    font-size: 10px;
    font-weight: 600;
    line-height: 1.4;
    color: rgba(255, 231, 176, 0.92);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* クリームの横の欄専用。会場の暗色(.nlsb-atm 単体)は変えない。 */
  .nlsb-atm--light {
    margin: 2px 0 0;
    padding: 6px 10px 7px;
    border: 1px solid color-mix(in srgb, var(--nl-border, #d7c4a3) 75%, #c9a227 25%);
    border-radius: 12px;
    background: color-mix(in srgb, var(--nl-surface, #fffaf3) 92%, #f3e0b5 8%);
    color: var(--nl-text, #3a2a18);
  }
  .nlsb-atm--light .nlsb-atm__head strong { color: #8a5a00; }
  .nlsb-atm--light .nlsb-atm__label { color: var(--nl-text, #3a2a18); }
  .nlsb-atm--light .nlsb-atm__bar { background: rgba(40, 30, 20, 0.08); }
  .nlsb-atm--light .nlsb-atm__sum { color: #5a4030; }
  .nlsb-atm__people { margin: 3px 0 0; font-size: 10px; font-weight: 600; line-height: 1.4; color: #4c8dff; }
  .nlsb-atm__people b { font-weight: 800; }
  .nlsb-atm__people p { margin: 0; }
  .nlsb-atm__people ul { margin: 2px 0 0; padding: 0; list-style: none; }
  .nlsb-atm__people li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 2px 0 0; }
  .nlsb-atm__mod { padding: 1px 6px; border: 1px solid currentcolor; border-radius: 4px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
  .nlsb-atm__mod:hover { background: rgb(76 141 255 / 15%); }
  .nlsb-atm--light .nlsb-atm__people { color: #2f6be0; }
  .nl-live-stat-cards > .nlsb-atm { grid-column: 1 / -1; }
  /* v0.1.2318: 会場用の order: 11 が横の欄にも効いて、順位表やギフト欄の下へ回っていた。横の欄は置いた場所(数字のすぐ下)のまま。 */
  .nlsb-atm.nlsb-atm--light, .nl-live-stat-cards > .nlsb-atm { order: 0; }
  .nlsb-atm .nlsb-topics{margin:0 0 6px;padding:0 0 6px;border:0;background:transparent;border-radius:0;border-bottom:1px solid rgba(255,216,138,.22)}
  .nlsb-atm--light .nlsb-topics{border-bottom-color:rgba(40,30,20,.12)}
  .nlsb-atm--light .nlsb-topics__k{color:#8a5a00}
  .nlsb-atm--light .nlsb-topics__chip{background:#fff;border-color:#e4ddd2;color:#1d2330;font-size:13px;padding:4px 10px}
  .nlsb-atm--light .nlsb-topics__empty{color:#3a2a18}
  .nlsb-atm--light .nlsb-topics__why,.nlsb-atm--light .nlsb-topics__honest{color:#5a4a32}
  .nlsb-atm:not(.nlsb-atm--light) .nlsb-topics__k{color:#ffd88a}
  .nlsb-atm:not(.nlsb-atm--light) .nlsb-topics__chip{background:rgba(255,216,138,.14);border-color:rgba(255,216,138,.4);color:#ffe7b0}
  .nlsb-atm:not(.nlsb-atm--light) .nlsb-topics__empty,
  .nlsb-atm:not(.nlsb-atm--light) .nlsb-topics__danmaku{color:#ffe7b0}
  .nlsb-atm:not(.nlsb-atm--light) .nlsb-topics__dk{color:#ffd88a}
  .nlsb-atm:not(.nlsb-atm--light) .nlsb-topics__why,
  .nlsb-atm:not(.nlsb-atm--light) .nlsb-topics__honest{color:#cbb894}
  .nlsb-atm.nlsb-atm--slim {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 9px;
    min-height: 28px;
  }
  .nlsb-atm--slim .nlsb-atm-slim__tag {
    flex: 0 0 auto;
    padding: 2px 6px;
    border-radius: 6px;
    background: rgba(255, 216, 138, 0.14);
    color: #ffd88a;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.04em;
  }
  .nlsb-atm--slim .nlsb-atm-slim__voice {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #fff6e0;
    font-size: 11px;
    font-weight: 800;
  }
  .nlsb-atm--slim .nlsb-atm__bar {
    flex: 0 0 116px;
    width: 116px;
    height: 7px;
  }
  /* 場全体の赤・青(画面のふち)。追憶の画面だけ(拡張のページ・WEB 版)。配信サイトのページには付けない。 */
  html[data-nl-mood]::after {
    content: '';
    position: fixed;
    inset: 0;
    z-index: 2147483000;
    pointer-events: none;
    box-shadow: inset 0 0 0 2px var(--nl-mood-edge), inset 0 0 12px var(--nl-mood-edge);
    transition: box-shadow 2s ease;
  }
` + MOOD_THERMO_FACE_CSS + COMMENT_TOPICS_CSS;

/**
 * マーケ分析レポートの章用 CSS。
 */
export const ATMOSPHERE_REPORT_CSS = `
.mkt-section--atmosphere h2{border-left-color:#f4b942}
.mkt-atm-bar{display:flex;width:100%;height:16px;overflow:hidden;border-radius:999px;background:#0f172a;margin:.4rem 0 .7rem;border:1px solid #334155}
.mkt-atm-seg{display:block;min-width:0;height:100%}
.mkt-atm-legend{display:flex;flex-wrap:wrap;gap:.35rem .8rem;margin:0 0 .8rem;padding:0;list-style:none;font-size:.85rem;color:#e2e8f0}
.mkt-atm-legend li{display:inline-flex;align-items:center;gap:.35rem}
.mkt-atm-swatch{display:inline-block;width:.7rem;height:.7rem;border-radius:2px;flex:0 0 auto}
.mkt-atm-swatch+.mkt-atm-swatch{margin-left:-.25rem}
.mkt-atm-legend__kinds{color:#94a3b8;font-size:.78rem}
.mkt-atm-hint{margin:.2rem 0 .6rem;padding:.7rem .85rem;border-radius:10px;background:#0f172a;border:1px solid rgba(244,185,66,.35);color:#ffe9b3;font-weight:700;line-height:1.55}
.mkt-atm-spread{margin:0 0 .5rem;color:#e2e8f0}
.mkt-atm-tl{margin:1rem 0 .2rem;padding:.85rem .9rem .7rem;border-radius:10px;background:#0f172a;border:1px solid #334155}
.mkt-atm-tl__title{margin:0 0 .35rem;font-size:.95rem;font-weight:800;color:#ffe9b3}
.mkt-atm-tl__note{margin:0 0 .7rem;color:#cbd5e1;font-size:.86rem;line-height:1.55}
.mkt-atm-tl__rows{display:flex;flex-direction:column;gap:5px;margin:0}
.mkt-atm-tl__row{display:grid;grid-template-columns:7.6rem minmax(0,1fr) 3.2rem;gap:8px;align-items:center;padding:5px 8px;border-radius:8px}
.mkt-atm-tl__row.is-peak{background:rgba(244,185,66,.16);box-shadow:inset 0 0 0 1px rgba(244,185,66,.55)}
.mkt-atm-tl__time{font-variant-numeric:tabular-nums;font-size:.82rem;font-weight:700;color:#e2e8f0;white-space:nowrap}
.mkt-atm-tl__row.is-peak .mkt-atm-tl__time{color:#ffe9b3}
.mkt-atm-tl__bar{display:flex;width:100%;height:10px;overflow:hidden;border-radius:999px;background:#1e293b}
.mkt-atm-tl__n{margin:0;text-align:right;font-variant-numeric:tabular-nums;font-size:.82rem;font-weight:700;color:#cbd5e1}
.mkt-atm-tl__peakmark{display:block;font-size:.68rem;font-weight:800;letter-spacing:.04em;color:#f4b942}
.mkt-atm-tl__sum{margin:.75rem 0 0;padding:.65rem .75rem;border-radius:8px;background:rgba(244,185,66,.12);border:1px solid rgba(244,185,66,.35);color:#ffe9b3;font-weight:700;line-height:1.55}
.mkt-atm-topics{margin:0 0 1rem}
.mkt-atm-topics .nlsb-topics{background:#0f172a;border:1px solid #334155;color:#e2e8f0}
.mkt-atm-topics .nlsb-topics__k{color:#ffe9b3}
.mkt-atm-topics .nlsb-topics__chip{background:rgba(244,185,66,.14);border-color:rgba(244,185,66,.45);color:#ffe9b3}
.mkt-atm-topics .nlsb-topics__empty,.mkt-atm-topics .nlsb-topics__why,.mkt-atm-topics .nlsb-topics__honest{color:#cbd5e1}
.mkt-atm-mood{margin:0 0 .8rem;color:#ffe9b3;font-weight:800}
.mkt-atm-h3{margin:1rem 0 .45rem;font-size:.95rem;font-weight:800;color:#ffe9b3}
.mkt-atm-eb{display:grid;grid-template-columns:7.2rem minmax(0,1fr) 3.6rem;gap:8px;align-items:center;margin:0 0 6px}
.mkt-atm-eb__lab{font-size:.82rem;font-weight:700;color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mkt-atm-eb__track{height:10px;border-radius:999px;background:#1e293b;overflow:hidden}
.mkt-atm-eb__fill{display:block;height:100%;border-radius:999px;min-width:0}
.mkt-atm-eb__n{margin:0;text-align:right;font-variant-numeric:tabular-nums;font-size:.82rem;font-weight:700;color:#cbd5e1}
.mkt-atm-barnote{margin:.4rem 0 .8rem;color:#cbd5e1;font-size:.86rem;line-height:1.55}
` + MOOD_THERMO_FACE_CSS + COMMENT_TOPICS_CSS;

/**
 * @param {{ bands?: import('./atmosphereBalance.js').AtmosphereBand[] } | null | undefined} bal
 * @param {{ escape?: boolean }} [opts]
 */
function barSegments(bal, opts = {}) {
  const esc = opts.escape === false ? (/** @type {string} */ s) => s : escapeHtml;
  const visible = (bal?.bands || []).filter((b) => b.count > 0);
  if (!visible.length) {
    return `<span class="nlsb-atm__seg is-empty" style="flex-grow:1;background:${ATMOSPHERE_BANDS.daily.color};opacity:.35" title="${esc('まだコメントなし')}"></span>`;
  }
  // 帯は5つに束ねたまま、帯の中は中身の気持ちの色で塗り分ける(吹き出しと同じ色)。
  return visible.flatMap((b) => bandPartsOf(b).map((m) => {
    const ratio = b.count > 0 ? b.ratio * (m.count / b.count) : 0;
    const pct = Math.max(0, Math.round(ratio * 1000) / 10);
    const title = m.label ? `${b.label}（${m.label}） ${pct}%` : `${b.label} ${pct}%`;
    const grow = Math.max(1, Math.round(ratio * 1000));
    return `<span class="nlsb-atm__seg" data-band="${esc(b.id)}" style="flex-grow:${grow};background:${m.color}" title="${esc(title)}"></span>`;
  })).join('');
}

/**
 * 帯の中身(件数のある気持ち)。内訳の無い帯は帯の色1つ。
 * @param {import('./atmosphereBalance.js').AtmosphereBand} b
 * @returns {{ label: string, color: string, count: number }[]}
 */
function bandPartsOf(b) {
  const members = Array.isArray(b?.members) ? b.members.filter((m) => m && m.count > 0) : [];
  return members.length ? members : [{ label: '', color: b.color, count: b.count }];
}

/**
 * 横棒の塗り(中身が複数なら件数の比で区切った横グラデーション)。
 * @param {import('./atmosphereBalance.js').AtmosphereBand} b
 */
function bandFillCss(b) {
  const parts = bandPartsOf(b);
  if (parts.length < 2 || !(b.count > 0)) return parts[0].color;
  let at = 0;
  const stops = parts.map((m) => {
    const from = Math.round(at * 10) / 10;
    at += (m.count / b.count) * 100;
    const to = Math.round(at * 10) / 10;
    return `${m.color} ${from}% ${to}%`;
  });
  return `linear-gradient(90deg,${stops.join(',')})`;
}

/**
 * 温度計の針の位置(%・左=青=ネガティブ 0 〜 右=赤=ポジティブ 100)。
 * 実配信では温度が ±0.1〜0.3 に集まり針が真ん中から動かなかった(2026-12-08 ニコ生実測 46〜48%)。
 * 平方根で真ん中付近を広げ、少しの傾きでも左右が見て分かるようにする。言葉の判定は温度そのまま。
 * @param {unknown} temp
 */
export function moodNeedlePct(temp) {
  const t = Math.max(-1, Math.min(1, Number(temp) || 0));
  return Math.round((Math.sign(t) * Math.sqrt(Math.abs(t)) + 1) * 500) / 10;
}

/**
 * 言葉の境目と同じ(±0.15)。判定そのものは moodTemperatureLabel のまま。
 * @param {unknown} temp
 * @returns {'neg'|'mid'|'pos'}
 */
function moodTone(temp) {
  const t = Number(temp) || 0;
  if (t >= 0.15) return 'pos';
  if (t <= -0.15) return 'neg';
  return 'mid';
}

/**
 * 顔の URL。保存したレポートは data URL、拡張は拡張の URL、WEB 版は /app/。
 * @param {string} path
 * @param {Record<string, string> | null | undefined} map
 */
function moodFaceSrc(path, map) {
  const hit = map && typeof map === 'object' ? map[path] : '';
  if (typeof hit === 'string' && hit) return hit;
  const ext = reusedRuntimeUrl(path);
  if (ext && ext !== path) return ext;
  try {
    const loc = globalThis.location;
    const host = String(loc && loc.hostname || '');
    const pn = String(loc && loc.pathname || '');
    const web = host === 'app.tsuioku-no-kirameki.com'
      || pn === '/live-view' || pn.startsWith('/live-view/')
      || pn === '/phone' || pn.startsWith('/phone/')
      || pn.startsWith('/app/');
    if (web) return `/app/${path}`;
  } catch { /* 場所が読めないときは相対パス */ }
  return path;
}

/**
 * 今の言葉(ポジティブ等)。温度計の外に置く。中に置くと針を隠していた(2026-12-13 横の欄の幅 240〜520px で針が全く見えなかった)。
 * @param {{ temp?: number, tempLabel?: string }} bal
 */
function moodWordHtml(bal) {
  return `<span class="nlsb-atm__temp is-${moodTone(bal?.temp)}">${escapeHtml(bal?.tempLabel || 'どちらでもない')}</span>`;
}

/**
 * 温度計1本。左がこん太、真ん中がりんく、右がたぬ姉。今の位置は針1本だけ(顔の縁取りは印が2つに見えたのでやめた)。
 * @param {{ temp?: number, tempLabel?: string, total?: number }} bal
 * @param {Record<string, string> | null | undefined} [map]
 */
function thermoHtml(bal, map) {
  const pct = moodNeedlePct(bal?.temp);
  const word = bal?.tempLabel || 'どちらでもない';
  const name = escapeHtml(`場の空気は${word}。左のこん太がネガティブ、真ん中のりんくがどちらでもない、右のたぬ姉がポジティブ`);
  const title = escapeHtml(`場の空気 ${word}`);
  /** @param {'neg' | 'mid' | 'pos'} slot */
  const face = (slot) => {
    const src = ['"', '\n', '\r', '(', ')'].reduce((s, ch) => s.split(ch).join(''), moodFaceSrc(MOOD_THERMO_FACES[slot], map));
    return `<span class="nlsb-atm__face is-${slot}" style="${escapeHtml(`background-image:url("${src}")`)}"></span>`;
  };
  return (
    `<div class="nlsb-atm__thermo" role="img" aria-label="${name}" title="${title}">` +
    `<span class="nlsb-atm__track" style="background:${MOOD_THERMO_CSS}"></span>` +
    face('neg') +
    face('mid') +
    face('pos') +
    `<span class="nlsb-atm__needle" style="--nl-needle:${pct / 100}"></span>` +
    `</div>`
  );
}

/** 全体の赤・青を付けてよい画面か(追憶の画面だけ。配信サイトのページに入る会場には付けない)。 @param {any} doc */
function isOwnPage(doc) {
  try {
    const loc = doc?.location || doc?.defaultView?.location;
    const proto = String(loc?.protocol || '');
    const host = String(loc?.hostname || '');
    return proto === 'chrome-extension:' || /(^|\.)tsuioku-no-kirameki\.com$/.test(host) || host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

/** 赤・青のふちを付けはじめる温度(これより弱いときは何も付けない)。 */
export const MOOD_TINT_MIN = 0.15;

/**
 * 場全体の赤・青(画面のふち)。温度が弱いときは外す。色の変化は CSS の 2 秒で少しずつ(ちらつかせない)。
 * @param {Document | null | undefined} doc
 * @param {number} temp
 */
export function applyMoodTint(doc, temp) {
  const root = doc?.documentElement;
  if (!root || !isOwnPage(doc)) return;
  const t = Math.max(-1, Math.min(1, Number(temp) || 0));
  if (Math.abs(t) < MOOD_TINT_MIN) {
    if (root.hasAttribute('data-nl-mood')) root.removeAttribute('data-nl-mood');
    root.style.removeProperty('--nl-mood-edge');
    return;
  }
  // 色は赤か青そのもの(温度の色だと弱いとき灰青になり見えなかった・同日実測)。強さは濃さで出す。
  const mix = Math.round(Math.min(70, 30 + 40 * Math.abs(t)));
  root.setAttribute('data-nl-mood', t > 0 ? 'pos' : 'neg');
  root.style.setProperty('--nl-mood-edge', `color-mix(in srgb, ${scoreToHeatColor(t > 0 ? 1 : -1).color} ${mix}%, transparent)`);
}

/**
 * 横の欄・会場向けの細い帯+1行(ユーザーのコメント本文は入れない)。
 * @param {unknown} source
 * @param {{ maxTexts?: number, playbackVposMs?: number, officialTotal?: number, theme?: 'light'|'dark', slim?: boolean, topics?: import('./commentTopics.js').CommentTopicsResult, negativePeople?: { userId: string, name: string, neg: number }[] | null, imageDataUrlMap?: Record<string, string> | null }} [opts]
 * @returns {string}
 */
export function atmosphereCompactInnerHtml(source, opts = {}) {
  const bal = computeAtmosphereBalance(source, {
    maxTexts: opts.maxTexts ?? ATMOSPHERE_LIVE_TEXT_CAP,
    includeHint: false,
  });
  const topics = opts.topics || topicsFromAtmosphereSource(source, {
    maxTexts: opts.maxTexts ?? ATMOSPHERE_LIVE_TEXT_CAP,
    playbackVposMs: opts.playbackVposMs,
    officialTotal: opts.officialTotal,
  });
  const mood = bal.moodLabel || 'まだコメントなし';
  if (opts.slim) {
    const voice = escapeHtml(formatAtmosphereVoiceLine(bal, topics));
    const sumTitle = escapeHtml(atmosphereSummaryLine(bal));
    return (
      `<span class="nlsb-atm-slim__tag">場の空気</span>` +
      `<span class="nlsb-atm-slim__voice" title="${sumTitle}">${voice}</span>` +
      moodWordHtml(bal) +
      thermoHtml(bal, opts.imageDataUrlMap)
    );
  }
  const theme = opts.theme === 'dark' ? 'dark' : 'light';
  const topicsHtml = commentTopicsInnerHtml(topics, { theme });
  // 赤・青の言葉は見出しの「場の空気」の横。質問の多さはその右。
  const extra = mood === '質問が多め' ? `<span class="nlsb-atm__label">${escapeHtml(mood)}</span>` : '';
  const sum = escapeHtml(atmosphereSummaryLine(bal));
  return (
    topicsHtml +
    `<div class="nlsb-atm__head"><strong>場の空気</strong>${moodWordHtml(bal)}${extra}</div>` +
    thermoHtml(bal, opts.imageDataUrlMap) +
    `<p class="nlsb-atm__sum">${sum}</p>` +
    negativePeopleHtml(opts.negativePeople)
  );
}

/**
 * 配信中のネガティブ寄りの人(設定で ON のときだけ・横の欄だけ。会場は slim なので出ない)。
 * 名前の横に、そのサービスでできるその場の操作(タイムアウト・BAN 等・正本 moderationActions.js)のボタン。
 * 押したあとの確かめと実行は横の欄の wireModerationActions。
 * @param {{ userId: string, name: string, neg: number }[] | null | undefined} people
 */
function negativePeopleHtml(people) {
  if (!Array.isArray(people)) return '';
  if (!people.length) return '<p class="nlsb-atm__people">ネガティブ寄りの人: いません</p>';
  const items = people.map((p) => {
    const plan = moderationPlanOf(moderationTargetOf(p.userId, p.name));
    const data = `data-uid="${escapeHtml(p.userId)}" data-name="${escapeHtml(p.name || p.userId)}"`;
    const btn = (/** @type {string} */ act, /** @type {string} */ label) => `<button type="button" class="nlsb-atm__mod" data-nl-mod="${act}" ${data}>${label}</button>`;
    const acts = plan.how === 'chat-command' ? btn('timeout', `${MODERATION_TIMEOUT_MIN}分タイムアウト`) + btn('ban', 'BAN')
      : plan.how === 'chat-menu' ? btn('menu', 'BAN・タイムアウト')
        : plan.how === 'open-page' ? btn('page', 'ページを開く')
          : plan.how === 'guide' ? btn('guide', 'BAN のしかた')
            : '';
    return `<li><b>${escapeHtml(p.name || p.userId)}</b>(${p.neg}件)${acts}</li>`;
  });
  return `<div class="nlsb-atm__people"><p>ネガティブ寄りの人</p><ul>${items.join('')}</ul></div>`;
}

/**
 * マーケ用の横棒（件数 / 分母）。
 * @param {{ label: string, comments: number, color?: string, fill?: string }[]} items
 * @param {number} denom
 * @param {string} [cls]
 */
function countBarsHtml(items, denom, cls = 'mkt-atm-eb') {
  const den = Math.max(1, Number(denom) || 0);
  return (items || []).map((it) => {
    const n = Math.max(0, Number(it.comments) || 0);
    const pct = Math.round((n / den) * 1000) / 10;
    const width = Math.max(0, Math.min(100, pct));
    const color = it.fill || it.color || emotionColorOf('plain').color;
    return (
      `<div class="${cls}">` +
      `<span class="mkt-atm-eb__lab">${escapeHtml(it.label)}</span>` +
      `<div class="mkt-atm-eb__track"><span class="mkt-atm-eb__fill" style="width:${width}%;background:${color}"></span></div>` +
      `<p class="mkt-atm-eb__n">${n.toLocaleString('ja-JP')}件</p>` +
      `</div>`
    );
  }).join('');
}

export const ATMOSPHERE_TIMELINE_HEADING = '時間帯ごとの空気の変化';

/**
 * 時間帯ごとの空気の変化。足りないときは空文字(既存の章を崩さない)。
 * @param {import('./atmosphereBalance.js').AtmosphereTimeline | null | undefined} tl
 * @returns {string}
 */
export function atmosphereTimelineInnerHtml(tl) {
  if (!tl || !Array.isArray(tl.buckets) || tl.buckets.length < 2) return '';
  const rows = tl.buckets.map((b) => {
    const bar = barSegments({ bands: b.bands });
    const peakClass = b.isPeak ? ' is-peak' : '';
    const mark = b.isPeak ? '<span class="mkt-atm-tl__peakmark">山場</span>' : '';
    const n = `${b.count.toLocaleString('ja-JP')}件`;
    return (
      `<div class="mkt-atm-tl__row${peakClass}">` +
      `<div class="mkt-atm-tl__time">${escapeHtml(b.label)}${mark}</div>` +
      `<div class="mkt-atm-tl__bar" role="img" aria-label="${escapeHtml(`${b.label} ${n}`)}">${bar}</div>` +
      `<p class="mkt-atm-tl__n">${escapeHtml(n)}</p>` +
      `</div>`
    );
  }).join('');
  return `<div class="mkt-atm-tl" data-atmosphere-timeline="1">
<h3 class="mkt-atm-tl__title">${escapeHtml(ATMOSPHERE_TIMELINE_HEADING)}</h3>
<p class="mkt-atm-tl__note">時刻の付いたコメント ${tl.timed.toLocaleString('ja-JP')} 件を、最大6つの時間帯に分けています。一番盛り上がった山場を強調しています。</p>
<div class="mkt-atm-tl__rows">${rows}</div>
<p class="mkt-atm-tl__sum">${escapeHtml(tl.summary)}</p>
</div>`;
}

/**
 * マーケ分析レポートの章。コメントが 0 件でも、章は出して「まだない」と書く(未取得と混ぜない)。
 * @param {unknown} source
 * @param {{ heading?: string, maskShare?: boolean, imageDataUrlMap?: Record<string, string> | null }} [opts]
 * @returns {string}
 */
export function sectionAtmosphereBalanceHtml(source, opts = {}) {
  const it = sectionAtmosphereBalanceSteps(source, opts);
  let step = it.next();
  while (!step.done) step = it.next();
  return step.value;
}

/**
 * {@link sectionAtmosphereBalanceHtml} と同じ章を、重い集計(気持ちの分類・話題・時間の流れ)の合間で止まれる形で作る。
 * マーケ分析レポートが、遅い PC でこの章の間ずっと固まらないように(中身・順番は同じ)。
 * vposBaseAtMs / programBeginAtMs: 時間帯の区切りをニコ生の配信開始から数える基準(無ければ今までどおり)。
 * @param {unknown} source
 * @param {{ heading?: string, maskShare?: boolean, imageDataUrlMap?: Record<string, string> | null, vposBaseAtMs?: number | null, programBeginAtMs?: number | null, withTimeline?: boolean }} [opts]
 * @returns {Generator<undefined, string, unknown>}
 */
export function* sectionAtmosphereBalanceSteps(source, opts = {}) {
  // 記録を行にそろえるのはこの章で1回だけ(帯・時間帯・気持ちの言葉の3か所で同じ記録をそろえ直していた)。
  //   時刻の基準つきでそろえる。帯と気持ちの言葉は時刻を読まないので、中身は今までと同じ。
  const normalized = normalizeAtmosphereComments(source, { vposBaseAtMs: opts.vposBaseAtMs, programBeginAtMs: opts.programBeginAtMs });
  const bal = computeAtmosphereBalance(source, { includeHint: true, normalized });
  yield;
  const heading = escapeHtml(opts.heading || ATMOSPHERE_SECTION_LABEL);
  const maskShare = opts.maskShare === true;
  const topics = extractCommentTopics(source);
  yield;
  const topicsBlock = maskShare
    ? `<div class="mkt-atm-topics" data-topics-masked="1"><div class="nlsb-topics nlsb-topics--dark" data-topics="masked"><div class="nlsb-topics__k">いまの話題</div><p class="nlsb-topics__empty">共有用のため、話題の語は隠しています。</p></div></div>`
    : `<div class="mkt-atm-topics">${commentTopicsInnerHtml(topics, { theme: 'dark', danmaku: false, answers: false, questions: false })}</div>`;
  const legend = bal.bands.map((b) => {
    const count = b.count.toLocaleString('ja-JP');
    const pct = bal.classified > 0 ? `${Math.round(b.ratio * 1000) / 10}%` : '—';
    // 凡例: 帯に入る気持ちの色をすべて並べ、件数のある中身は内訳も書く。
    const kinds = ATMOSPHERE_BAND_MEMBERS[b.id] || [];
    const swatches = kinds.map((k) => `<span class="mkt-atm-swatch" style="background:${emotionColorOf(k).color}" title="${escapeHtml(emotionMetaOf(k).label)}"></span>`).join('');
    const parts = (b.members || []).filter((m) => m.count > 0);
    const detail = kinds.length > 1
      ? `<span class="mkt-atm-legend__kinds">${escapeHtml(kinds.map((k) => {
        const m = parts.find((x) => x.kind === k);
        return `${emotionMetaOf(k).label} ${(m ? m.count : 0).toLocaleString('ja-JP')}`;
      }).join('・'))}</span>`
      : '';
    return `<li>${swatches}<span>${escapeHtml(b.label)} ${count}件（${escapeHtml(pct)}）</span>${detail}</li>`;
  }).join('');
  const barInner = barSegments(bal);
  const spread = escapeHtml(atmosphereSummaryLine(bal));
  const mood = escapeHtml(bal.moodLabel || 'まだコメントなし');
  const thermo = thermoHtml(bal, opts.imageDataUrlMap);
  const hint = bal.hint
    ? `<p class="mkt-atm-hint">${escapeHtml(bal.hint)}</p>`
    : '';
  const intro = bal.classified > 0
    ? `本文のあるコメント ${bal.classified.toLocaleString('ja-JP')} 件を、会場と同じ気持ちの辞書で「応援・称賛」「笑い・盛り上がり」「共感・日常」「質問・反応」に束ねました。新しい分類は増やしていません。`
    : '本文のあるコメントが、まだ記録にありません。';
  const timelineHtml = opts.withTimeline === false ? '' : atmosphereTimelineInnerHtml(computeAtmosphereTimeline(source, null, normalized));
  yield;
  const emotionItems = ['cheer', 'fun', 'daily', 'ask', 'harsh'].map((id) => {
    const meta = ATMOSPHERE_BANDS[id];
    const b = bal.bands.find((x) => x.id === id);
    return { label: meta.label, comments: b ? b.count : 0, color: meta.color, fill: b ? bandFillCss(b) : meta.color };
  });
  const emotionBars = countBarsHtml(emotionItems, bal.classified || 0);
  const kw = keywordCategoryCommentCounts(source, { normalized }).map((k) => ({
    label: k.label,
    comments: k.comments,
    color: emotionColorOf(k.id).color,
  }));
  const keywordBars = countBarsHtml(kw, bal.classified || 0);
  return `<section class="mkt-section mkt-section--atmosphere" id="${ATMOSPHERE_SECTION_ID}">
<h2>${heading}</h2>
<p class="mkt-note">${escapeHtml(intro)}</p>
${topicsBlock}
<p class="mkt-atm-mood">場の空気 · ${mood} · ${moodWordHtml(bal)}</p>
${thermo}
<div class="mkt-atm-bar" role="img" aria-label="${escapeHtml('場の空気バランスの帯')}">${barInner}</div>
<ul class="mkt-atm-legend">${legend}</ul>
<p class="mkt-atm-spread">${spread}</p>
${hint}
<h3 class="mkt-atm-h3">気持ち（コメント件数）</h3>
<div class="mkt-atm-emotion-bars" data-emotion-bars="1">${emotionBars}</div>
<h3 class="mkt-atm-h3">キーワード（その言葉を含むコメント件数）</h3>
<div class="mkt-atm-keyword-bars" data-keyword-bars="1">${keywordBars}</div>
<p class="mkt-atm-barnote">同じコメントが複数の言葉に当たることがあるので、合計は記録より多くなることがあります。ふつうはキーワードがありません。</p>
${timelineHtml}<p class="mkt-note">${escapeHtml(ATMOSPHERE_PRIVACY_NOTE)}</p>
</section>`;
}

/**
 * compact CSS を document へ 1 回だけ足す。
 * @param {Document} doc
 */
export function ensureAtmosphereCompactStyle(doc) {
  if (!doc || !doc.getElementById || doc.getElementById(STYLE_ID)) return;
  const parent = doc.head || doc.documentElement || doc.body;
  if (!parent || !doc.createElement) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = ATMOSPHERE_COMPACT_CSS;
  parent.appendChild(el);
}

/**
 * 既存の親の直下に、場の空気の枠を 1 つだけ置く(無ければ作る)。
 * @param {ParentNode} parent
 * @param {Document} [doc]
 * @returns {HTMLElement | null}
 */
export function ensureAtmosphereHost(parent, doc) {
  if (!parent) return null;
  const owner = doc || (/** @type {any} */ (parent)).ownerDocument || (typeof document !== 'undefined' ? document : null);
  if (!owner || !owner.createElement) return null;
  const existing = /** @type {HTMLElement | null} */ (
    (parent instanceof Element ? parent : null)?.querySelector?.(`[${ATMOSPHERE_HOST_ATTR}]`)
    || (/** @type {any} */ (parent)).querySelector?.(`[${ATMOSPHERE_HOST_ATTR}]`)
  );
  if (existing) return existing;
  const el = owner.createElement('div');
  el.className = 'nlsb-atm';
  el.setAttribute(ATMOSPHERE_HOST_ATTR, '1');
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', '場の空気バランス');
  parent.appendChild(el);
  return el;
}

/**
 * 署名が同じなら DOM を触らない。新しいタイマーは使わない(呼び出し側の描画周期に乗る)。
 * @param {HTMLElement | null | undefined} host
 * @param {unknown} source
 * @param {{ maxTexts?: number, playbackVposMs?: number, officialTotal?: number, theme?: 'light'|'dark', slim?: boolean, peopleRows?: unknown[] }} [opts]
 *   peopleRows: 配信中の記録(横の欄だけ)。設定で ON ならネガティブ寄りの人を出す
 * @returns {boolean} 描き直したら true
 */
export function paintAtmosphereHost(host, source, opts = {}) {
  if (!host) return false;
  try {
    const bal = computeAtmosphereBalance(source, {
      maxTexts: opts.maxTexts ?? ATMOSPHERE_LIVE_TEXT_CAP,
      includeHint: false,
    });
    const topics = topicsFromAtmosphereSource(source, {
      maxTexts: opts.maxTexts ?? ATMOSPHERE_LIVE_TEXT_CAP,
      playbackVposMs: opts.playbackVposMs,
      officialTotal: opts.officialTotal,
    });
    const slim = Boolean(opts.slim);
    const negativePeople = !slim && opts.peopleRows && getMoodPrefs().showNegativePeople && getMoodPrefs().showNegativeComments
      ? negativeLeaningPeople(recentAtmosphereRows(opts.peopleRows))
      : null;
    const peopleSig = negativePeople ? negativePeople.map((p) => `${p.userId}:${p.neg}`).join(',') : '-';
    const sig = `${bal.sig}|t:${topics.sig}|s:${slim ? 1 : 0}|p:${peopleSig}${negativeVisibilitySig()}`;
    // 送信欄の一言は、この描画が決めた温度だけを読む(もう一度数えない)。同じ値なら属性は書き直さない。
    const tempAttr = String(bal.temp);
    if (host.getAttribute('data-mood-temp') !== tempAttr) host.setAttribute('data-mood-temp', tempAttr);
    if (host.getAttribute('data-sig') === sig) return false;
    host.setAttribute('data-sig', sig);
    host.classList?.toggle?.('nlsb-atm--slim', slim);
    if (bal.total <= 0) {
      applyMoodTint(host.ownerDocument, 0);
      host.hidden = true;
      host.innerHTML = atmosphereCompactInnerHtml(source, { ...opts, topics });
      return true;
    }
    host.hidden = false;
    // ネガティブ寄りの人の欄は、顔ぶれが同じなら前の要素をそのまま付け直す(帯だけ変わるたびに BAN のボタンを
    //   作り直すと、押そうとした瞬間にボタンが入れ替わって押せない・2026-12-08 試験で帯が数秒ごとに描き直されていた)
    const prevPeople = host.querySelector(':scope > .nlsb-atm__people');
    const keepPeople = prevPeople && prevPeople.getAttribute('data-people-sig') === peopleSig ? prevPeople : null;
    host.innerHTML = atmosphereCompactInnerHtml(source, { ...opts, topics, negativePeople: keepPeople ? null : negativePeople });
    if (keepPeople) host.append(keepPeople);
    else host.querySelector(':scope > .nlsb-atm__people')?.setAttribute('data-people-sig', peopleSig);
    applyMoodTint(host.ownerDocument, bal.temp);
    return true;
  } catch {
    return false;
  }
}

/**
 * いまの話題だけを描く(ゲージは一番上の行、話題は数字の箱、と分けて出すアプリの会場用)。中身が同じなら触らない。
 * @param {HTMLElement} host
 * @param {unknown} source
 * @returns {boolean} 描き直したら true
 */
export function paintTopicsHost(host, source) {
  const topics = topicsFromAtmosphereSource(source, { maxTexts: ATMOSPHERE_LIVE_TEXT_CAP });
  if (host.getAttribute('data-sig') === topics.sig) return false;
  host.setAttribute('data-sig', topics.sig);
  host.innerHTML = commentTopicsInnerHtml(topics);
  return true;
}

export const ATMOSPHERE_LIVE_PANEL_LIGHT_CLASS = 'nlsb-atm--light';

/**
 * 直前の場の空気の描画が残した温度。無いときは 0(どちらでもない)。再計算はしない。
 * @param {ParentNode | null | undefined} root
 * @returns {number}
 */
export function readPaintedMoodTemp(root) {
  try {
    const host = root?.querySelector?.(`[${ATMOSPHERE_HOST_ATTR}]`);
    const n = Number(host?.getAttribute?.('data-mood-temp'));
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

/**
 * ライブの横の欄で、記録・同時視聴などの数字の下に場の空気の帯を出す。
 * #liveStatCards は順位表や公式の数字まで包むので、要素の後ろではなく、
 * 公式チップ行（無ければ最後の数字カード）の直後へ置く。会場の帯は触らない。
 * 新しいタイマーは使わない（呼び出し側の描画周期に乗る）。
 *
 * @param {{ getElementById: (id: string) => (HTMLElement|null) }|null|undefined} root
 * @param {unknown} source
 * @param {{ maxTexts?: number, peopleRows?: unknown[] }} [opts]
 * @returns {boolean} 描き直したら true
 */
export function paintLiveStatCardsAtmosphere(root, source, opts = {}) {
  if (!root || typeof root.getElementById !== 'function') return false;
  const cards = root.getElementById('liveStatCards');
  if (!cards || typeof cards.querySelector !== 'function') return false;
  const doc = cards.ownerDocument || (typeof document !== 'undefined' ? document : null);
  if (!doc) return false;
  ensureAtmosphereCompactStyle(doc);
  const host = ensureAtmosphereHost(cards, doc);
  if (!host) return false;
  if (!host.classList.contains(ATMOSPHERE_LIVE_PANEL_LIGHT_CLASS)) {
    host.classList.add(ATMOSPHERE_LIVE_PANEL_LIGHT_CLASS);
  }
  const row = cards.querySelector('.nl-official-nico-stats__row');
  const cardEls = cards.querySelectorAll('.nl-live-stat-card');
  const after = row || (cardEls.length ? cardEls[cardEls.length - 1] : null);
  if (after && host.previousElementSibling !== after) {
    after.insertAdjacentElement('afterend', host);
  }
  return paintAtmosphereHost(host, source, opts);
}

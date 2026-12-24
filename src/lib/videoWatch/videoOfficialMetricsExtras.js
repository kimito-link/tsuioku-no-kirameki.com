/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】公式指標テキストの安全な数値化・ハイプ抽出・固有 extras の読取・平坦スキーマのマージ
 * 【この箱に入らないもの】DOM / fetch / storage / chrome.* / Observer / タイマー / 外部通信
 * 【正本宣言】動画ページ上の公式指標の {value,state} スキーマは videoOfficialMetrics.js。
 *   このファイルは平坦スキーマ（number | null | 'missingConcept'）の純関数。
 *   extractPlatformExtrasFromText は、すでに切り出した短い文言にだけ使う。
 *   ページ全文には掛けない（在庫の「アイテム」やチャンネルの「サポーター」を誤読しないため）。
 */

import { JA_COMPOUND_COUNT_SOURCE, parseJaCompoundCount } from '../jaCompoundCount.js';

/**
 * @typedef {number | null} MetricCount
 * @typedef {{
 *   likes: MetricCount,
 *   bookmarks: MetricCount,
 *   gifts: MetricCount,
 *   ads: MetricCount,
 *   shares: MetricCount,
 *   extras: Record<string, number>,
 * }} PlatformExtrasFromText
 * @typedef {readonly [string, (string | { extras: string })]} LabelDefinition
 * @typedef {{
 *   views: MetricCount | 'missingConcept',
 *   comments: MetricCount | 'missingConcept',
 *   likes: MetricCount | 'missingConcept',
 *   hype: MetricCount | 'missingConcept',
 *   bookmarks: MetricCount | 'missingConcept',
 *   gifts: MetricCount | 'missingConcept',
 *   ads: MetricCount | 'missingConcept',
 *   shares: MetricCount | 'missingConcept',
 *   extras: Record<string, unknown>,
 * }} FlatOfficialMetrics
 */

// videoOfficialMetricsExtras.js
// 動画ページ上の公式指標テキストから数値を安全にパースし、
// 共通スキーマ { views, comments, likes, hype, bookmarks, gifts, ads, shares, extras }
// へ正規化する純関数群。
// DOM / fetch / タイマー / 外部依存は一切使わない。すべての関数は例外を投げない。

// 共通スキーマの数値キー（extras 以外）。
export const OFFICIAL_METRIC_KEYS = Object.freeze([
  'views',
  'comments',
  'likes',
  'hype',
  'bookmarks',
  'gifts',
  'ads',
  'shares',
]);

// そのプラットフォームに概念自体が無いことを表す番兵値。
// 数値でも null（未取得）でもないため、mergeOfficialMetrics では保護される。
export const MISSING_CONCEPT = 'missingConcept';

// 単位の倍率。日本語の万・億・兆と、英語の K / M / B / T に対応する。
const UNIT_MULTIPLIERS = Object.freeze({
  '万': 10000,
  '億': 100000000,
  '兆': 1000000000000,
  K: 1000,
  M: 1000000,
  B: 1000000000,
  T: 1000000000000,
});

// 数値トークン: 整数部（カンマ区切り可）+ 任意の小数部 + 任意の単位。
// 例: "5650" / "5,650" / "4.6万" / "12.3K"。「1万2345」「1億2000万」は丸ごと 1 つの数として先に合わせる。
const NUMBER_TOKEN = `(?:${JA_COMPOUND_COUNT_SOURCE}|${String.raw`[0-9][0-9,]*(?:\.[0-9]+)?\s*(?:万|億|兆|[KMBT])?`})`;

// 文字列を NFKC 正規化する。全角数字・全角カンマ・全角ピリオドを半角化する。
// 文字列でなければ空文字列を返す（呼び出し側で null 判定できるようにするため）。
/** @param {unknown} input @returns {string} */
function normalizeText(input) {
  if (typeof input !== 'string') return '';
  try {
    return input.normalize('NFKC').trim();
  } catch {
    return '';
  }
}

// 値が「安全な非負整数」かどうか。0 は有効な実測値として true になる。
/** @param {unknown} value @returns {boolean} */
function isNonNegativeInteger(value) {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

/**
 * 1. コンパクトな指標表記を非負整数へ安全に変換する。
 * 例: "5650" -> 5650 / "5,650" -> 5650 / "4.6万" -> 46000 / "1.2億" -> 120000000
 *     "12.3K" -> 12300 / "1.5M" -> 1500000 / "2.1B" -> 2100000000 / "５６５０" -> 5650
 *     "1万2345" -> 12345 / "1億2000万" -> 120000000（"1万12345" "1万 2345" は null）
 * 数値として読めない・空・負数の場合は null を返す（実測の 0 とは区別する）。
 * 単位なしの小数（"1.5"）は件数として曖昧なため null を返す。
 * 末尾の「件 / 回 / 人 / 個」は件数表記として読み飛ばす。
 */
/** @param {unknown} text @returns {number | null} */
export function parseCompactMetricCount(text) {
  // 数値が直接来た場合: 非負の有限数だけを整数化して返す。
  if (typeof text === 'number') {
    if (!Number.isFinite(text) || text < 0) return null;
    return Math.floor(text);
  }
  if (typeof text !== 'string') return null;

  const normalized = normalizeText(text);
  if (normalized === '') return null;
  // 負数は件数として無効。先頭のマイナス記号を明示的に弾く。
  if (normalized.startsWith('-') || normalized.startsWith('+')) return null;

  // 「1万2345」「1億2000万回」は丸ごと読む。空白を挟んだ「1万 2345」はつなげない(空白を取る前に見る)。
  const compound = parseJaCompoundCount(normalized.replace(/\s*(?:件|回|人|個)$/, ''));
  if (compound) return compound.value;

  // 空白を取り除き、末尾の数え方の語を落としてから厳密に照合する。
  const compact = normalized.replace(/\s+/g, '').replace(/(?:件|回|人|個)$/, '');
  const match = /^([0-9][0-9,]*(?:\.[0-9]+)?)(万|億|兆|[KMBT])?$/i.exec(compact);
  if (!match) return null;

  const numericPart = match[1].replace(/,/g, '');
  const unit = match[2] ? match[2].toUpperCase() : '';
  const value = Number(numericPart);
  if (!Number.isFinite(value) || value < 0) return null;

  if (unit === '') {
    // 単位なしは整数表記のみ許可する（"5650" は良いが "1.5" は null）。
    if (!/^[0-9]+$/.test(numericPart)) return null;
    return value;
  }
  const multiplier = unit in UNIT_MULTIPLIERS
    ? UNIT_MULTIPLIERS[/** @type {keyof typeof UNIT_MULTIPLIERS} */ (unit)]
    : undefined;
  if (multiplier === undefined) return null;
  // 浮動小数点の誤差を避けるため、倍率を掛けた後に四捨五入して整数化する。
  const result = Math.round(value * multiplier);
  if (!Number.isFinite(result) || result < 0) return null;
  return result;
}

/**
 * 2. テキストからハイプポイントの整数を抽出する。
 * 例: "5650 ハイプポイント" -> 5650 / "5,650 hype points" -> 5650
 *     "1.2万 ハイプポイント" -> 12000 / "ハイプポイント: 300" -> 300
 * 「ハイプ ランク 第 1 位」のような順位だけの文言には「ポイント」が無いため
 * 誤抽出せず null を返す。0 ポイントは実測として 0 を返す。
 */
/** @param {unknown} text @returns {number | null} */
export function extractHypePointsFromText(text) {
  const normalized = normalizeText(text);
  if (normalized === '') return null;

  // 形式A: 数値の直後にラベルが続く形式（公式表記の主形式）。
  const afterNumber = new RegExp(
    `(${NUMBER_TOKEN})\\s*(?:ハイプポイント|hype\\s*points?|ハイプ\\s*pt)`,
    'i',
  ).exec(normalized);
  if (afterNumber) {
    const parsed = parseCompactMetricCount(afterNumber[1]);
    if (parsed !== null) return parsed;
  }

  // 形式B: ラベルの直後にコロン等を挟んで数値が続く形式。
  const afterLabel = new RegExp(
    `(?:ハイプポイント|hype\\s*points?)\\s*[:]?\\s*(${NUMBER_TOKEN})`,
    'i',
  ).exec(normalized);
  if (afterLabel) {
    const parsed = parseCompactMetricCount(afterLabel[1]);
    if (parsed !== null) return parsed;
  }

  return null;
}

// プラットフォーム名の正規化。表記ゆれと別名を内部キーへ寄せる。
// 未知のプラットフォームは小文字化した文字列をそのまま返し、
// 汎用ラベルのマッピングだけは効くようにする。
/** @param {unknown} platform @returns {string} */
export function normalizeOfficialPlatform(platform) {
  const raw = normalizeText(platform).toLowerCase();
  if (raw === '') return '';
  /** @type {Record<string, string>} */
  const aliases = {
    youtube: 'youtube',
    'ニコニコ': 'niconico',
    'ニコニコ動画': 'niconico',
    nico: 'niconico',
    niconico: 'niconico',
    nicovideo: 'niconico',
    'ツイキャス': 'twitcasting',
    'ツイキャス録画': 'twitcasting',
    twitcasting: 'twitcasting',
    twicas: 'twitcasting',
    tiktok: 'tiktok',
    instagram: 'instagram',
    kick: 'kick',
    twitch: 'twitch',
    abema: 'abema',
    'ふわっち': 'whowatch',
    whowatch: 'whowatch',
    showroom: 'showroom',
    'ミクチャ': 'mixch',
    mixch: 'mixch',
    mixchannel: 'mixch',
  };
  return aliases[raw] ?? raw;
}

// ラベル定義: [正規表現の断片, 書き込み先]。
// 書き込み先が文字列なら共通キー、{ extras: 'キー名' } なら extras 配下。
// 長い・具体的なラベルを先に置き、「広告」が「ニコニ広告」の一部として
// 二重に拾われるような事故を防ぐ（同一キーのため結果は同じだが順序を明示する）。
/** @type {ReadonlyArray<LabelDefinition>} */
const LABEL_DEFINITIONS = Object.freeze([
  // ニコニコ動画: ニコニ広告は ads、マイリストは bookmarks、いいねは likes、ギフトは gifts。
  ['ニコニ広告', 'ads'],
  ['ニコニコ広告', 'ads'],
  ['マイリスト', 'bookmarks'],
  // ツイキャス録画: アイテムは gifts、お茶爆とサポーターは固有指標として extras へ。
  ['お茶爆', { extras: 'ochabaku' }],
  ['サポーター', { extras: 'supporters' }],
  ['アイテム', 'gifts'],
  // TikTok: シェアは shares、保存は bookmarks。
  ['シェア', 'shares'],
  ['共有', 'shares'],
  ['保存', 'bookmarks'],
  ['ブックマーク', 'bookmarks'],
  ['お気に入り', 'bookmarks'],
  // 共通の汎用ラベル。
  ['いいね', 'likes'],
  ['高評価', 'likes'],
  ['ギフト', 'gifts'],
  ['投げ銭', { extras: 'tips' }],
  ['広告', 'ads'],
  ['フォロワー', { extras: 'followers' }],
  ['サブスク', { extras: 'subscriptions' }],
  ['ビッツ', { extras: 'bits' }],
  ['登録者', { extras: 'subscribers' }],
  ['mylist', 'bookmarks'],
  ['bookmarks?', 'bookmarks'],
  ['saved', 'bookmarks'],
  ['shares?', 'shares'],
  ['gifts?', 'gifts'],
  ['items?', 'gifts'],
  ['ads?', 'ads'],
  ['likes?', 'likes'],
  ['supporters?', { extras: 'supporters' }],
  ['followers?', { extras: 'followers' }],
]);

// 1つのラベルについて数値を探す。
// まず「ラベル + 数値」形式を優先する。「いいね 3.4万 シェア 890」のような
// ラベル先行が並ぶ断片で、前の指標の数値を次のラベルの値と誤認しないため。
// それが無ければ「数値 + ラベル」形式を探す。
// 見つからなければ null。0 は有効値としてそのまま返す。
/**
 * @param {string} normalized
 * @param {string} labelPattern
 * @returns {number | null}
 */
function findLabeledCount(normalized, labelPattern) {
  const label = `(?:${labelPattern})`;
  const afterLabel = new RegExp(
    `${label}(?:数)?\\s*[:]?\\s*(${NUMBER_TOKEN})`,
    'i',
  ).exec(normalized);
  if (afterLabel) {
    const parsed = parseCompactMetricCount(afterLabel[1]);
    if (parsed !== null) return parsed;
  }
  const afterNumber = new RegExp(`(${NUMBER_TOKEN})\\s*${label}`, 'i').exec(normalized);
  if (afterNumber) {
    const parsed = parseCompactMetricCount(afterNumber[1]);
    if (parsed !== null) return parsed;
  }
  return null;
}

/**
 * 3. プラットフォーム固有のテキスト断片から共通キーへマッピングする。
 * 戻り値は常に { likes, bookmarks, gifts, ads, shares, extras } の形で、
 * 見つからなかった共通キーは null、extras は見つかった固有指標だけを持つ。
 * 例（ニコニコ）: "いいね 1,200 マイリスト 340 ニコニ広告 56 ギフト 7"
 *   -> { likes: 1200, bookmarks: 340, gifts: 7, ads: 56, shares: null, extras: {} }
 * 例（ツイキャス）: "アイテム 12 お茶爆 3 サポーター 45人"
 *   -> { likes: null, ..., gifts: 12, extras: { ochabaku: 3, supporters: 45 } }
 * 例（TikTok）: "シェア 890 保存 2.3万"
 *   -> { shares: 890, bookmarks: 23000, ... }
 * プラットフォーム名は表記ゆれを吸収するが、マッピング自体は汎用ラベルで効くため
 * 未知のプラットフォームでも安全に（誤爆なく）動作する。
 */
/**
 * @param {unknown} platform
 * @param {unknown} text
 * @returns {{ likes: number | null, bookmarks: number | null, gifts: number | null, ads: number | null, shares: number | null, extras: Record<string, number> }}
 */
export function extractPlatformExtrasFromText(platform, text) {
  // platform 引数は正規化して受け付ける（将来の固有分岐のための入口）。
  // 現状のラベル集合はプラットフォーム間で衝突しないため共通処理で処理する。
  void normalizeOfficialPlatform(platform);

  /** @type {PlatformExtrasFromText} */
  const result = {
    likes: null,
    bookmarks: null,
    gifts: null,
    ads: null,
    shares: null,
    extras: {},
  };
  const normalized = normalizeText(text);
  if (normalized === '') return result;

  for (const [labelPattern, target] of LABEL_DEFINITIONS) {
    const count = findLabeledCount(normalized, labelPattern);
    if (count === null) continue;
    if (typeof target === 'string') {
      // 同一キーに複数ラベルがある場合は、最初に見つかった値を優先する。
      const rec = /** @type {Record<string, number | null>} */ (/** @type {unknown} */ (result));
      if (rec[target] === null) rec[target] = count;
    } else if (result.extras[target.extras] === undefined) {
      result.extras[target.extras] = count;
    }
  }
  return result;
}

// extras 同士のマージ。base 側の 'missingConcept' は保護し、
// incoming 側の null / 不正値では既存の数値を潰さない。
/**
 * @param {unknown} baseExtras
 * @param {unknown} incomingExtras
 * @returns {Record<string, unknown>}
 */
function mergeExtras(baseExtras, incomingExtras) {
  /** @type {Record<string, unknown>} */
  const merged = {};
  /** @type {Record<string, unknown>} */
  const base = baseExtras && typeof baseExtras === 'object' && !Array.isArray(baseExtras) ? /** @type {Record<string, unknown>} */ (baseExtras) : {};
  /** @type {Record<string, unknown>} */
  const incoming = incomingExtras && typeof incomingExtras === 'object' && !Array.isArray(incomingExtras) ? /** @type {Record<string, unknown>} */ (incomingExtras) : {};
  for (const key of Object.keys(base)) {
    merged[key] = base[key];
  }
  for (const key of Object.keys(incoming)) {
    const current = merged[key];
    if (current === MISSING_CONCEPT) continue; // 概念なしは上書きしない。
    const next = incoming[key];
    if (isNonNegativeInteger(next)) merged[key] = next;
    else if (current === undefined && next === MISSING_CONCEPT) merged[key] = MISSING_CONCEPT;
    // それ以外（null・負数・小数・文字列）は既存値を保持する。
  }
  return merged;
}

/**
 * 4. 既存の公式指標 base へ incoming を安全にマージする（非破壊）。
 * 規則:
 * - base が 'missingConcept' のキーは、incoming の数値でも上書きしない。
 * - base が数値のキーは、incoming の null / 不正値では潰さない。
 * - incoming が非負整数（0 を含む）のキーは、その値で更新する。
 * - incoming が 'missingConcept' でも、base の数値・null は書き換えない
 *   （base にキーが無い場合だけ 'missingConcept' を取り込む）。
 * - extras はキー単位で同じ規則でマージする。
 * 未知のキーや不正な入力は無視し、常に共通スキーマの新しいオブジェクトを返す。
 */
/**
 * @param {unknown} base
 * @param {unknown} incoming
 * @returns {FlatOfficialMetrics}
 */
export function mergeOfficialMetrics(base, incoming) {
  /** @type {Record<string, unknown>} */
  const safeBase = base && typeof base === 'object' && !Array.isArray(base) ? /** @type {Record<string, unknown>} */ (base) : {};
  /** @type {Record<string, unknown>} */
  const safeIncoming = incoming && typeof incoming === 'object' && !Array.isArray(incoming) ? /** @type {Record<string, unknown>} */ (incoming) : {};

  const merged = createEmptyOfficialMetrics();
  const fields = /** @type {Record<string, unknown>} */ (merged);
  for (const key of OFFICIAL_METRIC_KEYS) {
    const current = safeBase[key];
    const next = safeIncoming[key];
    if (current === MISSING_CONCEPT) {
      fields[key] = MISSING_CONCEPT;
    } else if (isNonNegativeInteger(next)) {
      fields[key] = next;
    } else if (isNonNegativeInteger(current) || current === null) {
      fields[key] = current;
    } else if (current === undefined && next === MISSING_CONCEPT) {
      fields[key] = MISSING_CONCEPT;
    } else {
      // base に有効値が無く incoming も有効でない場合は未取得（null）とする。
      fields[key] = current === undefined ? null : current;
      if (!isNonNegativeInteger(fields[key]) && fields[key] !== null && fields[key] !== MISSING_CONCEPT) {
        fields[key] = null;
      }
    }
  }
  merged.extras = mergeExtras(safeBase.extras, safeIncoming.extras);
  return merged;
}

// 空の共通スキーマを作る補助関数。テストや初期化での利用を想定する。
/** @returns {FlatOfficialMetrics} */
export function createEmptyOfficialMetrics() {
  return {
    views: null,
    comments: null,
    likes: null,
    hype: null,
    bookmarks: null,
    gifts: null,
    ads: null,
    shares: null,
    extras: {},
  };
}

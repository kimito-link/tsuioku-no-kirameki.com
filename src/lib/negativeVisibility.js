/**
 * 「ネガティブなコメントも表示する」を外したとき、どのコメントを出さないか。正本はここ1か所(2026-12-24 りんく)。
 * 判定は気持ちの色と同じ classifyCommentEmotion(青=harsh と、軽い辛口も数える設定なら sad)。
 * 出さないだけで、記録・件数・分析は変えない。伏せ字や「隠しました」も出さない(かえって気になるため)。
 * コメント本文を出す場所・読む場所は、必ずここを通す(検査: scripts/lib/single-source-rules.mjs の negative-visibility)。
 * @module negativeVisibility
 */
import { classifyCommentEmotion } from './commentEmotionHeatmap.js';
import { getMoodPrefs } from './moodPrefs.js';

/** @param {unknown} kind 気持ちの種類(classifyCommentEmotion の kind) @returns {boolean} いまの設定で出さない種類か */
export function isNegativeKindHidden(kind) {
  const { showNegativeComments, lightNegative } = getMoodPrefs();
  return !showNegativeComments && (kind === 'harsh' || (kind === 'sad' && lightNegative));
}

/** @param {unknown} text コメントの本文 @returns {boolean} いまの設定で出さない本文か */
export function isNegativeHidden(text) {
  if (getMoodPrefs().showNegativeComments) return false;
  return isNegativeKindHidden(classifyCommentEmotion(String(text ?? '').trim()).kind);
}

/**
 * 出さないコメントを除いた一覧。両方出す設定(既定)のときは渡した配列をそのまま返す。
 * @template T
 * @param {readonly T[]} rows
 * @param {(row: T) => unknown} [textOf]
 * @returns {T[]}
 */
export function withoutHiddenNegative(rows, textOf = (row) => /** @type {any} */ (row)?.text) {
  if (getMoodPrefs().showNegativeComments) return /** @type {T[]} */ (rows);
  return rows.filter((row) => !isNegativeHidden(textOf(row)));
}

/**
 * スマホへ送るコメントの一覧。スマホの画面と声はこの一覧だけから作るので、送る前にここで絞る。
 * 出さない設定のときは negativeHidden を付ける(スマホに先に届いている分も、同じ設定で外すため)。
 * 全部出さないときは allHidden も付ける(前に出したコメントを片づける合図。空の一覧だけだと読み込み前と見分けられない)。
 * @param {any} mirror
 */
export function shownTimelineMirror(mirror) {
  if (!mirror || !Array.isArray(mirror.rows)) return mirror || null;
  const { showNegativeComments, lightNegative } = getMoodPrefs();
  if (showNegativeComments) return mirror;
  const rows = withoutHiddenNegative(mirror.rows);
  return { ...mirror, rows, negativeHidden: { lightNegative }, ...(mirror.rows.length && !rows.length ? { allHidden: true } : {}) };
}

/** コメント本文を出している要素の class。本文を出す場所を足したら、ここへも足す。 */
export const COMMENT_TEXT_CLASSES = Object.freeze([
  'nlsb-bubble-text', 'nlsb-vgrid-text', 'nlsb-vgrid-reply-text', 'nlsb-pickup__body', 'nlsb-hover-card__speech', 'nlsb-roster-who', // 会場
  'nlsb-topics__danmaku', 'nlsb-topics__questions', // 会場・横の欄の話題
  'nlsb-nvv__text', 'nlsb-nvv__reply-text', 'nlsb-person-detail__comment-text', 'nlsb-person-detail__reply-body', // 動画の横の欄
  'nl-ticker-latest__text', 'nl-tl-row__text', 'room-preview', // 横の欄
  'cv-panel-text', // コメント一覧
]);

/**
 * 計器: 出さない設定なのに画面へ出ているネガティブな本文を、場所(class)ごとに数える。leaked が 0 なら合格。
 * @param {ParentNode} root
 * @returns {{ shown: number, leaked: number, byWhere: Record<string, { shown: number, leaked: number }> }}
 */
export function auditNegativeShown(root) {
  /** @type {Record<string, { shown: number, leaked: number }>} */
  const byWhere = {};
  let shown = 0;
  let leaked = 0;
  for (const cls of COMMENT_TEXT_CLASSES) {
    const texts = [...root.querySelectorAll(`.${cls}`)].map((el) => String(el.textContent || '').trim()).filter(Boolean);
    if (!texts.length) continue;
    const bad = texts.filter(isNegativeHidden).length;
    byWhere[cls] = { shown: texts.length, leaked: bad };
    shown += texts.length;
    leaked += bad;
  }
  return { shown, leaked, byWhere };
}

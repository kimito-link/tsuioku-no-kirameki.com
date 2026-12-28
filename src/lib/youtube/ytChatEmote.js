/**
 * 【層】L0 判定層(純粋関数・渡された要素だけ読む)
 * 【この箱に入るもの】YouTube のチャットの本文を「文字」と「絵文字の名前 → 画像」に分けて読む規則。
 *   チャット欄の画面(ytChatParse.js)と、リプレイの JSON(ytReplayChatJson.js)で同じ形にする。
 * 【この箱に入らないもの】画面での見せ方(platform/streamEmotes.js)
 *
 * 絵文字は3種類(2026-12-28 会社PC・3本のライブの 480個)。
 *   - ふつうの絵文字: その字のまま(🥰)。番号(data-emoji-id)は無い
 *   - YouTube 共通(face-purple-smiling-fangs・elbowcough)とメンバー限定(:_pat:): 番号は「UC…/…」、絵は yt3.ggpht.com
 * 動画のコメント欄には番号が無い。絵の置き場所の形で見分け、ふつうの絵文字の絵(www.youtube.com/s/gaming/emoji/…)は字のままにする。
 * メンバー限定の名前は、画面の alt では頭の「_」が落ちて「pat」になる。ふつうの英単語と見分けられないので「_pat」で持つ。
 */
import { isEmoteName, ytEmoteUrl } from '../platform/streamEmotes.js';

/** 「UC…/…」=YouTube が作った絵の絵文字の番号 */
const CUSTOM_ID_RE = /^UC[A-Za-z0-9_-]{22}\//;
/** @param {unknown} s */
const bareName = (s) => String(s ?? '').trim().replace(/^:|:$/g, '');

/** @typedef {{ text: string, url?: string }} YtMessagePart url があれば絵の絵文字(text はその名前) */

/**
 * チャット欄の img 1つ。
 * @param {any} img
 * @returns {YtMessagePart}
 */
export function ytPartFromImg(img) {
  const attr = (/** @type {string} */ n) => String(img?.getAttribute?.(n) || '');
  const tip = attr('shared-tooltip-text');
  if (CUSTOM_ID_RE.test(attr('data-emoji-id'))) return { text: bareName(tip) || attr('alt'), url: ytEmoteUrl(attr('src')) };
  return { text: attr('alt') || tip };
}

/**
 * 動画のコメント欄の img 1つ。YouTube 共通の名前は「face-purple-crying」のようにつながり、メンバー限定は頭の「_」が落ちた名前になる。
 * @param {any} img
 * @returns {YtMessagePart}
 */
export function ytPartFromCommentImg(img) {
  const alt = bareName(img?.getAttribute?.('alt'));
  const url = ytEmoteUrl(img?.getAttribute?.('src'));
  if (!url || !alt) return { text: alt };
  return { text: /^_|^[a-z]+(?:-[a-z]+)+$/.test(alt) ? alt : `_${alt}`, url };
}

/**
 * 動画のコメントの JSON の本文(properties.content)。絵の場所は attachmentRuns(startIndex・length)にある。
 * @param {any} content
 * @returns {ReturnType<typeof joinYtMessage>}
 */
export function ytMessageFromCommentContent(content) {
  const s = String(content?.content || '');
  /** @type {YtMessagePart[]} */
  const parts = [];
  let at = 0;
  for (const r of Array.isArray(content?.attachmentRuns) ? content.attachmentRuns : []) {
    const image = r?.element?.type?.imageType?.image;
    const url = ytEmoteUrl(image?.sources?.[0]?.url);
    const from = Number(r?.startIndex);
    const to = from + Number(r?.length);
    if (!url || !(from >= at) || !(to <= s.length) || !/^:[^:\s]+:$/.test(s.slice(from, to))) continue;
    parts.push({ text: s.slice(at, from) }, { text: bareName(s.slice(from, to)), url });
    at = to;
  }
  parts.push({ text: s.slice(at) });
  return joinYtMessage(parts);
}

/** 1本の動画で覚える絵の数 */
const VIDEO_EMOTES_MAX = 200;

/**
 * 動画のコメントの行から、その動画に出てくる絵(名前 → 画像)を集める。1本の動画の中では、同じ名前は同じ絵。
 * @param {readonly any[] | null | undefined} rows
 * @returns {{ emotes?: { name: string, url: string }[] }} 無ければ空
 */
export function videoEmotesOfRows(rows) {
  /** @type {Map<string, string>} */
  const m = new Map();
  for (const r of rows || []) for (const e of r?.emotes || []) if (m.size < VIDEO_EMOTES_MAX) m.set(e.name, e.url);
  return m.size ? { emotes: [...m].map(([name, url]) => ({ name, url })) } : {};
}

/**
 * リプレイの JSON の run 1つ。
 * @param {any} run
 * @returns {YtMessagePart}
 */
export function ytPartFromRun(run) {
  if (typeof run?.text === 'string') return { text: run.text };
  const em = run?.emoji;
  if (!em) return { text: '' };
  // ふつうの絵文字は emojiId がその字そのもの(🙏)。名前(:folded_hands:)で残すと、あとから埋めた分だけ文字で出ていた
  const id = String(em.emojiId || '').trim();
  if (id && em.isCustomEmoji !== true && !id.includes('/') && !/^[\x20-\x7e]+$/.test(id)) return { text: id };
  const text = bareName(em.shortcuts?.[0]) || String(em.image?.accessibility?.accessibilityData?.label || '');
  return CUSTOM_ID_RE.test(id) ? { text, url: ytEmoteUrl(em.image?.thumbnails?.at?.(-1)?.url) } : { text };
}

/**
 * 並んだ部品を1本の本文にする。絵の絵文字の名前は、隣の英数字とくっつくと切り分けられないので空白を挟む。
 * @param {YtMessagePart[]} parts
 * @returns {{ text: string, emotes: { name: string, url: string }[] }}
 */
export function joinYtMessage(parts) {
  let text = '';
  let glue = false;
  /** @type {Map<string, string>} */
  const emotes = new Map();
  for (const p of parts) {
    if (!p.text) continue;
    const custom = p.url !== undefined;
    if ((custom || glue) && /[A-Za-z0-9_-]$/.test(text) && /^[A-Za-z0-9_-]/.test(p.text)) text += ' ';
    text += p.text;
    glue = custom;
    if (p.url && isEmoteName(p.text)) emotes.set(p.text, p.url);
  }
  return { text, emotes: [...emotes].map(([name, url]) => ({ name, url })) };
}

/**
 * 人ごとの気持ちの傾き(赤=ポジティブ寄り・青=ネガティブ寄り)の正本。
 * マーケのレポート(応援者の章)と、配信中の横の欄(設定で ON のときだけ)が同じ判定を使う。
 * 種類の判定は場の空気と同じ classifyCommentEmotion。ふつう・質問は数えない。
 * @module moodPeople
 */
import { classifyCommentEmotion } from './commentEmotionHeatmap.js';
import { getMoodPrefs } from './moodPrefs.js';
import { anonymousDisplayLabel } from './nicoUserPage.js';
import { isAnonymousViewer } from './viewerBehavior.js';

/** 傾きを出す最低の件数(本文のあるコメント)。少ない件数で人を決めつけない。 */
export const MOOD_PERSON_MIN_COMMENTS = 5;
/** ポジティブ寄り・ネガティブ寄りと呼ぶ傾き(-1〜+1)。 */
export const MOOD_PERSON_LEAN = 0.2;

const POSITIVE_KINDS = ['cheer', 'moved', 'wow', 'fun'];

/**
 * 傾き = (ポジティブ − ネガティブ) ÷ (ポジティブ + ネガティブ)。
 * @param {Record<string, number> | null | undefined} kinds 種類ごとの件数
 * @param {number} commentCount 本文のあるコメントの件数
 * @param {{ lightNegative?: boolean }} [opts] 省略時は設定(moodPrefs)
 * @returns {{ temp: number, lean: 'pos' | 'neg' | 'mid', label: string, pos: number, neg: number } | null}
 */
export function moodLeanOf(kinds, commentCount, opts = {}) {
  if (!kinds || !(Number(commentCount) >= MOOD_PERSON_MIN_COMMENTS)) return null;
  const lightNegative = opts.lightNegative ?? getMoodPrefs().lightNegative;
  const pos = POSITIVE_KINDS.reduce((s, k) => s + (Number(kinds[k]) || 0), 0);
  const neg = (Number(kinds.harsh) || 0) + (lightNegative ? Number(kinds.sad) || 0 : 0);
  const temp = pos + neg > 0 ? Math.round(((pos - neg) / (pos + neg)) * 100) / 100 : 0;
  const lean = pos + neg < 2 ? 'mid' : temp >= MOOD_PERSON_LEAN ? 'pos' : temp <= -MOOD_PERSON_LEAN ? 'neg' : 'mid';
  return { temp, lean, label: lean === 'pos' ? 'ポジティブ寄り' : lean === 'neg' ? 'ネガティブ寄り' : 'どちらでもない', pos, neg };
}

/**
 * 配信中の直近のコメントから、ネガティブ寄りの人を傾きの強い順に。
 * @param {{ text?: string, userId?: string, name?: string }[]} rows recentAtmosphereRows の形
 * @param {{ limit?: number, lightNegative?: boolean }} [opts]
 * @returns {{ userId: string, name: string, neg: number, pos: number, temp: number }[]} name は表示名(匿名は正本の「匿名N」)
 */
export function negativeLeaningPeople(rows, opts = {}) {
  /** @type {Map<string, { name: string, count: number, kinds: Record<string, number> }>} */
  const byUser = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const uid = String(r?.userId || '').trim();
    const text = String(r?.text || '').trim();
    if (!uid || !text) continue;
    let u = byUser.get(uid);
    if (!u) byUser.set(uid, (u = { name: '', count: 0, kinds: {} }));
    if (r.name) u.name = String(r.name);
    u.count += 1;
    const k = classifyCommentEmotion(text).kind;
    u.kinds[k] = (u.kinds[k] || 0) + 1;
  }
  const out = [];
  for (const [userId, u] of byUser) {
    const m = moodLeanOf(u.kinds, u.count, opts);
    // 匿名の人は名前が「匿名」だけになり誰か分からなかった(2026-12-08 ニコ生実測)→ 全画面共通の「匿名N」
    const name = isAnonymousViewer(userId, u.name) ? anonymousDisplayLabel(userId, u.name) : u.name;
    if (m && m.lean === 'neg') out.push({ userId, name, neg: m.neg, pos: m.pos, temp: m.temp });
  }
  out.sort((a, b) => a.temp - b.temp || b.neg - a.neg);
  return out.slice(0, opts.limit ?? 5);
}

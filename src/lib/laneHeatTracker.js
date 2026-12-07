/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】応援レーンの「熱い人」(顔の「+N件」札)を記録の行から数える
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】「+N件」札の数え方の判断根拠はこのファイルのみ(POP が1回だけ数え、会場・別窓・他サービスの横の欄は鏡で読むだけ)
 *
 * laneHeatTracker.js — 熱い人 = 直近 60 秒に書いたコメントがある人。札の数 = その人の行のうち、行の時刻(capturedAt)が直近 60 秒のものの件数。
 *
 * ■ なぜ「件数の増分」ではなく「行の時刻」で数えるか(2026-12-07)
 *   旧版(v0.1.1566〜0.1.2397)は、人ごとの累計件数を前回と比べた増分を札にしていた。累計件数は
 *   「いま手元にある記録の行数」なので、行が書かれなくても変わる:
 *     ・過去ログの読み足し(開いたあと古い行がまとめて届く)→ 全員の件数が跳ぶ → 全員に「+53件」
 *     ・直近だけの部分的な記録が続いたあと全部の記録に戻る → 戻った分が増分に見える → 「+121件(全123件)」
 *   (実機: 匿名の段 634人のほぼ全員に赤い札。偽の視聴ページでも過去ログ 6,000行の読み足しで 120人全員に +53件)。
 *   場合ごとの抜け道(暫定は peek・減少は窓まで待つ…)を足しても、別の跳び方が来るたびに再発した。
 *   行の時刻で数えれば、読み足した古い行は窓の外・部分的な記録でも直近の行は入っている、なので跳びようがない。
 *
 * ■ 行の時刻はどれを使うか
 *   ・ニコ生の行は vpos(配信の中での位置・1/100秒・配信サーバーが付ける)を持つ。記録した時刻(capturedAt)は
 *     「拡張が受け取った時刻」なので、過去ログの読み足しでは古い行でも「いま」になる(NDGR の通常の行は時刻を運ばない)。
 *     そこで vpos がある行は vpos で比べる。いまの位置 = 一番新しい vpos + その行を受け取ってからの経過。
 *   ・vpos が無い行(他サービス・ページの欄から読んだ行)は書いた時刻で比べる。他サービスの行は ytPostedAt
 *     (チャット欄の時刻など)を持つので、それが受け取った時刻より前ならそれを使い、無ければ capturedAt。
 *     窓は [now - windowMs, now + 5秒](時計のずれ)。
 *   ・時刻の無い行・userId の無い行は数えない(書いた時刻が分からない行を「いま」とみなさない)。
 *   ・同じ行が2度入らないよう、呼ぶ側は記録の行(重複を除いた保存行)を渡す。
 * 純関数(タイマーも状態も無い)。
 */
import { tierForCommentDelta } from './commentDeltaTier.js';
import { CANONICAL_TIME_FIELD } from './timeAuthority.js';

export const LANE_HEAT_WINDOW_MS = 60_000;
/** 端末と配信サーバーの時計のずれの許容(先の時刻の行もこの分だけ入れる)。 */
export const LANE_HEAT_FUTURE_SLACK_MS = 5_000;

/**
 * @param {ReadonlyArray<any>|null|undefined} rows 記録の行(userId・vpos・capturedAt を読む)
 * @param {number} nowMs
 * @param {{ windowMs?: number }} [opts]
 * @returns {Map<string, { heat: number, tier: 'small'|'medium'|'large'|'mega', lastAt: number }>} heat>0 の人だけ
 */
export function laneHeatFromRows(rows, nowMs, opts = {}) {
  const windowMs = Number(opts.windowMs) > 0 ? Number(opts.windowMs) : LANE_HEAT_WINDOW_MS;
  const now = Number(nowMs) || 0;
  const list = Array.isArray(rows) ? rows : [];
  // vpos の時計: いまの位置(ミリ秒) = 一番新しい vpos + その行を受け取ってからの経過
  let maxVpos = -Infinity;
  let maxVposAt = 0;
  for (let i = 0; i < list.length; i += 1) {
    const v = vposOf(list[i]);
    if (v > maxVpos) {
      maxVpos = v;
      maxVposAt = Number(list[i]?.[CANONICAL_TIME_FIELD]) || 0;
    }
  }
  const vposNowMs = maxVpos > -Infinity ? maxVpos * 10 + (maxVposAt > 0 ? Math.max(0, now - maxVposAt) : 0) : 0;
  const vposFromMs = vposNowMs - windowMs;
  const from = now - windowMs;
  const to = now + LANE_HEAT_FUTURE_SLACK_MS;
  /** @type {Map<string, { heat: number, lastAt: number }>} */
  const acc = new Map();
  for (let i = 0; i < list.length; i += 1) {
    const r = list[i];
    const v = vposOf(r);
    const at = Number(r?.[CANONICAL_TIME_FIELD]);
    const recent = v > -Infinity ? v * 10 >= vposFromMs : (() => { const p = postedAtOf(r, at); return p >= from && p <= to; })();
    if (!recent) continue;
    const uid = r && r.userId != null ? String(r.userId).trim() : '';
    if (!uid) continue;
    const seenAt = at > 0 ? at : 0;
    const cur = acc.get(uid);
    if (cur) {
      cur.heat += 1;
      if (seenAt > cur.lastAt) cur.lastAt = seenAt;
    } else {
      acc.set(uid, { heat: 1, lastAt: seenAt });
    }
  }
  /** @type {Map<string, { heat: number, tier: 'small'|'medium'|'large'|'mega', lastAt: number }>} */
  const out = new Map();
  for (const [uid, v] of acc) out.set(uid, { heat: v.heat, tier: tierForCommentDelta(v.heat), lastAt: v.lastAt });
  return out;
}

/**
 * vpos の無い行の「書いた時刻」。他サービスの行は書いた時刻(ytPostedAt)を別に持つ(開いたときに残っていた分は
 * 受け取った時刻がいまになるため)。それが受け取った時刻より前ならそちらを使う。
 * @param {any} r @param {number} at
 */
function postedAtOf(r, at) {
  const p = Number(r?.ytPostedAt);
  return p > 0 && (!(at > 0) || p < at) ? p : at;
}

/** 行の vpos(数でなければ -Infinity)。 @param {any} r */
function vposOf(r) {
  const v = r == null || r.vpos == null || r.vpos === '' ? NaN : Number(r.vpos);
  return Number.isFinite(v) ? v : -Infinity;
}

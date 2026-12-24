// ytJewelGift.js — YouTube のジュエルで贈る「ギフト」(スタンプ)の文を読むことと、記録済みのギフトを見分けること。
// @layer L0 — 純粋計算(副作用・ブラウザ API なし)
//
// 文の形(2026-12-25 会社PC・6TrC8f5NSSU のリプレイ31件):
//   1個    「バイスシティのハート を送信しました」/「sent Vice City heart」
//   続けて 「ジュエル 10 個のサモサを 5 個組み合わせました」/「comboed x5 Samosa for 10 Jewels」

/**
 * @param {unknown} text
 * @returns {{ giftName: string, giftCount: number }} 読めなければ名前は ''・個数は 0(数えるときは 1 個)
 */
export function parseYtJewelGiftText(text) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  const comboJa = s.match(/^ジュエル [\d,]+ 個の ?(.+?) ?を ?(\d+) ?個組み合わせました/);
  if (comboJa) return { giftName: comboJa[1], giftCount: Number(comboJa[2]) };
  const comboEn = s.match(/^comboed x(\d+) (.+) for [\d,]+ Jewels?$/i);
  if (comboEn) return { giftName: comboEn[2], giftCount: Number(comboEn[1]) };
  const sent = s.match(/^(.+?) ?を送信しました/) || s.match(/^sent (.+)$/i);
  return { giftName: sent ? sent[1] : '', giftCount: 0 };
}

/** 同じ1個とみなす時刻の差。画面から記録した時刻は、書かれた時刻より遅れる */
const SAME_GIFT_MS = 60_000;

/** 人の名前とギフトの絵。文は画面の言葉で変わるので使わない @param {any} r */
const giftKey = (r) => `${String(r?.name || '').trim()} ${String(r?.giftImageUrl || '').split('/').pop()?.split('=')[0]}`;
/** @param {any} r */
const timeOf = (r) => Number(r?.postedAtMs) || Number(r?.recordedAt) || 0;

/**
 * アーカイブから読んだ行のうち、配信中に記録したジュエルのギフトと同じものを外す。
 * ギフトだけは配信中とアーカイブで id が違うので、id の重なりでは見分けられない。
 * @param {any[]} items アーカイブから読んだ行
 * @param {any[]} rows その配信の記録済みの行
 * @returns {any[]}
 */
export function withoutRecordedJewelGifts(items, rows) {
  const savedIds = new Set(rows.map((r) => r.id));
  const live = rows.filter((r) => r.kind === 'yt_gift' && !r.backfill);
  return items.filter((item) => {
    if (item.kind !== 'yt_gift' || savedIds.has(item.id)) return true;
    const at = live.findIndex((r) => giftKey(r) === giftKey(item) && Math.abs(timeOf(r) - timeOf(item)) <= SAME_GIFT_MS);
    if (at < 0) return true;
    live.splice(at, 1);
    return false;
  });
}

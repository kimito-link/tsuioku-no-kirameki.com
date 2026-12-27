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

/** 記録した時刻が、書かれた時刻より早く見えてよい幅(時計のずれ) */
const EARLY_MS = 10_000;

/** 人の名前とギフトの絵。文は画面の言葉で変わるので使わない @param {any} r */
const giftKey = (r) => `${String(r?.name || '').trim()} ${String(r?.giftImageUrl || '').split('/').pop()?.split('=')[0]}`;
/** @param {any} r */
const timeOf = (r) => Number(r?.postedAtMs) || Number(r?.recordedAt) || 0;

/**
 * アーカイブから読んだ行のうち、配信中に記録したジュエルのギフトと同じものを外す。
 * id の無いまま記録したギフト(古い版)はアーカイブと id が違うので、id の重なりだけでは見分けられない。id が同じ物は先に組にする。
 * 記録の新しい方から1件ずつ、それより前に贈られた一番近い1個と組にする。どれだけ遅れていてもよい
 * (チャット欄に残っていた行は開いた時刻で記録される。静かな配信では何十分も前の行が残っている)。組は配信のギフト全部で決めるので、
 * items には1回で全部渡す(分けて渡すと、記録1件が何個も外してしまう)。
 * @param {any[]} items アーカイブから読んだ行
 * @param {any[]} rows その配信の記録済みの行
 * @returns {any[]}
 */
export function withoutRecordedJewelGifts(items, rows) {
  const savedIds = new Set(rows.map((r) => r.id));
  const itemIds = new Set(items.map((x) => x.id));
  const left = items.filter((x) => x.kind === 'yt_gift' && !savedIds.has(x.id)).sort((a, b) => timeOf(b) - timeOf(a));
  const recorded = new Set();
  const live = rows.filter((r) => r.kind === 'yt_gift' && !r.backfill && !itemIds.has(r.id)).sort((a, b) => timeOf(b) - timeOf(a));
  for (const row of live) {
    const at = left.findIndex((x) => {
      const late = timeOf(row) - timeOf(x);
      return giftKey(x) === giftKey(row) && late >= -EARLY_MS;
    });
    if (at >= 0) recorded.add(left.splice(at, 1)[0]);
  }
  return items.filter((x) => !recorded.has(x));
}

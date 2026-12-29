/**
 * 【層】L1 小さな状態(通信・DOM / storage / タイマー / Observer は持たない)
 * 【この箱に入るもの】Kick 録画で「問い合わせが多すぎる」(429)と断られたあと、フォロワー数の問い合わせを休む時刻
 * 【この箱に入らないもの】コメントの読み直しの間(kkVodCommentSeed.js の kkVodRetryGapMs)・ライブの顔の休み(kick-content-entry.js)
 * 【書けるstorageキー】なし
 *
 * Kick は同じ人の問い合わせをまとめて数える。コメントの読み足しが断られたときも、急がないフォロワー数の方を休ませて、コメントと再生を先に戻す。
 */
/** 最初の休み */
export const KK_VOD_PAUSE_MIN_MS = 30_000;
/** 続けて断られたときの休みの上限(ライブの顔の休みと同じ) */
export const KK_VOD_PAUSE_MAX_MS = 300_000;

export function createKkVodPause() {
  let until = 0;
  let lengthMs = 0;
  let limitedAt = 0;
  return {
    /** @param {number} now */
    active: (now) => now < until,
    /** 断られた。前に断られるより先に頼んだ分の返事では、休みをのばさない @param {number} askedAt @param {number} now */
    limited(askedAt, now) {
      if (limitedAt && askedAt <= limitedAt) return;
      lengthMs = lengthMs ? Math.min(KK_VOD_PAUSE_MAX_MS, lengthMs * 2) : KK_VOD_PAUSE_MIN_MS;
      limitedAt = now;
      until = now + lengthMs;
    },
    /** フォロワー数が読めた。次に断られたら最初の長さから @param {number} askedAt */
    succeeded(askedAt) {
      if (askedAt > limitedAt) lengthMs = 0;
    },
  };
}

/** このページの休み(コメントの読み足しとフォロワー数で共有) */
export const kkVodPause = createKkVodPause();

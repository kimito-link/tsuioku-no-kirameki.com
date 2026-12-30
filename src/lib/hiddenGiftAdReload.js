/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場の裏で隠れた横の欄が、公式のギフト順位と広告順位を読み直すかの判定
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 *
 * 隠れた横の欄は会場へ段の顔ぶれを渡し続けるが、順位は読み直していなかった。
 * 会場を開いた後に順位が届くと、ギフトの段は0人、広告の段は無しのままになる。
 * ギフトの記録(nls_gift_users_)は、隠れていても働く別の知らせで読み直している。
 */
import { kokenContribStorageKey } from './kokenContributionRankingApi.js';
import { nicoadContribStorageKey } from './nicoadContributionRankingApi.js';

export function createHiddenGiftAdReload() {
  let loadedFor = '';
  return {
    /** @param {readonly string[]} keys 変わった保存キー @param {string} liveId */
    note(keys, liveId) {
      if (keys.includes(kokenContribStorageKey(liveId)) || keys.includes(nicoadContribStorageKey(liveId))) loadedFor = '';
    },
    /** 今読み直すか。読むと答えたら、次に順位が変わるまで読まない。 @param {string} liveId */
    take(liveId) {
      const lid = String(liveId || '').trim().toLowerCase();
      if (!lid || lid === loadedFor) return false;
      loadedFor = lid;
      return true;
    },
  };
}

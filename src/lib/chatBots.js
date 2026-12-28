/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】配信者が置いている有名なチャット bot(自動応答)のアカウントか
 * 【この箱に入らないもの】人数の読み出し・HTML・storage。あやしい動きから bot を推し量る判断
 * 【書けるstorageキー】なし
 * 【正本宣言】bot のアカウント名の一覧はここだけに置く。
 *   名前がぴったり同じものだけを bot とする(人を bot と書かないため、似た名前や動きでは決めない)。
 */

const CHAT_BOT_NAMES = new Set([
  'streamelements', 'nightbot', 'streamlabs', 'moobot', 'fossabot', 'wizebot', 'soundalerts', 'sery_bot', 'botrix', 'kickbot',
  'ananonymousgifter', // Twitch が匿名のサブスクギフトに使う共通のアカウント
]);

/**
 * @param {unknown} person コメントの行・人のまとめ
 * @returns {boolean}
 */
export function isChatBot(person) {
  if (!person || typeof person !== 'object') return false;
  const p = /** @type {Record<string, unknown>} */ (person);
  return [p.login, p.nickname, p.name].some((v) => CHAT_BOT_NAMES.has(String(v ?? '').replace(/（\d+）\s*$/, '').trim().replace(/^@/, '').toLowerCase())); // 会場の人の名前は「名前（番号）」で届くことがある
}

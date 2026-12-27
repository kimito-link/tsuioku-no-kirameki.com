/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】マーケ分析レポートの書き出し画面で、無料の人・お試し中の人に見せる「サポーター」の案内文
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*・開けるかどうかの判定(supporterLicense.js / supporterAccess.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】書き出し画面のサポーター案内の文言はこのファイルのみ
 *
 * supporterUpsell.js — お試しの残り日数のお知らせと、お試しが終わった人への「このレポートで分かること」。
 *
 * 方針の正本は docs/policies/MONETIZATION.md。価格・お試しの日数・有料の範囲はここで変えない
 * (金額は app/supporter-pricing.js、日数は supporterLicense.js の TRIAL_MS を読むだけ)。
 *
 * ★数字を作らない: 出すのは「判定が返した残り日数」「初めてレポートができた日+TRIAL_MS」「料金表の金額」だけ。
 * ★各サービスに合わせる: ギフトの呼び方は marketingViewFor の giftWord(YouTube=スーパーチャット・メンバー 等)。
 *   ABEMA のようにギフトの章が無いサービスでは、ギフトの行を出さない。
 */

import { formatJpDate, formatPriceLabel } from '../../app/supporter-pricing.js';
import { TRIAL_MS } from './supporterLicense.js';
import { marketingViewFor } from './platform/marketingPlatformPlan.js';

/** お試しの残りがこの日数以下になったら、目立つ色で出す。 */
export const TRIAL_URGENT_DAYS = 3;

/** 無料のまま使えるもの(MONETIZATION.md §3)。案内のたびに同じ言い方で添える。 */
export const FREE_FEATURES_LINE = 'コメントの記録・振り返り・読み上げ・スマホは、これまでどおり無料です。';

export function supporterPriceLine() {
  return `${formatPriceLabel('monthly')} ／ ${formatPriceLabel('yearly')}`;
}

/**
 * 書き出しが終わった画面に出す「お試し中」「期限切れの猶予中」のお知らせ。
 * サポーター・開発用・確かめられないとき・関所が開いているときは null(何も出さない)。
 * @param {{
 *   reason?: string,
 *   trialDaysLeft?: number,
 *   firstSeenAtMs?: number | null,
 *   timeZone?: string
 * } | null | undefined} decision
 * @returns {{ tone: 'info' | 'urgent', title: string, text: string } | null}
 */
export function supporterStatusNotice(decision) {
  if (!decision || typeof decision !== 'object') return null;
  const reason = String(decision.reason || '');
  if (reason === 'trial') {
    const days = Math.max(0, Math.floor(Number(decision.trialDaysLeft) || 0));
    if (days <= 0) return null;
    const first = Number(decision.firstSeenAtMs);
    const endText = Number.isFinite(first) && first > 0
      ? `（${formatJpDate(first + TRIAL_MS, decision.timeZone || 'Asia/Tokyo')}まで）`
      : '';
    const urgent = days <= TRIAL_URGENT_DAYS;
    return {
      tone: urgent ? 'urgent' : 'info',
      title: urgent ? `お試しは あと${days}日 です` : `マーケ分析レポートは お試し中です（あと${days}日）`,
      text:
        `お試しは あと${days}日${endText}。そのあとも配信のたびにこのレポートを作るには、サポーターになってください。\n` +
        `${supporterPriceLine()}\n` +
        FREE_FEATURES_LINE,
    };
  }
  if (reason === 'grace') {
    return {
      tone: 'urgent',
      title: 'サポーターの期限が過ぎています',
      text:
        'しばらくのあいだは、このまま開けます。続けるときは、サポーターのページでお支払いの状態を確かめてください。\n' +
        FREE_FEATURES_LINE,
    };
  }
  return null;
}

/**
 * お試しが終わった人に見せる「このレポートで分かること」。そのサービスのレポートに本当にある章だけを並べる。
 * @param {string | null | undefined} platformId  'niconico' / 'youtube' / 'twitch' …。分からなければ空。
 * @returns {{ title: string, lead: string, items: string[], price: string, free: string }}
 */
export function supporterLockPitch(platformId) {
  const id = String(platformId || '').trim();
  const view = id ? marketingViewFor(id) : null;
  // ニコ生(view が null)はギフト。ABEMA はギフトの章を出さないので空。分からないサービスは「ギフト・投げ銭」。
  const giftWord = view ? (view.hideGift ? '' : String(view.giftWord || '')) : id ? 'ギフト' : 'ギフト・投げ銭';
  const items = [
    giftWord
      ? `お礼の手がかり：${giftWord}を贈ってくれた人と、初めて書いてくれた人`
      : 'お礼の手がかり：初めて書いてくれた人',
    'いつも来てくれるのに、今回は見かけなかった人（次の配信で名前を呼ぶ手がかり）',
    'また来てくれた人・よく書いてくれた人',
  ];
  if (giftWord) items.push(`${giftWord}の記録と、公式の単価で出せる推定`);
  items.push('コメントが集まった時間・最後まで見てくれたか（視聴維持率）');
  items.push('案件やスポンサーに見せられるメディアキット');
  return {
    title: 'マーケ分析レポートのお試しが終わりました',
    lead: 'この配信の記録は、このPCに残っています。サポーターになると、すぐにこの配信のレポートを作れます。',
    items,
    price: supporterPriceLine(),
    free: FREE_FEATURES_LINE,
  };
}

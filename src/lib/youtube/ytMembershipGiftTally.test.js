// @vitest-environment happy-dom
// メンバーシップギフトの件数が、読み取り → 集計(横の欄・ランキング) → 応援が届いた瞬間の「件」まで届くか
import { describe, it, expect } from 'vitest';
import { parseYtChatElement } from './ytChatParse.js';
import { aggregateYtSupportRanking } from './ytSupportRanking.js';
import { tallySupportItems } from '../platform/platformMetrics.js';
import { analyzeSupportArrivals } from '../platform/supportArrival.js';
import { ytRecordToNicoEntry } from '../../../extension-youtube/src/ytNicoShim.js';
import { buildYtGiftBags } from '../../../extension-youtube/src/ytGiftToNico.js';

/** @param {string} id @param {string} line */
function giftEl(id, line) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <yt-live-chat-sponsorships-gift-purchase-announcement-renderer id="${id}" data-author-external-channel-id="UC7777777777777777777777">
      <div id="content"><span id="author-name">@gifter</span><span id="primary-text">${line}</span></div>
    </yt-live-chat-sponsorships-gift-purchase-announcement-renderer>`;
  return wrap.firstElementChild;
}

const rows = () => [
  parseYtChatElement(giftEl('G10', '10 件の「りんくちゃんねる」のメンバーシップ ギフトを贈りました')),
  parseYtChatElement(giftEl('G1', '1 件の「りんくちゃんねる」のメンバーシップ ギフトを贈りました')),
];

describe('YouTube メンバーシップギフトの件数', () => {
  it('[10件, 1件] のギフト → 贈られたメンバーシップは 11 件(お知らせの数の 2 ではない)', () => {
    expect(tallySupportItems(rows()).membershipGiftCount).toBe(11);
    const ranking = aggregateYtSupportRanking(rows());
    expect(ranking.counts.membershipGift).toBe(11);
    expect(ranking.supporters[0]).toMatchObject({ channelId: 'UC7777777777777777777777', giftCount: 11 });
  });

  it('件数の無い以前の行は 1 件のまま', () => {
    const old = { id: 'old', kind: 'membership_gift', channelId: 'UC8888888888888888888888', name: '@old', text: 'ギフト' };
    expect(tallySupportItems([old]).membershipGiftCount).toBe(1);
    expect(aggregateYtSupportRanking([old]).counts.membershipGift).toBe(1);
  });

  it('応援が届いた瞬間の「メンバーギフト」に 10件 と出る', () => {
    const [ten] = rows();
    const entry = ytRecordToNicoEntry({ ...ten, seenAt: 1_700_000_000_000 }, 0, 'lv900000000001', String(ten?.channelId));
    expect(entry.ytGiftCount).toBe(10);
    const out = analyzeSupportArrivals({ platformId: 'youtube', comments: [entry] });
    expect(out?.rows[0]).toMatchObject({ kindLabel: 'メンバーギフト', amountText: '10件' });
    // 会場の投げ一覧も件数つき
    expect(buildYtGiftBags([entry], 'lv900000000001', { now: 1_700_000_001_000 }).subApp?.history[0].itemName).toBe('メンバーシップギフト ×10');
  });
});

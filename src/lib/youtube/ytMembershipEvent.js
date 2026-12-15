// ytMembershipEvent.js — YouTube のメンバー加入と、メンバー歴(マイルストーン)のチャットを見分ける純関数。
// @layer L0 — 純粋計算（副作用・ブラウザ API なし）
//
// どちらも同じ renderer(yt-live-chat-membership-item-renderer / liveChatMembershipItemRenderer)で届く。
//   - 加入: 上の行(#header-primary-text / headerPrimaryText)は空。歓迎の一文(「〇〇へようこそ！」「Welcome to 〇〇!」)は下の行(headerSubtext)
//   - メンバー歴: 上の行に「メンバー歴 17 か月」「Member for 17 months」、下の行は段階の名前、本人の一言は message
//   以前は renderer だけで「メンバー加入」と数えていたので、続けている人のメンバー歴まで新しい加入に入っていた。
// 書き方の出典(2026-12-15 確認): YouTube Data API の memberMilestoneChatDetails.memberMonth は「月数(切り上げ)」で年は持たない
//   (https://pub.dev/documentation/googleapis/latest/youtube_v3/LiveChatMemberMilestoneChatDetails-class.html)。
//   チャットの上の行は月だけ(「Member for 17 months」「メンバー歴 17 か月」・sifyfy/liscov の innertube の記録と試験)。
//   年が出るのはメンバーのバッジ(「メンバー（1 年 2 か月）」「Member (2 years)」)なので、念のため年も月にする。
// subEvent は Twitch の新しいサブスク/再サブと同じ名前('sub' / 'resub')にそろえる(twIrcParse.js)。

export const YT_MEMBER_JOIN_LABEL = 'メンバー加入';
export const YT_MEMBER_MILESTONE_LABEL = 'メンバー歴';

/**
 * 「メンバー歴 12 か月」「Member for 1 year 3 months」→ 月数。読めなければ 0。
 * @param {unknown} text
 * @returns {number}
 */
export function parseYtMemberMonths(text) {
  const s = String(text || '');
  if (!s) return 0;
  const y = s.match(/(\d+)\s*(?:年|years?\b)/i);
  const m = s.match(/(\d+)\s*(?:か月|ヶ月|ケ月|カ月|months?\b)/i);
  if (y || m) return (y ? Number(y[1]) * 12 : 0) + (m ? Number(m[1]) : 0);
  const any = s.match(/\d+/);
  return any ? Number(any[0]) : 0;
}

/**
 * 上の行(headerPrimaryText)の文字 → 加入か、メンバー歴(継続)か。
 * @param {unknown} headerPrimaryText
 * @returns {{ subEvent: 'sub' } | { subEvent: 'resub', subMonths?: number }}
 */
export function ytMembershipEventFromHeader(headerPrimaryText) {
  const head = String(headerPrimaryText || '').replace(/\s+/g, ' ').trim();
  if (!head) return { subEvent: 'sub' };
  const months = parseYtMemberMonths(head);
  return months > 0 ? { subEvent: 'resub', subMonths: months } : { subEvent: 'resub' };
}

/** @param {any} row */
function isOtherServiceRow(row) {
  const plat = String(row?.ytPlatform || row?.platform || '').trim().toLowerCase();
  if (plat && plat !== 'youtube') return true;
  // YouTube の人のキーは UC…。ほかのサービスは tw: kk: などの頭が付く(streamPlatform.js の personHead)
  return /^[a-z]{2}:/i.test(String(row?.channelId || '').trim());
}

/**
 * YouTube のメンバー歴(続けている人のお知らせ)の行か。subEvent の無い古い行は分からないので false(=加入のまま)。
 * @param {unknown} row
 */
export function isYtMemberMilestoneRow(row) {
  if (!row || typeof row !== 'object') return false;
  const r = /** @type {any} */ (row);
  const kind = String(r.ytKind || r.kind || '');
  return kind === 'membership' && r.subEvent === 'resub' && !isOtherServiceRow(r);
}

/**
 * YouTube のメンバーの行の呼び名(「メンバー歴 12 か月」「メンバー歴」「メンバー加入」)。
 * @param {unknown} row
 */
export function ytMembershipRowLabel(row) {
  if (!isYtMemberMilestoneRow(row)) return YT_MEMBER_JOIN_LABEL;
  const m = Math.floor(Number(/** @type {any} */ (row).subMonths) || 0);
  return m > 0 ? `${YT_MEMBER_MILESTONE_LABEL} ${m} か月` : YT_MEMBER_MILESTONE_LABEL;
}

// ギフト/広告ユーザーのクイック統計（renderGiftQuickStatsPanel の本体）の HTML を組む純関数。
//   popup-entry.js から「users → 見出し + リスト HTML」部分だけ抽出（pure refactor・挙動不変）。
//   storage read・$()mount・空状態文言・innerHTML 代入は popup に残す。依存は htmlEscape のみ＝循環なし。
import { escapeHtml } from './htmlEscape.js';
import { summarizeGiftThrowers } from './marketingSupportParticipationCounts.js';

/**
 * ギフト/広告ユーザー配列をクイック統計 HTML に整形する。
 *   capturedAt 降順で top15、欠損は (noname)。users 空なら ''。
 *   見出しの人数はマーケ・HTML レポート「アイテムを投げた人」と同じ数え方（summarizeGiftThrowers）。
 *
 * @param {Array<{ nickname?: any, userId?: any, capturedAt?: any }>} users
 * @param {{ giftEvents?: readonly { userId?: unknown }[], giftHistoryThrows?: readonly { userId?: unknown }[] }} [sources]
 * @returns {string} 見出し + `<ul>` HTML（空なら ''）
 */
export function buildGiftQuickStatsHtml(users, sources = {}) {
  const list = Array.isArray(users) ? users : [];
  if (!list.length) return '';
  const sorted = [...list].sort((a, b) => (b.capturedAt || 0) - (a.capturedAt || 0));
  const top = sorted.slice(0, 15);
  const people = summarizeGiftThrowers(list, sources?.giftEvents, sources?.giftHistoryThrows);
  const anonNote = people.anonymous > 0 ? `うち匿名 ${people.anonymous} 人・IDの無い人は名前ごとに1人／` : '';
  return (
    `<p class="nl-sub">アイテムを投げた人 ${people.total} 人を記録中（${anonNote}直近順に最大15件）</p><ul class="nl-gift-quick-list">` +
    top
      .map((u) => {
        const nick = escapeHtml(String(u.nickname || '').trim() || '(noname)');
        // ID の無い人は `__anon_<名前>` で保存している。見せる ID ではないので名前だけ出す。
        const uid = String(u.userId || '').trim();
        const idHtml = uid && !uid.startsWith('__anon_') ? ` <code class="nl-gift-uid">${escapeHtml(uid)}</code>` : '';
        return `<li><span class="nl-gift-nick">${nick}</span>${idHtml}</li>`;
      })
      .join('') +
    '</ul>'
  );
}

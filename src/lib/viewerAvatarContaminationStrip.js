// viewerAvatarContaminationStrip.js
// 他人のコメントに付いた「自分(視聴者)のサムネ」を外す。popup-entry.js から移した純関数。
//
// ★2026-12-06(りんく「自分でコメントしても会場や POP に出ない」): ニコ生のページの欄から送った自分の
//   コメントは拡張の送信記録(selfPosted / 照合済み)に無いため、userId が自分と同じだけで「混入」と
//   みなして userId を消していた。消えた行は ID の無い匿名になり、りんく段にも件数にも出なかった。
//   コメントの userId はニコ生の配信データそのもので、拡張が自分の ID を他人の行に書く経路は無い
//   (書くのは送信直後の仮の行だけで、それは自分の行)。UID の一致は本人の印として扱う。
//   配信者として自分の配信を見ているときだけ、これまでどおりの扱いを残す。
// ★#1609: 配信者の行の userId も消さない。一覧・レポート・集計は配信者を userId で外すので、消すと
//   匿名の1人として残り、描き直しのたびに出たり消えたりした(記録にも ID なしで書き戻していた)。

import { isSameAvatarUrl } from './avatarUrlCompare.js';
import { isHttpOrHttpsUrl } from './supportGrowthTileSrc.js';

/**
 * @template {{ userId?: unknown, avatarUrl?: unknown }} E
 * @param {E[]} entries
 * @param {{ viewerAvatarUrl?: unknown, viewerUserId?: unknown, broadcasterUserId?: unknown }|null|undefined} snapshot
 * @param {(entry: E) => boolean} isOwnPosted 拡張の送信記録と結びついた自分の行か
 * @returns {{ next: E[], patched: number }}
 */
export function stripViewerAvatarContamination(entries, snapshot, isOwnPosted) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { next: Array.isArray(entries) ? entries : [], patched: 0 };
  }
  const viewerAvatar = String(snapshot?.viewerAvatarUrl || '').trim();
  const viewerUid = String(snapshot?.viewerUserId || '').trim();
  const broadcasterUid = String(snapshot?.broadcasterUserId || '').trim();
  if (!isHttpOrHttpsUrl(viewerAvatar) && !viewerUid) {
    return { next: entries, patched: 0 };
  }

  const isBroadcasterViewing = Boolean(viewerUid && broadcasterUid && viewerUid === broadcasterUid);
  let patched = 0;
  const next = entries.map((e) => {
    const uid = String(e?.userId || '').trim();
    const isViewerUid = Boolean(viewerUid && uid === viewerUid);
    const isOwn = (isViewerUid && !isBroadcasterViewing) || isOwnPosted(e);
    const av = String(e?.avatarUrl || '').trim();
    const avatarAlsoMatches = isHttpOrHttpsUrl(viewerAvatar) && av && isSameAvatarUrl(av, viewerAvatar);
    const out = { ...e };
    let changed = false;
    if (isViewerUid && !isOwn && avatarAlsoMatches) {
      delete out.userId;
      changed = true;
    }
    if (avatarAlsoMatches && !isOwn) {
      delete out.avatarUrl;
      changed = true;
    }
    if (!changed) return e;
    patched += 1;
    return out;
  });
  return { next, patched };
}

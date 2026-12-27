/**
 * 「コメントした人がよくフォローしている人」を調べる同意。レポートを作り終えた画面(marketing-export.html の #mktFollowTaste)で受け取る。
 * 同意があるあいだだけ、レポートを作るときにフォロー一覧を読む(htmlReportDocument.js の fetchFollowingList)。
 */
import { KEY_COMMENTER_FOLLOWING_LIST_CACHE, KEY_COMMENTER_FOLLOWING_LIST_CONSENT } from '../lib/storageKeys.js';

/** @returns {Promise<boolean>} 読めないときは同意なしとして扱う */
export async function hasFollowTasteConsent() {
  const bag = await chrome.storage.local.get(KEY_COMMENTER_FOLLOWING_LIST_CONSENT).catch(() => ({}));
  return /** @type {Record<string, unknown>} */ (bag)[KEY_COMMENTER_FOLLOWING_LIST_CONSENT] === '1';
}

/**
 * @param {boolean} eligible ニコ生のライブで、名前を伏せないレポートか
 * @param {boolean} included 1人以上のフォロー一覧を読めて、このレポートに集計が入ったか
 * @param {() => void} rebuild レポートを作り直す
 */
export async function paintFollowTaste(eligible, included, rebuild) {
  const box = document.getElementById('mktFollowTaste');
  const ask = document.getElementById('mktFollowTasteAsk');
  const on = document.getElementById('mktFollowTasteOn');
  const inReport = document.getElementById('mktFollowTasteIn');
  const notInReport = document.getElementById('mktFollowTasteNotIn');
  const stopped = document.getElementById('mktFollowTasteStopped');
  const yes = document.getElementById('mktFollowTasteYes');
  const no = document.getElementById('mktFollowTasteNo');
  if (!box || !ask || !on || !inReport || !notInReport || !stopped || !yes || !no) return;

  const agreed = eligible && (await hasFollowTasteConsent());
  ask.hidden = agreed;
  on.hidden = !agreed;
  inReport.hidden = !included;
  notInReport.hidden = included;
  stopped.hidden = true;
  box.hidden = !eligible;

  yes.onclick = async () => {
    await chrome.storage.local.set({ [KEY_COMMENTER_FOLLOWING_LIST_CONSENT]: '1' });
    box.hidden = true;
    rebuild();
  };
  no.onclick = async () => {
    await chrome.storage.local.remove([KEY_COMMENTER_FOLLOWING_LIST_CONSENT, KEY_COMMENTER_FOLLOWING_LIST_CACHE]);
    ask.hidden = false;
    on.hidden = true;
    stopped.hidden = false;
  };
}

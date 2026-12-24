/**
 * 視聴ページ文言から「番組終了状態」を推定する。
 * @param {unknown} text
 * @returns {boolean}
 */
export function isWatchProgramEndedText(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  // 「タイムシフト」単語だけだと、タイムシフト視聴ページ自体のUI文言(プレイヤー機能名等)に
  //   常時マッチしてしまい「配信終了」を誤検知し続ける(視聴中ずっとendedDetected=trueになる)。
  //   配信終了→タイムシフト案内への切り替わりを示す文言に絞る。
  return /(公開終了|放送は終了|番組は終了|次回の放送をお楽しみ|タイムシフトで(ご覧|見))/.test(s);
}

/**
 * 配信終了後の一括 deep harvest を実行すべきか判定する純関数。
 * @param {{
 *   recording: boolean,
 *   liveId: string|null|undefined,
 *   locationAllows: boolean,
 *   endedDetected: boolean,
 *   lastTriggeredLiveId: string|null|undefined
 * }} p
 * @returns {boolean}
 */
export function shouldRunEndedBulkHarvest(p) {
  if (!p?.recording) return false;
  if (!p?.locationAllows) return false;
  if (!p?.endedDetected) return false;
  const liveId = String(p?.liveId || '').trim();
  if (!liveId) return false;
  const last = String(p?.lastTriggeredLiveId || '').trim();
  return liveId !== last;
}

/**
 * 視聴ページで「番組が終わった」と書かれる場所。
 * 2026-12-24 に本物のページで見た終了の案内は class に program-end-guide を含む要素で、main 要素は無かった。
 */
const PROGRAM_END_SELECTORS = [
  '[class*="program-end-guide" i]',
  '[class*="program" i] [class*="status" i]',
  '[class*="timeshift" i]',
  'main'
];

/**
 * 視聴ページに番組の終了が書かれているか。
 * @param {ParentNode} root
 * @returns {boolean}
 */
export function isWatchProgramEndedInPage(root) {
  return PROGRAM_END_SELECTORS.some((sel) =>
    isWatchProgramEndedText(String(root.querySelector(sel)?.textContent || '').trim().slice(0, 600))
  );
}

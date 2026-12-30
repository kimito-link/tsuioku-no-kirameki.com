/**
 * 応援タイムラインの開閉を、保存してあるとおりに戻し、人が変えたときだけ保存する。
 * toggle は open を変えた後に遅れて届くので、自動で開いた分は「届いたときの開閉」で見分ける。
 * @param {HTMLDetailsElement} details
 * @param {{ saved: unknown, defaultOpen: boolean, save: (open: boolean) => void, onToggle: (open: boolean) => void }} options
 */
export function wireSupportTimelineOpen(details, { saved, defaultOpen, save, onToggle }) {
  const want = typeof saved === 'boolean' ? saved : defaultOpen;
  let awaitingAuto = details.open !== want;
  details.addEventListener('toggle', () => {
    const { open } = details;
    const auto = awaitingAuto && open === want;
    awaitingAuto = false;
    onToggle(open);
    if (!auto) save(open);
  });
  details.open = want;
}

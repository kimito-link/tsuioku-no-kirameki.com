/**
 * 画面の崩れを窓の大きさごとに見つける計器(2026-12-20 りんく「どのウィンドウサイズでみてもレスポンシブで綺麗に見えるか」
 * 「テキストの位置もふくめて たとえばこれも中央がみやすいとか 文字サイズとか」)。
 * page.evaluate に渡してページの中で動かす。見つけた崩れを種類ごとに返す:
 *   - pageScrollX: ページ全体が横にスクロールする(窓より広い)
 *   - scrollCulprits: pageScrollX のとき、窓の右を越えている部品(隠れている・透明なものも含む)と、部品の箱から窓の外へ出た文字。
 *     offscreen に出ない原因を名指しする
 *   - offscreen: 見えている部品が窓の右/左にはみ出して切れる(横スクロールの枠の中は除く)
 *   - tinyText: 10px 未満の文字
 *   - inputOffCenter: 1行の入力欄で文字が縦の中央にない(上下の余白の差が 4px 超)
 * 名前は「タグ#id.class」で返すので、赤のとき直す場所が分かる。
 */
export function auditLayout() {
  const vw = document.documentElement.clientWidth;
  /** @param {Element} el */
  const name = (el) => {
    const id = el.id ? `#${el.id}` : '';
    const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
    return `${el.tagName.toLowerCase()}${id}${cls}`;
  };
  /** @param {Element} el */
  const shown = (el) => {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  /** 横に切る・横にスクロールする親があるか(その中のはみ出しは作りの内) @param {Element} el */
  const clippedX = (el) => {
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX !== 'visible') return true;
      if (cs.position === 'fixed') return false;
    }
    return false;
  };
  /** 祖先が隠れていないか(dialog・details の閉じた中身など) @param {Element} el */
  const reallyShown = (el) => {
    if (el.closest('details:not([open]) > :not(summary)')) return false;
    if (el.closest('dialog:not([open])')) return false;
    if (el.closest('[hidden]')) return false;
    return shown(el);
  };

  const offscreen = [];
  const tinyText = [];
  const inputOffCenter = [];
  for (const el of document.body ? document.body.querySelectorAll('*') : []) {
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
    if (!reallyShown(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !clippedX(el)) {
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' || r.left < vw) offscreen.push({ el: name(el), left: Math.round(r.left), right: Math.round(r.right), vw });
    }
    const hasOwnText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && String(n.textContent).trim());
    if (hasOwnText) {
      const fs = parseFloat(getComputedStyle(el).fontSize);
      // font-size:0 は文字を隠す作り(読み上げ用の名前など)
      if (fs > 0 && fs < 10) tinyText.push({ el: name(el), fontSize: fs, text: String(el.textContent).trim().slice(0, 20) });
    }
    if (el instanceof HTMLInputElement && /^(text|search|url|email|number|)$/.test(el.type)) {
      const cs = getComputedStyle(el);
      const top = parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth);
      const bottom = parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth);
      if (Math.abs(top - bottom) > 4) inputOffCenter.push({ el: name(el), paddingTop: top, paddingBottom: bottom });
    }
  }
  // 子のはみ出しが親と同じなら親だけ残す(同じ崩れを何十行も並べない)
  const seen = new Set();
  const dedupOff = offscreen.filter((o) => {
    const k = `${o.left}:${o.right}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const pageScrollX = document.documentElement.scrollWidth > vw + 1 ? document.documentElement.scrollWidth - vw : 0;
  // はみ出したときは、見え方を問わず窓の右を越えている部品を並べる。
  // 切れ目の無い長い語は部品の箱に収まらず文字だけが外へ出るので、文字の幅も測る(2026-12-22 status.html の .hc-val。箱だけ見て「見つからず」になっていた)
  /** 部品が直に持つ文字の右端 @param {Element} el */
  const textRight = (el) => Math.max(-Infinity, ...Array.from(el.childNodes)
    .filter((n) => n.nodeType === 3 && String(n.textContent).trim())
    .map((n) => {
      const range = document.createRange();
      range.selectNodeContents(n);
      return range.getBoundingClientRect().right;
    }));
  const scrollCulprits = pageScrollX
    ? Array.from(document.body ? document.body.querySelectorAll('*') : [])
        .filter((el) => !clippedX(el))
        .map((el) => ({ el, box: el.getBoundingClientRect().right, text: textRight(el) }))
        .filter(({ box, text }) => Math.max(box, text) > vw + 1)
        .map(({ el, box, text }) => {
          const cs = getComputedStyle(el);
          const what = box > vw + 1 ? `right=${Math.round(box)}` : `文字だけ right=${Math.round(text)}「${String(el.textContent).trim().slice(0, 40)}」`;
          return `${name(el)} ${what} ${cs.position} ${cs.display} op=${cs.opacity} vis=${cs.visibility}`;
        })
        .slice(0, 6)
    : [];
  return {
    vw,
    pageScrollX,
    scrollCulprits,
    offscreen: dedupOff.slice(0, 12),
    tinyText: tinyText.slice(0, 12),
    inputOffCenter
  };
}

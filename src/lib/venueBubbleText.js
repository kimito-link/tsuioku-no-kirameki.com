/**
 * 会場の吹き出しの本文を描く(ライブの吹き出しと、録画の席の吹き出しで共通)。
 * 絵文字の部品は画像、それ以外は文字。部品が無ければ文字だけ。
 * @param {HTMLElement} el
 * @param {string} text
 * @param {unknown} segments streamEmotes.js の部品([{ t: 'text', v } | { t: 'emote', name, url }])
 */
export function paintVenueBubbleText(el, text, segments) {
  const parts = /** @type {{ t?: string, v?: string, url?: string }[]} */ (Array.isArray(segments) ? segments : []);
  if (!parts.some((p) => p?.t === 'emote' && p.url)) {
    el.textContent = text;
    return;
  }
  el.replaceChildren();
  for (const part of parts) {
    if (!part || part.t === 'text') {
      if (part?.v) el.append(el.ownerDocument.createTextNode(String(part.v)));
      continue;
    }
    const em = el.ownerDocument.createElement('span');
    em.className = 'nl-emote is-ready';
    em.title = '';
    em.setAttribute('role', 'img');
    em.style.cssText = 'display:inline-block;width:1.6em;height:1.6em;vertical-align:middle;overflow:hidden;color:transparent;background:center/contain no-repeat;';
    em.style.backgroundImage = `url("${String(part.url)}")`;
    el.append(em);
  }
}

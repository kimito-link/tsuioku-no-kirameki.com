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

/**
 * 吹き出し本文の見せ方。ライブ・動画・録画と返信の全部がここだけを使う(切り方を各画面に書かない)。
 * - ライブの吹き出しは流れるので、画面を覆わないよう6行まで
 * - 動画・録画の席は切らない。長い文は高さを抑えて吹き出しの中を送る(顔が画面の外へ出ないように)
 */
export const VENUE_BUBBLE_TEXT_CSS = `
  .nlsb-bubble-text {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 6;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .nlsb-vgrid .nlsb-vgrid-text {
    max-height: 9em;
    overflow-y: auto;
    overflow-wrap: anywhere;
    scrollbar-width: thin;
  }
  .nlsb-vgrid .nlsb-vgrid-reply-text { display: block; overflow-wrap: anywhere; }
`;

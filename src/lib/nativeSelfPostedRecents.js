import { KEY_SELF_POSTED_RECENTS } from './storageKeys.js';
import { SELF_POST_RECENT_TTL_MS } from './selfPostedMatcher.js';

/** 自分の投稿の控え(nls_self_posted_recents)に残す最大件数。 */
export const MAX_SELF_POSTED_ITEMS = 48;
/** ページの入力欄からの同じ文の二重送信とみなす間隔(ms)。 */
export const SELF_POST_NATIVE_DEDUPE_MS = 5000;

/**
 * ページの入力欄から送ったコメントを、読み直した最新の控えへ1件足す(content-entry から移設)。
 *
 * 真因: content の rememberNativeSelfPostedComment は記録チェーンの外で get→(待ち)→set していた。
 *   一方、コメント記録(persistCommentRowsImpl・記録チェーン)は最初に控えを読み、届いた自分のコメントと
 *   突き合わせて使った分を消した「残り」を最後に書く。その間に入力欄からの送信が控えを足すと、
 *   記録が古い残りで上書きして消し、そのコメントが届いても自分の投稿だと分からなかった
 *   (応援席の自分のタイルや「自分のコメント」の印が付かない)。
 *   逆に、こちらの get→set の間に記録が控えを使うと、使い終わった控えを書き戻して生き返らせていた。
 * 直し方: profileCacheChainWriter の rmw で記録チェーンに並べ、チェーンの中で読み直して足す。
 *
 * @param {Record<string, unknown>} bag KEY_SELF_POSTED_RECENTS を読んだもの
 * @param {{ liveId: string, textNorm: string, rawText?: string, now: number }} input
 *   liveId は小文字・前後空白なし、textNorm は normalizeCommentText 済み
 * @returns {Record<string, unknown>|null} 書く中身(足さないときは null)
 */
export function appendNativeSelfPostedToBag(bag, input) {
  const lid = String(input?.liveId || '').trim().toLowerCase();
  const textNorm = String(input?.textNorm || '');
  const now = Number(input?.now) || 0;
  if (!lid || !textNorm || !now) return null;
  const raw = /** @type {{ items?: unknown }|undefined} */ (bag?.[KEY_SELF_POSTED_RECENTS]);
  const items = raw && typeof raw === 'object' && Array.isArray(raw.items) ? raw.items : [];
  /** @type {{ liveId: string, at: number, textNorm: string, textRaw?: string }[]} */
  const next = items.filter(
    (x) =>
      x &&
      typeof x.liveId === 'string' &&
      typeof x.textNorm === 'string' &&
      typeof x.at === 'number' &&
      now - x.at < SELF_POST_RECENT_TTL_MS
  );
  const duplicated = next.some(
    (it) =>
      String(it.liveId || '').trim().toLowerCase() === lid &&
      String(it.textNorm || '') === textNorm &&
      Math.abs(now - (Number(it.at) || 0)) < SELF_POST_NATIVE_DEDUPE_MS
  );
  if (duplicated) return null;
  /** @type {{ liveId: string, at: number, textNorm: string, textRaw?: string }} */
  const item = { liveId: lid, at: now, textNorm };
  // popup 側の appendSelfPostedComment と同じく、pending 表示の改行・空白保持の
  // ため生本文を optional で保持する（filterValidSelfPostedRecents が pass-through）。
  if (typeof input.rawText === 'string' && input.rawText) item.textRaw = input.rawText;
  next.push(item);
  while (next.length > MAX_SELF_POSTED_ITEMS) next.shift();
  return { [KEY_SELF_POSTED_RECENTS]: { items: next } };
}

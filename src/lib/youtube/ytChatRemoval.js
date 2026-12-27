/**
 * 【この箱の仕事】YouTube のチャット欄で、モデレーターが消したコメントと、非表示・タイムアウト・ブロックされた人のコメントを、
 *   ページの世界で見つけて、隔離された世界の記録係(content-chat-entry.js)へ id で知らせる。
 * 【理由】チャット欄は、消されたコメントに is-deleted を付けて残すことも(markChatItemAsDeletedAction・
 *   markChatItemsByAuthorAsDeletedAction)、行ごと取り除くこともある(removeChatItemAction・removeChatItemByAuthorAction)。
 *   取り除かれた行は、古い行の間引き(画面の行数の上限)と見分けが付かないので、記録係の is-deleted の見張り(ytChatDeleted.js)
 *   では分からず、記録に残って数・ランキング・💾 HTML・マーケに数えられ続けていた。
 *   また、もう画面から間引かれた古い行には is-deleted も付かない(人ごとの削除で、前のコメントが数えられ続けていた)。
 *   根拠: チャット欄が受け取る操作の名前と形は、xenova/chat-downloader(sites/youtube.py の _KNOWN_REMOVE_ACTION_TYPES)と
 *   LiveTL/HyperChat(src/ts/typings/ytc.d.ts)。ページの中の知らせ yt-action(actionName 'yt-live-chat-actions')から読むのは
 *   steveseguin/social_stream(sources/youtube.js)と同じやり方。間引きで行が外れただけでは消したことにしない(操作の知らせだけを見る)。
 * 【動くとき】チャット欄(/live_chat・/live_chat_replay)のページの世界で、YouTube 自身の知らせを読むだけ。
 *   通信・タイマー・画面の書き換えはしない。知らせは文字(JSON)だけの DOM イベントで渡す(世界をまたいでも中身が消えない)。
 */

/** 隔離された世界へ渡す DOM イベントの名前(detail は JSON の文字) */
export const YT_CHAT_REMOVED_EVENT = 'nl-yt-chat-removed';
/** 1回の知らせで渡す id の数の上限(裏方も同じ数で切る) */
export const YT_CHAT_REMOVED_MAX_IDS = 500;
/** 人ごとの削除のために、見たコメントの id → 投稿者の UC… を覚えておく数 */
export const YT_CHAT_AUTHOR_INDEX_MAX = 20000;

const CHANNEL_RE = /^UC[A-Za-z0-9_-]{22}$/;

/** @param {any} v @returns {string} */
function itemIdOf(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && s.length <= 200 && !/\s/.test(s) ? s : '';
}

/** @param {any} v @returns {string} */
function channelIdOf(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  return CHANNEL_RE.test(s) ? s : '';
}

/**
 * アーカイブのチャット(replayChatItemAction)は中に本物の操作を包んでいるので、ほどいて並べる。
 * @param {any} actions
 * @returns {any[]}
 */
export function flatYtChatActions(actions) {
  if (!Array.isArray(actions)) return [];
  /** @type {any[]} */
  const out = [];
  for (const a of actions) {
    if (!a || typeof a !== 'object') continue;
    const inner = a.replayChatItemAction?.actions;
    if (Array.isArray(inner)) {
      for (const b of inner) if (b && typeof b === 'object') out.push(b);
    } else {
      out.push(a);
    }
  }
  return out;
}

/**
 * チャット欄の操作の並びから、消されたコメントの id と、コメントをまとめて消された人の UC… を取り出す。
 *   - removeChatItemAction / markChatItemAsDeletedAction → targetItemId(1件)
 *   - removeChatItemByAuthorAction / markChatItemsByAuthorAsDeletedAction → externalChannelId(その人のコメント全部)
 *   - replaceChatItemAction は消したことにしない(自分の送ったコメントの仮の行→本物の行の差し替えに使われる)
 * @param {any} actions
 * @returns {{ ids: string[], channelIds: string[] }}
 */
export function ytChatRemovalsFromActions(actions) {
  /** @type {Set<string>} */
  const ids = new Set();
  /** @type {Set<string>} */
  const channelIds = new Set();
  for (const a of flatYtChatActions(actions)) {
    const one = a.removeChatItemAction || a.markChatItemAsDeletedAction;
    const id = itemIdOf(one?.targetItemId);
    if (id) ids.add(id);
    const byAuthor = a.removeChatItemByAuthorAction || a.markChatItemsByAuthorAsDeletedAction;
    const ch = channelIdOf(byAuthor?.externalChannelId);
    if (ch) channelIds.add(ch);
  }
  return { ids: [...ids], channelIds: [...channelIds] };
}

/**
 * 操作の並びのうち、新しく出たコメント(addChatItemAction)の id と投稿者の UC… の組を返す。
 * @param {any} actions
 * @returns {Array<[string, string]>}
 */
export function ytChatAddedAuthors(actions) {
  /** @type {Array<[string, string]>} */
  const out = [];
  for (const a of flatYtChatActions(actions)) {
    const item = a.addChatItemAction?.item;
    if (!item || typeof item !== 'object') continue;
    for (const k of Object.keys(item)) {
      const r = item[k];
      const id = itemIdOf(r?.id);
      const ch = channelIdOf(r?.authorExternalChannelId);
      if (id && ch) out.push([id, ch]);
    }
  }
  return out;
}

/**
 * 見たコメントの id → 投稿者の UC… を覚える(古い方から忘れる)。
 * @param {number} [max]
 */
export function createYtChatAuthorIndex(max = YT_CHAT_AUTHOR_INDEX_MAX) {
  /** @type {Map<string, string>} */
  const byId = new Map();
  const cap = Number(max) > 0 ? Math.floor(Number(max)) : YT_CHAT_AUTHOR_INDEX_MAX;
  return {
    /** @param {string} id @param {string} channelId */
    note(id, channelId) {
      const i = itemIdOf(id);
      const c = channelIdOf(channelId);
      if (!i || !c) return;
      byId.delete(i);
      byId.set(i, c);
      if (byId.size > cap) {
        const first = byId.keys().next().value;
        if (first !== undefined) byId.delete(first);
      }
    },
    /** @param {string[]} channelIds @returns {string[]} */
    idsOf(channelIds) {
      const want = new Set(Array.isArray(channelIds) ? channelIds : []);
      if (!want.size) return [];
      /** @type {string[]} */
      const out = [];
      for (const [id, c] of byId) if (want.has(c)) out.push(id);
      return out;
    },
    get size() {
      return byId.size;
    },
  };
}

const ITEM_SEL =
  'yt-live-chat-text-message-renderer, yt-live-chat-paid-message-renderer, yt-live-chat-paid-sticker-renderer, ' +
  'yt-live-chat-membership-item-renderer, ytd-sponsorships-live-chat-gift-purchase-announcement-renderer, ' +
  'ytd-sponsorships-live-chat-gift-redemption-announcement-renderer';

/** @param {any} el @returns {any} */
function elementData(el) {
  try {
    return typeof el?.rawProps?.data === 'function' ? el.rawProps.data() : el?.data || el?.__data?.data || null;
  } catch {
    return null;
  }
}

/**
 * いま画面にあるコメントの行から、指定の人の行の id を集める(覚えの外の行の分)。
 * @param {Document} doc
 * @param {string[]} channelIds
 * @returns {string[]}
 */
function domIdsOfAuthors(doc, channelIds) {
  const want = new Set(channelIds);
  /** @type {string[]} */
  const out = [];
  try {
    const list = doc.querySelectorAll(ITEM_SEL);
    for (let i = 0; i < list.length; i += 1) {
      const el = list[i];
      const d = elementData(el);
      const ch = channelIdOf(d?.authorExternalChannelId);
      if (!ch || !want.has(ch)) continue;
      const id = itemIdOf(el.getAttribute?.('id')) || itemIdOf(d?.id);
      if (id) out.push(id);
    }
  } catch {
    /* 読めない行は飛ばす */
  }
  return out;
}

/**
 * チャット欄のページの世界で、YouTube 自身の知らせ(yt-action)から消されたコメントを読み、隔離された世界へ渡す。
 * @param {any} win
 * @returns {boolean} 見張りを付けたか
 */
export function installYtChatRemovalRelay(win) {
  const doc = win?.document;
  if (!doc || typeof doc.addEventListener !== 'function') return false;
  if (!/\/live_chat(_replay)?/.test(String(win.location?.pathname || ''))) return false;
  if (win.__nlYtChatRemovalRelay) return false;
  win.__nlYtChatRemovalRelay = true;
  const index = createYtChatAuthorIndex();
  doc.addEventListener(
    'yt-action',
    (/** @type {any} */ ev) => {
      try {
        const d = ev?.detail;
        if (!d || d.actionName !== 'yt-live-chat-actions' || !Array.isArray(d.args)) return;
        const actions = d.args[0];
        for (const [id, ch] of ytChatAddedAuthors(actions)) index.note(id, ch);
        const { ids, channelIds } = ytChatRemovalsFromActions(actions);
        if (!ids.length && !channelIds.length) return;
        // 人ごとの削除: 覚えている行と、いま画面にある行(覚える前からあった行)の id も添える
        const all = new Set(ids);
        if (channelIds.length) {
          for (const id of index.idsOf(channelIds)) all.add(id);
          for (const id of domIdsOfAuthors(doc, channelIds)) all.add(id);
        }
        const list = [...all].slice(0, YT_CHAT_REMOVED_MAX_IDS);
        const Ctor = win.CustomEvent || globalThis.CustomEvent;
        doc.dispatchEvent(new Ctor(YT_CHAT_REMOVED_EVENT, { detail: JSON.stringify({ ids: list, channelIds }) }));
      } catch {
        /* 読めない知らせは飛ばす(チャット欄は止めない) */
      }
    },
    true
  );
  return true;
}

/**
 * 隔離された世界で、知らせ(JSON の文字)を読む。形が違えば空。
 * @param {any} detail
 * @returns {{ ids: string[], channelIds: string[] }}
 */
export function parseYtChatRemovedDetail(detail) {
  try {
    const v = typeof detail === 'string' ? JSON.parse(detail) : null;
    const ids = (Array.isArray(v?.ids) ? v.ids : []).map(itemIdOf).filter(Boolean).slice(0, YT_CHAT_REMOVED_MAX_IDS);
    const channelIds = (Array.isArray(v?.channelIds) ? v.channelIds : []).map(channelIdOf).filter(Boolean).slice(0, 50);
    return { ids, channelIds };
  } catch {
    return { ids: [], channelIds: [] };
  }
}

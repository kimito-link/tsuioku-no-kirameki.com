// kickChatParse.js — Kick のチャット(ページ自身が使う Pusher)の1件を、YouTube 版の記録と同じ形にする(純関数)
// @layer L0 — 純粋計算
//
// ★council/kick-support-PLAN.md。Kick の Pusher の形は公式文書が無い(非公式の実装と PC 実測で確かめる)。
//   形が違う・欠けている1件は null を返して捨てる(AGENTS.md §3.6)。
//   出す形は twIrcParse.js と同じ: { id, channelId:'kk:<user id>', name, login(slug), iconUrl:'', text, kind, amount, currency,
//   badges, ts:'', postedAtMs, channel(chatroom id), color, subMonths?, subEvent?, giftCount?, subTier? }
import { kickEmotesFromNodes } from '../platform/streamEmotes.js';

/** チャンネル名(URL の slug)として正しいか @param {unknown} s */
export function isKickSlug(s) {
  return /^[a-z0-9][a-z0-9_-]{1,24}$/.test(String(s || ''));
}

/** 顔の URL として使ってよいか(Kick の画像置き場の https だけ) @param {unknown} url */
export function safeKickImageUrl(url) {
  const u = String(url || '').trim();
  if (!/^https:\/\/[a-z0-9.-]*(?:kick\.com|files\.kick\.com|kick-files-prod\.s3[a-z0-9.-]*\.amazonaws\.com|kickcdn\.com)\//i.test(u)) return '';
  if (/default-profile|\/default\//i.test(u)) return '';
  return u;
}

/**
 * 名前 → slug の推測(Kick は小文字・_ は - にすることが多い)。
 *   ★実測で `_` のままの人もいた(kanata_2525)ので、チャットで見た本物の slug があればそちらを使う(ctx.who)。
 * @param {unknown} name
 */
export function kickSlugOfName(name) {
  const s = String(name || '').trim().toLowerCase().replace(/_/g, '-');
  return isKickSlug(s) ? s : '';
}

const RESERVED = new Set([
  'categories', 'category', 'browse', 'following', 'search', 'video', 'videos', 'clips', 'clip', 'dashboard', 'settings',
  'terms-of-service', 'privacy-policy', 'community-guidelines', 'dmca-policy', 'about', 'careers', 'contact', 'faq',
  'login', 'signup', 'subscriptions', 'wallet', 'messages', 'notifications', 'creator-dashboard', 'popout', 'embed',
  'kick-gaming', 'apps', 'help', 'brand', 'kicks', 'stream-key', 'oauth', 'api', 'auth', 'leaderboards', 'gift',
]);

/**
 * Kick のチャンネルページの URL → slug。チャンネルのページでなければ ''。
 *   kick.com/<slug> と、チャットだけの kick.com/popout/<slug>/chat を受ける。
 * @param {unknown} url
 */
export function parseKickChannelFromUrl(url) {
  let u;
  try {
    u = new URL(String(url || ''));
  } catch {
    return '';
  }
  if (!/^(?:www\.)?kick\.com$/i.test(u.hostname)) return '';
  const seg = u.pathname.split('/').filter(Boolean).map((x) => x.toLowerCase());
  if (!seg.length) return '';
  if (seg[0] === 'popout') return isKickSlug(seg[1]) && seg[2] === 'chat' ? seg[1] : '';
  if (RESERVED.has(seg[0])) return '';
  if (seg.length > 1) return ''; // /foo/videos 等はチャンネルの別ページ
  return isKickSlug(seg[0]) ? seg[0] : '';
}

/** 本文タグと、メッセージ横の emotes 配列から画像の対応を取る @param {unknown} content @param {unknown} data */
export function kickEmotesOfMessage(content, data) {
  const d = obj(data);
  /** @type {unknown[]} */
  const nodes = [];
  if (d && Array.isArray(d.emotes)) nodes.push(...d.emotes);
  const meta = obj(d?.metadata);
  if (meta && Array.isArray(meta.emotes)) nodes.push(...meta.emotes);
  const emotes = kickEmotesFromNodes(content, nodes);
  return emotes.length ? { emotes } : {};
}

/**
 * 本文の絵文字。画像にできる [emote:id:name] は名前だけ残す（画面が画像にする）。
 * id が無い [emoji:name] や、名前にできない印は文字に残さない。
 * @param {unknown} text
 */
export function stripKickEmotes(text) {
  return String(text ?? '')
    .replace(/\[emote:\d+:([A-Za-z0-9_-]{2,64})(?::[^\]]{0,40})?\]/g, ' $1 ')
    .replace(/\[emote:[^\]]{0,80}\]/g, ' ')
    .replace(/\[emoji:[^\]]{0,80}\]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** Kick の時刻(ISO・または "2025-01-01 12:00:00" の UTC)→ ms。読めなければ 0 @param {unknown} s */
export function parseKickTime(s) {
  const v = String(s || '').trim();
  if (!v) return 0;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v) ? `${v.replace(' ', 'T')}Z` : v;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Kick のサブスクが新しいか継続か。言葉は Twitch(twIrcParse.js の subEvent)と同じ 'sub' / 'resub'。
 *   Kick の通知には区別が無いので、何か月目か(months / total_months)が 2 以上なら継続にする。
 * @param {unknown} months
 * @returns {'sub' | 'resub'}
 */
export function kickSubEventOfMonths(months) {
  return Math.floor(Number(months) || 0) >= 2 ? 'resub' : 'sub';
}

/**
 * Kick のサブスクの行の subEvent。subEvent の無い以前の行は、読むときに同じ決まりで分ける(保存した記録は書き換えない)。
 * @param {{ subEvent?: unknown, subMonths?: unknown } | null | undefined} row
 * @returns {'sub' | 'resub'}
 */
export function kickRowSubEvent(row) {
  const ev = row?.subEvent;
  return ev === 'sub' || ev === 'resub' ? ev : kickSubEventOfMonths(row?.subMonths);
}

/** @param {unknown} v */
function obj(v) {
  return v && typeof v === 'object' ? /** @type {Record<string, any>} */ (v) : null;
}

/**
 * Pusher の1通(文字列)→ { event, channel, data(オブジェクト) }。Pusher の data は JSON 文字列のことが多い。
 * @param {unknown} raw
 * @returns {null | { event: string, channel: string, data: Record<string, any> | null }}
 */
export function parsePusherFrame(raw) {
  let m;
  try {
    m = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
  const o = obj(m);
  if (!o || typeof o.event !== 'string') return null;
  let data = o.data;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      data = null;
    }
  }
  return { event: o.event, channel: String(o.channel || ''), data: obj(data) };
}

/** 固有の番号が無い通知の控え(もと → 付けた id と時刻) @type {Map<string, { id: string, at: number }>} */
const timedIds = new Map();

/**
 * 固有の番号が無い通知の id。同じ通知が別の通路からもう一度届いても、時刻の区切りをまたいだだけで別の行にしない。
 * @param {string} base 時刻以外の中身 @param {number} now @param {number} spanMs この間に届いた同じ中身は同じ通知
 */
function timedId(base, now, spanMs) {
  const last = timedIds.get(base);
  if (last && Math.abs(now - last.at) < spanMs) return last.id;
  const id = `${base}-${Math.floor(now / spanMs)}`;
  timedIds.delete(base);
  timedIds.set(base, { id, at: now });
  if (timedIds.size > 200) timedIds.delete(/** @type {string} */ (timedIds.keys().next().value));
  return id;
}

/** 同じ人の同じ月のサブスクは1回だけ=時刻を混ぜずに決まる @param {string} who slug か名前 @param {number} months */
const kickSubKey = (who, months) => `kk-sub-${who}-${months}`;

/**
 * 1回のサブスクは「お祝い」(チャットの形)と SubscriptionEvent の2通りで届く。先に来た方だけをサブスクとして数え、
 * あとから来たお祝いは、本人のひと言があればふつうのコメントとして残す。
 * @param {KickItem} r @param {Set<string>} seen もう記録した id(見た印をここへ足す)
 * @returns {KickItem | null} 記録する行(もう記録したサブスクなら null)
 */
export function kickSubOnce(r, seen) {
  if (r.kind !== 'membership' || !r.subMonths) return r;
  const key = kickSubKey(r.login || r.name, r.subMonths);
  if (!seen.has(key)) {
    if (r.id !== key) seen.add(key);
    return r;
  }
  if (!r.said) return null;
  /** @type {KickItem} */
  const row = { ...r, text: r.said, kind: 'text' };
  delete row.said;
  delete row.subMonths;
  delete row.subEvent;
  return row;
}

/** バッジ → ['subscriber', 'moderator', ...] @param {unknown} badges */
function badgeTypes(badges) {
  return Array.isArray(badges) ? badges.map((b) => String(obj(b)?.type || '')).filter(Boolean).slice(0, 8) : [];
}

/**
 * @typedef {{
 *   id: string, channelId: string, name: string, login: string, iconUrl: string, text: string, kind: string,
 *   amount: number, currency: string, badges: string[], ts: string, postedAtMs: number, channel: string, color: string,
 *   subMonths?: number, subEvent?: 'sub' | 'resub', giftCount?: number, subTier?: string, said?: string, emotes?: { name: string, url: string }[]
 * }} KickItem
 */

/**
 * Pusher のイベント1件 → 記録の1件。記録しないイベント・形が違うものは null。
 * @param {{ event: string, channel?: string, data: Record<string, any> | null }} frame
 * @param {{ chatroomId?: string | number, idOfSlug?: (slug: string) => string, who?: (name: string) => ({ id: string, slug: string } | null), nowMs?: number }} [ctx]
 *   idOfSlug: チャットで見た人の slug → user id(サブスク等の通知には id が無いので、同じ人にそろえる)
 *   who: チャットで見た人の名前(大小文字は問わない)→ 本物の user id と slug
 * @returns {KickItem | null}
 */
export function parseKickEvent(frame, ctx = {}) {
  const d = frame?.data;
  if (!d) return null;
  const ev = String(frame.event || '').replace(/^App\\Events\\/, '');
  const room = String(ctx.chatroomId ?? '');
  const now = Number(ctx.nowMs) || Date.now();
  // 別のチャットルームの行は捨てる(chatroom_id がある行だけ確かめる)
  if (room && d.chatroom_id != null && String(d.chatroom_id) !== room) return null;
  /** 名前だけの通知(サブスク・ギフトサブ・ホスト)→ チャットで見た本物の id・slug(無ければ推測) @param {string} name */
  const whoOf = (name) => {
    const w = name && ctx.who ? ctx.who(name) : null;
    const slug = w && isKickSlug(w.slug) ? w.slug : kickSlugOfName(name);
    const id = w && /^\d{1,20}$/.test(String(w.id || '')) ? String(w.id) : '';
    return { slug, id };
  };
  const personKey = (/** @type {unknown} */ id, /** @type {string} */ slug) => {
    const s = String(id ?? '').trim();
    if (/^\d{1,20}$/.test(s)) return `kk:${s}`;
    const viaChat = slug && ctx.idOfSlug ? String(ctx.idOfSlug(slug) || '') : '';
    if (/^\d{1,20}$/.test(viaChat)) return `kk:${viaChat}`;
    return slug ? `kk:@${slug}` : '';
  };
  const base = { iconUrl: '', badges: /** @type {string[]} */ ([]), ts: '', channel: room, color: '', amount: 0, currency: '' };

  if (ev === 'ChatMessageEvent') {
    const s = obj(d.sender);
    const id = String(d.id || '').trim();
    if (!s || !id) return null;
    const name = String(s.username || '').trim();
    const slug = String(s.slug || '').trim().toLowerCase() || kickSlugOfName(name);
    const text = stripKickEmotes(d.content).trim();
    const channelId = personKey(s.id, slug);
    if (!name || !channelId || (!text && d.type !== 'celebration')) return null;
    const identity = obj(s.identity);
    // 再サブスクの「お祝い」(type:'celebration')はチャットの形で来る。サブスクとして数える(実測 2026-11-08)
    const celeb = d.type === 'celebration' ? obj(obj(d.metadata)?.celebration) : null;
    if (celeb && /subscription/.test(String(celeb.type || ''))) {
      const months = Math.max(1, Math.floor(Number(celeb.total_months) || 1));
      return {
        ...base,
        // ひと言が無いお祝いは、SubscriptionEvent と同じ id にする(開き直して過去ログから読んでも2行にならない)
        id: text ? `kk-${id}` : kickSubKey(slug || name, months),
        ...(text ? { said: text } : {}),
        channelId,
        name,
        login: slug,
        text: `サブスク(${months}か月目)${text ? `「${text}」` : ''}`,
        kind: 'membership',
        subMonths: months,
        subEvent: kickSubEventOfMonths(months),
        badges: badgeTypes(identity?.badges),
        postedAtMs: parseKickTime(d.created_at) || now,
      };
    }
    return {
      ...base,
      id: `kk-${id}`,
      channelId,
      name,
      login: slug,
      text,
      kind: 'text',
      badges: badgeTypes(identity?.badges),
      color: /^#[0-9a-f]{6}$/i.test(String(identity?.color || '')) ? String(identity?.color) : '',
      postedAtMs: parseKickTime(d.created_at) || now,
      // 絵文字の名前 → 画像(本文は名前のまま・画面だけ画像にする)
      ...kickEmotesOfMessage(d.content, d),
    };
  }

  if (ev === 'SubscriptionEvent') {
    const name = String(d.username || '').trim();
    const w = whoOf(name);
    const slug = w.slug;
    const months = Math.max(1, Math.floor(Number(d.months) || 1));
    const channelId = personKey(d.user_id ?? w.id, slug);
    if (!name || !channelId) return null;
    return {
      ...base,
      id: kickSubKey(slug || name, months),
      channelId,
      name,
      login: slug,
      text: months > 1 ? `サブスク(${months}か月目)` : 'サブスク',
      kind: 'membership',
      subMonths: months,
      subEvent: kickSubEventOfMonths(months),
      postedAtMs: now,
    };
  }

  if (ev === 'GiftedSubscriptionsEvent') {
    const name = String(d.gifter_username || '').trim();
    const list = Array.isArray(d.gifted_usernames) ? d.gifted_usernames : [];
    // 実測の項目は gifted_total(贈った件数)。名前一覧は分割されて来ることがある
    const count = Math.max(1, Math.floor(Number(d.gifted_total) || 0) || list.length || Math.floor(Number(d.gifted_count) || 0) || 1);
    const w = whoOf(name);
    const slug = w.slug;
    const channelId = name ? personKey(d.gifter_id ?? w.id, slug) : 'kk:@anonymous';
    const corr = String(d.correlation_id || '').trim();
    return {
      ...base,
      id: corr ? `kk-gift-${corr.slice(0, 80)}` : timedId(`kk-gift-${slug || 'anon'}-${list.slice(0, 3).join(',')}-${count}`, now, 10_000),
      channelId,
      name: name || '匿名',
      login: slug,
      text: `ギフトサブを${count}件贈りました`,
      kind: 'membership_gift',
      giftCount: count,
      ...(list.length
        ? {
            giftRecipients: list
              .map((name) => String(name || '').trim())
              .filter(Boolean)
              .slice(0, 20),
          }
        : {}),
      postedAtMs: now,
    };
  }

  if (ev === 'StreamHostEvent') {
    const name = String(d.host_username || '').trim();
    const w = whoOf(name);
    const slug = w.slug;
    const viewers = Math.max(0, Math.floor(Number(d.number_viewers) || 0));
    const channelId = personKey(w.id || null, slug);
    if (!name || !channelId) return null;
    const msg = String(d.optional_message || '').trim();
    return {
      ...base,
      id: timedId(`kk-host-${slug}-${viewers}-${msg}`, now, 60_000),
      channelId,
      name,
      login: slug,
      text: `${viewers}人でホストしてきました${msg ? `「${msg}」` : ''}`,
      kind: 'kk_host',
      amount: viewers,
      postedAtMs: now,
    };
  }

  // Kicks(Kick のギフト)。形は非公式の実装からの推定(PC 実測で確かめる)
  if (ev === 'KicksGifted' || ev === 'KicksGiftedEvent') {
    const s = obj(d.sender) || obj(d.user);
    const g = obj(d.gift);
    const amount = Math.max(0, Math.floor(Number(g?.amount ?? d.amount) || 0));
    const name = String(s?.username || d.username || '').trim();
    const w = whoOf(name);
    const slug = (isKickSlug(String(s?.slug || '').toLowerCase()) ? String(s?.slug).toLowerCase() : '') || w.slug;
    const channelId = personKey(s?.id ?? d.user_id ?? w.id, slug);
    if (!name || !channelId || amount <= 0) return null;
    const gname = String(g?.name || '').trim();
    const msg = stripKickEmotes(d.message).trim();
    const gid = String(g?.gift_id || g?.id || '');
    // 実測では id が無く gift_transaction_id がある(同じ人の連続ギフトを1件に潰さないため、これを使う)
    const tx = String(d.gift_transaction_id || d.id || '').trim().slice(0, 80);
    return {
      ...base,
      iconUrl: safeKickImageUrl(s?.profile_picture),
      id: tx ? `kk-kicks-${tx}` : timedId(`kk-kicks-${slug}-${gid}-${amount}-${msg}`, now, 2000),
      channelId,
      name,
      login: slug,
      text: msg || (gname ? `${gname}を贈りました` : `${amount} Kicks を贈りました`),
      kind: 'superchat',
      amount,
      currency: 'KICKS',
      postedAtMs: parseKickTime(d.created_at) || now,
    };
  }
  // チャンネルポイントの交換(Kick の「リワード」)。実測 2026-11-08: chatroom_<id> に来る
  if (ev === 'RewardRedeemedEvent') {
    const name = String(d.username || '').trim();
    const title = String(d.reward_title || '').trim().slice(0, 80);
    const w = whoOf(name);
    const channelId = personKey(d.user_id ?? w.id, w.slug);
    if (!name || !channelId || !title) return null;
    const input = stripKickEmotes(d.user_input).trim().slice(0, 300);
    const rid = String(d.id || d.redemption_id || '').trim().slice(0, 80);
    return {
      ...base,
      id: rid ? `kk-reward-${rid}` : timedId(`kk-reward-${w.slug || name}-${title}-${input}`, now, 2000),
      channelId,
      name,
      login: w.slug,
      text: `「${title}」を交換しました${input ? `: ${input}` : ''}`,
      kind: 'kk_reward',
      postedAtMs: parseKickTime(d.created_at) || now,
    };
  }
  return null;
}

/** 消されたメッセージの id(MessageDeletedEvent)→ 'kk-<id>'。違えば '' @param {{ event: string, data: Record<string, any> | null }} frame */
export function parseKickDeleted(frame) {
  const ev = String(frame?.event || '').replace(/^App\\Events\\/, '');
  if (ev !== 'MessageDeletedEvent') return '';
  const m = obj(frame.data?.message);
  const id = String(m?.id || '').trim();
  return id ? `kk-${id}` : '';
}

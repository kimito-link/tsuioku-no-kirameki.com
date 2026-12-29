import { computePseudoLvForVideoId } from '../youtube/ytPseudoLv.js';
/** 動画・録画共通の累積記録。DOM の位置・表示人数上限を記録の身元や件数にしない。I/Oなし。 */
import { stripKickEmotes } from '../kick/kickChatParse.js';
import { videoCardMarketingId } from './videoCardMarketingSource.js';
import { hydrateVideoWatchCardBehavior, compactVideoWatchCardForStorage } from './videoWatchCardStorage.js';

export const VIDEO_RECORD_PREFIX = 'vrec:';
/** @param {string} text */
function hash(text) {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519); }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${text.length}`;
}
/** 公式IDがなければ投稿者・録画内時刻・本文の印。同文同時刻は識別不能なので同一として扱う。
 * @param {{ author?: string, time?: string, text?: string, officialId?: string }} input */
export function videoRecordedCommentId(input) {
  if (input.officialId) return `vr2:id:${input.officialId}`;
  return `vr2:${hash(JSON.stringify([input.author || '', input.time || '', input.text || '']))}`;
}
/** @param {any} wrap */
export function videoRecordedCardKey(wrap) {
  const key = String(wrap?.videoId || wrap?.card?.videoId || '');
  const id = videoCardMarketingId(wrap) || (/^[A-Za-z0-9:_-]{1,180}$/.test(key) ? (/^(?:sm|so|nm)[0-9]+$/.test(key) ? key : computePseudoLvForVideoId(key)) : '');
  return id ? `${VIDEO_RECORD_PREFIX}${id}` : '';
}
/** @param {any} r */
function bodyKey(r) { return JSON.stringify([r.channelId || r.handle || r.name || '', r.text || '']); }
/** 前の版の Kick 録画の控えは本文に [emote:数字:名前] が残っている。印を外し、読み直した行と同じ ID にそろえる(二重にしない)。
 * @param {any} r */
function withoutKickEmoteTags(r) {
  if (!String(r?.text || '').includes('[emote:') || !String(r.channelId || '').startsWith('kk:')) return r;
  const text = stripKickEmotes(r.text).replace(/\s+/g, ' ').trim();
  return { ...r, text, id: videoRecordedCommentId({ author: r.channelId, time: r.replayTimeText, text }) };
}
/** 旧IDだけの控えは本文と投稿者で保守的に畳む。時刻のない旧行は最初の一致で新IDへ引き継ぐ。
 * @param {readonly any[]} previous @param {readonly any[]} incoming */
export function mergeVideoRecordedRows(previous, incoming) {
  const rows = new Map();
  const legacy = new Map();
  for (const r0 of previous || []) {
    const r = withoutKickEmoteTags(r0);
    if (!r || !String(r.text || '').trim()) continue;
    const stable = String(r.id || '').startsWith('vr2:');
    const id = stable ? r.id : `legacy:${hash(bodyKey(r))}`;
    if (!rows.has(id)) rows.set(id, stable ? r : { ...r, id });
    if (!stable) legacy.set(bodyKey(r), id);
  }
  for (const r of incoming || []) {
    if (!r || !String(r.text || '').trim()) continue;
    const id = String(r.id || '');
    if (!id.startsWith('vr2:')) throw new Error('unstable_video_comment_id');
    const old = legacy.get(bodyKey(r));
    if (old) { rows.delete(old); legacy.delete(bodyKey(r)); }
    const prev = rows.get(id);
    if (!prev) rows.set(id, { ...r, id });
    else {
      const icon = !prev.iconUrl && r.iconUrl ? { iconUrl: r.iconUrl } : null;
      // 前の版の控えは読み込んだ時刻が入っている。書かれた時刻が分かったら入れ替える
      const time = !prev.writtenAtKnown && r.writtenAtKnown ? { recordedAt: r.recordedAt, postedAtMs: r.postedAtMs, writtenAtKnown: true } : null;
      // 前の版は、録画のギフトの個数を残していなかった
      const gift = r.paid && (!prev.paid || (r.giftCount && !prev.giftCount)) ? { paid: true, giftName: prev.giftName || r.giftName, amount: prev.amount || r.amount, ...(r.giftCount ? { giftCount: r.giftCount } : {}) } : null;
      // 前の版は、絵の絵文字を名前の文字だけで残していた
      const emotes = r.emotes?.length && !prev.emotes ? { text: r.text, emotes: r.emotes } : null;
      if (icon || time || gift || emotes) rows.set(id, { ...prev, ...icon, ...time, ...gift, ...emotes });
    }
  }
  // 画面だけで保存した写しや旧版の控えは、履歴の番号を読めたあとも残っている。
  // 同じ投稿者・再生位置・本文の番号なしの写しだけ除く。別々の投稿番号は残す。
  const numbered = new Set();
  const copies = new Map();
  for (const [id, r] of rows) {
    const who = String(r.channelId || '');
    if (!r.replayTimeText || !/^(tw:|kk:)/.test(who)) continue;
    const key = JSON.stringify([who, r.replayTimeText, r.text]);
    if (id.startsWith('vr2:id:' + who + '#c') && (!who.startsWith('tw:') || id.includes('#cvr2:id:'))) numbered.add(key);
    else if (id.startsWith('vr2:id:vr2:') || id.startsWith('vr2:id:' + who + '#cvr2:')) copies.set(id, key);
  }
  for (const [id, key] of copies) if (numbered.has(key)) rows.delete(id);
  return [...rows.values()];
}
/** @param {any} previous @param {any} observed @param {readonly any[]} rows @param {string} recordKey */
export function accumulatedVideoCard(previous, observed, rows, recordKey) {
  const prior = previous && previous.videoId === observed.videoId ? previous : null;
  // 空のときの案内は、いま読んだ結果だけ。前の「まだコメントがありません」を残すと、オフの知らせと並ぶ(2026-12-29 本物のリール)
  // 未読の返信の数も同じ。0 になったカードは数を持たないので、前の「あと N 件」を残さない
  const card = { ...prior, emptyHint: '', unreadReplies: 0, ...observed,
    title: observed.title || prior?.title || '',
    viewCountText: observed.viewCountText || prior?.viewCountText || '',
    ownerName: observed.ownerName || prior?.ownerName || '',
    ownerId: observed.ownerId || prior?.ownerId || '',
    viewCount: observed.viewCount ?? prior?.viewCount ?? null,
    facts: { ...prior?.facts, ...Object.fromEntries(Object.entries(observed.facts || {}).filter(([, v]) => v != null && v !== '')) },
    recordRevision: (Number(prior?.recordRevision) || 0) + 1,
    readComments: rows.length, videoCommentReadCount: rows.length, recordKey,
    videoRows: rows.slice(-200),
  };
  if (rows.length) card.behavior = hydrateVideoWatchCardBehavior(card, rows);
  card.videoAuthorCount = card.behavior?.rows?.length || 0;
  const slim = compactVideoWatchCardForStorage(card);
  if (slim.behavior) slim.behavior.rows = slim.behavior.rows.map((/** @type {any} */ r) => ({ ...r, ...(Array.isArray(r.comments) ? { comments: r.comments.slice(0, 8) } : {}) }));
  return slim;
}
/** I/O は呼び出し側が渡す。保存成功後だけ公開。失敗でも次の要求は進む。全動画で1本の書込み順序。
 * @param {{load: (key:string, wrap:any)=>Promise<any>, save:(key:string, data:any, previous:any)=>Promise<void>, publish:(wrap:any)=>Promise<void>, cacheValid?:(key:string, card:any)=>Promise<boolean>}} deps */
export function createVideoRecordedCardStore(deps) {
  let chain = Promise.resolve();
  const cache = new Map();
  /** @type {Map<string, any[]>} 読み書きに失敗した観測分だけ、次に同じ動画を保存するときに足す。 */
  const pending = new Map();
  return (/** @type {any} */ wrap, /** @type {readonly any[]} */ observedRows) => {
    const key = videoRecordedCardKey(wrap);
    if (!key || wrap?.card?.kind !== 'video') return Promise.reject(new Error('invalid_video_card'));
    const run = chain.then(async () => {
      const held = pending.get(key);
      const observed = held ? mergeVideoRecordedRows(held, observedRows) : observedRows;
      const cached = cache.get(key);
      let data;
      try {
        const valid = cached && (!deps.cacheValid || await deps.cacheValid(key, cached.card));
        const previous = valid ? cached : await deps.load(key, wrap);
        const rows = mergeVideoRecordedRows(previous.rows || [], observed);
        data = { rows, card: accumulatedVideoCard(previous.card, wrap.card, rows, key) };
        await deps.save(key, data, previous);
      } catch (err) {
        pending.set(key, [...observed]);
        throw err;
      }
      pending.delete(key);
      cache.set(key, data);
      while (cache.size > 3) cache.delete(cache.keys().next().value);
      const result = { ...wrap, card: data.card };
      await deps.publish(result);
      return { count: data.rows.length };
    });
    chain = run.then(/** @returns {void} */ () => {}, () => { cache.delete(key); });
    return run;
  };
}

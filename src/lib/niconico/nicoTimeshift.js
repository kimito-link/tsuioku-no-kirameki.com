/** ニコ生タイムシフトの表示モデル。終了証拠と番組IDが一致したときだけ既存記録を読む。I/Oなし。 */
import { pickProgramStatus, pickProgramEndAt, pickProgramBeginAt } from '../embeddedDataExtract.js';
import { pickEmbeddedVposBaseAt, vposToElapsedSinceBeginMs } from '../vposBase.js';
import { normalizeVideoComment } from '../videoWatch/videoCommentDetail.js';
import { classifyCommentEmotion, summarizeVenueMood } from '../commentEmotionHeatmap.js';
import { commentSentiment } from '../commentSentiment.js';
import { isNegativeHidden } from '../negativeVisibility.js';
import { anonymousNumberedDisplayName, isNiconicoAnonymousUserId } from '../nicoAnonymousDisplay.js';
import { nicoUserPageUrl } from '../nicoUserPage.js';
import { resolveViewerBehaviorAvatarUrl } from '../viewerBehavior.js';
import { faceForRowKey } from '../avatarFallbackFromUrl.js';
import { buildPageCaptureGauge } from '../pageCaptureGauge.js';
import { resolveSnapshotOfficialPoints } from '../resolveOfficialPoints.js';

export const TIMESHIFT_ROWS_CAP = 200;
export const TIMESHIFT_PEOPLE_CAP = 24;

/** 欠損・空文字・真偽値を0にしない。 @param {unknown} value @returns {number|null} */
export function timeshiftCount(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** @param {any} props @param {string} href @param {{commentCount?: unknown, updatedAt?: unknown}} [observed] */
export function nicoTimeshiftSnapshotFields(props, href, observed = {}) {
  let id = '';
  try {
    const u = new URL(href);
    if (u.protocol !== 'https:' || !['live.nicovideo.jp', 'sp.live.nicovideo.jp'].includes(u.hostname)) return {};
    id = u.pathname.match(/^\/watch\/(lv\d+)\/?$/)?.[1] || '';
  } catch { return {}; }
  const program = props?.program;
  const declared = String(program?.nicoliveProgramId || program?.id || '');
  if (!id || (declared && declared !== id) || pickProgramStatus(props) !== 'ENDED') return {};
  const commentCount = timeshiftCount(program?.statistics?.commentCount);
  const received = typeof observed.updatedAt === 'number' && observed.updatedAt > 0 ? timeshiftCount(observed.commentCount) : null;
  return { officialCommentCount: commentCount ?? received, nicoTimeshift: { liveId: id, status: 'ENDED', source: 'embedded.program.status', endAtMs: pickProgramEndAt(props),
    beginAtMs: pickProgramBeginAt(props), vposBaseAtMs: pickEmbeddedVposBaseAt(props),
    watchCount: timeshiftCount(program?.statistics?.watchCount), commentCount: timeshiftCount(program?.statistics?.commentCount) } };
}

/** @param {any} snapshot @param {unknown} liveId */
export function isConfirmedNicoTimeshift(snapshot, liveId) {
  const id = String(liveId || '');
  const proof = snapshot?.nicoTimeshift;
  return /^lv\d+$/.test(id) && snapshot?.liveId === id && proof?.liveId === id && proof?.status === 'ENDED' && proof?.source === 'embedded.program.status';
}

/** @param {any} row */
function personOf(row) {
  const rawId = row?.userId;
  const id = typeof rawId === 'string' || (typeof rawId === 'number' && Number.isFinite(rawId)) ? String(rawId).trim() : '';
  const anon = isNiconicoAnonymousUserId(id);
  const rawName = row?.nickname || row?.name;
  // 保存の名前が、見える文字のない名前(ハングルの穴埋め U+3164 だけ等)なら名前は無いものとして扱う。
  const visibleName = typeof rawName === 'string' ? rawName.replace(/[\s\u3164\u115f\u1160\u2800\uffa0]+/g, ' ').trim() : '';
  // 匿名(タイムシフトの hashed ID・a:)でも、保存に本当の名前があればそれを出す。名前が「匿名」などの置き字だけなら従来どおり「匿名NNN」。
  const name = anon ? anonymousNumberedDisplayName(id, visibleName) : visibleName || '名前は未取得';
  let avatar = '';
  try { const u = new URL(String(row?.avatarUrl || '')); if (u.protocol === 'https:' && /(^|\.)(nimg\.jp|nicovideo\.jp)$/.test(u.hostname)) avatar = u.href; } catch { /* 導出か個別identicon */ }
  const inline = typeof row?.avatarUrl === 'string' && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(row.avatarUrl) ? row.avatarUrl : '';
  return { id, name, url: nicoUserPageUrl(id), avatarUrl: inline || resolveViewerBehaviorAvatarUrl(id, avatar, 'niconico'), fallback: faceForRowKey(`niconico:${id}`) };
}

/** 再生位置 M:SS。配信開始から数える(vpos は vposBaseTime からなので、公式番組の開場ぶんを引く)。 @param {unknown} value @param {any} proof */
function playTime(value, proof) {
  const n = timeshiftCount(value);
  if (n == null) return '';
  const sec = Math.floor(/** @type {number} */ (vposToElapsedSinceBeginMs(n, proof?.vposBaseAtMs, proof?.beginAtMs)) / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/**
 * 本文の参照番号は公式スレッド返信と混同しない。本文が実際に取れた行だけを対象にする。
 * @param {{ snapshot?: any, liveId?: string, rows?: readonly any[]|null, readState?: string, gifts?: readonly any[]|null, ads?: readonly any[]|null }} input
 */
export function buildNicoTimeshiftModel(input) {
  const { snapshot: snap, liveId: id } = input;
  if (!isConfirmedNicoTimeshift(snap, id)) return null;
  const source = Array.isArray(input.rows) ? input.rows : [];
  let known = input.readState === 'storage_ok';
  const seen = new Set();
  /** @type {any[]} */
  const comments = [];
  // 既存再描画に相乗りするので処理範囲も有界。全記録件数・取得完了とは呼ばない。
  for (const r of source.slice(-TIMESHIFT_ROWS_CAP)) {
    if (!r || typeof r !== 'object' || (r.liveId && r.liveId !== id)) continue;
    const text = typeof r.text === 'string' ? r.text.trim() : '';
    if (!text || isNegativeHidden(text)) continue;
    const person = personOf(r);
    const uid = person.id;
    const no = String(r.commentNo || '');
    const key = String(r.ndgrMessageId || r.id || (no ? `no:${no}` : `${uid}:${r.vpos ?? ''}:${text}`));
    if (seen.has(key)) continue;
    seen.add(key);
    const ref = text.match(/(?:>>|＞＞)(\d{1,10})/)?.[1] || '';
    const c = normalizeVideoComment({ commentId: key, text, name: person.name, userId: uid, timeText: playTime(r.vpos, snap.nicoTimeshift),
      ...(ref ? { replyTo: `>>${ref}` } : {}),
      ...(typeof r.capturedAt === 'number' && r.capturedAt > 0 ? { at: r.capturedAt } : {}) });
    comments.push({ ...c, person, no, referenceNo: ref, emotion: classifyCommentEmotion(text), sentiment: commentSentiment(text) });
  }
  known = known || comments.length > 0;
  const byNo = new Map(comments.filter((c) => c.no).map((c) => [c.no, c]));
  for (const c of comments) {
    if (c.referenceNo) c.referenceResolved = byNo.has(c.referenceNo);
  }
  const people = new Map();
  for (const c of comments.slice().reverse()) {
    const key = c.person.id || `unknown:${c.id}`;
    if (!people.has(key)) people.set(key, { ...c.person, key, comments: [] });
    people.get(key).comments.push(c);
  }
  const shownPeople = [...people.values()].slice(0, TIMESHIFT_PEOPLE_CAP);
  const shown = shownPeople.flatMap((p) => p.comments.slice(0, 3));
  const refs = comments.filter((c) => c.referenceNo);
  const colors = shown.map((c) => c.emotion.color);
  /** @type {Record<string, number>} */ const counts = { positive: 0, negative: 0, neutral: 0 };
  for (const c of shown) counts[c.sentiment]++;
  const mood = summarizeVenueMood(shown.map((c) => c.emotion));
  const gifts = Array.isArray(input.gifts) ? input.gifts.slice(-TIMESHIFT_ROWS_CAP).filter((g) => g && typeof g === 'object' && (!g.liveId || g.liveId === id)) : null;
  const support = gifts?.map((g) => ({ person: personOf(g), name: String(g.itemName || g.giftName || g.item || 'ギフト'), points: timeshiftCount(g.point ?? g.points) })) || [];
  const ads = (Array.isArray(input.ads) ? input.ads : []).filter((a) => a && typeof a === 'object').slice(0, 100).map((a) => {
    const uid = typeof a.userPageUrl === 'string' ? a.userPageUrl.match(/^https:\/\/www\.nicovideo\.jp\/user\/(\d+)$/)?.[1] : '';
    return { person: personOf({ userId: uid || '', nickname: a.name }), points: timeshiftCount(a.contribution) };
  });
  const captured = known ? comments.length : null;
  const programPts = resolveSnapshotOfficialPoints(snap); // 横の欄・状態ページと同じ決まり(watch の値→NDGR)
  const identified = [...people.values()].filter((p) => p.id).length;
  const unknownAuthor = comments.some((c) => !c.person.id);
  const capturedFaces = known && !unknownAuthor ? identified : null;
  const gauge = buildPageCaptureGauge({ platform: 'niconico', contentKind: 'live_replay',
    faces: { page: null, captured: capturedFaces, shown: known ? shownPeople.filter((p) => p.id).length : null },
    text: { page: null, captured, shown: known ? shown.length : null },
    reply: { page: null, captured: known ? refs.length : null, shown: known ? shown.filter((c) => c.referenceNo).length : null },
    likes: { page: null, captured: null, shown: null }, concepts: { likes: false },
    gifts: { page: null, captured: gifts ? gifts.length : null, shown: gifts ? support.length : null },
    sentiment: { ...counts, colors, summaryLabel: mood.summaryLabel },
    headerCount: known ? shownPeople.length : null, capturedAuthors: capturedFaces });
  return { liveId: id, people: shownPeople, comments, shown, support, ads, gauge, known, limited: source.length > TIMESHIFT_ROWS_CAP || people.size > TIMESHIFT_PEOPLE_CAP,
    official: { visitors: timeshiftCount(snap.nicoTimeshift.watchCount),
      comments: timeshiftCount(snap.nicoTimeshift.commentCount) ?? (typeof snap.officialCommentStatsUpdatedAt === 'number' && snap.officialCommentStatsUpdatedAt > 0 ? timeshiftCount(snap.officialCommentCount) : null),
      gifts: timeshiftCount(programPts.giftPoints), ads: timeshiftCount(programPts.adPoints) } };
}

/** 既存の数字カード鏡へ終了証拠と公式値だけを相乗り。 @param {any} snapshot @param {string} liveId */
export function nicoTimeshiftMirrorFields(snapshot, liveId) {
  if (!isConfirmedNicoTimeshift(snapshot, liveId)) return {};
  return { nicoTimeshiftSnapshot: { liveId, nicoTimeshift: snapshot.nicoTimeshift,
    officialCommentStatsUpdatedAt: timeshiftCount(snapshot.officialCommentStatsUpdatedAt), officialCommentCount: timeshiftCount(snapshot.officialCommentCount),
    officialGiftPointsNdgr: timeshiftCount(snapshot.officialGiftPointsNdgr), officialAdPointsNdgr: timeshiftCount(snapshot.officialAdPointsNdgr),
    officialGiftPointsWatch: timeshiftCount(snapshot.officialGiftPointsWatch), officialAdPointsWatch: timeshiftCount(snapshot.officialAdPointsWatch) } };
}

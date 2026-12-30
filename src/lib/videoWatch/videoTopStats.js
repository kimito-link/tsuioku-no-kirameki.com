/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】横の欄の動画ページの一番上に出す「記録・再生数」の2枚の札と、その下の小さな数字の並び(HTML)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 新しい Observer / タイマー
 * 【書けるstorageキー】なし
 *
 * v0.1.2313(りんく 12-01「全体のコメント数と再生数でてない」「ベースはこれですよ」= ライブの横の欄の上):
 *   動画ページでも、ライブと同じ形(大きい札2枚 → 小さい数字の並び)で一番上に出す。
 *   見た目はライブの部品の class をそのまま使う(新しい札の種類・新しいデザインは作らない)。
 *   数はカードが既に持っている値だけ(作らない・通信しない)。読めていない数は「—」(0 にしない)。
 *   id は付けない(ライブの札 #liveStatCards とぶつけない)。印は data-nl-video-top-stats。
 */

import { loadingAttrHtml } from '../loadingMark.js';
import { VIDEO_FEED_COMMENTS_OFF, videoFeedPhase, videoHasNoComments, videoRepliesMissingText, VIDEO_FEED_RETRYING_TEXT, videoFeedWallErrorText, VIDEO_NO_COMMENTS_TEXT } from './videoCommentFeedBar.js';
import { FOLLOWER_NOUN, roundedPeopleText } from '../platform/followerCountSample.js';
import { likesLabelFor, youtubeHypeRankChip } from './videoOfficialMetrics.js';
import { videoCardRecordedCount } from './videoSurfaceRoster.js';
import { VIDEO_GRID_EMPTY_HINT_MEMBERS, VIDEO_GRID_EMPTY_HINT_PASSCODE, VIDEO_GRID_EMPTY_HINT_SHORTS } from '../videoVenueGrid.js';

export const VIDEO_TOP_STATS_ATTR = 'data-nl-video-top-stats';

/** @param {unknown} s */
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** @param {unknown} v @returns {number | null} */
function count(v) {
  if (v == null || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** @param {number | null} n */
function fmt(n) {
  return n == null ? '—' : n.toLocaleString('ja-JP');
}

/**
 * @param {string} key @param {string} label @param {number | string | null} value @param {string} [unit] @param {string} [title]
 */
function chip(key, label, value, unit = '', title = '') {
  const text = typeof value === 'number' ? fmt(value) : (value ? String(value) : '—');
  const ph = text === '—';
  return (
    `<div class="nl-official-nico-stats__chip" data-nl-video-metric="${esc(key)}"${title ? ` title="${esc(title)}"` : ''}>` +
    `<span class="nl-official-nico-stats__label">${esc(label)}</span>` +
    `<span class="nl-official-nico-stats__val${ph ? ' is-placeholder' : ''}">${esc(text)}</span>` +
    (unit && !ph ? `<span class="nl-official-nico-stats__unit">${esc(unit)}</span>` : '') +
    `</div>`
  );
}

/**
 * 動画のカード(YouTube・ニコ動・録画のどれでも)から、一番上の数字を決める。
 * @param {any} card
 * @returns {{ recorded: number | null, chatRecorded: number, parentCount: number | null, replyCount: number, officialComments: number | null, views: number | null, chips: { key: string, label: string, value: number | string | null, unit?: string, title?: string }[] } | null}
 */
export function videoTopStatsModel(card) {
  if (!card || typeof card !== 'object') return null;
  const f = card.facts && typeof card.facts === 'object' ? card.facts : {};
  const b = card.behavior && typeof card.behavior === 'object' ? card.behavior : {};
  // v0.1.2319: 記録は「読み込んだコメントの行の数」(card.readComments)を正にする。投稿者ごとの合計は 80 人で止まり、
  //   同じ人が二重に入ると倍になっていた(PqJNc9KVIZE 実測: 80 件で 160)。行の数が無いカード(録画・ニコ動・古いカード)は今までどおり
  const read = count(card.readComments);
  const feed = card.commentFeed && typeof card.commentFeed === 'object' ? card.commentFeed : {};
  const feedLoaded = count(feed.loaded);
  const fromRows = read || feedLoaded || null;
  const officialComments = count(f.commentTotal);
  const recorded = videoCardRecordedCount(card);
  const rowsArr = Array.isArray(card.videoRows) ? card.videoRows : [];
  // 2026-12-22: videoRows は先頭 200 行で切る(VIDEO_ROWS_CAP)。読み込んだ全部から数えた返信の件数(readReplies)があればそれを使う。
  //   前は 201 行目より後の返信が抜け、その分が「コメント」に足され、会場の席・顔の札(videoReplyCountOf)の合計と合わなかった
  const readReplies = read != null && read > 0 ? count(card.readReplies) : null;
  let replyCount = readReplies != null
    ? Math.min(readReplies, /** @type {number} */ (read))
    : rowsArr.filter((/** @type {any} */ r) => r && (Number(r.replyLevel) === 1 || Boolean(String(r.parentId || '').trim()))).length;
  const repliesFromRows = replyCount > 0;
  if (replyCount === 0 && readReplies == null && Array.isArray(b.rows)) {
    for (const r of b.rows) {
      replyCount += (Array.isArray(r?.creatorReplies) ? r.creatorReplies.length : 0)
        + (Array.isArray(r?.viewerReplies) ? r.viewerReplies.length : 0);
    }
  }
  // 返信を読み込んだ行から数えたときだけ「コメント N 件・返信 M 件」に分ける(人ごとの返信からの代用は記録の件数に入っていないので引かない)
  const platform = String(card.platform || b.platform || 'youtube').trim().toLowerCase();
  // 2026-12-06(りんく「YouTube では記録カードの大きな数字の下に必ずコメント N・返信 M を出す」):
  //   YouTube の動画は記録の件数がそのまま読み込んだ行の数(返信の行も入る)なので、返信の行がまだ 0 件でも
  //   「コメント N 件・返信 0 件」と分けられる(作った数ではない)。YouTube の人ごとの返信も同じ行から作るので引いてよい。他のサービスは今までどおり
  const ytRowsCounted = platform === 'youtube' && fromRows != null && replyCount <= (recorded ?? 0);
  const parentCount = recorded != null && (repliesFromRows || ytRowsCounted) ? Math.max(0, recorded - replyCount) : null;
  const views = count(card.viewCount);
  const bookmarkLabel = platform === 'tiktok' ? '保存' : 'マイリスト';
  const followerLabel = /** @type {Record<string, string>} */ (FOLLOWER_NOUN)[platform] || 'フォロワー';
  /** @type {{ key: string, label: string, value: number | string | null, unit?: string, title?: string }[]} */
  const chips = [{ key: 'comments', label: 'コメント', value: officialComments, unit: '件' }];
  if (replyCount > 0) {
    chips.push({ key: 'replies', label: '返信', value: replyCount, unit: '件', title: 'このPCに読み込んだコメントのうち、返信の件数です。' });
  }
  const extra = [
    ['likes', likesLabelFor(platform)],
    ['hype', 'ハイプ'],
    ['bookmarks', bookmarkLabel],
    ['gifts', 'ギフト'],
    ['ads', 'ニコニ広告'],
    ['shares', 'シェア'],
    ['reposts', '再投稿'],
    ['supporters', 'サポーター'],
    ['items', 'アイテム'],
    ['teaBombs', 'お茶爆'],
    ['mp', 'MP'],
    ['followers', followerLabel],
  ];
  // v0.1.2375: 公式のハイプ ランクがあるときは、ハイプのポイントの代わりに順位を出す
  const rankChip = youtubeHypeRankChip(f.hypeRank);
  for (const [key, label] of extra) {
    if (key === 'followers' && count(f.supporters) != null) continue;
    if (key === 'hype' && rankChip) {
      chips.push({ key: rankChip.key, label: rankChip.label, value: rankChip.text, title: rankChip.title });
      continue;
    }
    const n = count(f[key]);
    if (n != null) {
      const roundedText = key === 'supporters' || key === 'followers' ? roundedPeopleText(card.broadcasterCount, n) : '';
      if (roundedText) {
        chips.push({ key, label, value: roundedText });
      } else {
        const unit = key === 'ads' ? 'pt' : (key === 'followers' ? '人' : '');
        chips.push({ key, label, value: n, ...(unit ? { unit } : {}) });
      }
    }
  }
  chips.push({ key: 'published', label: '投稿', value: String(f.publishedText || '') || null });
  if (f.lengthText) chips.push({ key: 'length', label: '長さ', value: String(f.lengthText) });
  const relLiveFromCard = Array.isArray(card.related) ? card.related.filter((/** @type {any} */ r) => r && r.isLive === true).length : 0;
  const relLive = count(f.relatedLiveCount) ?? (relLiveFromCard > 0 ? relLiveFromCard : null);
  if (relLive != null && relLive > 0) chips.push({ key: 'relatedLive', label: '関連でライブ中', value: relLive, unit: '件' });
  return { recorded, chatRecorded: count(card.chatRecorded) ?? 0, parentCount, replyCount, officialComments, views, chips };
}

/** v0.1.2329: 録画のチャットが読めるサービス(再生すると増える) */
const REPLAY_CHAT_PLATFORMS = new Set(['twitch', 'kick']);
/** v0.1.2329: まだコメントを読めない録画・動画のサービス */
// v0.1.2375: TikTok は一覧の口で下まで送ると増える(ttVodCommentFeed.js)ので外した
const UNREAD_VIDEO_PLATFORMS = new Set(['twitcasting', 'abema', 'showroom', 'mixch', 'whowatch']);

/** 鍵のかかったツイキャスの録画(videoWatchCard.js の emptyHint)で、読めない理由。鍵が無ければ '' @param {any} card */
function lockedVideoText(card) {
  if (card?.emptyHint === VIDEO_GRID_EMPTY_HINT_MEMBERS) return 'メンバー限定で読めません';
  return card?.emptyHint === VIDEO_GRID_EMPTY_HINT_PASSCODE ? '合言葉が必要で読めません' : '';
}

/**
 * v0.1.2329(りんく「動画は全部スクロールで増える、になっているけど、実際はサービスで違う」):
 *   記録を増やすには何をすればよいかを、サービスごとに本当のことだけ言う。
 * @param {any} card
 * @param {number | null} recorded
 */
export function videoRecordedHowTo(card, recorded) {
  const c = card && typeof card === 'object' ? card : {};
  const platform = String(c.platform || c.behavior?.platform || 'youtube');
  if (c.isShorts === true && c.commentFeed?.error !== VIDEO_FEED_COMMENTS_OFF) return '💬を開くと増える';
  // 2026-12-07(りんく「全部プラットフォームがいいです」): 続きを読む仕組み(commentFeed)があるサービスは、
  //   YouTube と同じく読み込みの状態をそのまま言う。サービスの壁で止まるときだけ、その理由を言う。
  const cf = c.commentFeed && typeof c.commentFeed === 'object' ? c.commentFeed : null;
  if (cf) {
    const wall = videoFeedWallText(platform, cf);
    if (wall) return wall;
    const phase = videoFeedPhase(cf);
    if (phase === 'loading') return '続きを読み込み中…';
    if (phase === 'retrying') return VIDEO_FEED_RETRYING_TEXT;
    if (phase === 'failed') return recorded != null && recorded > 0 ? '続きの取得に失敗しました' : 'コメントを読めませんでした';
    if (phase === 'full') return '読み込み上限まで到達';
    if (phase === 'done') {
      const unread = Math.max(0, Math.floor(Number(c.unreadReplies) || 0));
      if (unread > 0) return videoRepliesMissingText(unread);
      const { got, missing } = feedShortfall(c, recorded);
      // Instagram の件数は Facebook の分を含む。ページも「Facebookからのコメントが8件あります」と数だけを出す
      const fb = count(c.facts?.fbComments) ?? 0;
      if (missing > 0 && missing <= fb) return `残り ${fmt(missing)} 件は Facebook のコメントです`;
      if (missing > 0 && got > 0) return `残り ${fmt(missing)} 件${fb ? `(うち Facebook ${fmt(fb)} 件)` : ''}はページに出ていません`;
      const locked = lockedVideoText(c);
      if (locked) return locked;
      if (missing > 0) return 'ページにコメントが出ていません';
      return '最後まで読み込み済み';
    }
    // 人が止めた・自分から続ける上限(igPostFeed.js)。リールはコメントボタンを押すまで届かない
    if (cf.auto === false) return cf.hasMore === true ? '会場の「続きを見る」で増える' : c.emptyHint === VIDEO_GRID_EMPTY_HINT_SHORTS ? '「コメントを読む」で増える' : '💬を開くと増える';
    if (cf.mode === '' && cf.hasMore === true) return '「全部読む」で続きを読めます';
    // 2026-12-06: 横の欄を開いているあいだ自動で続きを読む(ytVideoAutoFeed・vodAutoFeed)。スクロールは頼まない
    return '待っていると自動で増える';
  }
  // v0.1.2375: ログインしていないと、ニコニコ動画は古いコメント(過去ログ)を返さない(実測: when 付きは 400 INVALID_TOKEN)
  if (platform === 'niconico') return 'ニコニコ動画が返すのはここまでです';
  if (REPLAY_CHAT_PLATFORMS.has(platform)) return '再生すると増える';
  if (UNREAD_VIDEO_PLATFORMS.has(platform)) {
    if (recorded != null && recorded > 0) return '読めた分だけ';
    // ツイキャスのメンバーシップ限定の録画(カードの emptyHint・videoWatchCard.js)。待っても読めないので理由を言う
    return lockedVideoText(c) || (platform === 'twitcasting' ? '再生すると増える' : 'この動画はまだ読めません');
  }
  return '待っていると自動で増える';
}

/**
 * サービスの側の壁で、これより先を読めないときの一言(読めるなら '')。
 *   ・ニコニコ動画: 古いコメント(過去ログ)はログインが要る。プレミアム会員でないと返さないことがある(nicoVideoCommentWalk.js)
 *   ・ツイキャス: 見せるのは新しい方から約 1,000 件まで(tcVodCommentWalk.js・2026-12-02 実測)
 * @param {string} platform
 * @param {any} cf
 */
export function videoFeedWallText(platform, cf) {
  const wall = videoFeedWallErrorText(cf.error);
  if (wall) return wall;
  if (platform === 'twitcasting' && cf.full === true) return 'ツイキャスが出すのは新しい約1,000件までです';
  return '';
}

/**
 * 一覧の最後まで読んだのに、公式の件数に足りない(非表示・削除の分や、ツイキャスのように古い分をページが出さない)。
 *   少しの差でも「完了」と言わない(2026-12-29 りんく「全部のコメント読みこめてないのに完了になった」)。読んだ数が分からないときは 0。
 * @param {any} card @param {number | null} [recorded] 画面に出している件数
 * @returns {{ got: number, missing: number }}
 */
function feedShortfall(card, recorded = null) {
  const m = videoTopStatsModel(card);
  const loaded = count(card.commentFeed?.loaded);
  if (m?.officialComments == null || (m.recorded == null && loaded == null && recorded == null)) return { got: 0, missing: 0 };
  const got = Math.max(m.recorded ?? 0, loaded ?? 0, recorded ?? 0);
  return { got, missing: Math.max(0, m.officialComments - got) };
}

/**
 * 2026-12-07(りんく「読み込みが全部おわったかどうかわからない」): 記録の札の一番上に出す、読み込みの状態。
 *   コメント欄を読む仕組み(commentFeed)が無いサービスは 'none'(札に何も足さない)。
 *   'waiting' はページを1つ読み終えて次を待っている間(自動で続きを読む)なので、見た目は「読み込み中」と同じ。
 * @param {any} card
 *   'partial' は読むのは終わったが、公式の件数にはまだ足りない(緑の「完了」と見分ける)。
 * @returns {{ state: 'none' | 'loading' | 'waiting' | 'done' | 'partial' | 'stopped', label: string }}
 */
export function videoLoadState(card) {
  const c = card && typeof card === 'object' ? card : {};
  const cf = c.commentFeed && typeof c.commentFeed === 'object' ? c.commentFeed : null;
  // ログインや会員の種類が要るだけのときは、故障のような「止まりました」を出さない(理由は videoRecordedHowTo が言う)
  const phase = videoFeedPhase(cf);
  if (!cf || phase === 'wall') return { state: 'none', label: '' };
  if (phase === 'failed') return { state: 'stopped', label: '止まりました' };
  // 上限で止まったときは done も一緒に付くサービスがある。続きが残っているので「完了」と言わない
  if (phase === 'full') return { state: 'partial', label: '上限まで読み込みました' };
  if (phase === 'done' && Number(c.unreadReplies) > 0) return { state: 'partial', label: '読み終わりました' };
  // 鍵のかかった録画は 1 件も届かないまま読み終わる。理由は videoRecordedHowTo が言う
  if (phase === 'done' && lockedVideoText(c)) return { state: 'none', label: '' };
  if (phase === 'done') {
    const { got, missing } = feedShortfall(c);
    if (!missing) return { state: 'done', label: '✓ 読み込み完了' };
    return { state: 'partial', label: got > 0 ? 'ページに出る分は読みました' : 'コメントを読めませんでした' };
  }
  if (phase === 'loading') return { state: 'loading', label: '読み込み中…' };
  // 公式の件数が0件: 読み終わっても commentFeed は空のまま届く(videoSurfaceRoster.js)ので、待ち続けない
  if (videoHasNoComments(cf, c.facts?.commentTotal)) return { state: 'waiting', label: VIDEO_NO_COMMENTS_TEXT };
  // 自動の読み込みを止めた・1ページだけ読んだ: 何も読んでいないので「読み込み中」と言わない(mode を持つのは YouTube だけ)
  if (cf.mode === '' && cf.hasMore === true) return { state: 'waiting', label: '途中まで読みました' };
  if (cf.auto === false) return cf.hasMore === true ? { state: 'waiting', label: '途中まで読みました' } : { state: 'none', label: '' };
  return { state: 'waiting', label: '読み込み中…' };
}

/** これより多い動画は読み終わるまで数分かかる(実測 2026-12-07: 3,080 件の動画で約8分) */
export const VIDEO_LOAD_SLOW_TOTAL = 1000;

/**
 * 2026-12-07(りんく「読み込みが全部おわったかどうかわからない」の続き): 読み込み中は、どこまで進んだか(%)と、
 *   コメントが多い動画では「数分かかる・終わると音が鳴る」を出す。止まって見えないようにするため。
 * @param {any} card
 * @param {{ recorded: number | null, officialComments: number | null } | null} m
 * @returns {{ label: string, hint: string }}
 */
export function videoLoadProgressText(card, m) {
  const s = videoLoadState(card);
  if (s.state !== 'loading' && s.state !== 'waiting') return { label: s.label, hint: '' };
  const total = m?.officialComments ?? null;
  const got = m?.recorded ?? null;
  if (total == null || total <= 0 || got == null) return { label: s.label, hint: '' };
  const pct = Math.max(0, Math.min(99, Math.floor((got / total) * 100)));
  const hint = total >= VIDEO_LOAD_SLOW_TOTAL && s.label === '読み込み中…' ? '数分かかります。終わると音が鳴ります' : '';
  return { label: `${s.label} ${pct}%`, hint };
}

/** @param {any} card @param {{ recorded: number | null, officialComments: number | null } | null} [m] */
function videoLoadStateHtml(card, m = null) {
  const s = videoLoadState(card);
  if (s.state === 'none') return '';
  const t = videoLoadProgressText(card, m);
  return (
    `<div class="nl-video-stat-load" data-load-state="${esc(s.state)}"${loadingAttrHtml(t.label)}>${esc(t.label)}</div>` +
    (t.hint ? `<div class="nl-live-stat-sub nl-video-stat-load-hint" style="white-space:normal;overflow:visible;text-overflow:clip;line-height:1.35">${t.hint.split('。').filter(Boolean).map((x) => esc(x)).join('。<br>')}</div>` : '')
  );
}

/**
 * 札の上の「読み込み中… 31%」「✓ 読み込み完了」と同じことを言うだけの一言か。同じ札で2回言わない。
 * @param {any} card
 * @param {string} howTo
 */
function howToRepeatsLoadState(card, howTo) {
  const { state } = videoLoadState(card);
  if (state === 'loading' || state === 'waiting') return howTo === '続きを読み込み中…' || howTo === '待っていると自動で増える';
  return state === 'done' && (howTo === '最後まで読み込み済み' || howTo === '読み込み上限まで到達');
}

/**
 * 読み込みの棒。読み終わったら出さない(公式の件数に届かないまま残ると、まだ読んでいるように見える・2026-12-30 りんく)
 * @param {any} card
 * @param {{ recorded: number | null, officialComments: number | null }} m
 */
function recordedProgress(card, m) {
  const { state } = videoLoadState(card);
  if (state === 'done' || state === 'partial') return '';
  if (m.officialComments == null || m.officialComments <= 0 || m.recorded == null) return '';
  const pct = Math.max(0, Math.min(100, (m.recorded / m.officialComments) * 100));
  return (
    `<div class="nl-video-stat-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${esc(m.officialComments)}" aria-valuenow="${esc(m.recorded)}" aria-label="読み込んだコメント" ` +
    `style="width:100%;height:4px;margin-top:6px;border-radius:99px;background:rgba(15,30,50,.12);overflow:hidden">` +
    `<span style="display:block;height:100%;width:${esc(Math.round(pct * 10) / 10)}%;min-width:${m.recorded > 0 ? '6px' : '0'};border-radius:99px;background:#3d6d9a"></span>` +
    `</div>`
  );
}

/**
 * ライブの横の欄の上と同じ形の HTML。カードが無ければ ''。
 * v0.1.2321: 「記録」が、いま読んだ件数であることと、どうすれば増えるかを札の中で分かるようにする。
 * @param {any} card
 * @returns {string}
 */
export function videoTopStatsHtml(card) {
  const m = videoTopStatsModel(card);
  if (!m) return '';
  // Instagram の写真の投稿には再生数が無い。ページと同じく「いいね」を大きく出し、下の並びでは繰り返さない
  const likes = m.views == null && card.platform === 'instagram' ? m.chips.find((c) => c.key === 'likes') : undefined;
  const second = likes
    ? { title: 'この投稿のページが出している公式の数です。', label: likes.label, value: likes.value, unit: '件' }
    : { title: '動画のページが出している公式の再生回数です。', label: '再生数', value: m.views, unit: '回' };
  // 終わった配信: コメント欄をまだ読めていなくても、配信中に記録したチャットはこのPCにある。その件数を先に出す
  const chatOnly = m.recorded == null && m.chatRecorded > 0;
  const chatNote = m.recorded != null && m.chatRecorded > 0
    ? `<div class="nl-live-stat-sub">チャットの記録 ${esc(fmt(m.chatRecorded))} 件</div>`
    : '';
  const howTo = videoRecordedHowTo(card, m.recorded);
  const official = chatOnly || howToRepeatsLoadState(card, howTo)
    ? ''
    : `<div class="nl-live-stat-sub nl-live-stat-sub--official">${esc(howTo)}</div>`;
  // 数のすぐ下で「何件のうちか」まで言い切る
  const unit = m.officialComments != null && m.recorded != null
    ? `件読んだ（全${esc(fmt(m.officialComments))}件）`
    : '件読んだ';
  const replySplit = m.parentCount != null
    ? `<div class="nl-live-stat-sub nl-live-stat-sub--breakdown nl-video-stat-reply-split">コメント ${esc(fmt(m.parentCount))} 件・返信 ${esc(fmt(m.replyCount))} 件</div>`
    : '';
  return (
    `<div class="nl-live-stat-cards" ${VIDEO_TOP_STATS_ATTR}="1" role="group" aria-label="この動画の数字">` +
    `<div class="nl-live-stat-card nl-live-stat-card--comments" title="${chatOnly ? 'この配信のチャットを、このPCに記録した件数です。' : 'この動画のページから、いま読み込んだコメントの件数です。'}">` +
    `<img class="nl-live-stat-icon" src="images/yukkuri-charactore-english/link/link-yukkuri-smile-mouth-open.png" alt="" decoding="async" />` +
    `<div class="nl-live-stat-label">記録</div>` +
    (chatOnly && videoLoadState(card).state !== 'stopped' ? '' : videoLoadStateHtml(card, m)) +
    `<div class="nl-live-stat-value${m.recorded == null && !chatOnly ? ' is-placeholder' : ''}">${esc(fmt(chatOnly ? m.chatRecorded : m.recorded))}</div>` +
    `<div class="nl-live-stat-unit">${chatOnly ? '件のチャット' : unit}</div>` +
    replySplit +
    chatNote +
    official +
    recordedProgress(card, m) +
    `</div>` +
    `<div class="nl-live-stat-card nl-live-stat-card--concurrent" title="${esc(second.title)}">` +
    `<img class="nl-live-stat-icon" src="images/yukkuri-charactore-english/konta/kitsune-yukkuri-smile-mouth-open.png" alt="" decoding="async" />` +
    `<div class="nl-live-stat-label">${esc(second.label)}</div>` +
    `<div class="nl-live-stat-value${second.value == null ? ' is-placeholder' : ''}">${esc(typeof second.value === 'string' ? second.value : fmt(second.value))}</div>` +
    `<div class="nl-live-stat-unit">${second.unit}</div>` +
    `</div>` +
    `<div class="nl-official-nico-stats__row" role="group" aria-label="この動画の公式の数字">` +
    m.chips.filter((c) => c !== likes).map((c) => chip(c.key, c.label, c.value, c.unit, c.title)).join('') +
    `</div>` +
    `</div>`
  );
}

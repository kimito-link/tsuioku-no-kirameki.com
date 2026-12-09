/**
 * supportersGiftsSection.js — マーケレポートの章「応援者とギフト(誰がどんなコメントをして・どんなギフトを出したか)」(2026-10-20)。
 *
 * 背景: ユーザー要望「以前の HTML レポートにあった、誰がどんなコメントをして、どんなアイテム・ギフトを出したかを復活させたい」。
 *   調査の結果、HTML レポートにユーザー別のコメント本文+ギフト明細の章が出荷されたことは一度も無かった(死蔵 lib のみ)。
 *   ギフトの「誰が・何を・いくら」は『ギフト投げ履歴』(200行上限)に、コメントは時系列の一覧(先頭80件)にあるだけで、
 *   【人ごとに両方を並べて見る】ものが無かった。この章でユーザーごとにまとめ、`<details>` で畳んで全員分を載せる。
 *
 * 規律:
 *   - 入力は全件(マーケの分析入力は v0.1.1708 から全件)。表示の切りは下の定数だけ・切った分は注記する(黙って切らない)。
 *   - 共有モード(maskShare=true)では、名前・サムネ・コメント本文・アイテムの個別行を出さず、件数と pt だけ(伏せ字の既存方針)。
 *   - AGENTS §3.5: 応援者は主役(サムネ・ID・名前・リンクをセットで出す)・匿名は匿名として識別できる形。ローカル保存の HTML のみ(外部送信なし)。
 *   - HTML 化する文字列はすべて escapeHtml を通す(コメント本文・アイテム名・名前は第三者の入力)。
 *   - 時点(capturedAt)の解釈は自前でせず timeAuthority.js の toEpochMs に委ねる(timeAuthorityRegistry の規律)。
 *
 * @module supportersGiftsSection
 */
import { classifyCommentEmotion, MOOD_THERMO_CSS } from './commentEmotionHeatmap.js';
import { escapeHtml } from './htmlEscape.js';
import { moodLeanOf, MOOD_PERSON_MIN_COMMENTS } from './moodPeople.js';
import { giftLedgerSenderKey } from './marketingGiftThrowLedger.js';
import { toEpochMs } from './timeAuthority.js';

/**
 * 1人あたりに載せるコメント本文の最大件数(超えた分は「ほか N 件」と注記。件数そのものは実数)。
 * v0.1.1908: 1000→200(マーケHTMLを軽く)。全部の本文は「コメント記録」の章(全文検索・ユーザー別)にある。
 */
export const SUPPORTERS_GIFTS_MAX_COMMENTS_PER_USER = 200;
/** ギフトを出していない(コメントだけの)人を載せる最大人数(ギフトを出した人は必ず載せる)。 */
export const SUPPORTERS_GIFTS_MAX_COMMENT_ONLY_USERS = 300;
/** 開いた状態で出す上位の人数。 */
export const SUPPORTERS_GIFTS_OPEN_TOP = 10;
/** 一覧に最初から並べる人数。残りは「残り N 人」に畳む(畳んだ中のサムネは開くまで描かれない=スクロールが重くならない)。 */
export const SUPPORTERS_GIFTS_VISIBLE = 50;

/** 人ごとの赤・青のゲージを出す最低の件数(正本 moodPeople.js)。 */
export const SUPPORTERS_MOOD_MIN_COMMENTS = MOOD_PERSON_MIN_COMMENTS;

/**
 * 人ごとの気持ちの傾き(2026-12-08 りんく「その人がどれだけポジティブなコメントをしたか」)。判定は moodLeanOf。
 * @param {{ commentCount?: number, moodKinds?: Record<string, number> }} row
 */
export function supporterMoodOf(row) {
  return row ? moodLeanOf(row.moodKinds, Number(row.commentCount) || 0) : null;
}

/** 章専用の CSS(マーケの CSS 文字列へ連結する)。 */
export const SUPPORTERS_GIFTS_CSS = `
.mkt-sg-list{display:flex;flex-direction:column;gap:6px}
.mkt-sg{border:1px solid #334155;border-radius:8px;background:#0f172a;color:#e2e8f0}
.mkt-sg>summary{cursor:pointer;padding:8px 10px;display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.mkt-sg>summary:hover{background:#162033}
.mkt-sg-rest>summary{cursor:pointer;color:#93c5fd;padding:8px 2px}
.mkt-sg a{color:#7dd3fc}
.mkt-sg__rank{font-weight:700;min-width:2.2em;color:#fbbf24}
.mkt-sg__meta{color:#aab6c8;font-size:.92em}
.mkt-sg__body{padding:4px 12px 10px}
.mkt-sg__body h4{margin:8px 0 4px;font-size:.95em;color:#cbd5e1}
.mkt-sg__table{width:100%;border-collapse:collapse;font-size:.92em;color:#e2e8f0}
.mkt-sg__table th{color:#94a3b8;font-weight:600}
.mkt-sg__table th,.mkt-sg__table td{padding:3px 6px;text-align:left;border-bottom:1px solid #334155;vertical-align:top;word-break:break-word}
.mkt-sg__time{white-space:nowrap;color:#94a3b8}
.mkt-sg__more{color:#94a3b8;font-size:.9em}
.mkt-sg-search{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:.4rem 0 .8rem}
.mkt-sg-search input{flex:1 1 260px;min-width:0;padding:8px 10px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;font-size:.95rem}
.mkt-sg-search input:focus{outline:2px solid #38bdf8;border-color:#38bdf8}
.mkt-sg-search__result{color:#aab6c8;font-size:.85rem}
.mkt-sg__mood{display:inline-flex;align-items:center;gap:6px;font-size:.88em;font-weight:700}
.mkt-sg__gauge{position:relative;display:inline-block;width:72px;height:6px;border-radius:99px}
.mkt-sg__gauge i{position:absolute;top:-3px;width:3px;height:12px;margin-left:-1.5px;border-radius:2px;background:#fff;box-shadow:0 0 0 1px rgb(0 0 0 / 60%)}
.mkt-sg__mood.is-pos{color:#f2545b}
.mkt-sg__mood.is-neg{color:#7ea8f5}
.mkt-sg__mood.is-mid{color:#aab6c8}
.mkt-sg-moodsum{margin:.2rem 0 .8rem;padding:.6rem .8rem;border:1px solid #334155;border-radius:8px;background:#0f172a;color:#e2e8f0;line-height:1.6}
.mkt-sg-moodsum b.is-pos{color:#f2545b}
.mkt-sg-moodsum b.is-neg{color:#7ea8f5}
@media print{.mkt-sg,.mkt-sg__table{background:#fff;color:#111}.mkt-sg__table th,.mkt-sg__table td{border-bottom-color:#ccc}.mkt-sg__meta,.mkt-sg__time,.mkt-sg__more,.mkt-sg__body h4,.mkt-sg__table th{color:#333}.mkt-sg-search{display:none}}
`;

/**
 * v0.1.1908: コメントの表は【開いたときに作る】。本文は <script type="application/json" id="mktSgData"> に
 * {人の番号: [[時刻, 本文], ...]} で入れておき、<details> を開いた瞬間に tbody を組み立てる。
 * (旧: 全員分の表を最初から HTML に並べていた=実ファイルで要素 38,000・1.5MB。閉じていても DOM は作られる。)
 * 開いた状態で始まる上位の人は、読み込み直後にこの script が組み立てる。
 */
const SUPPORTERS_GIFTS_LAZY_SCRIPT = `<script>
(function () {
  var list = document.getElementById('mktSgList');
  var dataEl = document.getElementById('mktSgData');
  if (!list || !dataEl) return;
  var data = {};
  try { data = JSON.parse(dataEl.textContent || '{}') || {}; } catch (e) { data = {}; }
  function build(d) {
    if (!d || d.getAttribute('data-sg-built') === '1') return;
    var key = d.getAttribute('data-sg');
    var tb = d.querySelector('tbody[data-sg-cm]');
    var rows = key != null ? data[key] : null;
    if (!tb || !rows) return;
    d.setAttribute('data-sg-built', '1');
    var frag = document.createDocumentFragment();
    for (var i = 0; i < rows.length; i++) {
      var tr = document.createElement('tr');
      var t = document.createElement('td');
      t.className = 'mkt-sg__time';
      t.textContent = rows[i][0];
      var b = document.createElement('td');
      b.textContent = rows[i][1];
      tr.appendChild(t);
      tr.appendChild(b);
      frag.appendChild(tr);
    }
    tb.appendChild(frag);
  }
  window.__mktSgBuild = build;
  window.__mktSgData = data;
  var items = list.querySelectorAll('details.mkt-sg[data-sg]');
  for (var k = 0; k < items.length; k++) {
    if (items[k].open) build(items[k]);
    items[k].addEventListener('toggle', function () { if (this.open) build(this); });
  }
})();
</script>`;

/**
 * 検索窓の動き(外部送信なし・入力は端末内で絞り込むだけ)。
 * 名前・ID・コメント本文・ギフトのアイテムのどれかに含まれる人だけ残し、その人の表では一致した行だけ残す。
 * 空に戻せば元に戻る(開閉も戻す)。textContent は初回に1度だけ読んで控える(入力のたびにDOMを読まない)。
 */
const SUPPORTERS_GIFTS_SEARCH_SCRIPT = `<script>
(function () {
  var input = document.getElementById('mktSgSearch');
  var result = document.getElementById('mktSgSearchResult');
  var list = document.getElementById('mktSgList');
  if (!input || !result || !list) return;
  var items = Array.prototype.slice.call(list.querySelectorAll('details.mkt-sg'));
  var rest = list.querySelector('details.mkt-sg-rest');
  var restWasOpen = !!(rest && rest.open);
  var hays = null;
  var wasOpen = items.map(function (d) { return d.hasAttribute('open'); });
  var timer = 0;
  function norm(s) { return String(s || '').toLowerCase(); }
  function apply() {
    var q = norm(input.value).trim();
    var rows = list.querySelectorAll('tbody tr');
    if (rest) rest.open = q ? true : restWasOpen;
    if (!q) {
      items.forEach(function (d, i) { d.hidden = false; if (wasOpen[i]) d.setAttribute('open', ''); else d.removeAttribute('open'); });
      for (var r = 0; r < rows.length; r++) rows[r].hidden = false;
      result.textContent = '';
      return;
    }
    if (!hays) hays = items.map(function (d) {
      var extra = '';
      var key = d.getAttribute('data-sg');
      var rows = key != null && window.__mktSgData ? window.__mktSgData[key] : null;
      if (rows && d.getAttribute('data-sg-built') !== '1') for (var j = 0; j < rows.length; j++) extra += ' ' + rows[j][1];
      return norm(d.textContent + extra);
    });
    var hit = 0;
    items.forEach(function (d, i) {
      var ok = hays[i].indexOf(q) >= 0;
      d.hidden = !ok;
      if (!ok) return;
      hit++;
      if (window.__mktSgBuild) window.__mktSgBuild(d);
      d.setAttribute('open', '');
      var sm = d.querySelector('summary');
      var summaryHit = norm(sm ? sm.textContent : '').indexOf(q) >= 0;
      var trs = d.querySelectorAll('tbody tr');
      for (var k = 0; k < trs.length; k++) trs[k].hidden = !summaryHit && norm(trs[k].textContent).indexOf(q) < 0;
    });
    result.textContent = hit + '名が一致(全' + items.length + '名)';
  }
  input.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(apply, 150);
  });
})();
</script>`;

const NUMERIC_UID = /^\d{1,18}$/;

/** @param {unknown} v */
const str = (v) => String(v == null ? '' : v).trim();

/**
 * コメント側の userId から、ギフト側の giftLedgerSenderKey と合流できるキーを作る。
 * @param {string} uid
 */
function commentUserKey(uid) {
  return NUMERIC_UID.test(uid) ? `uid:${uid}` : uid;
}

/** @type {Intl.DateTimeFormat|null} */
let clockJstFormat = null;

/**
 * @param {number} ms
 * @returns {string} JST の HH:mm:ss(不正なら —)
 */
export function formatClockJst(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return '—';
  try {
    // 書式は1つだけ作って使い回す(コメントごとに作ると、数万件で遅い PC が数秒固まる)。
    clockJstFormat ||= new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    return clockJstFormat.format(new Date(n));
  } catch {
    return '—';
  }
}

/**
 * @typedef {{
 *   userKey: string, userId: string, label: string, avatarUrl: string,
 *   commentCount: number, comments: { at: number, text: string }[], commentsOmitted: number,
 *   moodKinds: Record<string, number>,
 *   giftCount: number, giftPoints: number,
 *   gifts: { timeLabel: string, itemName: string, points: number, thumbnailUrl: string, _sort?: number }[]
 * }} SupportersGiftsRow
 */

/**
 * ユーザーごとに コメント+ギフト をまとめる(純関数)。
 * @param {{
 *   comments?: readonly unknown[]|null,
 *   giftRows?: readonly unknown[]|null,
 *   broadcasterUserId?: string
 * }|null|undefined} input
 * @returns {SupportersGiftsRow[]} ギフト pt 降順→コメント件数降順。非列挙の omittedUsers=載せなかったコメントだけの人数。
 */
export function buildSupportersGiftsRows(input) {
  const comments = Array.isArray(input?.comments) ? input.comments : [];
  const giftRows = Array.isArray(input?.giftRows) ? input.giftRows : [];
  const bcUid = str(input?.broadcasterUserId);
  /** @type {Map<string, SupportersGiftsRow>} */
  const map = new Map();
  /** @param {string} key @param {string} userId */
  const ensure = (key, userId) => {
    let row = map.get(key);
    if (!row) {
      row = {
        userKey: key,
        userId,
        label: '',
        avatarUrl: '',
        commentCount: 0,
        comments: [],
        commentsOmitted: 0,
        moodKinds: {},
        giftCount: 0,
        giftPoints: 0,
        gifts: []
      };
      map.set(key, row);
    }
    return row;
  };

  for (const raw of comments) {
    const e = /** @type {Record<string, unknown>} */ (raw || {});
    const uid = str(e.userId);
    const text = str(e.text);
    if (!uid || !text) continue;
    if (bcUid && uid === bcUid) continue;
    const row = ensure(commentUserKey(uid), uid);
    row.commentCount += 1;
    const nick = str(e.nickname);
    if (nick && (!row.label || nick.length > row.label.length)) row.label = nick;
    const av = str(e.avatarUrl);
    if (av && /^https?:\/\//.test(av)) row.avatarUrl = av;
    row.comments.push({ at: toEpochMs(e.capturedAt), text });
    const kind = classifyCommentEmotion(text).kind;
    row.moodKinds[kind] = (row.moodKinds[kind] || 0) + 1;
  }

  for (const raw of giftRows) {
    const r = /** @type {any} */ (raw || {});
    const points = Number(r.points) || 0;
    if (!(points > 0)) continue;
    const key = giftLedgerSenderKey(r);
    const row = ensure(key, str(r.userId));
    row.giftCount += 1;
    row.giftPoints += points;
    const sender = str(r.senderLabel);
    if (sender && !row.label) row.label = sender;
    const av = str(r.senderAvatarUrl);
    if (av && !row.avatarUrl && /^https?:\/\//.test(av)) row.avatarUrl = av;
    row.gifts.push({
      timeLabel: str(r.timeLabel) || '—',
      itemName: str(r.itemName) || '（名称未取得）',
      points,
      thumbnailUrl: str(r.thumbnailUrl),
      _sort: Number(r.sortKey) || 0
    });
  }

  const all = [...map.values()];
  for (const row of all) {
    row.comments.sort((a, b) => a.at - b.at);
    if (row.comments.length > SUPPORTERS_GIFTS_MAX_COMMENTS_PER_USER) {
      row.commentsOmitted = row.comments.length - SUPPORTERS_GIFTS_MAX_COMMENTS_PER_USER;
      row.comments = row.comments.slice(0, SUPPORTERS_GIFTS_MAX_COMMENTS_PER_USER);
    }
    row.gifts.sort((a, b) => (a._sort || 0) - (b._sort || 0));
    for (const gft of row.gifts) delete gft._sort;
  }
  all.sort((a, b) => b.giftPoints - a.giftPoints || b.commentCount - a.commentCount || (a.userKey < b.userKey ? -1 : a.userKey > b.userKey ? 1 : 0));

  const gifted = all.filter((r) => r.giftCount > 0);
  const commentOnly = all.filter((r) => r.giftCount === 0);
  const keptCommentOnly = commentOnly.slice(0, SUPPORTERS_GIFTS_MAX_COMMENT_ONLY_USERS);
  const out = [...gifted, ...keptCommentOnly];
  out.sort((a, b) => b.giftPoints - a.giftPoints || b.commentCount - a.commentCount || (a.userKey < b.userKey ? -1 : a.userKey > b.userKey ? 1 : 0));
  Object.defineProperty(out, 'omittedUsers', { value: commentOnly.length - keptCommentOnly.length, enumerable: false });
  return out;
}

/**
 * <script type="application/json"> に入れても閉じタグ・HTML として解釈されない JSON 文字列。
 * 本文は第三者の入力なので < と、JS で行末扱いになる U+2028/2029 を逃がす。
 * @param {unknown} value
 */
export function supportersGiftsJsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/**
 * 「ポジティブ寄りの人」「ネガティブ寄りの人」を名前で数人ずつ(あとで分かる・大事にできる)。
 * 赤・青の言葉はりんくの決定どおり。「要注意」のような決めつけの言葉は使わない。
 * @param {SupportersGiftsRow[]} list
 */
function supportersMoodSummaryHtml(list) {
  /** @type {{ row: SupportersGiftsRow, mood: NonNullable<ReturnType<typeof supporterMoodOf>> }[]} */
  const rated = [];
  for (const row of list) {
    const mood = supporterMoodOf(row);
    if (mood) rated.push({ row, mood });
  }
  if (!rated.length) return '';
  const names = (/** @type {typeof rated} */ xs) => xs.slice(0, 5).map((x) => escapeHtml(x.row.label || x.row.userId || x.row.userKey)).join('、');
  const pos = rated.filter((x) => x.mood.lean === 'pos').sort((a, b) => b.mood.temp - a.mood.temp || b.mood.pos - a.mood.pos);
  const neg = rated.filter((x) => x.mood.lean === 'neg').sort((a, b) => a.mood.temp - b.mood.temp || b.mood.neg - a.mood.neg);
  const line = (/** @type {typeof rated} */ xs, /** @type {string} */ cls, /** @type {string} */ word) => `<b class="${cls}">${word} ${fmt(xs.length)}名</b>${xs.length ? `(${names(xs)}${xs.length > 5 ? ' ほか' : ''})` : ''}`;
  return `<p class="mkt-sg-moodsum">${line(pos, 'is-pos', 'ポジティブ寄りの人')}<br>${line(neg, 'is-neg', 'ネガティブ寄りの人')}<br><span class="mkt-sg__more">コメントが${SUPPORTERS_MOOD_MIN_COMMENTS}件以上の${fmt(rated.length)}名を、言葉の目安で数えています。いじりや冗談もネガティブに入ることがあります。</span></p>`;
}

/** @param {number} n */
const fmt = (n) => Number(n || 0).toLocaleString('ja-JP');

/**
 * 章の HTML(畳める)。
 * @param {SupportersGiftsRow[]} rows buildSupportersGiftsRows の戻り
 * @param {{
 *   maskShare?: boolean,
 *   renderIdentity?: (row: SupportersGiftsRow) => { thumbCell: string, accountHtml: string, idHtml: string },
 *   openTop?: number,
 *   unit?: string
 * }} [opts]
 * @returns {string}
 */
export function sectionSupportersGiftsHtml(rows, opts = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const mask = opts.maskShare === true;
  const openTop = Number.isFinite(opts.openTop) ? Math.max(0, Number(opts.openTop)) : SUPPORTERS_GIFTS_OPEN_TOP;
  // ギフトの単位(TikTok・ミクチャはコイン、Twitch は Bits など)。無ければニコ生の pt
  const unit = String(opts.unit || '').trim() || 'pt';
  const head = `<h2>応援者とギフト（誰がどんなコメントをして・どんなギフトを出したか）</h2>`;
  if (!list.length) {
    return `<section class="mkt-section" id="mkt-supporters-gifts">
${head}
<p class="mkt-note">この配信のコメント・ギフトの記録がありません。</p>
</section>`;
  }
  const omittedUsers = Number(/** @type {any} */ (list).omittedUsers) || 0;
  const giftedUsers = list.filter((r) => r.giftCount > 0).length;
  const totalPts = list.reduce((n, r) => n + r.giftPoints, 0);
  const totalComments = list.reduce((n, r) => n + r.commentCount, 0);
  const note =
    `<p class="mkt-note">応援者ごとに、コメントとギフトをまとめています(畳んであります。上位${openTop}人は開いています)。` +
    ` <strong>${escapeHtml(`${fmt(list.length)}名(うちギフト ${fmt(giftedUsers)}名)・コメント ${fmt(totalComments)}件・ギフト合計 ${fmt(totalPts)} ${unit}`)}</strong>` +
    (omittedUsers > 0 ? ` ギフトを出していない方のうち、コメントの少ない ${fmt(omittedUsers)}名は省略しています。` : '') +
    (mask ? ' 共有モード(伏せ字)のため、名前・コメント本文・アイテムの内訳は出していません。' : '') +
    `</p>`;

  /** @type {Record<string, [string, string][]>} 開いたときに作るコメント表の中身(人の番号→[時刻, 本文])。 */
  const lazyComments = {};
  const items = list.map((row, i) => {
    const meta = `<span class="mkt-sg__meta">コメント ${fmt(row.commentCount)} 件${row.giftCount > 0 ? ` ／ ギフト ${fmt(row.giftCount)} 回・${fmt(row.giftPoints)} ${escapeHtml(unit)}` : ''}</span>`;
    // 共有用に伏せるときは、人ごとの赤・青は出さない(人を外に向けて評価しない)
    if (mask) {
      return `<div class="mkt-sg mkt-sg--mask"><div class="mkt-sg__summary" style="padding:8px 10px"><span class="mkt-sg__rank">#${i + 1}</span> ${meta}</div></div>`;
    }
    const idc = typeof opts.renderIdentity === 'function'
      ? opts.renderIdentity(row)
      : { thumbCell: '', accountHtml: escapeHtml(row.label || row.userKey), idHtml: escapeHtml(row.userId) };
    const giftsHtml = row.gifts.length
      ? `<h4>ギフト(${fmt(row.gifts.length)}回)</h4><table class="mkt-sg__table"><thead><tr><th>時刻</th><th>アイテム</th><th>${escapeHtml(unit)}</th></tr></thead><tbody>${row.gifts
          .map((g) => `<tr><td class="mkt-sg__time">${escapeHtml(g.timeLabel)}</td><td>${escapeHtml(g.itemName)}</td><td>${fmt(g.points)} ${escapeHtml(unit)}</td></tr>`)
          .join('')}</tbody></table>`
      : '';
    if (row.comments.length) lazyComments[String(i)] = row.comments.map((cm) => [formatClockJst(cm.at), cm.text]);
    const commentsHtml = row.comments.length
      ? `<h4>コメント(${fmt(row.commentCount)}件)</h4><table class="mkt-sg__table"><thead><tr><th>時刻</th><th>コメント</th></tr></thead><tbody data-sg-cm></tbody></table>${row.commentsOmitted > 0 ? `<p class="mkt-sg__more">ほか ${fmt(row.commentsOmitted)} 件(長いため省略。件数は実数です。全部は「コメント記録」の章にあります)</p>` : ''}`
      : '';
    const mood = supporterMoodOf(row);
    const moodHtml = mood
      ? ` <span class="mkt-sg__mood is-${mood.lean}" title="${escapeHtml(`ポジティブ ${mood.pos}件・ネガティブ ${mood.neg}件`)}"><span class="mkt-sg__gauge" style="background:${MOOD_THERMO_CSS}"><i style="left:${Math.round((mood.temp + 1) * 500) / 10}%"></i></span>${escapeHtml(mood.label)}</span>`
      : '';
    return `<details class="mkt-sg" data-sg="${i}"${mood ? ` data-mood="${mood.lean}"` : ''}${i < openTop ? ' open' : ''}><summary><span class="mkt-sg__rank">#${i + 1}</span>${idc.thumbCell} ${idc.accountHtml} ${idc.idHtml} ${meta}${moodHtml}</summary><div class="mkt-sg__body">${giftsHtml}${commentsHtml}</div></details>`;
  });

  const searchBox = mask
    ? ''
    : `<div class="mkt-sg-search"><input type="search" id="mktSgSearch" placeholder="コメント・名前・ID・ギフトのアイテムを検索" aria-label="応援者とギフトの検索" autocomplete="off"><span class="mkt-sg-search__result" id="mktSgSearchResult" aria-live="polite"></span></div>`;
  return `<section class="mkt-section" id="mkt-supporters-gifts">
${head}
${note}
${mask ? '' : supportersMoodSummaryHtml(list)}
${searchBox}
<div class="mkt-sg-list" id="mktSgList">
${items.slice(0, SUPPORTERS_GIFTS_VISIBLE).join('\n')}
${items.length > SUPPORTERS_GIFTS_VISIBLE ? `<details class="mkt-sg-rest"><summary>残り ${fmt(items.length - SUPPORTERS_GIFTS_VISIBLE)}人を見る</summary>\n${items.slice(SUPPORTERS_GIFTS_VISIBLE).join('\n')}\n</details>` : ''}
</div>
${mask ? '' : `<script type="application/json" id="mktSgData">${supportersGiftsJsonForScript(lazyComments)}</script>${SUPPORTERS_GIFTS_LAZY_SCRIPT}${SUPPORTERS_GIFTS_SEARCH_SCRIPT}`}
</section>`;
}

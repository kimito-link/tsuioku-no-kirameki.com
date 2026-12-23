/**
 * pendingChangelog.js — 版番号を「master へマージした直後」に決めるための純関数（v0.1.2373 で導入）。
 *
 * ■ なぜ（2026-12-04 りんく指示）
 *   機能 PR ごとに版を上げると、並行している PR どうしが同じ版を取り合い、
 *   マージのたびに「振り直し → 全ゲートやり直し」が起きていた（#836/#843/WIRE で 2 回）。
 *   そこで機能 PR は版を上げず、ユーザー向けの短いメモ（.pending-changelog/*.md）だけを置く。
 *   master に入った直後に Actions（release-on-master.yml）がメモを集めて、次の 0.1.N を 1 回だけ付ける。
 *
 * ■ この部品の責務
 *   - メモの読み取りと検査（changelog の既存ルールをそのまま使う。新しい基準は作らない）
 *   - 複数のメモを 1 版にまとめる
 *   - package / manifest / changelog / LP の書き換え（文字列 → 文字列。ファイルには触らない）
 *   - PR の版ポリシー判定（check-pr-version-policy.mjs が呼ぶ）
 *   ファイルの読み書き・git・子プロセスは呼び手（scripts/*.mjs）の仕事。
 *
 * ■ メモの書式（.pending-changelog/<好きな名前>.md。README.md は読まない）
 *   ---
 *   summary: 35 字以内の一言
 *   platforms: youtube, niconico   ← 任意。全サービス共通なら書かない。'all' は単独で
 *   ---
 *   - 20 字以上のユーザー向けの説明（開発者語・HTML を使わない）
 *   - …
 */
import { CHANGELOG_SUMMARY_MAX } from './changelogConsistency.js';
import { checkUserFacingChangelogNote, WHATS_NEW_ALL_PLATFORMS } from './whatsNewNotice.js';
import { PLATFORM_METRIC_IDS } from './platform/platformMetrics.js';

/** メモを置くディレクトリ（リポ直下からの相対）。 */
export const PENDING_DIR = '.pending-changelog';
/** スタックした PR（向き先が master 以外）を許すラベル。 */
export const LABEL_STACKED = 'stacked-pr';
/** 利用者に見える変化が無い PR（文書・テスト・CI だけ）をメモ必須から外すラベル。 */
export const LABEL_NO_CHANGELOG = 'no-changelog';
/** 版上げコミットの印。release-on-master.yml はこの印のあるコミットでは動かない。 */
export const RELEASE_COMMIT_MARK = '[release-bot]';
/**
 * GitHub Actions のボット。login も user id も GitHub が付ける（人間の PR では名乗れない）。
 * id は https://github.com/github-actions[bot] の固定値。
 */
export const RELEASE_BOT_LOGIN = 'github-actions[bot]';
export const RELEASE_BOT_USER_ID = 41898282;

/**
 * @typedef {{ summary: string, items: string[], platforms?: string[] }} PendingNote
 * @typedef {{ name: string, text: string }} PendingNoteFile
 */

/**
 * メモとして読むファイルか（README など説明用は除く）。
 * @param {string} name
 */
export function isPendingNoteFileName(name) {
  const base = String(name || '').split('/').pop() || '';
  return /\.md$/i.test(base) && !/^readme\.md$/i.test(base);
}

/**
 * platforms の検査（changelog.test.js の platformsViolation と同じ規則）。空文字＝合格。
 * @param {unknown} list
 */
export function platformsViolation(list) {
  if (!Array.isArray(list)) return '配列でない';
  if (list.length === 0) return '空（全サービス共通なら書かない）';
  if (new Set(list).size !== list.length) return '重なりがある';
  if (list.includes(WHATS_NEW_ALL_PLATFORMS)) return list.length === 1 ? '' : '全サービス向けの印(all)をほかの ID と並べている';
  const unknown = list.filter((id) => !PLATFORM_METRIC_IDS.includes(id));
  return unknown.length ? `知らない ID: ${unknown.join(', ')}` : '';
}

/**
 * メモ 1 件を読む。
 * @param {string} text
 * @returns {{ note: PendingNote | null, violations: string[] }}
 */
export function parsePendingNote(text) {
  const src = String(text ?? '').replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(src);
  if (!m) return { note: null, violations: ['先頭に --- で囲んだ summary の欄が無い'] };
  /** @type {Record<string, string>} */
  const head = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([a-zA-Z]+)\s*:\s*(.*)$/.exec(line.trim());
    if (kv) head[kv[1].toLowerCase()] = kv[2].trim();
  }
  const items = m[2]
    .split('\n')
    .map((l) => /^\s*-\s+(.*)$/.exec(l))
    .filter(Boolean)
    .map((mm) => /** @type {RegExpExecArray} */ (mm)[1].trim());
  /** @type {PendingNote} */
  const note = { summary: head.summary || '', items };
  if ('platforms' in head) {
    note.platforms = head.platforms.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return { note, violations: checkPendingNote(note) };
}

/** @param {PendingNote} note */
export function checkPendingNote(note) {
  const violations = [...checkUserFacingChangelogNote(note)];
  if (note.summary.length > CHANGELOG_SUMMARY_MAX) {
    violations.push(`summary が ${CHANGELOG_SUMMARY_MAX} 字を超えている（${note.summary.length} 字）`);
  }
  if (note.platforms !== undefined) {
    const v = platformsViolation(note.platforms);
    if (v) violations.push(`platforms: ${v}`);
  }
  return violations;
}

/**
 * 複数のメモを 1 版にまとめる。名前順（＝決まった順）に並べ、一言は先頭のメモ、項目はすべて。
 * platforms: どれか 1 件でも「全サービス共通(書かない)」なら書かない。次に 'all' があれば ['all']。残りは和集合。
 * @param {PendingNoteFile[]} files
 * @returns {{ entry: PendingNote | null, used: string[], violations: string[] }}
 */
export function combinePendingNotes(files) {
  const sorted = [...files].filter((f) => isPendingNoteFileName(f.name)).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  /** @type {string[]} */
  const violations = [];
  /** @type {PendingNote[]} */
  const notes = [];
  for (const f of sorted) {
    const r = parsePendingNote(f.text);
    if (r.violations.length || !r.note) violations.push(...r.violations.map((v) => `${f.name}: ${v}`));
    else notes.push(r.note);
  }
  if (violations.length || notes.length === 0) return { entry: null, used: sorted.map((f) => f.name), violations };
  /** @type {PendingNote} */
  const entry = { summary: notes[0].summary, items: notes.flatMap((n) => n.items) };
  if (notes.every((n) => n.platforms)) {
    const all = notes.flatMap((n) => /** @type {string[]} */ (n.platforms));
    entry.platforms = all.includes(WHATS_NEW_ALL_PLATFORMS) ? [WHATS_NEW_ALL_PLATFORMS] : [...new Set(all)];
  }
  return { entry, used: sorted.map((f) => f.name), violations };
}

/**
 * 0.1.N → 0.1.(N+1)。形が違えば投げる（勝手に直さない）。
 * @param {string} version
 */
export function nextVersion(version) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version));
  if (!m) throw new Error(`版番号の形が違う: ${version}`);
  return `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
}

/** 日本時間の YYYY-MM-DD。 */
export function jstDate(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * package.json / manifest.json の最初の "version" を差し替える（整形は崩さない）。
 * @param {string} text
 * @param {string} version
 */
export function applyVersionJson(text, version) {
  let hit = false;
  const out = String(text).replace(/("version"\s*:\s*")\d+\.\d+\.\d+(")/, (_, a, b) => {
    hit = true;
    return a + version + b;
  });
  if (!hit) throw new Error('"version" が見つからない');
  return out;
}

/** @param {string} t */
const jsStr = (t) => `'${String(t).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
/** @param {string} t */
const htmlText = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * changelog.js の先頭に 1 版を差し込む（20 版を超えた分は split-changelog.mjs が archive へ移す）。
 * @param {string} text changelog.js の中身
 * @param {{ version: string, date: string } & PendingNote} e
 */
export function insertChangelogEntry(text, e) {
  const src = String(text);
  const nl = src.includes('\r\n') ? '\r\n' : '\n';
  const head = 'export const EXTENSION_CHANGELOG = Object.freeze([';
  const i = src.indexOf(head);
  if (i < 0) throw new Error('EXTENSION_CHANGELOG が見つからない');
  const j = src.indexOf('  Object.freeze({', i + head.length);
  if (j < 0) throw new Error('changelog の先頭エントリが見つからない');
  const lines = ['  Object.freeze({', `    version: '${e.version}',`, `    date: '${e.date}',`, `    summary: ${jsStr(e.summary)},`];
  if (e.platforms) lines.push(`    platforms: Object.freeze([${e.platforms.map(jsStr).join(', ')}]),`);
  lines.push('    items: Object.freeze([', ...e.items.map((t) => `      ${jsStr(t)},`), '    ]),', '  }),');
  return src.slice(0, j) + lines.join(nl) + nl + src.slice(j);
}

/**
 * LP（tsuioku-no-kirameki/index.html）の版表示をそろえる。
 * 「新しくなったこと」の箱・直近の一覧（前の版を先頭へ、末尾を 1 つ落とす）・フッター・meta 3 か所。
 * 全履歴とアンカーは changelog.html（npm run build が作り直す）にあり、ここでは消さない。
 * @param {string} text
 * @param {{ version: string } & PendingNote} e
 */
export function updateLpIndex(text, e) {
  let s = String(text);
  const nl = s.includes('\r\n') ? '\r\n' : '\n';
  const oldM = /data-whats-new-version="(\d+\.\d+\.\d+)"/.exec(s);
  if (!oldM) throw new Error('LP に data-whats-new-version が無い');
  const old = oldM[1];
  const sumM = /<span data-whats-new-summary>([\s\S]*?)<\/span>/.exec(s);
  if (!sumM) throw new Error('LP に data-whats-new-summary が無い');
  const oldSummary = sumM[1];
  /**
   * 1 か所だけ置き換える。見つからなければ投げる（黙って半端に書かない）。
   * @param {RegExp} re
   * @param {(m: RegExpExecArray) => string} fn
   * @param {string} what
   */
  const must = (re, fn, what) => {
    const m = re.exec(s);
    if (!m) throw new Error(`LP の ${what} が見つからない`);
    s = s.slice(0, m.index) + fn(m) + s.slice(m.index + m[0].length);
  };
  const v = e.version;
  must(/data-whats-new-version="\d+\.\d+\.\d+"/, () => `data-whats-new-version="${v}"`, '箱の版');
  must(/(<a class="lp-whats-new-box__ver" href="\/changelog\.html#v)\d+\.\d+\.\d+("><strong>v)\d+\.\d+\.\d+(<\/strong><\/a>)/, (m) => m[1] + v + m[2] + v + m[3], '箱の版リンク');
  must(/<span data-whats-new-summary>[\s\S]*?<\/span>/, () => `<span data-whats-new-summary>${htmlText(e.summary)}</span>`, '箱の一言');
  must(/(<ul class="lp-whats-new-box__items" data-whats-new-items>)([\s\S]*?)(\s*<\/ul>)/, (m) => {
    const ind = /\n([ \t]*)<li>/.exec(m[2].replace(/\r\n/g, '\n'))?.[1] ?? '          ';
    return m[1] + e.items.map((t) => `${nl}${ind}<li>${htmlText(t)}</li>`).join('') + m[3];
  }, '箱の項目');
  must(/(<ul class="lp-whats-new-recent">)([\s\S]*?)(\s*<\/ul>)/, (m) => {
    const lis = m[2].match(/\r?\n[ \t]*<li data-whats-new-recent=[\s\S]*?<\/li>/g) || [];
    if (lis.length === 0) throw new Error('LP の直近一覧が空');
    const ind = /\n([ \t]*)/.exec(lis[0])?.[1] ?? '';
    const add = `${nl}${ind}<li data-whats-new-recent="${old}"><a href="/changelog.html#v${old}"><strong>v${old}</strong></a> ${oldSummary}</li>`;
    return m[1] + add + lis.slice(0, -1).join('') + m[3];
  }, '直近一覧');
  must(/(data-part="footer"[^>]*?data-version=")\d+\.\d+\.\d+(")/, (m) => m[1] + v + m[2], 'フッターの版');
  // meta（description / JSON-LD / twitter:description / og:description）。先頭 80 行だけを見る。
  const lines = s.split('\n');
  for (let k = 0; k < Math.min(80, lines.length); k++) {
    const l = lines[k];
    if (l.includes(old) && /name="description"|softwareVersion|twitter:description|og:description/.test(l)) {
      lines[k] = l.split(old).join(v);
    }
  }
  return lines.join('\n');
}

/**
 * 版ファイルから版番号を取り出す（PR 判定用）。読めなければ null。
 * @param {{ packageJson?: string, manifestJson?: string, changelogJs?: string }} files
 * @returns {{ package: string|null, manifest: string|null, changelog: string|null }}
 */
export function readVersions({ packageJson, manifestJson, changelogJs }) {
  /** @param {string|undefined} t */
  const json = (t) => {
    try {
      return JSON.parse(String(t)).version ?? null;
    } catch {
      return null;
    }
  };
  const head = /export const EXTENSION_CHANGELOG = Object\.freeze\(\[\s*Object\.freeze\(\{\s*version:\s*'([^']+)'/.exec(String(changelogJs ?? ''));
  return { package: json(packageJson), manifest: json(manifestJson), changelog: head ? head[1] : null };
}

/**
 * 利用者に届くコードの変更か（メモが要るか）。テスト・dist・文書は数えない。
 * @param {string} p
 */
export function isUserFacingPath(p) {
  const f = String(p).replace(/\\/g, '/');
  if (/\.test\.[cm]?js$/.test(f) || /(^|\/)dist\//.test(f) || /\.md$/i.test(f)) return false;
  return /^src\//.test(f) || /^extension[^/]*\/(src\/|[^/]*\.(html|css|json)$)/.test(f);
}

/**
 * release-on-master が自分で開いた PR か。
 * 題名の印だけ、ラベルだけ、では通さない。作者は GitHub が付ける login と user id の両方。
 * @param {{ authorLogin?: unknown, authorId?: unknown, title?: unknown }} input
 */
export function isReleaseBotPullRequest(input) {
  const login = String(input?.authorLogin ?? '').trim();
  const id = Number(input?.authorId);
  const title = String(input?.title ?? '');
  return login === RELEASE_BOT_LOGIN && id === RELEASE_BOT_USER_ID && title.includes(RELEASE_COMMIT_MARK);
}

/**
 * 版を付けた時点の master と、今の master。違っても、検査を通したこの版はそのまま出す(publish-behind)。
 * 後から入った変更は次の回が次の版にまとめる。2026-12-22 まで、進むたびに捨てて先頭から取り直していたので、
 *   マージが続く日は版が何時間も付かなかった(#1709・#1716・#1724)。
 * @param {{ builtFromSha?: unknown, masterSha?: unknown }} input
 * @returns {{ action: 'publish' | 'publish-behind' | 'retry', reason: string }}
 */
export function planReleaseRetry(input) {
  const built = String(input?.builtFromSha ?? '').trim();
  const now = String(input?.masterSha ?? '').trim();
  if (!built || !now) return { action: 'retry', reason: 'sha が空なので先頭から取り直す' };
  if (built !== now) return { action: 'publish-behind', reason: 'master が進んだ。この版はそのまま出し、後から入った分は次の版にまとめる' };
  return { action: 'publish', reason: 'master は版を付けた位置のまま' };
}

/**
 * PR の版ポリシー判定。
 * @param {{
 *   baseRef: string,
 *   labels: string[],
 *   changedFiles: string[],
 *   baseVersions: { package: string|null, manifest: string|null, changelog: string|null },
 *   headVersions: { package: string|null, manifest: string|null, changelog: string|null },
 *   addedNotes: PendingNoteFile[],
 *   defaultBranch?: string,
 *   authorLogin?: string,
 *   authorId?: number | string,
 *   title?: string,
 * }} input
 * @returns {{ ok: boolean, violations: string[], notes: string[] }}
 */
export function judgePrVersionPolicy(input) {
  const def = input.defaultBranch || 'master';
  const labels = new Set(input.labels || []);
  /** @type {string[]} */
  const violations = [];
  /** @type {string[]} */
  const notes = [];
  if (isReleaseBotPullRequest(input)) {
    notes.push('release-bot 自身の PR なので版ポリシーの対象外。人間の PR は題名に印があっても対象のまま');
    return { ok: true, violations, notes };
  }
  if (input.baseRef !== def) {
    if (labels.has(LABEL_STACKED)) {
      notes.push(`向き先が ${input.baseRef}（${LABEL_STACKED} ラベルで許可）。master に向け直したときにもう一度検査する`);
      return { ok: true, violations, notes };
    }
    violations.push(`PR の向き先が ${def} ではなく ${input.baseRef}。重ねる必要があるときだけ ${LABEL_STACKED} ラベルを付ける`);
    return { ok: false, violations, notes };
  }
  for (const k of /** @type {const} */ (['package', 'manifest', 'changelog'])) {
    if (input.baseVersions[k] !== input.headVersions[k]) {
      violations.push(`${k} の版を PR で上げている（${input.baseVersions[k]} → ${input.headVersions[k]}）。版はマージ後に自動で付く。代わりに ${PENDING_DIR}/ にメモを置く`);
    }
  }
  const noteViolations = [];
  let validNotes = 0;
  for (const f of input.addedNotes || []) {
    if (!isPendingNoteFileName(f.name)) continue;
    const r = parsePendingNote(f.text);
    if (r.violations.length) noteViolations.push(...r.violations.map((v) => `${f.name}: ${v}`));
    else validNotes++;
  }
  violations.push(...noteViolations);
  const userFacing = (input.changedFiles || []).filter(isUserFacingPath);
  if (userFacing.length && validNotes === 0 && noteViolations.length === 0) {
    if (labels.has(LABEL_NO_CHANGELOG)) {
      notes.push(`利用者に届くファイルの変更があるが ${LABEL_NO_CHANGELOG} ラベルでメモを省略`);
    } else {
      violations.push(`利用者に届くファイル（${userFacing.slice(0, 3).join(', ')}${userFacing.length > 3 ? ' ほか' : ''}）を変えているのに ${PENDING_DIR}/ のメモが無い。見た目が変わらない PR なら ${LABEL_NO_CHANGELOG} ラベルを付ける`);
    }
  }
  return { ok: violations.length === 0, violations, notes };
}

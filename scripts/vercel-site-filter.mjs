// Vercel のビルド判定(scripts/vercel-ignore-build.mjs --filter=)が呼ぶ、追憶だけの決まり。
// 「見張るパスの中だが、変わってもサイト(LP・app・api)の中身が変わらない差分」を外す (#269)。
//   1. src/ のうち、サイトに入らないファイル(拡張だけが使う)。入るファイルの一覧は
//      scripts/build.mjs が esbuild の metafile から scripts/vercel-site-inputs.json に書く。
//   2. app/dist/*.js の、版上げで変わる BUILD_ID と版番号だけの差分。
//      プレビューでは、束に入った拡張の changelog(EXTENSION_CHANGELOG)の中身の差分も外す
//      (live-view は popup の画面を使い回すので changelog が入る。版ごとに必ず変わる)。
//   3. 本番だけ: .pending-changelog/ にメモが残っている(=この後 release-on-master.yml が版上げの
//      [release-bot] コミットを master に積み、dist と LP を作り直す)ときは、いまのコミットでは作らない。
//      版上げのコミットで1回だけ作る(2026-12-08: 12/4〜12/7 の本番ビルド 102 回のうち 33 回が版上げ、
//      版上げの直前のマージで作った 30 回は数分後に必ず作り直されていた)。メモの無いマージ(LP だけ等)はそのまま作る。
//      版上げのコミット自身は、検査のあいだに次のマージのメモが積まれていても作る(2026-12-23: マージが続いて
//      0.1.2562 と 0.1.2563 のどちらでも作られず、プライバシーポリシーが本番に出なかった)。
//   4. プレビューだけ: 版上げで書き換わる changelog・package.json の version・LP の版の表記。
//      本番は LP の「この版で変わったこと」が変わるので、版ごとに1回は作る。
// ★迷ったら残す(作る側)。一覧が読めない・git が答えない → 投げる → 金型がフィルタを使わず作る。
import { readFileSync, readdirSync } from 'node:fs';
import { PENDING_DIR, isPendingNoteFileName } from '../src/lib/pendingChangelog.js';
import { execFileSync } from 'node:child_process';

const VERSION_RE = /\d+\.\d+\.\d+/g; // 「v0.1.2326」も拾う(\b だと v と 0 の間で切れない)
const BUILD_ID_RE = /\b\d{4}-\d{6}\b/g;

function maskVersions(s) {
  return s.replace(VERSION_RE, '<v>');
}

// ★金型の git() は既定の maxBuffer(1MB)で、2MB の app/dist/live-view.js が読めない。ここは自前で読む。
function showAt(sha, file) {
  try {
    return execFileSync('git', ['show', `${sha}:${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024, timeout: 20000 });
  } catch {
    return null;
  }
}

function readNow(file) {
  try { return readFileSync(file, 'utf8'); } catch { return null; }
}

/** 両方読めて、mask 後に同じなら true(=外してよい)。片方でも読めなければ false(残す)。 */
function sameAfter(base, file, mask) {
  if (!base) return false;
  const before = showAt(base, file);
  const now = readNow(file);
  if (before == null || now == null) return false;
  return mask(before) === mask(now);
}

/** `NAME=` の直後の式(括弧の対応で終わりを探す・文字列の中は飛ばす)を `NAME=<x>` に置き換える。見つからなければそのまま。 */
export function maskAssignedExpr(s, name) {
  let out = '';
  let from = 0;
  for (;;) {
    const at = s.indexOf(`${name}=`, from);
    if (at < 0) return out + s.slice(from);
    let i = at + name.length + 1;
    let depth = 0;
    let started = false;
    for (; i < s.length; i++) {
      const c = s[i];
      if (c === '"' || c === "'" || c === '`') {
        for (i++; i < s.length && s[i] !== c; i++) if (s[i] === '\\') i++;
        continue;
      }
      if (c === '(' || c === '[' || c === '{') { depth++; started = true; }
      else if (c === ')' || c === ']' || c === '}') { depth--; if (started && depth === 0) { i++; break; } if (depth < 0) break; }
      else if (!started && (c === ',' || c === ';')) break;
    }
    out += s.slice(from, at) + `${name}=<x>`;
    from = i;
  }
}

function stripWhatsNew(s) {
  return s.replace(/<section\b[^>]*\bid="lp-whats-new"[\s\S]*?<\/section>/g, '<whats-new/>');
}

// env は VERCEL_ENV の文字列('production' / 'preview')。base は比べた相手の SHA。
/** 版上げ待ちのメモがあるか(読めなければ false=作る側)。dir は試験用。 */
export function hasPendingRelease(dir = PENDING_DIR) {
  try { return readdirSync(dir).some(isPendingNoteFileName); } catch { return false; }
}

/** 版上げの bot が master に積んだコミットか(release-on-master.yml の件名)。 */
export function isReleaseCommit(message) {
  return /^chore\(release\): .*\[release-bot\]/.test(message);
}

export function filterChanged(changed, { env = '', base = '', pendingDir = PENDING_DIR, message = process.env.VERCEL_GIT_COMMIT_MESSAGE || '' } = {}) {
  // 空の配列は金型が「差分が分からない→作る」と読むので、サイトの外のメモ自身だけを残す(=見張るパスに当たらず作らない)。
  // メモが差分に無い(前の本番より前から残っている)ときは、いつもどおりに判定する。
  const notes = changed.filter((f) => f.startsWith(`${PENDING_DIR}/`) && isPendingNoteFileName(f));
  if (env === 'production' && notes.length > 0 && !isReleaseCommit(message) && hasPendingRelease(pendingDir)) {
    console.log('[vercel-site-filter] 版上げ待ちのメモがある → 版上げのコミット([release-bot])で作る');
    return notes;
  }
  const inputs = new Set(JSON.parse(readFileSync('scripts/vercel-site-inputs.json', 'utf8')).inputs);
  const preview = env !== 'production';
  return changed.filter((f) => {
    if (f.startsWith('src/')) {
      if (!inputs.has(f)) return false;
      if (preview && /^src\/lib\/changelog(-archive)?\.js$/.test(f)) return false;
      return true;
    }
    if (/^app\/dist\/[^/]+\.js$/.test(f)) {
      return !sameAfter(base, f, (s) => {
        const t = maskVersions(s.replace(BUILD_ID_RE, '<id>'));
        return preview ? maskAssignedExpr(t, 'EXTENSION_CHANGELOG') : t;
      });
    }
    if (!preview) return true;
    if (f === 'tsuioku-no-kirameki/changelog.html') return false;
    if (f === 'package.json') {
      return !sameAfter(base, f, (s) => {
        const j = JSON.parse(s);
        delete j.version;
        return JSON.stringify(j);
      });
    }
    if (f === 'tsuioku-no-kirameki/index.html') {
      return !sameAfter(base, f, (s) => maskVersions(stripWhatsNew(s)));
    }
    return true;
  });
}

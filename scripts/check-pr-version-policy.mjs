/**
 * check-pr-version-policy.mjs — PR が「版はマージ後に付ける」決まりを守っているかを見る。
 *
 * 呼び手: .github/workflows/pr-version-policy.yml。判定そのものは src/lib/pendingChangelog.js の judgePrVersionPolicy。
 *
 * 見ること（どれか 1 つでも当たれば exit 1）:
 *   - 向き先が master 以外（stacked-pr ラベルがあれば許す）
 *   - master 向けなのに package / manifest / changelog 先頭の版を変えている
 *   - 利用者に届くファイル（src/・extension*）を変えたのに .pending-changelog/ のメモを足していない
 *     （no-changelog ラベルがあれば許す）
 *   - 足したメモが changelog の決まり（35 字・20 字・開発者語なし・platforms）に合わない
 *
 * 比べるのは「分岐点（merge-base）」と PR の先頭。master が先に進んでいても、PR が版を上げたとは数えない。
 *
 * 入力（環境変数）: PR_BASE_REF（例 master）, PR_BASE_SHA, PR_HEAD_SHA, PR_LABELS（JSON 配列 または カンマ区切り）,
 *   PR_AUTHOR（pull_request.user.login）, PR_AUTHOR_ID（pull_request.user.id）, PR_TITLE
 * 使い方（手元）: PR_BASE_REF=master PR_BASE_SHA=origin/master PR_HEAD_SHA=HEAD node scripts/check-pr-version-policy.mjs
 */
import { execFileSync } from 'node:child_process';
import { PENDING_DIR, isPendingNoteFileName, judgePrVersionPolicy, readVersions } from '../src/lib/pendingChangelog.js';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const show = (sha, path) => {
  try {
    return git('show', `${sha}:${path}`);
  } catch {
    return '';
  }
};
const versionsAt = (sha) =>
  readVersions({
    packageJson: show(sha, 'package.json'),
    manifestJson: show(sha, 'extension/manifest.json'),
    changelogJs: show(sha, 'src/lib/changelog.js')
  });

const baseRef = process.env.PR_BASE_REF || '';
const baseSha = process.env.PR_BASE_SHA || '';
const headSha = process.env.PR_HEAD_SHA || 'HEAD';
if (!baseRef || !baseSha) {
  console.error('PR_BASE_REF と PR_BASE_SHA が要る');
  process.exit(2);
}
const rawLabels = process.env.PR_LABELS || '';
let labels = [];
try {
  labels = rawLabels.trim().startsWith('[') ? JSON.parse(rawLabels) : rawLabels.split(',');
} catch {
  labels = rawLabels.split(',');
}
labels = labels.map((s) => String(s).trim()).filter(Boolean);

const mergeBase = git('merge-base', baseSha, headSha).trim();
const changedFiles = git('diff', '--name-only', '--no-renames', `${mergeBase}...${headSha}`).split('\n').filter(Boolean);
const addedNoteNames = git('diff', '--name-only', '--diff-filter=AM', `${mergeBase}...${headSha}`, '--', `${PENDING_DIR}/`)
  .split('\n')
  .filter((n) => n && isPendingNoteFileName(n));

const result = judgePrVersionPolicy({
  baseRef,
  labels,
  changedFiles,
  baseVersions: versionsAt(mergeBase),
  headVersions: versionsAt(headSha),
  addedNotes: addedNoteNames.map((name) => ({ name, text: show(headSha, name) })),
  authorLogin: process.env.PR_AUTHOR || '',
  authorId: process.env.PR_AUTHOR_ID || '',
  title: process.env.PR_TITLE || ''
});

for (const n of result.notes) console.log(`ℹ ${n}`);
if (result.ok) {
  console.log(`✓ 版ポリシー OK（向き先 ${baseRef}・メモ ${addedNoteNames.length} 件）`);
  process.exit(0);
}
console.error('✗ 版ポリシー違反:');
for (const v of result.violations) console.error(`  - ${v}`);
process.exit(1);

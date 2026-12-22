/**
 * テストの中で動く git を、外のリポから切り離す（vitest の setupFiles。各ワーカーで最初に動く）。
 *
 * git のフック（pre-push・pre-commit）の中では GIT_DIR・GIT_INDEX_FILE などが環境に入っている。
 * そのまま `npm test` を回すと、一時フォルダに `git init` して commit するテストが、
 * 一時のリポではなく push しようとしている本物のリポに commit してしまう。
 * 2026-12-05: pre-push の中で release-from-pending.test.js が本物の枝に「init」（5166 ファイル削除）を
 * 積み、`git rm --cached` が本物の索引から .pending-changelog/yt.md を外した。
 *
 * テストごとに env を渡す書き方（isolatedGitEnvironment()）は付け忘れが起きるので、ここで一度だけ消す。
 * 消し方の正本は scripts/copy-ext.mjs の isolatedGitEnvironment（同じ一覧を二重に持たない）。
 */
import process from 'node:process';
import { isolatedGitEnvironment } from '../../scripts/copy-ext.mjs';

const clean = isolatedGitEnvironment(process.env);
for (const key of Object.keys(process.env)) {
  if (!(key in clean)) delete process.env[key];
}

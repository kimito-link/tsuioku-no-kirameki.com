/**
 * 版を「マージの後」に付ける 2 本の workflow の約束を文字で見張る（yaml ライブラリは入れない）。
 * ここが崩れると、二重の版上げ・途中取り消し・PR 検査の抜けが起きる。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASE_COMMIT_MARK } from '../../src/lib/pendingChangelog.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const wf = (name) => readFileSync(join(ROOT, '.github/workflows', name), 'utf8');

describe('release-on-master.yml', () => {
  const y = wf('release-on-master.yml');

  it('master への push で動き、1 本ずつ・途中で取り消さない', () => {
    expect(y).toMatch(/on:\s*\n\s+push:\s*\n\s+branches:\s*\[master\]/);
    expect(y).toMatch(/concurrency:\s*\n\s+group:\s*release-on-master\s*\n\s+cancel-in-progress:\s*false/);
  });

  it('版上げコミット自身では動かない（印は pendingChangelog.js と同じ文字）', () => {
    expect(y).toContain(`!contains(github.event.head_commit.message, '${RELEASE_COMMIT_MARK}')`);
    expect(y).toContain(`chore(release): \${{ steps.bump.outputs.version }} ${RELEASE_COMMIT_MARK}`);
  });

  it('master の先頭を取り直し、既存スクリプトとゲートを順に通してから release/<版> へ送り、PR でマージする（master は PR 経由しか受け付けない）', () => {
    expect(y).toMatch(/ref:\s*master/);
    const order = ['release-from-pending.mjs --dry-run', 'node scripts/release-from-pending.mjs |', 'npm run build', 'npm run improvement:record', 'npm run check:improvement', 'npm run verify\n', 'npm run verify:bump', 'check-dist-fresh.mjs --ref HEAD', 'git/refs/heads/$br" --silent', 'git push origin "HEAD:refs/heads/$br"', 'git ls-remote origin refs/heads/master', '/approve" --silent', '/pulls/$pr/merge'];
    let at = -1;
    for (const s of order) {
      const i = y.indexOf(s, at + 1);
      expect(i, s).toBeGreaterThan(at);
      at = i;
    }
  });

  it('マージを待つ間ずっと、この版の承認待ちの検査を workflow を問わず全部承認する（後から出る検査が残って打ち切られない・#1064）', () => {
    const loop = y.slice(y.indexOf('while [ "$(date +%s)" -lt "$deadline" ]; do'), y.indexOf('/pulls/$pr/merge'));
    expect(loop).toContain('approve_waiting');
    const fn = y.slice(y.indexOf('approve_waiting() {'), y.indexOf('while [ "$(date +%s)" -lt "$deadline" ]; do'));
    expect(fn).toContain('status=action_required');
    expect(fn).not.toMatch(/select\(\.path/);
  });

  it('マージを待つ上限は時刻で区切り、版を作る時間を足しても job の上限に収まる。問い合わせの一時の失敗では止めない', () => {
    const waitMin = Number(/deadline=\$\(\( \$\(date \+%s\) \+ (\d+) \* 60 \)\)/.exec(y)?.[1]);
    const jobMin = Number(/^ {4}timeout-minutes: (\d+)$/m.exec(y)?.[1]);
    expect(waitMin).toBeGreaterThanOrEqual(90);
    expect(jobMin - waitMin).toBeGreaterThanOrEqual(25);
    const loop = y.slice(y.indexOf('while [ "$(date'), y.indexOf('merged_sha=""'));
    expect(loop.match(/="\$\(gh api/g)).toHaveLength(3);
    expect(loop.match(/\)" \|\| continue/g)).toHaveLength(3);
  });

  it('途中で master が進んでも、走っている版を捨てない。取り直すのは、ぶつかったときと、重ねた検査が赤のときだけ', () => {
    const step = y.slice(y.indexOf('name: PR を作ってマージ'), y.indexOf('name: 合格した版に印を付ける'));
    expect(step.match(/^ +(?:.*\) )?retry_from_master "/gm)).toHaveLength(4);
    expect(step).toContain('dirty) retry_from_master');
    expect(step).toMatch(/publish-behind\) echo/);
    const loop = step.slice(step.indexOf('while [ "$(date +%s)" -lt "$deadline" ]; do'));
    expect(loop.match(/git ls-remote/g)).toHaveLength(1); // no-regression が赤のときだけ見る
  });

  it('良い版の印は、検査した中身のコミットに付ける(マージ後に測っていない変更が混ざったら、版上げのコミット)', () => {
    expect(y).toMatch(/rev-parse "\$merged_sha\^\{tree\}"\)" = "\$\(git rev-parse "HEAD\^\{tree\}"\)"/);
  });

  it('force-push・--no-verify・rebase を使わない', () => {
    expect(y).not.toMatch(/--force|-f\s+origin|--no-verify|\brebase\b/);
  });

  it('書き込み権限は contents・pull-requests・actions（必須の検査を起こすため）だけ', () => {
    expect(y).toMatch(/permissions:\s*\n\s+contents:\s*write\s*\n\s+pull-requests:\s*write\s*\n\s+actions:\s*write\s*\n\s*\n/);
  });

  it('メモ無しのマージでも dist が古ければ release bot が再 build して取り込む', () => {
    expect(y).toContain('id: dist_stale');
    expect(y).toContain('RELEASE_BOT: "1"');
    expect(y).toContain('chore(dist): rebuild dist after merge');
  });
});

describe('ci.yml (dist-after-merge 契約)', () => {
  const y = wf('ci.yml');

  it('PR では dist 生成物の持ち込みを赤にし、release/* や release-bot コミットでは tree 鮮度を検査する', () => {
    expect(y).toContain('fetch-depth: 2');
    expect(y).toContain('node scripts/check-dist-not-in-pr.mjs --base HEAD^1');
    expect(y).toContain("node scripts/check-dist-fresh.mjs --ref ${{ github.event_name == 'pull_request' && 'HEAD^2' || 'HEAD' }}");
    expect(y).toContain('npm run build && node scripts/check-dist-fresh.mjs');
  });
});

describe('ci.yml (e2e を分けて回す約束)', () => {
  const y = wf('ci.yml');
  const gate = y.slice(y.indexOf('\n  e2e:'), y.indexOf('\n  feel:'));

  it('台数と --shard の分母がずれない', () => {
    expect(y).toContain('--shard=${{ matrix.part }}/${{ strategy.job-total }}');
    expect(y).toMatch(/part: \[1, 2, 3(, \d+)*\]/);
  });

  it('必須の検査 e2e は、分けた全部が緑のときだけ緑になる(赤や取り消しで skipped にしない)', () => {
    expect(gate).toMatch(/needs: \[?e2e-part/);
    expect(gate).toContain('if: always()');
    expect(gate).toContain('RESULT: ${{ needs.e2e-part.result }}');
    expect(gate).toContain('test "$RESULT" = "success"');
  });
});

describe('pr-version-policy.yml', () => {
  const y = wf('pr-version-policy.yml');

  it('ラベルの付け外し・向き先の変更でも検査し直す', () => {
    for (const t of ['opened', 'synchronize', 'reopened', 'edited', 'labeled', 'unlabeled']) expect(y).toContain(t);
  });

  it('向き先・分岐点・先頭・ラベルを渡して check-pr-version-policy.mjs を走らせる', () => {
    for (const k of ['PR_BASE_REF', 'PR_BASE_SHA', 'PR_HEAD_SHA', 'PR_LABELS']) expect(y).toContain(`${k}:`);
    expect(y).toContain('fetch-depth: 0');
    expect(y).toContain('node scripts/check-pr-version-policy.mjs');
  });

  it('読み取り権限だけ', () => {
    expect(y).toMatch(/permissions:\s*\n\s+contents:\s*read/);
    expect(y).not.toMatch(/write/);
  });
});

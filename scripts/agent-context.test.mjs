import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { inspectContext, MAX_LINES, MAX_CHARS } from './check-agent-context.mjs';
import { repairSettings } from './repair-claude-health-hook.mjs';

// Retain fixtures in ignored artifacts: no file deletion is needed.
fs.mkdirSync('.artifacts/context-tests', { recursive: true });
function fixture() {
  const root = fs.mkdtempSync(path.resolve('.artifacts/context-tests/case-'));
  fs.writeFileSync(path.join(root, 'CLAUDE.md'), '@AGENTS.md\n');
  fs.writeFileSync(path.join(root, 'AGENTS.md'), '# Index\n');
  return root;
}
function write(root, name, text) {
  fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  fs.writeFileSync(path.join(root, name), text);
}
test('counts imported instructions once and ignores ordinary reference links', () => {
  const root = fixture();
  write(root, 'AGENTS.md', '[Details](details.md)\n');
  write(root, 'details.md', 'large\n'.repeat(1000));
  assert.equal(inspectContext(root).lines, 2);
  assert.equal(inspectContext(root).ok, true);
});
test('accepts exactly the line budget; rejects one extra line', () => {
  const root = fixture();
  write(root, 'AGENTS.md', 'x\n'.repeat(MAX_LINES - 1));
  assert.equal(inspectContext(root).ok, true);
  write(root, 'AGENTS.md', 'x\n'.repeat(MAX_LINES));
  assert.equal(inspectContext(root).ok, false);
});
test('rejects a huge single line even with few lines', () => {
  const root = fixture();
  write(root, 'AGENTS.md', 'あ'.repeat(MAX_CHARS));
  assert.equal(inspectContext(root).ok, false);
});
test('follows nested imports and counts content after core:end', () => {
  const root = fixture();
  write(root, 'AGENTS.md', '@extra.md\n');
  write(root, 'extra.md', '<!-- core:end -->\n' + 'x\n'.repeat(MAX_LINES));
  assert.equal(inspectContext(root).ok, false);
});
test('missing, circular and outside imports fail closed', () => {
  const root = fixture();
  write(root, 'AGENTS.md', '@missing.md\n');
  assert.throws(() => inspectContext(root), /Missing/);
  write(root, 'AGENTS.md', '@CLAUDE.md\n');
  assert.throws(() => inspectContext(root), /Circular/);
  write(root, 'AGENTS.md', '@../outside.md\n');
  assert.throws(() => inspectContext(root), /outside repository/);
});
test('counts project rules and optional user instructions', () => {
  const root = fixture(), home = fixture();
  write(root, '.claude/rules/nested/rule.md', 'x\n'.repeat(MAX_LINES));
  assert.equal(inspectContext(root).ok, false);
  const clean = fixture();
  write(home, '.claude/CLAUDE.md', 'x\n'.repeat(MAX_LINES));
  assert.equal(inspectContext(clean).ok, true);
  assert.equal(inspectContext(clean, { includeUser: true, home }).ok, false);
});

const broken = ['workspace', 'デスクトップResilio', 'github', 'kimito-link-reply-suggest', '.artifacts', 'agent-health-updates', 'hook.cjs'].join('/');
const fixed = broken.replace('デスクトップResilio', 'デスクトップ/Resilio');
const command = `"node" "${broken}" claude`;
const settings = {
  permissions: { deny: ['Bash(git push --force *)'] },
  hooks: {
    PostToolUse: [{ matcher: '', hooks: [{ type: 'command', command, timeout: 3 }, { type: 'command', command: 'node other.mjs' }] }],
    PostToolUseFailure: [{ hooks: [{ type: 'command', command }] }],
    PreToolUse: [{ hooks: [{ type: 'command', command: 'node guard.mjs' }] }]
  }
};
test('repairs both observed events only after the corrected target exists', () => {
  const result = repairSettings(settings, file => file === fixed);
  assert.equal(result.repaired, 2);
  assert.equal(result.settings.hooks.PostToolUse[0].hooks[0].command, `"node" "${fixed}" claude`);
  assert.deepEqual(result.settings.permissions, settings.permissions);
  assert.deepEqual(result.settings.hooks.PreToolUse, settings.hooks.PreToolUse);
  assert.equal(settings.hooks.PostToolUse[0].hooks[0].command, command);
  assert.equal(result.settings.hooks.PostToolUse[0].hooks[1].command, 'node other.mjs');
});
test('missing replacement fails; existing original and already fixed hooks are untouched', () => {
  assert.throws(() => repairSettings(settings, () => false), /target is missing/);
  assert.equal(repairSettings(settings, () => true).repaired, 0);
  const repaired = repairSettings(settings, file => file === fixed).settings;
  assert.equal(repairSettings(repaired, file => file === fixed).repaired, 0);
});

test('hook mode blocks with exit 2 and emits no context on success', () => {
  const root = fixture();
  write(root, 'scripts/check-agent-context.mjs', fs.readFileSync(new URL('./check-agent-context.mjs', import.meta.url), 'utf8'));
  let result = spawnSync(process.execPath, ['scripts/check-agent-context.mjs', '--hook'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  write(root, 'AGENTS.md', 'x\n'.repeat(MAX_LINES));
  result = spawnSync(process.execPath, ['scripts/check-agent-context.mjs', '--hook'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /BLOCKED/);
});
test('setup preserves permissions, repairs agent markup and is idempotent', () => {
  const root = fixture();
  const original = { permissions: { deny: ['Bash(git push --force *)'] }, hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: 'node guard.mjs' }] }] } };
  write(root, '.claude/settings.json', JSON.stringify(original));
  write(root, '.claude/settings.json.example', fs.readFileSync('.claude/settings.json.example', 'utf8'));
  write(root, '.claude/agents/example.md', '# Agent\n<invoke>\nKeep this rule\n</invoke>\n');
  const script = new URL('./setup-claude-code.mjs', import.meta.url);
  assert.equal(spawnSync(process.execPath, [fileURLToPath(script)], { cwd: root }).status, 0);
  const result = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8'));
  assert.deepEqual(result.permissions, original.permissions);
  assert.deepEqual(result.hooks.PreToolUse, original.hooks.PreToolUse);
  assert.equal(result.hooks.UserPromptSubmit.length, 1);
  assert.equal(fs.readFileSync(path.join(root, '.claude/agents/example.md'), 'utf8').includes('<invoke>'), false);
  assert.equal(fs.readdirSync(path.join(root, '.claude')).filter(name => name.includes('.before-context-budget-')).length, 1);
  const once = fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8');
  assert.equal(spawnSync(process.execPath, [fileURLToPath(script)], { cwd: root }).status, 0);
  assert.equal(fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8'), once);
  assert.equal(fs.readdirSync(path.join(root, '.claude')).filter(name => name.includes('.before-context-budget-')).length, 1);
});

test('runtime honors exact exclusions but never excludes the root project gate', () => {
  const root = fixture(), home = fixture();
  const userInstructions = path.join(home, '.claude/CLAUDE.md');
  const ancestorExclusions = [];
  for (let parent = path.dirname(root); ; parent = path.dirname(parent)) {
    ancestorExclusions.push(path.join(parent, 'CLAUDE.md'), path.join(parent, '.claude/CLAUDE.md'));
    if (path.dirname(parent) === parent) break;
  }
  write(home, '.claude/CLAUDE.md', 'x\n'.repeat(MAX_LINES));
  write(root, '.claude/settings.local.json', JSON.stringify({ claudeMdExcludes: [userInstructions, path.join(root, 'AGENTS.md'), ...ancestorExclusions] }));
  assert.equal(inspectContext(root, { includeUser: true, home }).ok, true);
  write(root, 'AGENTS.md', 'x\n'.repeat(MAX_LINES));
  assert.equal(inspectContext(root, { includeUser: true, home }).ok, false);
  assert.equal(inspectContext(root).ok, false);
});
test('unsupported exclusion globs fail closed instead of undercounting', () => {
  const root = fixture(), home = fixture();
  write(root, '.claude/settings.local.json', JSON.stringify({ claudeMdExcludes: ['**/CLAUDE.md'] }));
  assert.throws(() => inspectContext(root, { includeUser: true, home }), /exact absolute/);
});

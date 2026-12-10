// LOCAL: the shared core-marker checker skips imports and files without markers.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export const MAX_LINES = 300;
export const MAX_CHARS = 24000;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function ruleFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Instruction symlinks are not supported');
    return entry.isDirectory() ? ruleFiles(full) : entry.name.endsWith('.md') ? [full] : [];
  });
}

export function inspectContext(root, { includeUser = false, home = os.homedir() } = {}) {
  const files = [], visited = new Set(), active = new Set();
  // Runtime preflight honors exact local exclusions; CI always counts project files.
  const normalize = file => {
    const resolved = path.resolve(file).replaceAll('\\', '/');
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  const excluded = new Set();
  if (includeUser) {
    for (const settingsFile of [path.join(home, '.claude', 'settings.json'), path.join(root, '.claude', 'settings.json'), path.join(root, '.claude', 'settings.local.json')]) {
      if (!fs.existsSync(settingsFile)) continue;
      const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8').replace(/^\uFEFF/, ''));
      for (const pattern of settings.claudeMdExcludes || []) {
        if (typeof pattern !== 'string' || ['*', '?', '[', ']', '{', '}'].some(char => pattern.includes(char)) || !path.isAbsolute(pattern)) {
          throw new Error('Preflight supports exact absolute claudeMdExcludes only; review glob exclusions explicitly.');
        }
        excluded.add(normalize(pattern));
      }
    }
  }
  function read(file, required = true) {
    const relative = path.relative(root, file);
    const outside = relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative);
    // The root instructions cannot be hidden from the repository gate.
    if (includeUser && outside && excluded.has(normalize(file))) return;
    if (!fs.existsSync(file)) {
      if (required) throw new Error(`Missing instruction: ${file}`);
      return;
    }
    if (fs.lstatSync(file).isSymbolicLink()) throw new Error(`Instruction symlink: ${file}`);
    const real = fs.realpathSync(file);
    const realRelative = path.relative(fs.realpathSync(root), real);
    if (!includeUser && (realRelative === '..' || realRelative.startsWith('..' + path.sep) || path.isAbsolute(realRelative))) {
      throw new Error(`Instruction resolves outside repository: ${file}`);
    }
    if (active.has(real)) throw new Error(`Circular instruction import: ${file}`);
    if (visited.has(real)) return;
    visited.add(real); active.add(real);
    const text = fs.readFileSync(real, 'utf8').replace(/\r\n/g, '\n');
    const lines = text.replace(/\n$/, '').split('\n').length;
    files.push({ file: path.relative(root, real), lines, chars: [...text].length });
    // Count the whole file, including content after core:end and comments.
    for (const match of text.matchAll(/(?:^|\s)@(?:"([^"]+\.md)"|([^\s`<>]+\.md))(?=\s|$)/gm)) {
      const name = match[1] || match[2];
      const imported = name.startsWith('~/') ? path.join(home, name.slice(2)) : path.resolve(path.dirname(real), name);
      if (!includeUser) {
        const relative = path.relative(root, imported);
        if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
          throw new Error(`Instruction import outside repository: ${name}`);
        }
      }
      read(imported);
    }
    active.delete(real);
  }
  read(path.join(root, 'CLAUDE.md'));
  read(path.join(root, 'AGENTS.md'));
  read(path.join(root, '.claude', 'CLAUDE.md'), false);
  for (const file of ruleFiles(path.join(root, '.claude', 'rules'))) read(file);
  if (includeUser) {
    read(path.join(home, '.claude', 'CLAUDE.md'), false);
    for (const file of ruleFiles(path.join(home, '.claude', 'rules'))) read(file);
    for (let parent = path.dirname(root); ; parent = path.dirname(parent)) {
      read(path.join(parent, 'CLAUDE.md'), false);
      read(path.join(parent, '.claude', 'CLAUDE.md'), false);
      for (const file of ruleFiles(path.join(parent, '.claude', 'rules'))) read(file);
      if (path.dirname(parent) === parent) break;
    }
  }
  const lines = files.reduce((sum, file) => sum + file.lines, 0);
  const chars = files.reduce((sum, file) => sum + file.chars, 0);
  return { files, lines, chars, ok: lines <= MAX_LINES && chars <= MAX_CHARS };
}

export function main(args = process.argv.slice(2)) {
  const hook = args.includes('--hook');
  try {
    const report = inspectContext(ROOT, { includeUser: args.includes('--include-user') });
    if (!report.ok) {
      console.error(`[agent-context] BLOCKED: ${report.lines}/${MAX_LINES} lines, ${report.chars}/${MAX_CHARS} characters. Move details to ordinary linked reference files; do not auto-import them.`);
      for (const file of report.files) console.error(`  ${file.file}: ${file.lines} lines / ${file.chars} characters`);
      return hook ? 2 : 1;
    }
    if (!hook) console.log(`[agent-context] OK: ${report.lines}/${MAX_LINES} lines, ${report.chars}/${MAX_CHARS} characters (${report.files.length} files)`);
    return 0;
  } catch (error) {
    console.error(`[agent-context] BLOCKED: ${error.message}`);
    return hook ? 2 : 1;
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();

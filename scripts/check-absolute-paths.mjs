import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolatedGitEnvironment } from './copy-ext.mjs';
import { judgeAbsolutePaths } from './lib/absolute-path-policy.mjs';

export function* readRepositoryTextFiles(root) {
  const realRoot = fs.realpathSync(root);
  const names = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, env: isolatedGitEnvironment(), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\0').filter(Boolean);
  for (const file of [...new Set(names)].sort()) {
    if (path.posix.isAbsolute(file) || path.win32.isAbsolute(file) || file.split('/').includes('..')) throw new Error('Non-relative Git file name');
    const full = path.join(root, file);
    const stat = fs.lstatSync(full);
    if (stat.isSymbolicLink()) { yield { file, text: fs.readlinkSync(full) }; continue; }
    if (!stat.isFile()) throw new Error(`Not a regular tracked file: ${file}`);
    const within = path.relative(realRoot, fs.realpathSync(full));
    if (within === '..' || within.startsWith('..' + path.sep) || path.isAbsolute(within)) throw new Error('External parent symlink');
    const fd = fs.openSync(full, 'r');
    let sample;
    try { sample = Buffer.alloc(Math.min(8192, stat.size)); fs.readSync(fd, sample, 0, sample.length, 0); }
    finally { fs.closeSync(fd); }
    const utf16 = sample[0] === 0xff && sample[1] === 0xfe ? 'utf-16le' : sample[0] === 0xfe && sample[1] === 0xff ? 'utf-16be' : '';
    if (!utf16 && sample.includes(0)) continue;
    const buffer = fs.readFileSync(full);
    yield { file, text: utf16 ? new TextDecoder(utf16).decode(buffer) : buffer.toString('utf8') };
  }
}

export function runAbsolutePathCheck(root, log = console) {
  try {
    const baseline = JSON.parse(fs.readFileSync(path.join(root, 'absolute-path-baseline.json'), 'utf8'));
    let fileCount = 0;
    function* countedFiles() { for (const file of readRepositoryTextFiles(root)) { fileCount++; yield file; } }
    const issues = judgeAbsolutePaths(countedFiles(), baseline);
    if (issues.length) {
      log.error(`[absolute-paths] FAIL: ${issues.length} differences from approved existing paths`);
      for (const issue of issues) {
        const at = issue.locations[0];
        log.error(`  ${issue.file}${at ? ':' + at.line + ':' + at.column : ''} ${issue.type} (${issue.kind}, ${issue.count}/${issue.allowed})`);
      }
      return 1;
    }
    log.log(`[absolute-paths] OK: ${fileCount} text files; existing paths match the fixed ledger`);
    return 0;
  } catch (error) {
    log.error(`[absolute-paths] FAIL (not measured): ${error.code || error.name || 'error'}`);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runAbsolutePathCheck(process.cwd());
}

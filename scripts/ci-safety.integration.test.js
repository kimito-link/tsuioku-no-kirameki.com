import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { knownFlakeRegistry } from './lib/e2e-flake-policy.mjs';
import { isolatedGitEnvironment } from './copy-ext.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const cli = path.join(root, 'node_modules/@playwright/test/cli.js');
function collect(report) {
  const rows = [];
  function visit(suite) {
    for (const spec of suite.specs || []) for (const test of spec.tests) rows.push({ title: spec.title, file: spec.file, attempts: test.results.map((r) => r.retry) });
    for (const child of suite.suites || []) visit(child);
  }
  visit(report);
  return rows;
}

it('native Playwright file selection still collects exactly the three registered cases at their spec locations', () => {
  const files = [...new Set(knownFlakeRegistry.tests.map((e) => e.file))];
  const result = spawnSync(process.execPath, [cli, 'test', ...files, '--list', '--reporter=json'], { cwd: root, env: isolatedGitEnvironment(), encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  expect(result.status, result.stderr).toBe(0);
  const rows = collect(JSON.parse(result.stdout));
  expect(rows).toHaveLength(3);
  for (const entry of knownFlakeRegistry.tests) {
    expect(rows.some((r) => r.title === entry.title && r.file.split(path.sep).join('/').endsWith(entry.file.slice('tests/e2e/'.length)))).toBe(true);
  }
}, 45000);

function removeProofDirectory(dir) {
  const actual = fs.realpathSync(dir);
  if (path.relative(fs.realpathSync(os.tmpdir()), path.dirname(actual)) || !path.basename(actual).startsWith('ci-retry-proof-') || fs.lstatSync(dir).isSymbolicLink()) throw new Error('Unsafe fixture cleanup target');
  fs.rmSync(actual, { recursive: true, force: true });
}

describe('real retry scheduler without a browser' , () => {
  it('passes stop immediately, recovery stops retries, known failures cap at four attempts, and unlisted failures run once', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-retry-proof-'));
    try {
      const pw = pathToFileURL(path.join(root, 'node_modules/@playwright/test/index.mjs')).href;
      const policy = new URL('./lib/e2e-flake-policy.mjs', import.meta.url).href;
      const output = path.join(dir, 'result.json');
      const cases = [{ title: 'known capped', passAt: 99 }, { title: 'known recovers', passAt: 2 }, { title: 'known passes', passAt: 0 }, { title: 'unknown in listed file', passAt: 99 }];
      const registry = { schemaVersion: 1, maxRetries: 3, tests: cases.slice(0, 3).map((c) => ({ file: 'tests/e2e/example.spec.js', title: c.title, reason: 'synthetic fixture' })) };
      fs.writeFileSync(path.join(dir, 'proof.config.mjs'), `import {defineConfig} from ${JSON.stringify(pw)};export default defineConfig({testDir:${JSON.stringify(dir)},testMatch:'proof.spec.mjs',workers:1,retries:0,reporter:[['json',{outputFile:${JSON.stringify(output)}}]],outputDir:${JSON.stringify(path.join(dir, 'results'))}});`);
      fs.writeFileSync(path.join(dir, 'proof.spec.mjs'), `import {test,expect} from ${JSON.stringify(pw)};import {retriesForTest} from ${JSON.stringify(policy)};
const registry=${JSON.stringify(registry)};
for(const entry of ${JSON.stringify(cases)})test.describe(()=>{test.describe.configure({retries:retriesForTest(registry,'tests/e2e/example.spec.js',entry.title)});test(entry.title,async({},info)=>{expect(info.retry).toBeGreaterThanOrEqual(entry.passAt);});});
test('unknown ordinary',async()=>{expect(false).toBe(true);});`);
      const result = spawnSync(process.execPath, [cli, 'test', '--config', path.join(dir, 'proof.config.mjs')], { cwd: root, env: isolatedGitEnvironment(), encoding: 'utf8', timeout: 45000 });
      // Intentional failures are the poison proving that they remain red at the cap.
      expect(result.status, result.stderr).toBe(1);
      const rows = Object.fromEntries(collect(JSON.parse(fs.readFileSync(output, 'utf8'))).map((r) => [r.title, r.attempts]));
      expect(rows).toEqual({ 'known capped': [0, 1, 2, 3], 'known recovers': [0, 1, 2], 'known passes': [0], 'unknown in listed file': [0], 'unknown ordinary': [0] });
    } finally {
      removeProofDirectory(dir);
    }
  }, 60000);
});

// follow-target.test.js — 戻せる下限と、保存の形の版の一覧が実コードと合っているか。
import { it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinVersion, STORAGE_SCHEMA } from './follow-target.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

it('IndexedDB を開くファイルと版が STORAGE_SCHEMA と同じ(版を上げたら REVERT_FLOOR も上げる)', () => {
  const found = {};
  for (const file of walk(join(root, 'src')).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))) {
    const text = readFileSync(file, 'utf8');
    const open = /indexedDB\.open\([^,)]+,\s*([A-Z_]+)\)/.exec(text);
    if (!open) continue;
    const version = new RegExp(`${open[1]}\\s*=\\s*(\\d+)`).exec(text);
    found[file.slice(root.length + 1).replaceAll('\\', '/')] = Number(version?.[1]);
  }
  expect(found).toEqual(STORAGE_SCHEMA);
});

it('下限より前の版へは固定できない', () => {
  expect(pinVersion('known-good/0.1.2401', '0.1.2401')).toBe('0.1.2401');
  expect(pinVersion('known-good/0.2.0', '0.1.2401')).toBe('0.2.0');
  expect(() => pinVersion('known-good/0.1.2400', '0.1.2401')).toThrow(/より前へは戻せません/);
});

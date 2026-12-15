import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readDirEntriesIfPresent, readSourceIfPresent } from '../helpers/scanSourceFs.js';

describe('scanSourceFs — 走査中に消えたファイルだけを飛ばす', () => {
  it('ある物は読み、消えた物は null / 空配列、それ以外の失敗は投げる', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-source-fs-'));
    try {
      const file = path.join(root, 'a.js');
      fs.writeFileSync(file, 'export const a = 1;\n');
      expect(readSourceIfPresent(file)).toBe('export const a = 1;\n');
      expect(readDirEntriesIfPresent(root).map((e) => e.name)).toEqual(['a.js']);
      fs.rmSync(file);
      expect(readSourceIfPresent(file)).toBeNull();
      expect(readDirEntriesIfPresent(path.join(root, 'gone'))).toEqual([]);
      // ディレクトリを読む(EISDIR)・ファイルを一覧する(ENOTDIR)は見落としを作らないよう投げる
      expect(() => readSourceIfPresent(root)).toThrow();
      fs.writeFileSync(file, 'x');
      expect(() => readDirEntriesIfPresent(file)).toThrow();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

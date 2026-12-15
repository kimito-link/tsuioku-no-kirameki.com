import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const src = (name) => readFileSync(join(here, `../../../extension-youtube/src/${name}-content-entry.js`), 'utf8');

/** ws.onopen = () => { ... }; の中身を取り出す */
const onOpenBody = (code) => {
  const start = code.indexOf('ws.onopen = () => {');
  expect(start).toBeGreaterThan(-1);
  const end = code.indexOf('\n    };', start);
  return code.slice(start, end);
};

/** scheduleReconnect の中身を取り出す */
const reconnectBody = (code) => {
  const start = code.indexOf('const scheduleReconnect = () => {');
  expect(start).toBeGreaterThan(-1);
  const end = code.indexOf('\n  };', start);
  return code.slice(start, end);
};

describe('つなぎ直したときは、つながってから取りこぼした分を読み直す', () => {
  for (const name of ['sr', 'mx']) {
    it(`${name}: つながり直した onopen で過去分を読み直す`, () => {
      const body = onOpenBody(src(name));
      expect(body).toMatch(/loadBacklog\(\)/);
      // 初めてつながったときは、始めに読んだ分があるので二重に読まない
      expect(body).toMatch(/opened/);
    });

    it(`${name}: つなぎ直しを試すだけでは過去分を読まない(つながる前に読むと、その間の分が抜ける)`, () => {
      expect(reconnectBody(src(name))).not.toMatch(/loadBacklog/);
    });
  }
});

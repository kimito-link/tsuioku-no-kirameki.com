import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyPersonIdentityFields, influenceKeysForPerson } from '../lib/influentialViewer.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, 'popup-entry.js'), 'utf8');

describe('横の欄の顔に YouTube などの ID を運ぶ(影響力の数字の照合)', () => {
  it('コメント段とギフト段の顔の entry に集約の ID を写す', () => {
    expect(src).toMatch(/copyPersonIdentityFields\(e, agg\)/);
    expect(src).toMatch(/copyPersonIdentityFields\(e, g\)/);
  });

  it('写した entry から影響力の控えのキーが作れる(数字の疑似 ID だけでは nico: になる)', () => {
    const agg = { userId: '8613404502', ytChannelId: 'UCmKdEEqAAAAAAAAAAwjvwCA' };
    const bare = { userId: agg.userId };
    expect(influenceKeysForPerson(bare)).toEqual([]); // 仮の10桁はニコニコの ID ではない(2026-12-24)
    const e = copyPersonIdentityFields({ userId: agg.userId }, agg);
    expect(influenceKeysForPerson(e)).toContain('yt:UCmKdEEqAAAAAAAAAAwjvwCA');
  });
});

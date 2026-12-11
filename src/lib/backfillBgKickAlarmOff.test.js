import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const bg = readFileSync(join(here, '../../extension/background.js'), 'utf8');

/** background.js から ensureBackfillBgKickAlarm を取り出し、偽の chrome で動かせる形にする */
function loadEnsure(chrome) {
  const start = bg.indexOf('async function ensureBackfillBgKickAlarm()');
  expect(start).toBeGreaterThan(-1);
  const end = bg.indexOf('\n}\n', start) + 2;
  const fnSrc = bg.slice(start, end);
  const body = `
    const BACKFILL_BG_KICK_ALARM = 'nls_backfill_bg_kick';
    const BACKFILL_BG_KICK_MINUTES = 1;
    const KEY_BACKFILL_BG_KICK_ENABLED = 'nls_backfill_bg_kick_enabled_v1';
    ${fnSrc}
    return ensureBackfillBgKickAlarm;`;
  return new Function('chrome', body)(chrome);
}

function fakeChrome(enabled, hasAlarm) {
  const calls = { created: 0, cleared: 0 };
  let alarm = hasAlarm ? { name: 'nls_backfill_bg_kick' } : null;
  const chrome = {
    storage: {
      local: {
        get: async () => (enabled === undefined ? {} : { nls_backfill_bg_kick_enabled_v1: enabled })
      }
    },
    alarms: {
      get: async () => alarm,
      create: () => {
        calls.created += 1;
        alarm = { name: 'nls_backfill_bg_kick' };
      },
      clear: async () => {
        calls.cleared += 1;
        alarm = null;
        return true;
      }
    }
  };
  return { chrome, calls, alarm: () => alarm };
}

describe('背面の取りこぼし拾いが OFF のときは、毎分の目覚ましを張らない', () => {
  it('既定(設定なし)では目覚ましを作らない', async () => {
    const f = fakeChrome(undefined, false);
    await loadEnsure(f.chrome)();
    expect(f.calls.created).toBe(0);
    expect(f.alarm()).toBeNull();
  });

  it('OFF なのに前の版で張られた目覚ましが残っていたら消す', async () => {
    const f = fakeChrome(false, true);
    await loadEnsure(f.chrome)();
    expect(f.alarm()).toBeNull();
  });

  it('ON のときは目覚ましを作る', async () => {
    const f = fakeChrome(true, false);
    await loadEnsure(f.chrome)();
    expect(f.calls.created).toBe(1);
  });

  it('ON・OFF の切り替えに合わせて張り直す配線がある', () => {
    expect(bg).toMatch(
      /changes\[KEY_BACKFILL_BG_KICK_ENABLED\]\) return;\s*void ensureBackfillBgKickAlarm\(\);/
    );
  });
});

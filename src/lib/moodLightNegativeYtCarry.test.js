/**
 * 他サービス版(横の欄 yt-sidepanel.html)で外した「軽い辛口もネガティブに数える」が、拡張の更新で ON に戻らないこと。
 *
 * 経緯: 2026-12-08(#1013)から 12-24(#1975)まで、他サービス版の画面の設定は仕切り(ytMergedIsolation.js)を通り
 *   「ytm:」付きのキーに保存されていた。#1975 でこの設定を全サービス共通の素のキー1つにしたが、
 *   仕切りの中に残った選択を引き継いでいなかった。他サービス版で外していた人は、更新のあと既定の ON に戻っていた。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { KEY_MOOD_LIGHT_NEGATIVE, applyStoredMoodPrefs, getMoodPrefs } from './moodPrefs.js';
import { YT_MERGED_KEY_PREFIX, ytMergedStorageKey } from './youtube/ytMergedIsolation.js';

const SW = readFileSync(new URL('../../extension/background.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const OLD_YT_KEY = YT_MERGED_KEY_PREFIX + KEY_MOOD_LIGHT_NEGATIVE;

/** @param {Record<string, unknown>} initial */
function memoryStorage(initial) {
  /** @type {Record<string, unknown>} */
  const store = { ...initial };
  /** @type {Record<string, unknown>[]} */
  const sets = [];
  return {
    store,
    sets,
    /** @param {string|string[]} keys */
    async get(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, store[k]]));
    },
    /** @param {Record<string, unknown>} o */
    async set(o) {
      sets.push(o);
      Object.assign(store, o);
    }
  };
}

/** 更新のときに裏方(background.js)が走らせる引き継ぎを取り出して、偽の chrome で動かす。 */
function loadSwCarry() {
  const m = SW.match(/async function carryYtMergedMoodChoiceToSharedKey\(\) \{\n[\s\S]*?\n\}\n/);
  if (!m) throw new Error('carryYtMergedMoodChoiceToSharedKey が background.js に見つからない');
  return /** @type {(chrome: unknown) => () => Promise<void>} */ (
    new Function('chrome', `${m[0]}\nreturn carryYtMergedMoodChoiceToSharedKey;`)
  );
}

/** 他サービス版の画面が読むのと同じ道で読む(仕切りを通したキー → moodPrefs) @param {Record<string, unknown>} store */
function lightNegativeSeenByYtPanel(store) {
  const key = ytMergedStorageKey(KEY_MOOD_LIGHT_NEGATIVE);
  applyStoredMoodPrefs({ [KEY_MOOD_LIGHT_NEGATIVE]: store[key] });
  return getMoodPrefs().lightNegative;
}

describe('他サービス版で外した「軽い辛口」を更新で ON に戻さない', () => {
  beforeEach(() => applyStoredMoodPrefs({ [KEY_MOOD_LIGHT_NEGATIVE]: true }));

  it('今の版の他サービス版の画面は素のキーを読む(仕切りの中の旧キーは読まない)', () => {
    expect(ytMergedStorageKey(KEY_MOOD_LIGHT_NEGATIVE)).toBe(KEY_MOOD_LIGHT_NEGATIVE);
  });

  it('旧版が仕切りの中に保存した OFF を、更新のとき素のキーへ引き継ぐ(旧キーは消さない)', async () => {
    const storage = memoryStorage({ [OLD_YT_KEY]: false });
    await loadSwCarry()({ storage: { local: storage } })();
    expect(storage.store[KEY_MOOD_LIGHT_NEGATIVE]).toBe(false);
    expect(storage.store[OLD_YT_KEY]).toBe(false);
    expect(lightNegativeSeenByYtPanel(storage.store)).toBe(false);
  });

  it('素のキーにもう値があれば(ニコ生版や今の版で選んだ値)上書きしない', async () => {
    const storage = memoryStorage({ [OLD_YT_KEY]: false, [KEY_MOOD_LIGHT_NEGATIVE]: true });
    await loadSwCarry()({ storage: { local: storage } })();
    expect(storage.sets).toHaveLength(0);
    expect(storage.store[KEY_MOOD_LIGHT_NEGATIVE]).toBe(true);
  });

  it('どこにも選択が無い人には何も書かない(既定の ON のまま)', async () => {
    const storage = memoryStorage({});
    await loadSwCarry()({ storage: { local: storage } })();
    expect(storage.sets).toHaveLength(0);
    expect(lightNegativeSeenByYtPanel(storage.store)).toBe(true);
  });

  it('拡張の更新(onInstalled の update)で呼ばれる', () => {
    const body = SW.slice(SW.indexOf('chrome.runtime.onInstalled.addListener'), SW.indexOf('chrome.runtime.onStartup.addListener'));
    expect(body).toMatch(/details\?\.reason === 'update'\) \{\n\s*await carryYtMergedMoodChoiceToSharedKey\(\);/);
  });
});

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * チャンネル放送(watch/ch…)のタブでも、koken / nicoad の貢献度ランキングを取りに行くこと。
 * タブの放送 ID は ch… のまま(保存キー・popup が読む単位)だが、API は番組 ID(lv…)しか受けない。
 * 以前は content が lid を `/^lv\d{1,15}$/` で弾いていたため、ch のタブでは一度も取りに行かず、
 * パネルの貢献度ランキング(ギフト・広告)が空のままだった。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const content = readFileSync(path.join(root, 'src/extension/content-entry.js'), 'utf8').replace(/\r\n/g, '\n');

/** @param {string} name */
function bodyOf(name) {
  const start = content.indexOf(`function ${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  const next = content.indexOf('\nfunction ', start + 10);
  const nextAsync = content.indexOf('\nasync function ', start + 10);
  const ends = [next, nextAsync].filter((n) => n > -1);
  return content.slice(start, ends.length ? Math.min(...ends) : undefined);
}

describe('貢献度ランキング API: ch のタブは番組 ID(lv…)で叩き、保存は lid のまま', () => {
  it('外部 API のまとめ役は ch… も通す', () => {
    const b = bodyOf('runExternalApiFetchesAsTabLeader');
    expect(b).toContain('if (!isBroadcastId(lid)) return Promise.resolve();');
    expect(b).not.toMatch(/\/\^lv\\d/);
  });

  for (const [fn, type, keyFn] of [
    ['maybeFetchKokenContribRankingMirrorOnce', 'KOKEN_CONTRIB_FETCH_MESSAGE_TYPE', 'kokenContribStorageKey'],
    ['maybeFetchNicoadContribRankingMirrorOnce', 'NICOAD_CONTRIB_FETCH_MESSAGE_TYPE', 'nicoadContribStorageKey']
  ]) {
    it(`${fn}: API へは apiLv、保存キーは lid`, () => {
      const b = bodyOf(fn);
      expect(b).toContain('if (!isBroadcastId(lid)) return;');
      expect(b).toContain('const apiLv = resolveApiProgramLvForLiveId(lid);');
      expect(b).toContain('if (!apiLv) return;');
      expect(b).toContain(`{ type: ${type}, liveId: apiLv }`);
      expect(b).toContain(`[${keyFn}(lid)]: {`);
      expect(b).toContain('liveId: lid,');
      expect(b).not.toMatch(/\/\^lv\\d/);
    });
  }

  it('番組 ID は埋め込みデータから pickApiProgramLvForBroadcastId で決める', () => {
    const b = bodyOf('resolveApiProgramLvForLiveId');
    expect(b).toContain('extractEmbeddedDataProps(document)');
    expect(b).toContain('return pickApiProgramLvForBroadcastId(props, lid);');
  });
});

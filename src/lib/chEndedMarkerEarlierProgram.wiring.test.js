import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * チャンネル放送(watch/ch…)で、前の番組が終わったときの印(nls_live_ended_ch…)を今日の番組に持ち越さない配線。
 * `watch/ch…` は毎回そのチャンネルの今の番組を出すので、同じ ch… のキーが毎週別の番組を指す。
 * 以前は先週の印が残り(24h の掃除は「いま視聴中の配信の印」を守るので消えない)、今日の放送が開いた瞬間から
 * 状態の画面で終了扱い・経過時間が先週の値で止まっていた。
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

describe('チャンネル放送: 前の番組の終了の印を今日の番組に持ち越さない', () => {
  it('終了を検知したら、印にどの番組(lv…)が終わったかを入れる', () => {
    const b = bodyOf('writeLiveEndedFlagOnce');
    expect(b).toContain("const programLv = endedLv.startsWith('ch') ? resolveApiProgramLvForLiveId(endedLv) : endedLv;")
    expect(bodyOf('maybeRunEndedBulkHarvest')).toContain('writeLiveEndedFlagOnce(');
  });

  it('終了していない間は、前の番組の印を確かめに行く', () => {
    const b = bodyOf('maybeRunEndedBulkHarvest');
    expect(b).toMatch(/\} else \{\n\s+maybeDropEarlierProgramEndedMarker\(\);\n\s+\}/);
  });

  it('ch のタブだけ・番組 ID は socialGroup を確かめて決め・前の番組の印だけ消す', () => {
    const b = bodyOf('maybeDropEarlierProgramEndedMarker');
    expect(b).toContain("if (!lid.startsWith('ch') || !isBroadcastId(lid)) return;");
    expect(b).toContain('const programLv = pickApiProgramLvForBroadcastId(props, lid);');
    expect(b).toContain('if (!programLv) return;');
    expect(b).toContain('if (earlierProgramEndedMarkerCheckedFor === checkedFor) return;');
    expect(b).toContain('isLiveEndedFlagFromEarlierProgram(bag?.[key], { programLv, programBeginAtMs: beginAtMs })');
    expect(b).toContain('return chrome.storage.local.remove(key);');
    expect(b).toContain('const key = liveEndedStorageKey(lid);');
  });
});

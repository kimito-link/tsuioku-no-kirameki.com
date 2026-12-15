import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * チャンネル放送(watch/ch…)のタブで、content が「ch… の今の番組は lv…」を対応表(nls_ch_program_alias_v1)に残す配線(PR A・土台)。
 * ・番組 ID は socialGroup を確かめて決めたもの(maybeDropEarlierProgramEndedMarker と同じ pickApiProgramLvForBroadcastId)だけ
 * ・毎回の見回り(4 秒ごと)で書かない: 番組が変わったとき・6 時間ごとだけ(shouldWriteChProgramAlias)
 * ・保存キーはまだ変えない(content の liveId は ch… のまま)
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

describe('チャンネル放送: ch→lv の対応表を content が残す', () => {
  it('ch のタブで socialGroup を確かめて番組を決めた直後にだけ呼ぶ', () => {
    const b = bodyOf('maybeDropEarlierProgramEndedMarker');
    const iGuard = b.indexOf('if (!programLv) return;');
    const iCall = b.indexOf('maybePublishChProgramAlias(lid, programLv, props);');
    expect(iGuard).toBeGreaterThan(-1);
    expect(iCall).toBeGreaterThan(iGuard);
    // 同じ番組の印の確認(1 回だけ)より前=印の確認が済んでいても 6 時間ごとの書き直しは走る
    expect(iCall).toBeLessThan(b.indexOf('if (earlierProgramEndedMarkerCheckedFor === checkedFor) return;'));
  });

  it('毎回は書かない: 番組が変わったとき・6 時間ごとだけ(判定は純関数)', () => {
    const b = bodyOf('maybePublishChProgramAlias');
    expect(b).toMatch(/!shouldWriteChProgramAlias\(\{\s*ch: lid,\s*lv: programLv,\s*lastWrittenFor: chProgramAliasWrittenFor,\s*lastWrittenAt: chProgramAliasWrittenAt,\s*nowMs\s*\}\)/);
    expect(b).toContain('chProgramAliasWrittenFor = `${lid}|${programLv}`;');
    expect(b).toContain('chProgramAliasWrittenAt = nowMs;');
  });

  it('対応表 1 キーだけを読んで足して(掃除込み)書く', () => {
    const b = bodyOf('maybePublishChProgramAlias');
    expect(b).toContain('.get(KEY_CH_PROGRAM_ALIAS)');
    expect(b).toContain(
      '[KEY_CH_PROGRAM_ALIAS]: mergeChProgramAlias(bag?.[KEY_CH_PROGRAM_ALIAS], lid, { lv: programLv, beginAtMs }, nowMs)'
    );
    expect(b).not.toMatch(/storage\.local\.remove/);
  });

  it('この段階では content の保存 ID(liveId)を変えない', () => {
    const b = bodyOf('maybePublishChProgramAlias');
    expect(b).not.toMatch(/\bliveId\s*=/);
    expect(b).not.toContain('canonicalBroadcastId');
    expect(content).not.toContain('canonicalBroadcastId(');
  });
});

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEY_CH_PROGRAM_ALIAS } from './storageKeys.js';
import { CH_PROGRAM_ALIAS_FRESH_MS } from './broadcastUrl.js';

/**
 * PR B2(2026-12-14): チャンネル放送(watch/ch…)のタブで、content が記録を番組(lv…)のキーに書く配線。
 * 決め方は src/lib/chStorageLiveId.js(単体テストは chStorageLiveId.test.js)。ここは content と background の配線だけを見る。
 * - 1 番組を ch… と lv… に割らない: 起動時は番組が決まるまで(最大 5 秒)記録を始めない。決めた ID は番組の間替えない。
 * - 番組が分かって lv… にするのは「別の配信」にしない(配信ごとの状態を捨てない)。同じ URL のまま番組が替わったときだけリセット。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const content = readFileSync(path.join(root, 'src/extension/content-entry.js'), 'utf8').replace(/\r\n/g, '\n');
const bg = readFileSync(path.join(root, 'extension/background.js'), 'utf8').replace(/\r\n/g, '\n');

/** @param {string} src @param {string} name */
function bodyOf(src, name) {
  const start = src.search(new RegExp(`\\n(?:async )?function ${name}\\(`));
  expect(start, name).toBeGreaterThan(-1);
  const rest = src.slice(start + 10);
  const ends = [rest.indexOf('\nfunction '), rest.indexOf('\nasync function ')].filter((n) => n > -1);
  return src.slice(start, ends.length ? start + 10 + Math.min(...ends) : undefined);
}

describe('content: ch のタブの保存 ID', () => {
  it('syncLiveIdFromLocation は URL の文脈を保存 ID に差し替え、リセットは保存 ID どうしの liveIdSwitched だけ', () => {
    const b = bodyOf(content, 'syncLiveIdFromLocation');
    expect(b).toContain('const urlCtx = resolveWatchPageContext(href, liveId);');
    expect(b).toContain('const ctx = withStorageLiveId(urlCtx, liveId, resolveContentStorageLiveId(urlCtx.liveId));');
    expect(b).toContain('if (ctx.liveIdSwitched) {');
    // パネルへの通知は URL の ID(ch のタブは watch/ch… のまま。読むキーはパネルが決める)
    expect(b).toContain('notifyInlineIframeOfChannelSwitch(urlCtx.liveId || ctx.liveId);');
    // watch でない所を通ったら、以後の ch… は埋め込みデータを信用しない
    expect(b).toContain('chStorageUrlStable = chStorageBootUrlId == null;');
  });

  it('保存 ID は socialGroup を確かめた番組で決め、決める前だけ埋め込みデータを読む', () => {
    const b = bodyOf(content, 'resolveContentStorageLiveId');
    expect(b).toContain('if (chStorageNeedsProgramLookup(id, chStorageState)) props = extractEmbeddedDataProps(document);');
    expect(b).toContain("programLv: props ? pickApiProgramLvForBroadcastId(props, id) : '',");
    expect(b).toContain('trusted: chStorageUrlStable && id === chStorageBootUrlId,');
    expect(b).toContain('allowHold: liveId == null');
    expect(b).toContain('chStorageState = d.state;');
  });

  it('lv… に決めたら、返す前に対応表を書く(読み手が lv… を引けるように)', () => {
    const b = bodyOf(content, 'resolveContentStorageLiveId');
    const iPub = b.indexOf("if (d.kind === 'lv') maybePublishChProgramAlias(id, String(d.storageId), props);");
    expect(iPub).toBeGreaterThan(-1);
    expect(iPub).toBeLessThan(b.indexOf('return d.storageId;'));
  });

  it('起動時は番組が決まるまで待ってから記録の始動(startup の取り込み)に入る・待つ回数に上限がある', () => {
    const iWait = content.indexOf('  await waitForChStorageDecision();');
    expect(iWait).toBeGreaterThan(content.indexOf('  syncLiveIdFromLocation();\n  await readThumbSettings()'));
    // 記録の切り替え(storage.onChanged)は待つ前に聞き始める=待っている間の ON/OFF も取りこぼさない
    expect(iWait).toBeGreaterThan(content.indexOf('chrome.storage.onChanged.addListener((changes, area) => {'));
    expect(content.slice(iWait, iWait + 160)).toMatch(/\n\s+if \(recording && liveId\) \{\n\s+pendingRoots\.add\(document\.body\);/);
    expect(iWait).toBeLessThan(content.indexOf('scheduleDeepHarvest(DEEP_HARVEST_REASONS.startup);'));
    const w = bodyOf(content, 'waitForChStorageDecision');
    expect(w).toContain('i < 40 && liveId == null && chStorageIsHolding(chStorageState)');
    expect(w).toContain('syncLiveIdFromLocation();');
  });

  it('待っている間に届いた NDGR の行は捨てずに保留する(liveId が決まったら書く)', () => {
    const f = bodyOf(content, 'flushNdgrChatRowsBatch');
    expect(f).toMatch(/shouldDeferNdgrFlushUntilLiveId\(\{\s*recording,\s*locationAllows: locationAllowsCommentRecording\(\),\s*liveId\s*\}\)/);
    const sync = bodyOf(content, 'syncLiveIdFromLocation');
    expect(sync).toContain('keepLiveAndFlushPending(ctx.liveId);');
    // コメント欄だけのページも、番号が初めて分かったときは捨てずに書く(捨てるのは別の配信へ移ったときだけ)
    expect(sync).toContain('if (known && next && next !== known) leavePreviousLive(next);');
    expect(sync).toContain('keepLiveAndFlushPending(next);');
    expect(sync).not.toContain('clearNdgrChatRowsPending');
    const b = bodyOf(content, 'keepLiveAndFlushPending');
    expect(b).toMatch(/liveId = sameLiveId;\n\s+reconnectMutationObserver\(\);\n\s+if \(ndgrChatRowsPending\.length\)/);
  });

  it('見回り: URL の ch… で前の番組の印と対応表を見て、番組が替わっていたら切り替える', () => {
    const b = bodyOf(content, 'maybeDropEarlierProgramEndedMarker');
    expect(b).toContain("const lid = chStorageState ? chStorageState.ch : String(liveId || '').trim().toLowerCase();");
    const iPub = b.indexOf('maybePublishChProgramAlias(lid, programLv, props);');
    const iSw = b.indexOf('maybeSwitchChProgramOnPatrol(lid, programLv);');
    expect(iPub).toBeGreaterThan(-1);
    expect(iSw).toBeGreaterThan(iPub);
    const s = bodyOf(content, 'maybeSwitchChProgramOnPatrol');
    expect(s).toContain('if (!chStorageState || chStorageState.ch !== lid || !chStorageUrlStable) return;');
    expect(s).toContain("if (d.kind === 'program_change') syncLiveIdFromLocation();");
  });

  it('記録(コメント IDB)に添える watch URL は保存 ID の番組(ch のタブで lv… に書いているなら watch/lv…)', () => {
    expect(content.match(/pickStorageWatchUrl\(typeof location !== 'undefined' \? String\(location\.href \|\| ''\) : '', watchUrlBroadcastId, lid\)/g)).toHaveLength(2);
    // 記録の心臓部(persistCommentRowsImpl・recordPathUntouched の指紋)は触らない。自動バックアップの watchUrl は
    //   background の canonicalWatchUrl が「URL に保存 ID が入っていなければ watch/<保存 ID>」にそろえる。
    expect(bodyOf(bg, 'canonicalWatchUrl')).toContain('return `https://live.nicovideo.jp/watch/${lid}`;');
  });

  it('診断の aligned は URL の ID を保存 ID に通して比べる', () => {
    expect(bodyOf(content, 'buildGiftDiagnosticsBundle')).toContain('lid === storageIdForUrlId(urlLv, chStorageState);');
  });
});

describe('background: ch の番組が lv… で入ってくる経路', () => {
  it('対応表のキーと期限は lib と同じ(手書きのミラー)', () => {
    expect(bg).toContain(`const KEY_CH_PROGRAM_ALIAS_BG = '${KEY_CH_PROGRAM_ALIAS}';`);
    expect(CH_PROGRAM_ALIAS_FRESH_MS).toBe(12 * 60 * 60 * 1000);
    expect(bg).toContain('const CH_PROGRAM_ALIAS_FRESH_MS_BG = 12 * 60 * 60 * 1000;');
  });

  it('foregroundWatchLiveIds: 前面の ch のタブは今の番組の lv… も前面とみなす(古い対応・無い対応は ch… だけ)', async () => {
    const fnSrc = bodyOf(bg, 'foregroundWatchLiveIds');
    const now = Date.now();
    const alias = {
      ch1: { lv: 'lv111', at: now - 1000 },
      ch2: { lv: 'lv222', at: now - CH_PROGRAM_ALIAS_FRESH_MS - 1000 }
    };
    let gets = 0;
    const chrome = {
      tabs: {
        query: async () => [
          { url: 'https://live.nicovideo.jp/watch/ch1' },
          { url: 'https://live.nicovideo.jp/watch/ch2?ref=x' },
          { url: 'https://live.nicovideo.jp/watch/lv999' },
          { url: 'https://live.nicovideo.jp/watch/ch3' }
        ]
      },
      storage: { local: { get: async (k) => { gets += 1; return { [k]: alias }; } } }
    };
    const make = new Function(
      'chrome',
      'KEY_CH_PROGRAM_ALIAS_BG',
      'CH_PROGRAM_ALIAS_FRESH_MS_BG',
      'BACKFILL_BG_LV_RE',
      `${fnSrc}\nreturn foregroundWatchLiveIds;`
    );
    const fn = make(chrome, KEY_CH_PROGRAM_ALIAS, CH_PROGRAM_ALIAS_FRESH_MS, /^lv\d{1,15}$/);
    const out = await fn();
    expect([...out].sort()).toEqual(['ch1', 'ch2', 'ch3', 'lv111', 'lv999']);
    expect(gets).toBe(1);
    // ch のタブが無ければ対応表を読まない
    gets = 0;
    chrome.tabs.query = async () => [{ url: 'https://live.nicovideo.jp/watch/lv5' }];
    expect([...(await fn())]).toEqual(['lv5']);
    expect(gets).toBe(0);
  });

  it('コメント IDB の受け口は lv… だけ(ch の番組は content が lv… で送るので通る・ch… の退避は今までどおり断る)', () => {
    const b = bodyOf(bg, 'handleCommentDbAppend');
    expect(b).toContain("if (!/^lv\\d{1,15}$/.test(lid)) return { ok: false };");
    expect(bodyOf(bg, 'handleCommentDbEnsure')).toContain("if (!/^lv\\d{1,15}$/.test(lid)) return { ok: false };");
  });
});

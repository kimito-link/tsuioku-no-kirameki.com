import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildKokenGiftPersistPayload, resolveKokenGiftHistoryTarget } from './kokenGiftHistoryApi.js';

/**
 * 2026-12-14: チャンネル放送(watch/ch…)のタブのギフト履歴(koken /histories は番組 ID lv… しか受けない)。
 * - 叩くのはいつも lv…(ch… は API に渡さない)。保存は読み手が読むキー(content の保存 ID / popup の読む ID)。
 * - ch… のキーは毎週別の番組を指すので、前に保存した履歴が別の番組(lv…)なら混ぜない。
 * 単体はこのファイルの前半、content / popup の配線は後半。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (/** @type {string} */ p) => readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const content = read('src/extension/content-entry.js');
const popup = read('src/extension/popup-entry.js');

/** @param {string} src @param {string} name */
function bodyOf(src, name) {
  const start = src.search(new RegExp(`\\n(?:async )?function ${name}\\(`));
  expect(start, name).toBeGreaterThan(-1);
  const rest = src.slice(start + 10);
  const ends = [rest.indexOf('\nfunction '), rest.indexOf('\nasync function ')].filter((n) => n > -1);
  return src.slice(start, ends.length ? start + 10 + Math.min(...ends) : undefined);
}

/** @param {number} id @param {string} uid @param {number} point */
const page = (id, uid, point) => ({
  meta: { status: 200 },
  data: {
    nextCount: 0,
    totalPoint: point,
    showTimeBeginAt: 1780313433,
    histories: [{ id, supporterId: uid, supporterName: 'u' + uid, itemName: 'わこちゅ', point, contribution: point * 10, publishedAt: 1780320114 }]
  }
});

describe('resolveKokenGiftHistoryTarget — 叩く番組と書くキー', () => {
  it('lv… はそのまま(叩くのも書くのも lv…)', () => {
    expect(resolveKokenGiftHistoryTarget('LV350658954')).toEqual({ apiLv: 'lv350658954', storageId: 'lv350658954' });
  });
  it('★ch… は番組(lv…)が分かっているときだけ: lv… で叩いて ch… のキーに書く', () => {
    expect(resolveKokenGiftHistoryTarget('ch2646436', 'lv349000099')).toEqual({ apiLv: 'lv349000099', storageId: 'ch2646436' });
  });
  it('番組が分からない ch…(対応表が無い・古い=ch… のまま返る)・放送 ID でない値は叩かない', () => {
    expect(resolveKokenGiftHistoryTarget('ch2646436', '')).toBeNull();
    expect(resolveKokenGiftHistoryTarget('ch2646436', 'ch2646436')).toBeNull();
    expect(resolveKokenGiftHistoryTarget('', 'lv1')).toBeNull();
    expect(resolveKokenGiftHistoryTarget('sm9', 'lv1')).toBeNull();
    expect(resolveKokenGiftHistoryTarget('lv1/../x', '')).toBeNull();
  });
});

describe('buildKokenGiftPersistPayload — 別の番組の履歴を混ぜない', () => {
  it('★前の保存が別の番組(先週の lv…)なら捨てて今回の分だけ', () => {
    const lastWeek = buildKokenGiftPersistPayload([page(1, '111', 300)], null, { liveId: 'lv1000', now: 1 }).subApp;
    const { subApp, throws } = buildKokenGiftPersistPayload([page(2, '222', 500)], lastWeek, { liveId: 'lv2000', now: 2 });
    expect(subApp?.liveId).toBe('lv2000');
    expect(subApp?.history.map((h) => /** @type {any} */ (h).userId)).toEqual(['222']);
    expect(throws?.map((t) => t.userId)).toEqual(['222']);
  });
  it('同じ番組・番組の書かれていない古い保存は今までどおり足す', () => {
    const first = buildKokenGiftPersistPayload([page(1, '111', 300)], null, { liveId: 'lv1000', now: 1 }).subApp;
    expect(buildKokenGiftPersistPayload([page(2, '222', 500)], first, { liveId: 'lv1000', now: 2 }).subApp?.history).toHaveLength(2);
    const unlabeled = { ...first, liveId: '' };
    expect(buildKokenGiftPersistPayload([page(2, '222', 500)], unlabeled, { liveId: 'lv2000', now: 2 }).subApp?.history).toHaveLength(2);
  });
});

describe('content: ギフト履歴の取得(maybeFetchKokenGiftHistoryMirrorOnce)', () => {
  const b = bodyOf(content, 'maybeFetchKokenGiftHistoryMirrorOnce');
  it('lv… だけの手書きの判定ではなく、保存 ID と(ch… に退避中なら)確かめ済みの番組から決める', () => {
    expect(b).not.toMatch(/\^lv\\d/);
    expect(b).toContain("const target = resolveKokenGiftHistoryTarget(lid, chStorageState?.committed === lid ? chStorageState.programLv : '');");
    expect(b).toContain('if (!target) return;');
  });
  it('叩くのは番組の lv…、書くのは保存 ID(lid)のキー、履歴に添える番組も lv…', () => {
    expect(b).toContain('fetchKokenGiftHistoryAllViaExtension(target.apiLv, {');
    expect(b).toContain('const subKey = giftSubAppHistoryStorageKey(lid);');
    expect(b).toContain('const throwsKey = giftHistoryThrowsStorageKey(lid);');
    expect(b).toMatch(/buildKokenGiftPersistPayload\(jsonPages, prevSub, \{\s*now: Date\.now\(\),\s*liveId: target\.apiLv\s*\}\)/);
  });
  it('応答が来るまでに保存 ID が替わっていたら書かない', () => {
    expect(b).toContain('if (curLid !== lid) return;');
  });
});

describe('popup: ギフト履歴の同期(syncKokenGiftHistoryForPopup とその定期)', () => {
  it('読む ID が ch… でも、新しい対応表の今の番組で叩き、読む ID のキーに書く', () => {
    const b = bodyOf(popup, 'syncKokenGiftHistoryForPopup');
    expect(b).not.toMatch(/\^lv\\d/);
    expect(b).toContain('const target = resolveKokenGiftHistoryTarget(lid, canonicalBroadcastId(lid, popupChAliasCtx().aliasBag, Date.now()));');
    expect(b).toContain('fetchKokenGiftHistoryAllViaExtension(target.apiLv)');
    expect(b).toContain('const giftSubKey = giftSubAppHistoryStorageKey(lid);');
    expect(b).toContain('{ now: Date.now(), liveId: target.apiLv }');
  });
  it('定期の同期は ch… の読む ID も通す(番組を決めるのは syncKokenGiftHistoryForPopup)', () => {
    const i = popup.indexOf('/** ギフト履歴: koken API 自動同期');
    expect(i).toBeGreaterThan(-1);
    const block = popup.slice(i, popup.indexOf('}, GIFT_HISTORY_AUTO_SYNC_MS);', i));
    expect(block).toContain('if (!isBroadcastId(lid)) return;');
    expect(block).toContain('void syncKokenGiftHistoryForPopup(lid);');
  });
  it('パネルと北極星レーンは同じ読む ID(watchPopupLastPaintedLiveId)のキーを読む', () => {
    const b = bodyOf(popup, 'bindGiftHistoryStorageListenerOnce');
    expect(b).toContain("const lid = String(watchPopupLastPaintedLiveId || '').trim().toLowerCase();");
    expect(b).toContain('const subKey = giftSubAppHistoryStorageKey(lid);');
    expect(b).toContain('void renderGiftSubAppHistoryPanel(lid);');
  });
});

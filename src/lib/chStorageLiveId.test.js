import { describe, expect, it } from 'vitest';
import {
  CH_STORAGE_HOLD_MS,
  chStorageIsHolding,
  chStorageNeedsProgramLookup,
  decideChStorageLiveId,
  pickStorageWatchUrl,
  storageIdForUrlId
} from './chStorageLiveId.js';
import { resolveWatchPageContext, withStorageLiveId } from './watchContext.js';

const CH = 'ch2646436';
const LV1 = 'lv349000001';
const LV2 = 'lv349000002';
const T0 = 1_760_000_000_000;

/** @param {Partial<Parameters<typeof decideChStorageLiveId>[0]>} p */
const decide = (p) => decideChStorageLiveId({ urlId: CH, nowMs: T0, trusted: true, allowHold: true, ...p });

describe('decideChStorageLiveId: ch のタブの保存 ID', () => {
  it('URL が lv… ならそのまま(状態は持たない)', () => {
    expect(decide({ urlId: 'LV123' })).toEqual({ storageId: 'lv123', state: null, kind: 'not_ch' });
    expect(decide({ urlId: '' })).toEqual({ storageId: null, state: null, kind: 'not_ch' });
  });

  it('番組が分かれば最初から lv…(ch… には書かない)', () => {
    const d = decide({ programLv: LV1 });
    expect(d.kind).toBe('lv');
    expect(d.storageId).toBe(LV1);
    expect(d.state).toMatchObject({ ch: CH, committed: LV1, programLv: LV1, trusted: true });
  });

  it('分からない間は最大 CH_STORAGE_HOLD_MS だけ決めない(null)→ 間に合えば lv…', () => {
    const h = decide({});
    expect(h).toMatchObject({ storageId: null, kind: 'hold' });
    expect(chStorageIsHolding(h.state)).toBe(true);
    const later = decide({ state: h.state, nowMs: T0 + CH_STORAGE_HOLD_MS - 1, programLv: LV1 });
    expect(later).toMatchObject({ storageId: LV1, kind: 'lv' });
    expect(chStorageIsHolding(later.state)).toBe(false);
  });

  it('待っても分からなければ ch…(今までどおりの退避)・その番組の間は替えない(割らない)', () => {
    const h = decide({});
    const fb = decide({ state: h.state, nowMs: T0 + CH_STORAGE_HOLD_MS });
    expect(fb).toMatchObject({ storageId: CH, kind: 'ch_fallback' });
    // 後から番組が分かっても同じ番組なら ch… のまま(覚えるだけ)
    const noted = decide({ state: fb.state, nowMs: T0 + 60_000, programLv: LV1 });
    expect(noted).toMatchObject({ storageId: CH, kind: 'program_noted' });
    expect(decide({ state: noted.state, nowMs: T0 + 90_000, programLv: LV1 })).toMatchObject({ storageId: CH, kind: 'keep' });
    // 番組が替わったら新しい番組の lv… から書く
    expect(decide({ state: noted.state, nowMs: T0 + 99_000, programLv: LV2 })).toMatchObject({ storageId: LV2, kind: 'program_change' });
  });

  it('同じ URL のまま番組が替わった(終了→次の枠)→ 新しい lv…', () => {
    const a = decide({ programLv: LV1 });
    expect(decide({ state: a.state, programLv: LV1 })).toMatchObject({ storageId: LV1, kind: 'keep' });
    expect(decide({ state: a.state, programLv: '' })).toMatchObject({ storageId: LV1, kind: 'keep' });
    const b = decide({ state: a.state, programLv: LV2 });
    expect(b).toMatchObject({ storageId: LV2, kind: 'program_change' });
    expect(b.state).toMatchObject({ committed: LV2, programLv: LV2 });
  });

  it('別の配信から来たとき(allowHold=false)は待たずに ch…', () => {
    expect(decide({ allowHold: false })).toMatchObject({ storageId: CH, kind: 'ch_fallback' });
  });

  it('開いた URL のままでない(SPA で移動した)ときは埋め込みデータを信用せず ch…・番組替わりも見ない', () => {
    const u = decide({ trusted: false, programLv: LV1 });
    expect(u).toMatchObject({ storageId: CH, kind: 'untrusted' });
    expect(decide({ state: u.state, programLv: LV2 })).toMatchObject({ storageId: CH, kind: 'keep' });
  });

  it('別の ch… に移ったら状態を作り直す', () => {
    const a = decide({ programLv: LV1 });
    const b = decide({ urlId: 'ch9', state: a.state, trusted: false });
    expect(b.state).toMatchObject({ ch: 'ch9', committed: 'ch9' });
  });

  it('壊れた番組 ID・ch… を番組として渡されても使わない', () => {
    expect(decide({ programLv: 'ch123' })).toMatchObject({ kind: 'hold' });
    expect(decide({ programLv: 'lvX' })).toMatchObject({ kind: 'hold' });
  });
});

describe('chStorageNeedsProgramLookup: 埋め込みデータを読むのは決める前だけ', () => {
  it('lv…・決まった後は読まない / 新しい ch…・待っている間は読む', () => {
    expect(chStorageNeedsProgramLookup('lv1', null)).toBe(false);
    expect(chStorageNeedsProgramLookup(CH, null)).toBe(true);
    const h = decide({});
    expect(chStorageNeedsProgramLookup(CH, h.state)).toBe(true);
    expect(chStorageNeedsProgramLookup(CH, decide({ programLv: LV1 }).state)).toBe(false);
    expect(chStorageNeedsProgramLookup('ch9', decide({ programLv: LV1 }).state)).toBe(true);
    expect(chStorageNeedsProgramLookup(CH, decide({ trusted: false }).state)).toBe(false);
  });
});

describe('storageIdForUrlId / pickStorageWatchUrl', () => {
  const st = decide({ programLv: LV1 }).state;
  it('同じタブの ch… は決めた lv…、それ以外は URL の ID のまま', () => {
    expect(storageIdForUrlId(CH, st)).toBe(LV1);
    expect(storageIdForUrlId('CH2646436', st)).toBe(LV1);
    expect(storageIdForUrlId('ch9', st)).toBe('ch9');
    expect(storageIdForUrlId(LV2, st)).toBe(LV2);
    expect(storageIdForUrlId(CH, decide({}).state)).toBe(CH);
    expect(storageIdForUrlId(CH, null)).toBe(CH);
  });
  it('記録の watch URL: ID が同じ・分からないならタブの URL、ch のタブで lv… に書いているなら watch/lv…', () => {
    const href = `https://live.nicovideo.jp/watch/${CH}?ref=x`;
    expect(pickStorageWatchUrl(href, CH, LV1)).toBe(`https://live.nicovideo.jp/watch/${LV1}`);
    expect(pickStorageWatchUrl(href, CH, CH)).toBe(href);
    expect(pickStorageWatchUrl(href, '', LV1)).toBe(href);
    expect(pickStorageWatchUrl(href, CH, '')).toBe(href);
  });
});

describe('withStorageLiveId: 「別の配信」のリセットは保存 ID どうしで決める', () => {
  const href = `https://live.nicovideo.jp/watch/${CH}`;
  it('起動時に番組が分かった(null → lv…)はリセットしない', () => {
    const c = withStorageLiveId(resolveWatchPageContext(href, null), null, LV1);
    expect(c).toMatchObject({ liveId: LV1, isWatchPage: true, liveIdChanged: true, liveIdSwitched: false });
  });
  it('同じ番組のまま(lv… → lv…)は変化なし・URL が ch… でも switched にならない', () => {
    const c = withStorageLiveId(resolveWatchPageContext(href, LV1), LV1, LV1);
    expect(c).toMatchObject({ liveId: LV1, liveIdChanged: false, liveIdSwitched: false });
    // URL だけで比べると ch… ≠ lv… で switched=true になってしまう(これを避ける)
    expect(resolveWatchPageContext(href, LV1).liveIdSwitched).toBe(true);
  });
  it('番組が替わった(lv1 → lv2)・退避の ch… から次の番組(ch → lv2)はリセットする', () => {
    expect(withStorageLiveId(resolveWatchPageContext(href, LV1), LV1, LV2).liveIdSwitched).toBe(true);
    expect(withStorageLiveId(resolveWatchPageContext(href, CH), CH, LV2).liveIdSwitched).toBe(true);
  });
  it('待っている間(null)は liveId を決めない', () => {
    expect(withStorageLiveId(resolveWatchPageContext(href, null), null, null)).toMatchObject({ liveId: null, liveIdChanged: false, liveIdSwitched: false });
  });
});

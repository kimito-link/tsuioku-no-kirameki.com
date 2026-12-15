import { describe, expect, it } from 'vitest';
import {
  CH_PROGRAM_READ_EARLIER_MARGIN_MS,
  CH_PROGRAM_READ_STICKY_MS,
  chProgramReadDataUpdatedAt,
  chProgramReadIdCandidates,
  chProgramReadProbeKeys,
  pickChProgramReadId
} from './chProgramReadId.js';
import { CH_PROGRAM_ALIAS_FRESH_MS } from './broadcastUrl.js';

/**
 * PR B1: チャンネル放送(watch/ch…)の読み手が「lv… と ch… のどちらのキーを読むか」。
 * 今は content が ch… に書いているので、lv… のキーには何も無い → ch… を読む(=今までどおり)。
 * 次の段階で content が lv… に書き始めたら、lv… の方が新しくなる → lv… を読む。
 */
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const MIN = 60 * 1000;
const alias = { ch2646436: { lv: 'lv349000099', beginAtMs: NOW - 60 * MIN, at: NOW - 10 * MIN } };
/** @param {Record<string, number>} at id → updatedAt */
const probe = (at) =>
  Object.fromEntries(Object.entries(at).flatMap(([id, t]) => [[`nls_csummary_${id}`, { liveId: id, updatedAt: t }]]));

describe('chProgramReadIdCandidates', () => {
  it('ch… で対応が新しいときだけ [lv…, ch…](lv を先に見る)', () => {
    expect(chProgramReadIdCandidates('ch2646436', alias, NOW)).toEqual(['lv349000099', 'ch2646436']);
  });
  it('lv…・対応が無い・古いときは [id] だけ', () => {
    expect(chProgramReadIdCandidates('lv1', alias, NOW)).toEqual(['lv1']);
    expect(chProgramReadIdCandidates('ch9', alias, NOW)).toEqual(['ch9']);
    expect(chProgramReadIdCandidates('ch2646436', alias, NOW + CH_PROGRAM_ALIAS_FRESH_MS)).toEqual(['ch2646436']);
    expect(chProgramReadIdCandidates('ch2646436', null, NOW)).toEqual(['ch2646436']);
  });
  it('放送 ID でなければ []', () => {
    expect(chProgramReadIdCandidates('', alias, NOW)).toEqual([]);
    expect(chProgramReadIdCandidates('sm9', alias, NOW)).toEqual([]);
  });
});

describe('chProgramReadProbeKeys / chProgramReadDataUpdatedAt', () => {
  it('軽いキー 2 つ(本体 nls_comments_ は読まない)', () => {
    expect(chProgramReadProbeKeys(['lv1', 'ch2'])).toEqual([
      'nls_csummary_lv1',
      'nls_panel_summary_lv1',
      'nls_csummary_ch2',
      'nls_panel_summary_ch2'
    ]);
  });
  it('無ければ null・あれば新しい方の updatedAt・時刻が読めなければ 0', () => {
    expect(chProgramReadDataUpdatedAt({}, 'lv1')).toBeNull();
    expect(chProgramReadDataUpdatedAt({ nls_csummary_lv1: { updatedAt: 5 }, nls_panel_summary_lv1: { updatedAt: 9 } }, 'lv1')).toBe(9);
    expect(chProgramReadDataUpdatedAt({ nls_panel_summary_lv1: {} }, 'lv1')).toBe(0);
  });
});

describe('pickChProgramReadId', () => {
  it('★今(content が ch… に書いている): lv… のキーが空なら ch… を読む=動きは変わらない', () => {
    const r = pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: probe({ ch2646436: NOW - 1000 }) });
    expect(r).toMatchObject({ readId: 'ch2646436', reason: 'canonical_empty' });
  });
  it('対応が無い・古い・lv… の URL は生の ID のまま', () => {
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: null, nowMs: NOW }).readId).toBe('ch2646436');
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW + CH_PROGRAM_ALIAS_FRESH_MS, probeBag: probe({ lv349000099: NOW }) }).readId).toBe('ch2646436');
    expect(pickChProgramReadId({ rawId: 'LV5', aliasBag: alias, nowMs: NOW }).readId).toBe('lv5');
  });
  it('次の段階(content が lv… に書く): ch… は先週までの古いデータ → lv… の方が新しいので lv… を読む', () => {
    const r = pickChProgramReadId({
      rawId: 'ch2646436',
      aliasBag: alias,
      nowMs: NOW,
      probeBag: probe({ ch2646436: NOW - 7 * 24 * 60 * MIN, lv349000099: NOW - 2000 })
    });
    expect(r).toMatchObject({ readId: 'lv349000099', reason: 'raw_before_program' });
  });
  it('ch… に何も無く lv… にある → lv…', () => {
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: probe({ lv349000099: 1 }) }).readId).toBe('lv349000099');
  });
  it('両方とも書かれている(同じ番組を ch と lv の 2 タブで開いた)ときは、前に選んだ方を 30 秒差までは替えない', () => {
    const bag = probe({ ch2646436: NOW - 1000, lv349000099: NOW - 500 });
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: bag, prevReadId: 'ch2646436' })).toMatchObject({ readId: 'ch2646436', reason: 'sticky' });
    const bag2 = probe({ ch2646436: NOW - CH_PROGRAM_READ_STICKY_MS - 5000, lv349000099: NOW });
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: bag2, prevReadId: 'ch2646436' }).readId).toBe('lv349000099');
    const bag3 = probe({ ch2646436: NOW, lv349000099: NOW - 1000 });
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: bag3, prevReadId: 'lv349000099' })).toMatchObject({ readId: 'lv349000099', reason: 'sticky' });
  });
  it('前に選んだ方が無いときは新しい方(ch… が新しければ ch…)', () => {
    const bag = probe({ ch2646436: NOW, lv349000099: NOW - 60 * MIN });
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: bag })).toMatchObject({ readId: 'ch2646436', reason: 'raw_newer' });
  });
});

describe('pickChProgramReadId — 開いた直後(lv… にまだ何も書かれていない数秒・2026-12-14)', () => {
  const WEEK = 7 * 24 * 60 * MIN;
  it('★ch… の最後の書き込みが今の番組より前(先週)なら、lv… が空でも lv…(先週までの記録を見せない)', () => {
    const r = pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: probe({ ch2646436: NOW - WEEK }) });
    expect(r).toMatchObject({ readId: 'lv349000099', reason: 'raw_before_program' });
  });
  it('ch… も lv… も空なら lv…(content がこれから書くキー)', () => {
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: {} })).toMatchObject({ readId: 'lv349000099', reason: 'raw_before_program' });
  });
  it('★ch… にいま書いている(番組を確かめられず退避中)なら ch… のまま', () => {
    const r = pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: probe({ ch2646436: NOW - 2000 }) });
    expect(r).toMatchObject({ readId: 'ch2646436', reason: 'canonical_empty' });
  });
  it('番組の開始の少し前(余裕の内)に書かれた ch… は今の番組の分とみなす(時計のずれ・続けて始まる枠)', () => {
    const t = NOW - 60 * MIN - CH_PROGRAM_READ_EARLIER_MARGIN_MS + 1000;
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: probe({ ch2646436: t }) }).readId).toBe('ch2646436');
    const t2 = NOW - 60 * MIN - CH_PROGRAM_READ_EARLIER_MARGIN_MS - 1000;
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: probe({ ch2646436: t2 }) }).readId).toBe('lv349000099');
  });
  it('開始前の待合室: 対応表の at が beginAtMs より早ければ at で比べる(at の後に書かれた ch… は今の分)', () => {
    const waiting = { ch2646436: { lv: 'lv349000099', beginAtMs: NOW + 30 * MIN, at: NOW - 5 * MIN } };
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: waiting, nowMs: NOW, probeBag: probe({ ch2646436: NOW - MIN }) }).readId).toBe('ch2646436');
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: waiting, nowMs: NOW, probeBag: probe({ ch2646436: NOW - WEEK }) }).readId).toBe('lv349000099');
  });
  it('対応表が無い・古い・beginAtMs が無いときは今までどおり(先週の ch… でも ch…)', () => {
    const old = probe({ ch2646436: NOW - WEEK });
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: null, nowMs: NOW, probeBag: old }).readId).toBe('ch2646436');
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW + CH_PROGRAM_ALIAS_FRESH_MS, probeBag: old }).readId).toBe('ch2646436');
    const noBegin = { ch2646436: { lv: 'lv349000099', at: NOW - 10 * MIN } };
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: noBegin, nowMs: NOW, probeBag: old })).toMatchObject({ readId: 'ch2646436', reason: 'canonical_empty' });
  });
  it('前に ch… を選んでいても、ch… が今の番組より前なら lv… へ(30 秒の据え置きより先に見る)', () => {
    const bag = probe({ ch2646436: NOW - WEEK, lv349000099: NOW - WEEK + 10_000 });
    expect(pickChProgramReadId({ rawId: 'ch2646436', aliasBag: alias, nowMs: NOW, probeBag: bag, prevReadId: 'ch2646436' }).readId).toBe('lv349000099');
  });
});

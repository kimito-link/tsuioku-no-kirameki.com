import { describe, it, expect } from 'vitest';
import { nicoTimeshiftSnapshotFields, isConfirmedNicoTimeshift, buildNicoTimeshiftModel, timeshiftCount } from './nicoTimeshift.js';

const url = 'https://live.nicovideo.jp/watch/lv123';
const props = { program: { nicoliveProgramId: 'lv123', status: 'ENDED', endTime: 1700000100, statistics: { watchCount: 100, commentCount: 12 } } };
const snapshot = { liveId: 'lv123', ...nicoTimeshiftSnapshotFields(props, url) };
const row = (no, text = 'ありがとう！', userId = '123456') => ({ liveId: 'lv123', commentNo: String(no), text, userId, nickname: 'りんく', vpos: 2100 });
const model = (rows, extra = {}) => buildNicoTimeshiftModel({ snapshot, liveId: 'lv123', rows, readState: 'storage_ok', ...extra });

describe('終了証拠と番組の境界', () => {
  it('公式ENDEDとwatch URLからだけ証拠を作る', () => {
    expect(isConfirmedNicoTimeshift(snapshot, 'lv123')).toBe(true);
    expect(nicoTimeshiftSnapshotFields(props, 'https://sp.live.nicovideo.jp/watch/lv123')).toHaveProperty('nicoTimeshift');
  });
  it.each(['ON_AIR', 'BEFORE_RELEASE', '', undefined, 'unknown'])('ライブ・不明(%s)には証拠も表示も作らない', (status) => {
    const fields = nicoTimeshiftSnapshotFields({ program: { ...props.program, status } }, url);
    expect(fields).toEqual({});
    expect(buildNicoTimeshiftModel({ snapshot: { liveId: 'lv123', ...fields }, liveId: 'lv123', rows: [row(1)] })).toBeNull();
  });
  it.each(['https://live.nicovideo.jp/watch/lv999', 'https://www.nicovideo.jp/watch/sm9', 'https://evil.test/watch/lv123', 'http://live.nicovideo.jp/watch/lv123'])('別番組・別サイト(%s)に終了証拠を渡さない', (href) => {
    expect(nicoTimeshiftSnapshotFields(props, href)).toEqual({});
  });
  it('同じ番組でなければ古いsnapshotを採らない', () => {
    expect(isConfirmedNicoTimeshift(snapshot, 'lv999')).toBe(false);
    expect(isConfirmedNicoTimeshift({ ...snapshot, liveId: 'lv999' }, 'lv999')).toBe(false);
  });
  it('終了時刻が欠けても公式終了状態は使え、時刻は未取得のまま', () => {
    const fields = nicoTimeshiftSnapshotFields({ program: { status: 'ENDED' } }, url);
    expect(fields.nicoTimeshift.endAtMs).toBeNull();
  });
});

describe('本文・参照・色・応援・未計測', () => {
  it.each([null, undefined, '', ' ', false, true, -1, NaN, Infinity, {}, []])('欠損や不正(%s)を0にしない', (value) => {
    expect(timeshiftCount(value)).toBeNull();
  });
  it('公式0は0、未取得はnull、観測値を優先する', () => {
    const m = model([], { snapshot: { ...snapshot, officialViewerCount: 0, officialAdPointsNdgr: 0 } });
    expect(m.official).toEqual({ visitors: 100, comments: 12, gifts: null, ads: 0 });
    const zero = model([], { snapshot: { ...snapshot, nicoTimeshift: { ...snapshot.nicoTimeshift, watchCount: 0, commentCount: 0 } } });
    expect(zero.official.visitors).toBe(0); expect(zero.official.comments).toBe(0);
  });
  it('空の未読と、読めた0行を区別する', () => {
    expect(model(null, { readState: 'missing' }).gauge.text.captured).toBeNull();
    expect(model([], { readState: 'storage_ok' }).gauge.text.captured).toBe(0);
    expect(model(null, { readState: 'missing' }).gauge.gifts.captured).toBeNull();
  });
  it('本文・再生位置と実在する番号参照を保ち、欠けた参照は未取得のまま', () => {
    const m = model([row(1), row(2, '>>1 うれしい！'), row(3, '>>99 どういうこと？')]);
    expect(m.comments[0].timeText).toBe('0:21');
    expect(m.comments[1].replyTo).toBe('>>1');
    expect(m.comments[1].referenceResolved).toBe(true);
    expect(m.comments[2].referenceResolved).toBe(false);
    expect(m.gauge.reply.captured).toBe(2);
    expect(m.comments.every((c) => /^#[0-9a-f]{6}$/i.test(c.emotion.color))).toBe(true);
  });
  it('別番組・不正1件・重複を混ぜず、残りの本文を描く', () => {
    const m = model([null, row(1), row(1), { ...row(2), liveId: 'lv999' }, { text: {} }, row(3)]);
    expect(m.comments).toHaveLength(2);
  });
  it('匿名を安定番号と個別の顔で識別し、数値IDは公式リンクを持つ', () => {
    const m = model([row(1, 'うれしい', 'a:anonymous1'), row(2, '楽しい', 'a:anonymous2'), row(3)]);
    const anon = m.people.filter((p) => p.id.startsWith('a:'));
    expect(anon).toHaveLength(2);
    // 保存に本当の名前(りんく)があれば匿名 ID でもその名前を出す。名前が置き字「匿名」だけなら安定番号の「匿名NNN」。
    expect(anon[0].name).toBe('りんく');
    const placeholder = model([{ ...row(1, 'うれしい', 'a:anonymous1'), nickname: '匿名' }]);
    expect(placeholder.people[0].name).toMatch(/^匿名\d+/);
    expect(anon[0].avatarUrl).not.toBe(anon[1].avatarUrl);
    expect(m.people.find((p) => p.id === '123456').url).toBe('https://www.nicovideo.jp/user/123456');
  });
  it('ギフトの実データを使い、広告ptや円を推測しない', () => {
    const m = model([row(1)], { gifts: [{ userId: '123456', itemName: '応援メガホン', point: 10 }, { itemName: '不明ポイント', point: null }] });
    expect(m.support.map((g) => g.points)).toEqual([10, null]);
    expect(m.official.gifts).toBeNull();
    expect(m.official.ads).toBeNull();
  });
  it('処理上限を超えた行は全件取得済みと呼ばず、表示分だけを数える', () => {
    const m = model(Array.from({ length: 220 }, (_, i) => row(i)));
    expect(m.comments).toHaveLength(200);
    expect(m.shown).toHaveLength(3);
    expect(m.limited).toBe(true);
    expect(m.gauge.text.page).toBeNull();
    expect(m.gauge.text.shown).toBe(3);
  });
});

it('終了証拠は番組が一致するときだけ既存鏡に渡し、ライブでは何も足さない', async () => {
  const { nicoTimeshiftMirrorFields } = await import('./nicoTimeshift.js');
  expect(nicoTimeshiftMirrorFields(snapshot, 'lv999')).toEqual({});
  expect(nicoTimeshiftMirrorFields({ liveId: 'lv123' }, 'lv123')).toEqual({});
  const got = nicoTimeshiftMirrorFields({ ...snapshot, officialGiftPointsNdgr: 0, officialAdPointsNdgr: null }, 'lv123');
  expect(got.nicoTimeshiftSnapshot.officialGiftPointsNdgr).toBe(0);
  expect(got.nicoTimeshiftSnapshot.officialAdPointsNdgr).toBeNull();
});

it('別番組しかない未読の材料を取得済み0と呼ばない', () => {
  const m = model([{ ...row(1), liveId: 'lv999' }], { readState: 'missing' });
  expect(m.gauge.text.captured).toBeNull();
  expect(m.gauge.gifts.captured).toBeNull();
});

it('新しいMO・タイマー・通信・保存書込を増やさず、巨大ファイルの行数を守る', async () => {
  const { readFileSync } = await import('node:fs');
  for (const file of ['../../extension/nico-timeshift-surface.js', './nicoTimeshift.js']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    expect(source).not.toMatch(/\b(?:fetch|setTimeout|setInterval|MutationObserver|WebSocket|XMLHttpRequest)\s*\(/);
    expect(source).not.toMatch(/storage[^\n]*\.set\s*\(/);
  }
  const popup = readFileSync(new URL('../../extension/popup-entry.js', import.meta.url), 'utf8');
  const venue = readFileSync(new URL('../../extension/venueBar.js', import.meta.url), 'utf8');
  expect(popup.trimEnd().split(/\r?\n/).length).toBeLessThanOrEqual(21935);
  expect(venue.trimEnd().split(/\r?\n/).length).toBeLessThanOrEqual(7555);
  expect(popup).not.toContain('gifts: _giftsForMirror }); applyMarketing');
  expect(venue).toContain("result.rows.length || (result.fromChunks && result.complete) ? 'storage_ok' : 'missing'");
  expect(venue).toContain("activeLiveId = liveId; timeshift.update");
});


it('同接の0を来場と取り違えず、未観測のコメント0も使わない', () => {
  const empty = { ...snapshot, nicoTimeshift: { ...snapshot.nicoTimeshift, watchCount: null, commentCount: null }, officialViewerCount: 0, officialCommentCount: 0 };
  expect(model([], { snapshot: empty }).official).toMatchObject({ visitors: null, comments: null });
  expect(model([], { snapshot: { ...empty, officialCommentStatsUpdatedAt: 123 } }).official.comments).toBe(0);
  expect(snapshot.officialCommentCount).toBe(12);
});

it('snapshotでも未取得コメントを0にしない。終了時だけ公式値を補う', () => {
  const p = { program: { status: 'ENDED' } };
  expect(nicoTimeshiftSnapshotFields(p, url, { commentCount: 0 }).officialCommentCount).toBeNull();
  expect(nicoTimeshiftSnapshotFields(p, url, { commentCount: 0, updatedAt: 123 }).officialCommentCount).toBe(0);
  expect(nicoTimeshiftSnapshotFields({ program: { status: 'ON_AIR' } }, url, { commentCount: 0, updatedAt: 123 })).toEqual({});
});

describe('タイムシフト詳細の名前: 保存の名前を使い、見える文字の無い名前は名前なしとする', () => {
  it('ハングルの穴埋め(U+3164)だけの名前は「名前は未取得」にし、ID は保存のまま出す', () => {
    const m = model([{ ...row(1), userId: '10232903', nickname: '\u3164'.repeat(16) }]);
    expect(m.people[0].name).toBe('名前は未取得');
    expect(m.people[0].id).toBe('10232903');
  });
  it('保存が匿名(名前「名無し」・ID 空)のギフト送り主は、保存どおり「名無し」のまま', () => {
    const m = model([row(1)], { gifts: [{ userId: '', nickname: '名無し', itemName: '牛丼(並盛)', point: 10 }] });
    expect(m.support[0].person.name).toBe('名無し');
    expect(m.support[0].person.id).toBe('');
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pickUpdateNote, shouldShowUpdateReady } from './updateReady.js';
import { CHANGELOG_NOTE_FORBIDDEN } from './whatsNewNotice.js';

describe('更新の案内の判定', () => {
  it('古い版では出し、最新版・新しい版では出さない', () => {
    expect(shouldShowUpdateReady({ running: '0.1.9', ready: '0.1.10' })).toBe(true);
    expect(shouldShowUpdateReady({ running: '0.1.10', ready: '0.1.10' })).toBe(false);
    expect(shouldShowUpdateReady({ running: '0.1.11', ready: '0.1.10' })).toBe(false);
  });
  it('「あとで」を押した版は出さず、その次の版では出す', () => {
    expect(shouldShowUpdateReady({ running: '0.1.9', ready: '0.1.10', dismissed: '0.1.10' })).toBe(false);
    expect(shouldShowUpdateReady({ running: '0.1.9', ready: '0.1.11', dismissed: '0.1.10' })).toBe(true);
  });
  it('版が読めないときは出さない', () => {
    expect(shouldShowUpdateReady({ running: '0.1.9', ready: '' })).toBe(false);
    expect(shouldShowUpdateReady({ running: undefined, ready: '0.1.10' })).toBe(false);
  });
  it('一言は、入手できる版までの中でいちばん新しいもの。先に書いた次の版の一言は出さない', () => {
    const entries = [{ version: '0.1.5', note: 'a' }, { version: '0.1.12', note: 'c' }, { version: '0.1.10', note: 'b' }];
    expect(pickUpdateNote(entries, { running: '0.1.4', ready: '0.1.11' })).toBe('b');
    expect(pickUpdateNote(entries, { running: '0.1.10', ready: '0.1.11' })).toBe('');
    expect(pickUpdateNote(undefined, { running: '0.1.4', ready: '0.1.11' })).toBe('');
  });
});

describe('update-notes.json', () => {
  const notes = JSON.parse(readFileSync('tsuioku-no-kirameki/update-notes.json', 'utf8'));
  it.each([...notes.extension, ...notes.app])('$version の一言は短く、案内に使わない言葉が無い', ({ version, note }) => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(note.length).toBeGreaterThan(0);
    expect(note.length).toBeLessThanOrEqual(60);
    for (const { re } of CHANGELOG_NOTE_FORBIDDEN) expect(note).not.toMatch(re);
  });
  it('アプリの次に出す版に一言がある', () => {
    const { marketingVersion } = JSON.parse(readFileSync('mobile/app.config.json', 'utf8')).stores;
    expect(notes.app.map((e) => e.version)).toContain(marketingVersion);
  });
});

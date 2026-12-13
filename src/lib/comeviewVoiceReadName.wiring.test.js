import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { comeviewVoiceReadName } from './comeviewUserNotes.js';
import { buildVoiceReadingText } from './voicevoxClient.js';

/**
 * コメビュの名前読み(2026-12-13 QA)。
 *   一覧の行は配信者が付けたニックネーム(わんコメ式・表示名の上書き)を出すのに、声は元の名前のまま読んでいた。
 *   読みにくい名前に読み仮名のニックネームを付けても、匿名さんに名前を付けても、名前読み ON の声には効かなかった。
 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = readFileSync(path.join(repoRoot, 'src/extension/comeview-entry.js'), 'utf8').replace(/\r\n/g, '\n');
const iEnq = src.indexOf('function enqueueVoiceTimelineItems(items) {');
const enq = src.slice(iEnq, src.indexOf('const candidate = {', iEnq));

describe('comeviewVoiceReadName(声で読む名前)', () => {
  it('★ニックネームがあれば元の名前より先に読む', () => {
    expect(comeviewVoiceReadName({ nickname: '柿ピー🥜XxX' }, { nickname: 'かきぴー' })).toBe('かきぴー');
  });
  it('★匿名さんでもニックネームを付けていれば読む', () => {
    expect(comeviewVoiceReadName({ nickname: '', userId: 'a:AbCdEfGh' }, { nickname: '常連のあの人' })).toBe('常連のあの人');
  });
  it('ニックネームが無い・空白だけなら元の名前(今までどおり)', () => {
    expect(comeviewVoiceReadName({ nickname: ' たろう ' }, null)).toBe('たろう');
    expect(comeviewVoiceReadName({ nickname: 'たろう' }, { nickname: '   ' })).toBe('たろう');
    expect(comeviewVoiceReadName({ nickname: 'たろう' }, { label: '常連' })).toBe('たろう');
  });
  it('どちらも無ければ空(名前を読まない)', () => {
    expect(comeviewVoiceReadName(null, null)).toBe('');
    expect(comeviewVoiceReadName({}, undefined)).toBe('');
  });
  it('読み上げる文は「ニックネーム、本文」になる', () => {
    const name = comeviewVoiceReadName({ nickname: '柿ピー🥜XxX' }, { nickname: 'かきぴー' });
    expect(buildVoiceReadingText({ name, text: 'こんばんは' })).toBe('かきぴー、こんばんは');
  });
});

describe('コメビュの読み上げ列への配線', () => {
  it('★名前読みの名前は一覧と同じノート(noteForTimelineItem)から決める', () => {
    expect(iEnq).toBeGreaterThan(0);
    expect(enq).toContain('comeviewVoiceReadName(item, noteForTimelineItem(item))');
    expect(enq).not.toContain("String(item.nickname || '').trim()");
  });
});

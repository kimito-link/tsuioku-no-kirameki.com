// storyUserLaneMeta.test.js
// characterization test: storyUserLaneMetaLines は popup-entry.js のローカル関数を
//   1バイトも変えずに lib へ抽出したもの。文言・分岐を固定して退化を防ぐ。

import { describe, it, expect } from 'vitest';
import { anonymousDisplayLabel } from './nicoUserPage.js';
import { storyUserLaneMetaLines } from './storyUserLaneMeta.js';

describe('storyUserLaneMetaLines', () => {
  it('userId 無し + dedupeKey t: → サムネURLで区別の文言', () => {
    expect(storyUserLaneMetaLines({ userId: '' }, '', 't:abc')).toEqual({
      idLine: '—',
      nameLine: 'ユーザーID未取得（サムネURLで区別）'
    });
  });

  it('userId 無し + dedupeKey s: → 行IDで区別の文言', () => {
    expect(storyUserLaneMetaLines({ userId: '' }, '', 's:xyz')).toEqual({
      idLine: '—',
      nameLine: 'ユーザーID未取得（行IDで区別）'
    });
  });

  it('userId 無し + dedupeKey 無し → ID未取得', () => {
    expect(storyUserLaneMetaLines({ userId: '' }, '', '')).toEqual({
      idLine: '—',
      nameLine: 'ID未取得'
    });
  });

  it('名前だけで届いたギフト・広告の人 → 内部の番号を ID の行に出さない', () => {
    expect(storyUserLaneMetaLines({ userId: 'gift:ななみ', nickname: 'ななみ' }, '', '')).toEqual({ idLine: '', nameLine: 'ななみ' });
    expect(storyUserLaneMetaLines({ userId: 'sup:wis', nickname: '' }, '', '')).toEqual({ idLine: '', nameLine: 'wis' });
  });

  it('匿名スタイルの userId → compact ID + 匿名ニックネームフォールバック', () => {
    const r = storyUserLaneMetaLines({ userId: 'a:anon123', nickname: '' }, '', '');
    // idLine/nameLine は空でも '—' で埋まる
    expect(typeof r.idLine).toBe('string');
    expect(typeof r.nameLine).toBe('string');
    expect(r.idLine).not.toBe('');
    expect(r.nameLine).not.toBe('');
  });

  it('数値ID + http サムネ + ニックネーム → ニックネームをそのまま名前行に', () => {
    const r = storyUserLaneMetaLines(
      { userId: '123456', nickname: 'りんくファン' },
      'https://example.test/icon.png',
      ''
    );
    expect(r.nameLine).toBe('りんくファン');
    expect(r.idLine).not.toBe('—');
  });

  it('数値ID + ニックネーム無し → u/<uid> 形のフォールバック', () => {
    const r = storyUserLaneMetaLines({ userId: '123456', nickname: '' }, '', '');
    expect(r.nameLine).not.toBe('');
    expect(r.idLine).not.toBe('—');
  });

  it('数値ID で http 無しだが nick あり → nick を名前行に', () => {
    const r = storyUserLaneMetaLines({ userId: '123456', nickname: 'こんた推し' }, '', '');
    expect(r.nameLine).toBe('こんた推し');
  });

  it('entry が null でも落ちない(ID未取得)', () => {
    expect(storyUserLaneMetaLines(null, '', '')).toEqual({
      idLine: '—',
      nameLine: 'ID未取得'
    });
  });
});

// v0.1.1558: タイムシフトの a: 無し hashed 匿名は名前行が「匿名」（a: と同じ）。
describe('storyUserLaneMetaLines: hashed 匿名 (v0.1.1558)', () => {
  it('hashed 匿名 uid + nickname 空 → nameLine「匿名NNN」(会場と同じ番号)・idLine は汎用短縮（sIEHq…Bv8）', () => {
    const r = storyUserLaneMetaLines({ userId: 'sIEHqCaHKR_Pe1v1ZU61TnVABv8', nickname: '' }, '', '');
    expect(r.nameLine).toBe(anonymousDisplayLabel('sIEHqCaHKR_Pe1v1ZU61TnVABv8'));
    expect(r.nameLine).toMatch(/^匿名\d+$/);
    expect(r.idLine).toBe('sIEHq…Bv8');
    expect(r.nameLine).not.toMatch(/^u\//);
  });
});

describe('応援マスの匿名に番号(2026-12-05)', () => {
  it('a: 匿名 + 名前「匿名」/空 → 会場と同じ匿名NNN・名前のある匿名はそのまま', () => {
    expect(storyUserLaneMetaLines({ userId: 'a:fp55xyz555', nickname: '匿名' }, '', '').nameLine).toBe('匿名3430');
    expect(storyUserLaneMetaLines({ userId: 'a:fp55xyz555', nickname: '' }, '', '').nameLine).toBe('匿名3430');
    expect(storyUserLaneMetaLines({ userId: 'a:fp55xyz555', nickname: 'たぬ' }, '', '').nameLine).toBe('たぬ');
  });
});

import { describe, it, expect } from 'vitest';
import {
  teamLabel,
  officialEventUrl,
  OFFICIAL_AKA_URL,
  OFFICIAL_SHIRO_URL,
} from './constants.js';

describe('teamLabel', () => {
  it('aka のときだけ紅組を返す', () => {
    expect(teamLabel('aka')).toBe('紅組');
  });

  it('shiro のとき白組を返す', () => {
    expect(teamLabel('shiro')).toBe('白組');
  });

  it('aka 以外の通常文字列はすべて白組を返す', () => {
    expect(teamLabel('AKA')).toBe('白組');
    expect(teamLabel('Aka')).toBe('白組');
    expect(teamLabel('akA')).toBe('白組');
    expect(teamLabel('aka ')).toBe('白組');
    expect(teamLabel(' aka')).toBe('白組');
    expect(teamLabel('aka\n')).toBe('白組');
    expect(teamLabel('\taka')).toBe('白組');
    expect(teamLabel('akaaka')).toBe('白組');
    expect(teamLabel('ak')).toBe('白組');
    expect(teamLabel('a')).toBe('白組');
    expect(teamLabel('shiro ')).toBe('白組');
    expect(teamLabel('red')).toBe('白組');
    expect(teamLabel('white')).toBe('白組');
  });

  it('空文字・null・undefined は白組を返す', () => {
    expect(teamLabel('')).toBe('白組');
    expect(teamLabel(null)).toBe('白組');
    expect(teamLabel(undefined)).toBe('白組');
    expect(teamLabel()).toBe('白組');
  });

  it('数値・真偽値・NaN は白組を返す', () => {
    expect(teamLabel(0)).toBe('白組');
    expect(teamLabel(1)).toBe('白組');
    expect(teamLabel(-1)).toBe('白組');
    expect(teamLabel(NaN)).toBe('白組');
    expect(teamLabel(Infinity)).toBe('白組');
    expect(teamLabel(-Infinity)).toBe('白組');
    expect(teamLabel(true)).toBe('白組');
    expect(teamLabel(false)).toBe('白組');
  });

  it('オブジェクト・配列・関数は白組を返す', () => {
    expect(teamLabel({})).toBe('白組');
    expect(teamLabel({ team: 'aka' })).toBe('白組');
    expect(teamLabel([])).toBe('白組');
    expect(teamLabel(['aka'])).toBe('白組');
    expect(teamLabel(['shiro'])).toBe('白組');
    expect(teamLabel(() => 'aka')).toBe('白組');
  });

  it('日本語・全角文字は白組を返す', () => {
    expect(teamLabel('紅組')).toBe('白組');
    expect(teamLabel('白組')).toBe('白組');
    expect(teamLabel('あか')).toBe('白組');
    expect(teamLabel('しろ')).toBe('白組');
    expect(teamLabel('ａｋａ')).toBe('白組');
    expect(teamLabel('ＡＫＡ')).toBe('白組');
    expect(teamLabel('ａ')).toBe('白組');
    expect(teamLabel('　aka')).toBe('白組');
    expect(teamLabel('aka　')).toBe('白組');
  });

  it('絵文字・記号は白組を返す', () => {
    expect(teamLabel('🔴')).toBe('白組');
    expect(teamLabel('⚪')).toBe('白組');
    expect(teamLabel('🔴aka')).toBe('白組');
    expect(teamLabel('aka🔴')).toBe('白組');
    expect(teamLabel('✨')).toBe('白組');
    expect(teamLabel(' ')).toBe('白組');
  });

  it('巨大な文字列は白組を返す', () => {
    expect(teamLabel('a'.repeat(10000))).toBe('白組');
    expect(teamLabel('aka' + 'a'.repeat(10000))).toBe('白組');
    expect(teamLabel('a'.repeat(10000) + 'aka')).toBe('白組');
    expect(teamLabel('しろ'.repeat(5000))).toBe('白組');
  });

  it('Symbol や BigInt は白組を返す', () => {
    expect(teamLabel(Symbol('aka'))).toBe('白組');
    expect(teamLabel(0n)).toBe('白組');
    expect(teamLabel(1n)).toBe('白組');
  });
});

describe('officialEventUrl', () => {
  it('定数が期待する URL である', () => {
    expect(OFFICIAL_AKA_URL).toBe('https://blog.nicovideo.jp/niconews/15102');
    expect(OFFICIAL_SHIRO_URL).toBe('https://blog.nicovideo.jp/niconews/15104');
  });

  it('aka のときだけ OFFICIAL_AKA_URL を返す', () => {
    expect(officialEventUrl('aka')).toBe(OFFICIAL_AKA_URL);
    expect(officialEventUrl('aka')).toBe('https://blog.nicovideo.jp/niconews/15102');
  });

  it('shiro のとき OFFICIAL_SHIRO_URL を返す', () => {
    expect(officialEventUrl('shiro')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('shiro')).toBe('https://blog.nicovideo.jp/niconews/15104');
  });

  it('aka 以外の通常文字列はすべて OFFICIAL_SHIRO_URL を返す', () => {
    expect(officialEventUrl('AKA')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('Aka')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('akA')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('aka ')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(' aka')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('aka\n')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('\taka')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('akaaka')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('ak')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('a')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('shiro ')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('red')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('white')).toBe(OFFICIAL_SHIRO_URL);
  });

  it('空文字・null・undefined は OFFICIAL_SHIRO_URL を返す', () => {
    expect(officialEventUrl('')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(null)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(undefined)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl()).toBe(OFFICIAL_SHIRO_URL);
  });

  it('数値・真偽値・NaN は OFFICIAL_SHIRO_URL を返す', () => {
    expect(officialEventUrl(0)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(1)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(-1)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(15102)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(15104)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(NaN)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(Infinity)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(-Infinity)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(true)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(false)).toBe(OFFICIAL_SHIRO_URL);
  });

  it('オブジェクト・配列・関数は OFFICIAL_SHIRO_URL を返す', () => {
    expect(officialEventUrl({})).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl({ team: 'aka' })).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl([])).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(['aka'])).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(['shiro'])).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(() => 'aka')).toBe(OFFICIAL_SHIRO_URL);
  });

  it('日本語・全角文字は OFFICIAL_SHIRO_URL を返す', () => {
    expect(officialEventUrl('紅組')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('白組')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('あか')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('しろ')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('ａｋａ')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('ＡＫＡ')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('　aka')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('aka　')).toBe(OFFICIAL_SHIRO_URL);
  });

  it('絵文字・記号は OFFICIAL_SHIRO_URL を返す', () => {
    expect(officialEventUrl('🔴')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('⚪')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('🔴aka')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('aka🔴')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('✨')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(' ')).toBe(OFFICIAL_SHIRO_URL);
  });

  it('巨大な文字列は OFFICIAL_SHIRO_URL を返す', () => {
    expect(officialEventUrl('a'.repeat(10000))).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('aka' + 'a'.repeat(10000))).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('a'.repeat(10000) + 'aka')).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl('しろ'.repeat(5000))).toBe(OFFICIAL_SHIRO_URL);
  });

  it('Symbol や BigInt は OFFICIAL_SHIRO_URL を返す', () => {
    expect(officialEventUrl(Symbol('aka'))).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(0n)).toBe(OFFICIAL_SHIRO_URL);
    expect(officialEventUrl(1n)).toBe(OFFICIAL_SHIRO_URL);
  });

  it('aka とそれ以外で返る URL が異なる', () => {
    expect(officialEventUrl('aka')).not.toBe(officialEventUrl('shiro'));
    expect(officialEventUrl('aka')).not.toBe(officialEventUrl(''));
    expect(officialEventUrl('aka')).not.toBe(officialEventUrl(null));
  });
});

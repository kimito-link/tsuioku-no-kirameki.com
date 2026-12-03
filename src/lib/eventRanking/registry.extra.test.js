import { describe, it, expect } from 'vitest';
import {
  EVENTS,
  OFFICIAL_HOSTS,
  isEventId,
  isOfficialSourceUrl,
  groupLabel,
} from './registry.js';

describe('isEventId', () => {
  it('実在のイベント id と単純な小文字 id を受け付ける', () => {
    expect(isEventId('kouhaku-2026')).toBe(true);
    expect(isEventId('a')).toBe(true);
    expect(isEventId('z')).toBe(true);
    expect(isEventId('0')).toBe(true);
    expect(isEventId('9')).toBe(true);
    expect(isEventId('abc123')).toBe(true);
    expect(isEventId('123abc')).toBe(true);
  });

  it('ハイフンで区切られた小文字・数字を受け付ける', () => {
    expect(isEventId('a-b')).toBe(true);
    expect(isEventId('a-0')).toBe(true);
    expect(isEventId('0-a')).toBe(true);
    expect(isEventId('a-b-c')).toBe(true);
    expect(isEventId('abc-def-123')).toBe(true);
    expect(isEventId('kouhaku-2026-extra-1')).toBe(true);
  });

  it('空文字と falsy な値を拒否する', () => {
    expect(isEventId('')).toBe(false);
    expect(isEventId(null)).toBe(false);
    expect(isEventId(undefined)).toBe(false);
    expect(isEventId(false)).toBe(false);
    expect(isEventId(0)).toBe(false);
    expect(isEventId(NaN)).toBe(false);
  });

  it('文字列化すると正規表現に合う数値・真値を扱う', () => {
    expect(isEventId(1)).toBe(true);
    expect(isEventId(123)).toBe(true);
    expect(isEventId(2026)).toBe(true);
    // String(true) は 'true' で小文字のみのため一致する
    expect(isEventId(true)).toBe(true);
  });

  it('文字列化しても一致しない数値を拒否する', () => {
    expect(isEventId(-1)).toBe(false);
    expect(isEventId(1.5)).toBe(false);
    expect(isEventId(0.5)).toBe(false);
    expect(isEventId(Infinity)).toBe(false);
    expect(isEventId(-Infinity)).toBe(false);
    expect(isEventId(1e21)).toBe(false);
  });

  it('大文字を含む id を拒否する', () => {
    expect(isEventId('A')).toBe(false);
    expect(isEventId('Kouhaku-2026')).toBe(false);
    expect(isEventId('kouhaku-2026A')).toBe(false);
    expect(isEventId('ABC')).toBe(false);
  });

  it('ハイフンの位置や連続を拒否する', () => {
    expect(isEventId('-')).toBe(false);
    expect(isEventId('-a')).toBe(false);
    expect(isEventId('a-')).toBe(false);
    expect(isEventId('-kouhaku-2026')).toBe(false);
    expect(isEventId('kouhaku-2026-')).toBe(false);
    expect(isEventId('a--b')).toBe(false);
    expect(isEventId('a---b')).toBe(false);
    expect(isEventId('--')).toBe(false);
  });

  it('ハイフン以外の区切りや記号を拒否する', () => {
    expect(isEventId('a_b')).toBe(false);
    expect(isEventId('a.b')).toBe(false);
    expect(isEventId('a/b')).toBe(false);
    expect(isEventId('a\\b')).toBe(false);
    expect(isEventId('a:b')).toBe(false);
    expect(isEventId('a?b')).toBe(false);
    expect(isEventId('a#b')).toBe(false);
    expect(isEventId('a@b')).toBe(false);
    expect(isEventId('a+b')).toBe(false);
    expect(isEventId('a=b')).toBe(false);
  });

  it('空白を含む id を拒否する', () => {
    expect(isEventId(' ')).toBe(false);
    expect(isEventId(' a')).toBe(false);
    expect(isEventId('a ')).toBe(false);
    expect(isEventId('a b')).toBe(false);
    expect(isEventId('a\tb')).toBe(false);
    expect(isEventId('a\nb')).toBe(false);
    expect(isEventId('kouhaku 2026')).toBe(false);
  });

  it('日本語・全角文字・絵文字を拒否する', () => {
    expect(isEventId('紅白')).toBe(false);
    expect(isEventId('こうはく')).toBe(false);
    expect(isEventId('ａｂｃ')).toBe(false);
    expect(isEventId('１２３')).toBe(false);
    expect(isEventId('ｋｏｕｈａｋｕ-２０２６')).toBe(false);
    expect(isEventId('a🎤')).toBe(false);
    expect(isEventId('🎤')).toBe(false);
    expect(isEventId('kouhaku-🎤')).toBe(false);
  });

  it('オブジェクトや配列は文字列化した結果で判定する', () => {
    expect(isEventId({})).toBe(false);
    expect(isEventId([])).toBe(false);
    expect(isEventId(['a'])).toBe(true);
    expect(isEventId(['a-b'])).toBe(true);
    expect(isEventId(['kouhaku-2026'])).toBe(true);
    expect(isEventId(['a', 'b'])).toBe(false);
    expect(isEventId(['a', 'b-c'])).toBe(false);
  });

  it('巨大な文字列でも形式が合えば受け付け、合わなければ拒否する', () => {
    expect(isEventId('a'.repeat(10000))).toBe(true);
    expect(isEventId('a-'.repeat(5000) + 'a')).toBe(true);
    expect(isEventId('a'.repeat(10000) + 'A')).toBe(false);
    expect(isEventId('a'.repeat(10000) + '-')).toBe(false);
    expect(isEventId('-' + 'a'.repeat(10000))).toBe(false);
  });
});

describe('isOfficialSourceUrl', () => {
  it('OFFICIAL_HOSTS は公開ホストだけを含む', () => {
    expect(OFFICIAL_HOSTS).toEqual(['blog.nicovideo.jp']);
  });

  it('公式ホストの https URL を受け付ける', () => {
    expect(isOfficialSourceUrl('https://blog.nicovideo.jp/niconews/15106')).toBe(true);
    expect(isOfficialSourceUrl('https://blog.nicovideo.jp/niconews/15102')).toBe(true);
    expect(isOfficialSourceUrl('https://blog.nicovideo.jp')).toBe(true);
    expect(isOfficialSourceUrl('https://blog.nicovideo.jp/')).toBe(true);
    expect(isOfficialSourceUrl('https://blog.nicovideo.jp/niconews/15106?x=1')).toBe(true);
    expect(isOfficialSourceUrl('https://blog.nicovideo.jp/niconews/15106#section')).toBe(true);
    expect(isOfficialSourceUrl('https://blog.nicovideo.jp/niconews/15106?x=1#section')).toBe(true);
  });

  it('EVENTS に登録された sourceUrls と noteUrls はすべて公式と判定する', () => {
    for (const event of EVENTS) {
      for (const url of event.sourceUrls) {
        expect(isOfficialSourceUrl(url)).toBe(true);
      }
      for (const url of event.noteUrls) {
        expect(isOfficialSourceUrl(url)).toBe(true);
      }
    }
  });

  it('URL として正規化される大文字表記やポート付きでもホストで判定する', () => {
    expect(isOfficialSourceUrl('HTTPS://BLOG.NICOVIDEO.JP/niconews/15106')).toBe(true);
    expect(isOfficialSourceUrl('https://BLOG.NICOVIDEO.JP/')).toBe(true);
    expect(isOfficialSourceUrl('https://blog.nicovideo.jp:443/niconews/15106')).toBe(true);
    expect(isOfficialSourceUrl('https://blog.nicovideo.jp:8443/niconews/15106')).toBe(true);
    expect(isOfficialSourceUrl('https://user:pass@blog.nicovideo.jp/niconews/15106')).toBe(true);
    // URL は前後の空白を取り除いて解釈する
    expect(isOfficialSourceUrl(' https://blog.nicovideo.jp/niconews/15106 ')).toBe(true);
  });

  it('https 以外のプロトコルを拒否する', () => {
    expect(isOfficialSourceUrl('http://blog.nicovideo.jp/niconews/15106')).toBe(false);
    expect(isOfficialSourceUrl('ftp://blog.nicovideo.jp/niconews/15106')).toBe(false);
    expect(isOfficialSourceUrl('javascript:alert(1)')).toBe(false);
    expect(isOfficialSourceUrl('data:text/plain,hello')).toBe(false);
  });

  it('公式ホスト以外のホストを拒否する', () => {
    expect(isOfficialSourceUrl('https://nicovideo.jp/niconews/15106')).toBe(false);
    expect(isOfficialSourceUrl('https://www.nicovideo.jp/')).toBe(false);
    expect(isOfficialSourceUrl('https://www.blog.nicovideo.jp/')).toBe(false);
    expect(isOfficialSourceUrl('https://blog.nicovideo.jp.example.com/')).toBe(false);
    expect(isOfficialSourceUrl('https://example.com/blog.nicovideo.jp')).toBe(false);
    expect(isOfficialSourceUrl('https://example.com/?u=https://blog.nicovideo.jp/')).toBe(false);
    expect(isOfficialSourceUrl('https://blog-nicovideo.jp./')).toBe(false);
    expect(isOfficialSourceUrl('https://blog-nicovideo-jp.example/')).toBe(false);
  });

  it('URL として解釈できない文字列を拒否する', () => {
    expect(isOfficialSourceUrl('')).toBe(false);
    expect(isOfficialSourceUrl('blog.nicovideo.jp/niconews/15106')).toBe(false);
    expect(isOfficialSourceUrl('//blog.nicovideo.jp/niconews/15106')).toBe(false);
    expect(isOfficialSourceUrl('/niconews/15106')).toBe(false);
    expect(isOfficialSourceUrl('https://')).toBe(false);
    // 特別スキームは // が無くても URL として解釈され、ホストが公式なら受け付ける
    expect(isOfficialSourceUrl('https:blog.nicovideo.jp')).toBe(true);
    expect(isOfficialSourceUrl('作り物の文字列')).toBe(false);
  });

  it('null / undefined / 数値 / オブジェクトなどを拒否する', () => {
    expect(isOfficialSourceUrl(null)).toBe(false);
    expect(isOfficialSourceUrl(undefined)).toBe(false);
    expect(isOfficialSourceUrl(0)).toBe(false);
    expect(isOfficialSourceUrl(15106)).toBe(false);
    expect(isOfficialSourceUrl(true)).toBe(false);
    expect(isOfficialSourceUrl(false)).toBe(false);
    expect(isOfficialSourceUrl(NaN)).toBe(false);
    expect(isOfficialSourceUrl({})).toBe(false);
    expect(isOfficialSourceUrl([])).toBe(false);
  });

  it('全角文字や絵文字を含む URL を拒否する', () => {
    expect(isOfficialSourceUrl('https：//blog.nicovideo.jp/niconews/15106')).toBe(false);
    expect(isOfficialSourceUrl('ｈｔｔｐｓ://blog.nicovideo.jp/')).toBe(false);
    expect(isOfficialSourceUrl('https://blog.nicovideo.jp/🎤')).toBe(true);
    expect(isOfficialSourceUrl('https://🎤.example/')).toBe(false);
    expect(isOfficialSourceUrl('🎤')).toBe(false);
  });

  it('巨大なパスでも公式ホストなら受け付け、他ホストなら拒否する', () => {
    const longPath = 'a'.repeat(10000);
    expect(isOfficialSourceUrl(`https://blog.nicovideo.jp/${longPath}`)).toBe(true);
    expect(isOfficialSourceUrl(`https://example.com/${longPath}`)).toBe(false);
  });
});

describe('groupLabel', () => {
  const kouhaku = EVENTS[0];

  it('登録済みイベントの組ラベルを返す', () => {
    expect(groupLabel(kouhaku, 'aka')).toBe('紅組');
    expect(groupLabel(kouhaku, 'shiro')).toBe('白組');
  });

  it('作り物のイベントでも id が一致する組の label を返す', () => {
    const event = {
      groups: [
        { id: 'team-a', label: '作り物A組' },
        { id: 'team-b', label: '作り物B組' },
        { id: 'team-c', label: '' },
      ],
    };
    expect(groupLabel(event, 'team-a')).toBe('作り物A組');
    expect(groupLabel(event, 'team-b')).toBe('作り物B組');
    expect(groupLabel(event, 'team-c')).toBe('');
  });

  it('一致する組がない場合は空文字を返す', () => {
    expect(groupLabel(kouhaku, 'midori')).toBe('');
    expect(groupLabel(kouhaku, 'aka-gumi')).toBe('');
    expect(groupLabel(kouhaku, '紅組')).toBe('');
    expect(groupLabel({ groups: [] }, 'aka')).toBe('');
  });

  it('空文字や falsy な teamId では空文字を返す', () => {
    expect(groupLabel(kouhaku, '')).toBe('');
    expect(groupLabel(kouhaku, null)).toBe('');
    expect(groupLabel(kouhaku, undefined)).toBe('');
    expect(groupLabel(kouhaku, false)).toBe('');
    expect(groupLabel(kouhaku, 0)).toBe('');
    expect(groupLabel(kouhaku, NaN)).toBe('');
  });

  it('teamId は厳密一致で判定し、大文字・空白・型の違いは一致しない', () => {
    expect(groupLabel(kouhaku, 'AKA')).toBe('');
    expect(groupLabel(kouhaku, 'Aka')).toBe('');
    expect(groupLabel(kouhaku, ' aka')).toBe('');
    expect(groupLabel(kouhaku, 'aka ')).toBe('');
    expect(groupLabel(kouhaku, 'a ka')).toBe('');

    const event = { groups: [{ id: '1', label: '作り物1組' }] };
    expect(groupLabel(event, 1)).toBe('');
    expect(groupLabel(event, '1')).toBe('作り物1組');
  });

  it('全角文字や絵文字の teamId は一致しない', () => {
    expect(groupLabel(kouhaku, 'ａｋａ')).toBe('');
    expect(groupLabel(kouhaku, '🎤')).toBe('');
    expect(groupLabel(kouhaku, 'aka🎤')).toBe('');
  });

  it('巨大な teamId は一致しない', () => {
    expect(groupLabel(kouhaku, 'a'.repeat(10000))).toBe('');
    expect(groupLabel(kouhaku, 'aka' + 'x'.repeat(10000))).toBe('');
  });

  it('同じ id が複数ある場合は先頭の組の label を返す', () => {
    const event = {
      groups: [
        { id: 'dup', label: '作り物・先頭' },
        { id: 'dup', label: '作り物・後続' },
      ],
    };
    expect(groupLabel(event, 'dup')).toBe('作り物・先頭');
  });

  it('label がない組に一致した場合は undefined を返す', () => {
    const event = { groups: [{ id: 'nolabel' }] };
    expect(groupLabel(event, 'nolabel')).toBeUndefined();
  });

  it('heading や color ではなく label を返す', () => {
    const event = {
      groups: [
        {
          id: 'x',
          label: '作り物ラベル',
          heading: '作り物見出し',
          color: '#000000',
          background: '#ffffff',
        },
      ],
    };
    expect(groupLabel(event, 'x')).toBe('作り物ラベル');
  });

  it('event や groups が不正な場合は例外を投げる', () => {
    expect(() => groupLabel(null, 'aka')).toThrow(TypeError);
    expect(() => groupLabel(undefined, 'aka')).toThrow(TypeError);
    expect(() => groupLabel({}, 'aka')).toThrow(TypeError);
    expect(() => groupLabel({ groups: null }, 'aka')).toThrow(TypeError);
    expect(() => groupLabel({ groups: undefined }, 'aka')).toThrow(TypeError);
    expect(() => groupLabel({ groups: 'aka' }, 'aka')).toThrow(TypeError);
    expect(() => groupLabel({ groups: 123 }, 'aka')).toThrow(TypeError);
    expect(() => groupLabel('kouhaku-2026', 'aka')).toThrow(TypeError);
  });
});

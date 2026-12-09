/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from 'vitest';
import { applyStoredMoodPrefs, KEY_MOOD_SHOW_NEGATIVE_PEOPLE } from './moodPrefs.js';
import { paintAtmosphereHost } from './atmosphereBalanceRender.js';
import { setModerationTargetResolver } from './moderationTarget.js';

afterEach(() => {
  applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_PEOPLE]: false });
  setModerationTargetResolver(null);
});

const say = (userId, name, texts) => texts.map((text) => ({ userId, name, text }));
const harsh = ['死ね', 'きもい', 'うざい', 'ゴミ', 'こんにちは'];

/** @param {unknown[]} rows */
function paint(rows) {
  applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_PEOPLE]: true });
  const host = document.createElement('div');
  paintAtmosphereHost(host, rows, { peopleRows: rows });
  return host;
}

describe('ネガティブ寄りの人の横に、そのサービスでできる操作のボタン', () => {
  it('Twitch はタイムアウトと BAN', () => {
    setModerationTargetResolver((uid) => (uid === '8000000001' ? { platform: 'twitch', login: 'bad_guy' } : null));
    const host = paint(say('8000000001', 'Bad', harsh));
    const acts = [...host.querySelectorAll('[data-nl-mod]')].map((b) => b.getAttribute('data-nl-mod'));
    expect(acts).toEqual(['timeout', 'ban']);
    expect(host.querySelector('[data-nl-mod="ban"]')?.getAttribute('data-uid')).toBe('8000000001');
  });

  it('YouTube はメニューを開くボタン1つ', () => {
    setModerationTargetResolver(() => ({ platform: 'youtube', name: '@bad' }));
    const host = paint(say('8000000002', '@bad', harsh));
    expect([...host.querySelectorAll('[data-nl-mod]')].map((b) => b.getAttribute('data-nl-mod'))).toEqual(['menu']);
  });

  it('ニコ生は「BAN のしかた」・匿名はボタンなし', () => {
    const host = paint([...say('12345', 'たろう', harsh), ...say('a:anon', '匿名1', harsh)]);
    const acts = [...host.querySelectorAll('[data-nl-mod]')].map((b) => `${b.getAttribute('data-uid')}:${b.getAttribute('data-nl-mod')}`);
    expect(acts).toEqual(['12345:guide']);
  });

  it('名前の HTML はそのまま文字として出す', () => {
    const host = paint(say('12345', '<img src=x onerror=1>', harsh));
    expect(host.querySelector('img')).toBe(null);
  });
});

describe('帯だけが変わっても、BAN のボタンは作り直さない', () => {
  it('顔ぶれが同じなら同じ要素のまま', () => {
    setModerationTargetResolver((uid) => (uid === '8000000001' ? { platform: 'twitch', login: 'bad_guy' } : null));
    applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_PEOPLE]: true });
    const rows = say('8000000001', 'Bad', harsh);
    const host = document.createElement('div');
    paintAtmosphereHost(host, rows, { peopleRows: rows });
    const before = host.querySelector('[data-nl-mod="ban"]');
    const more = [...rows, { userId: '9', name: 'x', text: 'すごい' }, { userId: '10', name: 'y', text: 'こんにちは' }];
    expect(paintAtmosphereHost(host, more, { peopleRows: rows })).toBe(true);
    expect(host.querySelector('[data-nl-mod="ban"]')).toBe(before);
    expect(host.querySelectorAll('.nlsb-atm__people')).toHaveLength(1);
  });
});

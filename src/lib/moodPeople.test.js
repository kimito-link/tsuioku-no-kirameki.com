/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from 'vitest';
import { moodTemperature } from './commentEmotionHeatmap.js';
import { moodLeanOf, negativeLeaningPeople } from './moodPeople.js';
import { applyStoredMoodPrefs, getMoodPrefs, KEY_MOOD_LIGHT_NEGATIVE, KEY_MOOD_SHOW_NEGATIVE_PEOPLE } from './moodPrefs.js';
import { atmosphereCompactInnerHtml, paintAtmosphereHost } from './atmosphereBalanceRender.js';

const reset = () => applyStoredMoodPrefs({ [KEY_MOOD_LIGHT_NEGATIVE]: true, [KEY_MOOD_SHOW_NEGATIVE_PEOPLE]: false });
afterEach(reset);

const say = (userId, name, texts) => texts.map((text) => ({ userId, name, text }));
const rows = [
  ...say('u1', 'あおい', ['つまらん', '下手', '帰れ', '飽きた', 'こんにちは']),
  ...say('u2', 'あかね', ['すごい', 'かわいい', '888', 'ありがとう', 'こんにちは']),
  ...say('u3', 'くろ', ['死ね', 'きもい', 'うざい', 'ゴミ', 'こんにちは']),
];

describe('設定(moodPrefs): 既定は 辛口もネガティブに数える・ネガティブ寄りの人は出さない', () => {
  it('既定値', () => {
    expect(getMoodPrefs()).toEqual({ lightNegative: true, showNegativePeople: false, showNegativeComments: true });
  });
  it('匿名の人は「匿名」だけでなく、全画面共通の「匿名N」で出す', () => {
    const anon = say('a:Xy12AbCdEf34GhIj', '匿名', ['つまらん', '下手', '帰れ', '飽きた', 'へえ']);
    const [p] = negativeLeaningPeople(anon);
    expect(p.name).toMatch(/^匿名\d+$/);
  });
  it('軽い辛口を数えない設定では、場の温度から sad が外れる(強い言葉 harsh は残る)', () => {
    const counts = { sad: 4, cheer: 1 };
    expect(moodTemperature(counts).temp).toBeLessThan(0);
    applyStoredMoodPrefs({ [KEY_MOOD_LIGHT_NEGATIVE]: false });
    expect(moodTemperature(counts).temp).toBeGreaterThan(0);
    expect(moodTemperature({ harsh: 4 }).temp).toBeLessThan(0);
  });
});

describe('人ごとの傾き(moodLeanOf / negativeLeaningPeople)', () => {
  it('件数が足りない人は決めつけない', () => {
    expect(moodLeanOf({ harsh: 3 }, 3)).toBeNull();
  });
  it('ネガティブ寄りの人を強い順に返す・ポジティブの人は入らない', () => {
    const out = negativeLeaningPeople(rows);
    expect(out.map((p) => p.userId).sort()).toEqual(['u1', 'u3']);
    expect(out.every((p) => p.temp <= -0.2)).toBe(true);
  });
  it('軽い辛口を数えない設定では、いじり中心の人は外れ、強い言葉の人だけ残る', () => {
    applyStoredMoodPrefs({ [KEY_MOOD_LIGHT_NEGATIVE]: false });
    expect(negativeLeaningPeople(rows).map((p) => p.userId)).toEqual(['u3']);
  });
});

describe('横の欄にネガティブ寄りの人(設定で ON・会場には出さない)', () => {
  const source = rows;
  it('設定 OFF(既定)では出さない', () => {
    const host = document.createElement('div');
    paintAtmosphereHost(host, source, { peopleRows: rows });
    expect(host.innerHTML).not.toContain('ネガティブ寄りの人');
  });
  it('設定 ON で横の欄に名前が出る', () => {
    applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_PEOPLE]: true });
    const host = document.createElement('div');
    paintAtmosphereHost(host, source, { peopleRows: rows });
    expect(host.querySelector('.nlsb-atm__people')?.textContent).toMatch(/ネガティブ寄りの人.*(あおい|くろ)/);
  });
  it('設定 ON でも会場(slim)には出さない', () => {
    applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_PEOPLE]: true });
    const host = document.createElement('div');
    paintAtmosphereHost(host, source, { peopleRows: rows, slim: true });
    expect(host.innerHTML).not.toContain('ネガティブ寄り');
  });
  it('いないときは「いません」', () => {
    expect(atmosphereCompactInnerHtml(source, { negativePeople: [] })).toContain('ネガティブ寄りの人: いません');
  });
});

// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { ytReplayRowTs } from './ytPostedAt.js';

const chat = (/** @type {string[]} */ ...rows) => {
  document.body.innerHTML = `<div>${rows.map((ts) => `<p>${ts === '-' ? '' : `<span id="timestamp">${ts}</span>`}</p>`).join('')}</div>`;
  return [...document.querySelectorAll('p')];
};

describe('ytReplayRowTs', () => {
  it('時刻のある行はそのまま使う', () => {
    const rows = chat('1:00', '1:10');
    expect(ytReplayRowTs(rows[1], '1:10')).toBe('1:10');
  });

  it('時刻の無い行(メンバーシップギフト)は、すぐ前の行の時刻を使う', () => {
    const rows = chat('1:00', '1:02:03', '-', '-', '1:02:30');
    expect(ytReplayRowTs(rows[3], '')).toBe('1:02:03');
  });

  it('前に時刻が無ければ次の行を使う', () => {
    const rows = chat('-', '-', '0:07');
    expect(ytReplayRowTs(rows[0], '')).toBe('0:07');
  });

  it('近くに時刻が無ければ元のまま', () => {
    expect(ytReplayRowTs(chat('-', '-')[0], '')).toBe('');
  });
});

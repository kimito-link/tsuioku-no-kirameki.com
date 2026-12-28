/**
 * 動画のページでは、ライブの数字の箱を隠しても「影響力」の段は残す(2026-12-28 りんく「POPにも影響力rankingないし」)。
 *   段が #liveStatCards の中にあるので、箱ごと隠すと全サービスの動画で出なくなる。
 */
import { expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { VIDEO_WATCH_HIDE_LIVE_STATS_CSS, VIDEO_WATCH_ROOT_ATTR } from './viewerBehaviorBoardPaint.js';

it('動画のページで隠すのはライブの数字だけ。影響力の段は見える', () => {
  const win = new Window();
  win.document.documentElement.setAttribute(VIDEO_WATCH_ROOT_ATTR, '1');
  win.document.head.innerHTML = `<style>${VIDEO_WATCH_HIDE_LIVE_STATS_CSS}</style>`;
  win.document.body.innerHTML = '<div id="liveStatCards"><div id="numbers"></div><section id="influenceRankingSection"></section></div>';
  const display = (/** @type {string} */ id) => win.getComputedStyle(/** @type {any} */ (win.document.getElementById(id))).display;
  expect(display('liveStatCards')).not.toBe('none');
  expect(display('influenceRankingSection')).not.toBe('none');
  expect(display('numbers')).toBe('none');
});

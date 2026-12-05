// @vitest-environment happy-dom
/**
 * スマホ版(WEB/アプリ)にも「場の空気の帯」を出す(2026-12-05)。
 *   PC の popup は横の欄のときだけ帯を描く(INLINE_SIDE_PANEL)ので、スマホではレーンの鏡から自前で描く。
 *   会場(🎪)は見出しの中に置き、吹き出しが帯を避けるようにする。
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createPhoneVenue } from '../../app/live-view-venue.js';
import { PHONE_HIDDEN_SELECTORS } from '../../app/live-view-phone-fit.js';

// happy-dom の URL は file: を読めないので、パスで読む。
const here = dirname(fileURLToPath(import.meta.url));
const liveView = readFileSync(resolve(here, '../../app/live-view.js'), 'utf8');
const venueSrc = readFileSync(resolve(here, '../../app/live-view-venue.js'), 'utf8');

/** PC の横の欄が鏡に載せる計算済みの帯(atmosphereSnapshotOf の形)。 */
const mirror = {
  liveId: 'lv1',
  atmosphere: {
    v: 1,
    liveId: 'lv1',
    total: 40,
    classified: 40,
    bands: [{ id: 'cheer', count: 20 }, { id: 'fun', count: 10 }, { id: 'daily', count: 10 }, { id: 'ask', count: 0 }, { id: 'harsh', count: 0 }],
    kinds: { cheer: 20, fun: 10, plain: 10 },
    uniquePeople: 12,
    spreadLabel: '広く参加中',
    moodLabel: 'あたたかい'
  }
};

afterEach(() => {
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});

describe('スマホの会場(🎪)に場の空気の帯', () => {
  it('★鏡の計算済みの帯を見出しの中に気持ちの色で描く(吹き出しが避ける場所)', () => {
    const v = createPhoneVenue();
    v.onAtmosphere(mirror);
    v.open();
    const band = document.querySelector('#lvWebVenue .v-head > [data-atmosphere-host]');
    expect(band).not.toBeNull();
    expect(/** @type {HTMLElement} */ (band).hidden).toBe(false);
    const segs = [...document.querySelectorAll('#lvWebVenue .nlsb-atm__seg')].map((s) => s.getAttribute('data-band'));
    expect(segs).toEqual(['cheer', 'fun', 'daily']);
    v.close();
  });
  it('★閉じている間に届いた帯は開いた瞬間に出す・元が無くなれば隠す', () => {
    const v = createPhoneVenue();
    v.open();
    v.close();
    v.onAtmosphere(mirror);
    const band = /** @type {HTMLElement} */ (document.querySelector('#lvWebVenue [data-atmosphere-host]'));
    expect(band.hidden).toBe(true);
    v.open();
    expect(band.hidden).toBe(false);
    v.onAtmosphere(null);
    expect(band.hidden).toBe(true);
    v.close();
  });
  it('★細い画面では話題の札を畳み、色の帯を1行に広げる(はみ出さない)', () => {
    expect(venueSrc).toContain('#lvWebVenue .v-head>.nlsb-atm--slim .nlsb-atm-slim__chips{display:none}');
    expect(venueSrc).toContain('#lvWebVenue .v-head>.nlsb-atm--slim .nlsb-atm__bar{flex:1 0 100%;width:100%}');
  });
});

describe('配線: スマホの本体画面にも場の空気の帯', () => {
  it('★鏡を塗るたびに PC と同じ部品(paintLiveStatCardsAtmosphere)で数字の下へ・会場にも渡す(閲覧は止めない)', () => {
    expect(liveView).toContain("import { paintLiveStatCardsAtmosphere } from '../src/lib/atmosphereBalanceRender.js';");
    expect(liveView).toContain('paintAtmosphereMirror(jsonBlob.laneMirror || null);');
    expect(liveView).toContain('try { paintLiveStatCardsAtmosphere(document, snap); } catch');
    expect(liveView).toContain('try { _venue.onAtmosphere(jsonBlob.laneMirror || null); } catch');
  });
});

describe('スマホで開けない「詳細設定」を指す案内は出さない', () => {
  it('★詳細設定を隠すなら、その案内も隠す', () => {
    expect(PHONE_HIDDEN_SELECTORS).toContain('#nlPopupSettings');
    expect(PHONE_HIDDEN_SELECTORS).toContain('.nl-record-nav-hint');
  });
});

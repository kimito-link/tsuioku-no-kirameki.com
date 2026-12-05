/** @vitest-environment happy-dom */
/**
 * 場の空気の帯は「どの画面でも」出す(2026-12-05)。
 *
 * 経緯: v0.1.2318 で帯の描画を `if (INLINE_SIDE_PANEL)` で囲んだ。YouTube・Twitch・Kick・ツイキャス等の画面
 *   (yt-sidepanel.html)は必ず dock=sidepanel で開くので帯が出るが、ニコ生の POP(popup.html・dock なし)と
 *   視聴ページ内の欄(popup.html?inline=1)は INLINE_SIDE_PANEL が false になり、ニコ生だけ帯が出なかった。
 *   共通部品(popup-entry.js)が画面の種類で帯を分けていたのが原因。サービスや画面で分けない、をここで固定する。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeAtmosphereBalance, atmosphereSnapshotOf, recentAtmosphereRows } from './atmosphereBalance.js';
import { paintLiveStatCardsAtmosphere } from './atmosphereBalanceRender.js';
import { readInlineModeFlags } from './inlineModeFlags.js';
import { YT_PANEL_SRC } from './youtube/ytPanelRoute.js';

const read = (rel) => readFileSync(join(process.cwd(), String(rel)), 'utf8').replace(/\r\n/g, '\n');

/** 画面の種類を表す popup-entry.js のフラグ(どれかで帯を囲むと、ニコ生だけ出ない形に戻る) */
const SURFACE_FLAGS = ['INLINE_SIDE_PANEL', 'INLINE_EMBED_WATCH', 'INLINE_MODE', 'TOOLBAR_POPUP', 'INLINE_PASSIVE', 'INLINE_EMBED_LIVEVIEW'];

function rows(n) {
  const out = [];
  for (let i = 0; i < n; i += 1) {
    out.push({ commentNo: String(i + 1), text: i % 4 === 0 ? 'がんばれ！' : (i % 3 === 0 ? 'www' : 'すごい'), userId: `u${i % 5}`, nickname: `なまえ${i % 5}` });
  }
  return out;
}

/** 実際の HTML から #liveStatCards の塊だけを切り出して body に置く */
function mountLiveStatCards(htmlFile) {
  const html = read(htmlFile);
  const start = html.indexOf('<div class="nl-live-stat-cards" id="liveStatCards">');
  expect(start, `${htmlFile} に #liveStatCards が無い`).toBeGreaterThan(0);
  document.body.innerHTML = html.slice(start, start + 20000).replace(/<script[\s\S]*?<\/script>/g, '');
  return document;
}

describe('場の空気の帯は画面やサービスで分けない', () => {
  it('ニコ生の POP と他サービスの画面は、画面の種類のフラグが違う(=フラグで囲むとニコ生だけ消える)', () => {
    const nicoPop = readInlineModeFlags('');
    const nicoInPage = readInlineModeFlags('?inline=1&lv=lv1');
    const ytPanel = readInlineModeFlags(YT_PANEL_SRC.slice(YT_PANEL_SRC.indexOf('?')));
    expect(ytPanel.sidePanel).toBe(true);
    expect(nicoPop.sidePanel).toBe(false);
    expect(nicoInPage.sidePanel).toBe(false);
  });

  it('popup-entry.js: 帯を描く呼び出しを、画面の種類のフラグで囲まない', () => {
    const src = read('src/extension/popup-entry.js');
    const marker = 'paintLiveStatCardsAtmosphere(document';
    let at = src.indexOf(marker);
    let count = 0;
    while (at >= 0) {
      count += 1;
      const lineStart = src.lastIndexOf('\n', at) + 1;
      const head = src.slice(lineStart, at);
      for (const f of SURFACE_FLAGS) {
        expect(head, `帯の呼び出しが ${f} で囲まれている(ニコ生の POP で帯が出なくなる)`).not.toMatch(new RegExp(`\\b${f}\\b`));
      }
      at = src.indexOf(marker, at + marker.length);
    }
    expect(count).toBeGreaterThanOrEqual(2);
  });

  it.each(['extension/popup.html', 'extension/yt-sidepanel.html'])('%s の数字の下に帯が出る', (file) => {
    const doc = mountLiveStatCards(file);
    const snap = atmosphereSnapshotOf(computeAtmosphereBalance(recentAtmosphereRows(rows(40)), { includeHint: false }), { liveId: 'lv1' });
    expect(snap).toBeTruthy();
    expect(paintLiveStatCardsAtmosphere(doc, { atmosphere: snap })).toBe(true);
    const host = doc.querySelector('#liveStatCards > .nlsb-atm');
    expect(host).toBeTruthy();
    expect(host.hidden).toBe(false);
    expect(host.textContent).toContain('場の空気');
  });
});

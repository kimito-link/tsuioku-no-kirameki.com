// pageTranslateGuard.js — 拡張が実際に出した部品が、ページ翻訳の対象から外れているかを、どの試験の終わりにも見る。
//   新しい部品やサービスを足したとき、印を付け忘れると、その部品を出す試験がそのまま赤になる。
//   印の正本は src/lib/noPageTranslate.js(appendPageUi)。
import { expect } from '@playwright/test';

/** 開いているページと中の枠で、印の無い拡張の部品を返す */
async function unmarkedParts(context) {
  const frames = context.pages().flatMap((p) => p.frames());
  const found = await Promise.all(frames.map((frame) => frame.evaluate(() => {
    const name = (el) => `${el.localName}${el.id ? `#${el.id}` : ''}${el.classList[0] ? `.${el.classList[0]}` : ''}`;
    if (location.protocol === 'chrome-extension:') {
      return document.documentElement.translate ? [`${location.pathname} の html`] : [];
    }
    if (!location.protocol.startsWith('http')) return [];
    return [...document.querySelectorAll('[id^="nl"], [class^="nl"]')]
      .filter((el) => !el.matches('html, body, style, script, link, [id*="e2e-"], [class*="e2e-"]') && el.translate && el.textContent.trim())
      .map((el) => `${location.hostname} の ${name(el)}`);
  }).catch(() => []))); // 閉じる途中の枠は読めない
  return [...new Set(found.flat())];
}

/** @param {import('@playwright/test').BrowserContext} context */
export async function expectOwnUiKeptFromTranslate(context) {
  expect(await unmarkedParts(context), 'ページ翻訳で文字が書き換わる部品(appendPageUi を通して足す)').toEqual([]);
}

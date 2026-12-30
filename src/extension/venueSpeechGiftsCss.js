// 会場で人を押したときの詳細のうち、低い窓での収め方と、ギフトの記録の見た目(venueBar.js の <style> に入る)
import { venueBoxMaxHeightCss } from '../lib/venueFit.js';

export const VENUE_SPEECH_GIFTS_CSS = `/*
   * 低い窓では、見出しの下をまとめてスクロールする。欄ごとに縮めると、ギフトの記録が8pxになって絵が見えなかった
   *   (2026-12-28 会社PC・ページの高さ749px)。
   */
  /* 人物の詳細は、会場の下の数字と発言欄を残して広げる。件数が多いときだけ中でスクロールする */
  .nlsb-speech-panel {
    max-height: max(min(300px, 84vh), calc(92vh - var(--nlsb-venue-max-h, ${venueBoxMaxHeightCss()}) - 88px), calc(92vh - 200px));
    background: #12161e;
    overflow-y: auto;
    scrollbar-width: thin;
    box-sizing: border-box;
    overscroll-behavior: contain;
  }
  .nlsb-speech-panel > * {
    flex: none;
  }
  .nlsb-speech-panel > .nlsb-roster-head {
    position: sticky;
    top: 0;
    z-index: 1;
    background: #12161e;
  }
  .nlsb-speech-panel > .nlsb-roster-list {
    overflow: visible;
  }
  /* v0.1.1659: ギフトの記録(1回ごとの明細)。最大でも約6行ぶんでスクロールし、発言一覧を押し出さない。 */
  .nlsb-speech-panel .nlsb-speech-gifts {
    padding: 0 14px 8px;
    max-height: 150px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .nlsb-speech-panel .nlsb-speech-gifts__head {
    font-size: 12px;
    font-weight: 700;
    color: #ffd98a;
    margin-bottom: 4px;
  }
  .nlsb-speech-panel .nlsb-speech-gifts__row {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    padding: 2px 0;
  }
  .nlsb-speech-panel .nlsb-speech-gifts__img {
    width: 20px;
    height: 20px;
    object-fit: contain;
  }
  .nlsb-speech-panel .nlsb-speech-gifts__item:first-child {
    grid-column: 1 / 3; /* 絵の無い行(スーパーチャットなど)は、名前が絵の列に押し込まれないようにする */
  }
  .nlsb-speech-panel .nlsb-speech-gifts__item {
    overflow-wrap: anywhere;
  }
  .nlsb-speech-panel .nlsb-speech-gifts__pt {
    font-weight: 700;
    white-space: nowrap;
  }
  .nlsb-speech-panel .nlsb-speech-gifts__time {
    opacity: 0.8;
    font-size: 11px;
    text-align: right;
    max-width: 11em;
  }
  .nlsb-speech-panel .nlsb-speech-gifts__note {
    font-size: 11px;
    opacity: 0.7;
    margin-top: 4px;
  }`;

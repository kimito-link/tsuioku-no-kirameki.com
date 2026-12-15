import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import {
  applyEmotionTone,
  classifyCommentEmotion,
  EMOTION_COMPACT_CLASS,
  isGrayEmotionDisplay,
} from './commentEmotionHeatmap.js';
import { buildNicoVideoVenue, nicoVideoVenueInnerHtml, NICO_VIDEO_VENUE_CSS } from './niconico/nicoVideoVenueHtml.js';

const ROWS = [
  { id: '1001', name: '花子', text: 'こんにちは', timeText: '1:02' },
  { id: '1002', name: '太郎', text: 'なんで？', timeText: '1:05' },
  { id: '1003', name: '応援さん', text: 'ありがとう', timeText: '2:00' },
  { id: '1004', name: '厳しい人', text: '最悪', timeText: '2:10' },
  { id: '1005', name: '泣き', text: '悲しい', timeText: '3:00' },
  { id: '1006', name: '笑い', text: '楽しい', timeText: '3:20' },
];

function board() {
  return {
    contentKind: 'video',
    platform: 'niconico',
    rows: ROWS.map((r, i) => ({
      id: r.id,
      name: r.name,
      pageOrder: i,
      comments: [{ text: r.text, timeText: r.timeText }],
    })),
  };
}

describe('気持ちの色の見た目（灰は1行、赤と青はそのまま）', () => {
  it('灰（ふつう・疑問・未判定）だけ畳む。赤と青は畳まない', () => {
    expect(isGrayEmotionDisplay('plain')).toBe(true);
    expect(isGrayEmotionDisplay('ask')).toBe(true);
    expect(isGrayEmotionDisplay('')).toBe(true);
    expect(isGrayEmotionDisplay(null)).toBe(true);
    expect(isGrayEmotionDisplay(classifyCommentEmotion('こんにちは'))).toBe(true);
    expect(isGrayEmotionDisplay(classifyCommentEmotion('なんで？'))).toBe(true);
    for (const kind of ['cheer', 'moved', 'wow', 'fun', 'sad', 'harsh']) {
      expect(isGrayEmotionDisplay(kind), kind).toBe(false);
    }
    expect(isGrayEmotionDisplay(classifyCommentEmotion('ありがとう'))).toBe(false);
    expect(isGrayEmotionDisplay(classifyCommentEmotion('最悪'))).toBe(false);
    expect(isGrayEmotionDisplay(classifyCommentEmotion('悲しい'))).toBe(false);
  });

  it('吹き出しは灰だけ compact class。空とギフト自動文は色も class も外す', () => {
    const w = new Window();
    const el = w.document.createElement('div');
    el.className = 'nlsb-bubble';
    const text = w.document.createElement('span');
    text.className = 'nlsb-bubble-text';
    text.textContent = 'こんにちは。長い本文もここには全部残す';
    el.appendChild(text);

    const gray = applyEmotionTone(el, 'こんにちは');
    expect(gray?.kind).toBe('plain');
    expect(el.classList.contains(EMOTION_COMPACT_CLASS)).toBe(true);
    expect(el.querySelector('.nlsb-bubble-text')?.textContent).toBe('こんにちは。長い本文もここには全部残す');

    const red = applyEmotionTone(el, 'ありがとう');
    expect(red?.kind).toBe('cheer');
    expect(el.classList.contains(EMOTION_COMPACT_CLASS)).toBe(false);

    const blue = applyEmotionTone(el, '最悪');
    expect(blue?.kind).toBe('harsh');
    expect(el.classList.contains(EMOTION_COMPACT_CLASS)).toBe(false);

    expect(applyEmotionTone(el, '   ')).toBeNull();
    expect(el.classList.contains(EMOTION_COMPACT_CLASS)).toBe(false);
    expect(applyEmotionTone(el, '太郎さんがギフトを贈りました')).toBeNull();
    expect(el.classList.contains(EMOTION_COMPACT_CLASS)).toBe(false);
  });

  it('横の欄の灰の行だけ compact class。押すと今までと同じ人のページが開く', () => {
    const venue = buildNicoVideoVenue(board());
    const html = nicoVideoVenueInnerHtml(venue, 'niconico');
    const w = new Window();
    const host = w.document.createElement('div');
    host.innerHTML = `<style>${NICO_VIDEO_VENUE_CSS}</style>${html}`;
    w.document.body.appendChild(host);

    const seats = [...host.querySelectorAll('.nlsb-nvv__seat')];
    expect(seats).toHaveLength(ROWS.length);
    for (const row of ROWS) {
      const seat = seats.find((el) => el.textContent.includes(row.text));
      expect(seat, row.text).toBeTruthy();
      const gray = isGrayEmotionDisplay(classifyCommentEmotion(row.text));
      expect(seat.classList.contains(EMOTION_COMPACT_CLASS), row.text).toBe(gray);
      expect(seat.querySelector('.nlsb-nvv__text')?.textContent).toBe(row.text);
      expect(seat.querySelector('.nlsb-nvv__name')?.textContent).toBe(row.name);
      const link = seat.querySelector('a.nlsb-nvv__face-link');
      expect(link?.getAttribute('href')).toBe(`https://www.nicovideo.jp/user/${row.id}`);
      let opened = '';
      link.addEventListener('click', (ev) => {
        opened = link.getAttribute('href') || '';
        ev.preventDefault();
      });
      link.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(opened, row.text).toBe(`https://www.nicovideo.jp/user/${row.id}`);
    }

    const graySeat = host.querySelector('.nlsb-nvv__seat.nl-emotion-compact');
    expect(graySeat?.querySelector('.nlsb-nvv__text')?.textContent).toContain('こんにちは');
    // 2026-12-13: 灰の席も顔・名前・時刻つきの吹き出しのまま(席を覆う透明なリンクで顔を隠さない)
    expect(NICO_VIDEO_VENUE_CSS).not.toContain('.nlsb-nvv__seat.nl-emotion-compact>.nlsb-nvv__face-link{position:absolute');
    expect(NICO_VIDEO_VENUE_CSS).toContain('.nlsb-nvv__seat.nl-emotion-compact .nlsb-nvv__bubble{padding:4px 8px;border-width:1px}');
  });
});

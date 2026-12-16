// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { boxVenueSeatFace, VENUE_SEAT_FACE_BOX_CSS } from './venueSeatFaceBox.js';

function tile() {
  const cell = document.createElement('a');
  cell.className = 'nl-story-userlane-cell';
  const img = document.createElement('img');
  img.className = 'nl-story-userlane-avatar';
  const meta = document.createElement('span');
  meta.className = 'nl-story-userlane-meta';
  cell.append(img, meta);
  return { cell, img, meta };
}

describe('会場の席の顔の箱(遅い PC で顔が届くたびに全体を組み直さない)', () => {
  it('顔の <img> を 外箱 > 内箱 > img に包み、名前の欄はそのまま後ろに残す', () => {
    const { cell, img, meta } = tile();
    boxVenueSeatFace(cell);
    expect(cell.children.length).toBe(2);
    expect(cell.firstElementChild.className).toBe('nlsb-face-box');
    expect(img.parentElement.className).toBe('nlsb-face-box__in');
    expect(img.parentElement.parentElement).toBe(cell.firstElementChild);
    expect(cell.lastElementChild).toBe(meta);
  });

  it('使い回したタイルで何度呼んでも二重に包まない(同じ img を動かすだけ)', () => {
    const { cell, img } = tile();
    boxVenueSeatFace(cell);
    boxVenueSeatFace(cell);
    expect(cell.querySelectorAll('.nlsb-face-box').length).toBe(1);
    expect(cell.querySelector('img')).toBe(img);
  });

  it('人数の印で顔が包まれていても、印ごと箱の中へ移し、二重には包まない', () => {
    const { cell, img, meta } = tile();
    const face = document.createElement('span');
    face.className = 'nl-influence-face';
    const tag = document.createElement('span');
    tag.className = 'nl-influence-tag';
    tag.textContent = '1.2万';
    cell.insertBefore(face, img);
    face.append(img, tag);
    boxVenueSeatFace(cell);
    expect(cell.firstElementChild.className).toBe('nlsb-face-box');
    expect(img.parentElement).toBe(face);
    expect(face.parentElement.className).toBe('nlsb-face-box__in');
    expect(tag.parentElement).toBe(face);
    expect(cell.lastElementChild).toBe(meta);
    boxVenueSeatFace(cell);
    expect(cell.querySelectorAll('.nlsb-face-box').length).toBe(1);
  });

  it('顔の img が無いタイル・空は触らない', () => {
    const span = document.createElement('span');
    span.appendChild(document.createElement('span'));
    boxVenueSeatFace(span);
    boxVenueSeatFace(null);
    expect(span.querySelector('.nlsb-face-box')).toBeNull();
  });

  it('内箱は組み直しの区切り(大きさ固定・contain size layout・自分の層)で、影を切る paint は入れない', () => {
    expect(VENUE_SEAT_FACE_BOX_CSS).toMatch(/__in \{[^}]*position: relative;[^}]*contain: size layout style;/);
    expect(VENUE_SEAT_FACE_BOX_CSS).not.toMatch(/contain:[^;]*paint/);
    expect(VENUE_SEAT_FACE_BOX_CSS).toMatch(/\.nl-influence-tag \{[^}]*max-width: 100%;[^}]*overflow: hidden;/);
    // 匿名(小さい顔)の大きさの規則と同じ変数で内箱も小さくする
    expect(VENUE_SEAT_FACE_BOX_CSS).toMatch(/data-thumb="0"\] \.nlsb-face-box__in \{\s*width: var\(--nl-lane-avatar-anon\);/);
  });

  it('会場は席を包むとき(wrapTileEl)に箱を付け、CSS を会場の CSS に入れている', () => {
    const src = readFileSync('src/extension/venueBar.js', 'utf8');
    expect(src).toMatch(/wrapTileEl: \(tileEl, item\) => \{\s*boxVenueSeatFace\(tileEl\);/);
    expect(src).toContain('const VENUE_CSS = `${VENUE_SEAT_FACE_BOX_CSS}');
  });
});

/** @vitest-environment happy-dom */
/**
 * v0.1.2294(りんく 11-30・テスト用 Chrome で v0.1.2290 を実測): YouTube の通常動画で
 *   1. 横の欄・別窓の会場ともに、名前と顔だけで「コメント本文」が出ない
 *   2. 凡例はあるのに、席に「気持ちの色」が付かない
 *   3. 会場の上の動画枠が「この動画は再生できません (152-4)」のまま
 * 真因: 本文はカード(yt_video_watch_card_v1)に入っていた。横の欄は顔の並びしか描いておらず、
 *   別窓の会場(venue-nico-entry → mountVenueStandalone)は動画の席の材料(getVideoBoard)を受け取っていなかった。
 *   YouTube は拡張の画面からの埋め込みを、どの動画でも 152-4 で止める(公式の確認用動画でも同じ)。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { buildYtVideoWatchCardModel, ytVideoWatchCardInnerHtml } from './ytVideoWatchCard.js';
import { ytVideoCommentAuthorsFromDom, ytVideoCommentsFromDom } from './ytVideoWatchMeta.js';
import { computePseudoLvForVideoId } from './ytPseudoLv.js';
import {
  pickYtWatchTabForVideoId,
  videoBoardOfCardWrap,
  videoCardWrapForPseudoLv,
  ytWatchUrlForVideoId,
} from './ytVenueStandaloneVideo.js';
import { buildVideoVenueGridModel } from '../videoVenueGrid.js';
import { buildNicoVideoVenue, nicoVideoVenueInnerHtml } from '../niconico/nicoVideoVenueHtml.js';
import { collectPageCaptureGaugeInput } from '../pageCaptureGauge.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../../..');
const FIX = join(HERE, 'fixtures/real-dom');
const NOW = Date.parse('2026-11-26T11:37:20+09:00');
const VID = 'kKl0E22tU78';

function ytCard() {
  const win = new Window({ url: `https://www.youtube.com/watch?v=${VID}` });
  win.document.write(
    '<!DOCTYPE html><html><body>' +
      readFileSync(join(FIX, 'kKl0E22tU78-thread-pinned-hikakin.slim.html'), 'utf8') +
      readFileSync(join(FIX, 'kKl0E22tU78-thread-kvibaba.slim.html'), 'utf8') +
      '</body></html>',
  );
  const doc = win.document;
  return buildYtVideoWatchCardModel({
    videoId: VID,
    viewCount: 4754603,
    videoAuthors: ytVideoCommentAuthorsFromDom(doc, { nowMs: NOW }),
    videoComments: ytVideoCommentsFromDom(doc, { nowMs: NOW }),
    nowMs: NOW,
  });
}
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

describe('1・2. 横の欄: YouTube の通常動画でも、席に本文と気持ちの色が出る', () => {
  it('カードに動画の会場(venue)があり、どの席にも本文と色がある', () => {
    const card = ytCard();
    expect(card.venue).toBeTruthy();
    expect(card.venue.seatCount).toBeGreaterThan(0);
    for (const s of card.venue.seats) {
      expect(String(s.text || '').trim()).not.toBe('');
      expect(s.emotion.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    // 色の数=描いた席の数(計器の「出ている」はこの数)
    expect(card.venue.sentiments.colors.length).toBe(card.venue.seatCount);
  });

  it('横の欄の HTML に、本文の吹き出し・席ごとの色・空気の帯が入る(顔だけにしない)', () => {
    const card = ytCard();
    const html = ytVideoWatchCardInnerHtml(card);
    expect(html).toContain('class="nlsb-nvv"');
    const texts = [...html.matchAll(/<span class="nlsb-nvv__text">([^<]*)<\/span>/g)].map((m) => m[1].trim());
    expect(texts.length).toBe(card.venue.seatCount);
    expect(texts.every(Boolean)).toBe(true);
    const tones = [...html.matchAll(/<div class="nlsb-nvv__bubble" style="border-color:(#[0-9a-f]{6})">/gi)];
    expect(tones.length).toBe(card.venue.seatCount);
    expect(html).toContain('会場の空気（1席＝1目盛り）');
    // 顔の並び(前からある)も残す
    expect(html).toContain('nlsb-viewer-behavior');
  });

  it('席の中身は会場と同じ作り(buildVideoVenueGridModel)。本文は会場の吹き出しと同じ', () => {
    const card = ytCard();
    const grid = buildVideoVenueGridModel(card.behavior);
    const first = grid.bands.flatMap((b) => b.seats)[0];
    expect(card.venue.seats[0].text).toBe(first.text);
  });

  it('YouTube の顔は YouTube の補い方(ニコニコの顔の場所を作らない)', () => {
    const base = buildNicoVideoVenue(ytCard().behavior);
    expect(base).toBeTruthy();
    // 顔の画像が取れていない席(数字の id)でも、ニコニコの顔の場所を作らない
    const venue = { ...base, seats: base.seats.map((s, i) => ({ ...s, userId: String(12345 + i), avatarUrl: '' })) };
    expect(nicoVideoVenueInnerHtml(venue, 'youtube')).not.toContain('nicoaccount/usericon');
    expect(nicoVideoVenueInnerHtml(venue, 'youtube')).toContain('<img class="nlsb-nvv__face"');
  });

  it('計器: 横の欄だけでも、カードの席の数と色を「出ている数」に使える(会場の計器が無いとき)', () => {
    const card = ytCard();
    const input = collectPageCaptureGaugeInput({}, { videoId: VID, card });
    expect(input.contentKind).toBe('video');
    expect(input.faces.shown).toBe(card.venue.seatCount);
    expect(input.sentiment.colors.length).toBe(card.venue.seatCount);
  });
});

describe('1・2. 別窓の会場: 動画の席の材料を渡す', () => {
  const card = { kind: 'video', behavior: { contentKind: 'video', rows: [] } };
  const yt = { videoId: VID, at: 1, card };
  const vod = { videoId: 'twvod:2400000001', at: 1, card: { kind: 'video', behavior: { contentKind: 'video', rows: [] } } };

  it('?lv= の疑似 lv から、合うカードを選ぶ(YouTube・録画のどちらでも)', () => {
    expect(videoCardWrapForPseudoLv([yt, vod], computePseudoLvForVideoId(VID))).toBe(yt);
    expect(videoCardWrapForPseudoLv([yt, vod], computePseudoLvForVideoId('twvod:2400000001'))).toBe(vod);
    expect(videoCardWrapForPseudoLv([null, yt], computePseudoLvForVideoId(VID).toUpperCase())).toBe(yt);
  });

  it('合わない lv・空・壊れた値では選ばない(前に見た別の動画の席を出さない)', () => {
    expect(videoCardWrapForPseudoLv([yt, vod], computePseudoLvForVideoId('dQw4w9WgXcQ'))).toBe(null);
    expect(videoCardWrapForPseudoLv([yt], '')).toBe(null);
    expect(videoCardWrapForPseudoLv(/** @type {any} */ (null), 'lv900000000001')).toBe(null);
  });

  it('席の材料は動画のカードの behavior だけ(ライブの形は渡さない)', () => {
    expect(videoBoardOfCardWrap(yt)).toBe(card.behavior);
    expect(videoBoardOfCardWrap({ videoId: VID, card: { kind: 'live', behavior: { contentKind: 'video' } } })).toBe(null);
    expect(videoBoardOfCardWrap({ videoId: VID, card: { kind: 'video', behavior: { contentKind: 'live' } } })).toBe(null);
    expect(videoBoardOfCardWrap(null)).toBe(null);
  });

  it('配線: 別窓の入口が getVideoBoard と数字の帯の材料を渡す(ライブは今までどおり視聴タブに聞く)', () => {
    const entry = read('extension-youtube/src/venue-nico-entry.js');
    expect(entry).toMatch(/^import '\.\/ytNicoShim\.js';/m);
    expect(entry).toContain('mountVenueStandalone(liveId, { ...ytVenueStandaloneOptions(liveId)');
    // 2026-12-05: サービスも先に渡す(?pf= / ?vid=)。最初の描画でニコ生の数字の帯を出さない
    expect(entry).toContain('venueStandalonePlatform(sp)');
    const src = read('extension-youtube/src/ytVenueStandaloneSources.js');
    expect(src).toContain('getVideoBoard:');
    expect(src).toContain('getStatCardsSource:');
    expect(src).toContain('requestWatchSnapshotViaTabs(chrome, want)');
    // 元のタブで別の動画へ移って置き場のカードが変わっても、この窓の動画の席を空にしない(この動画の分だけ覚える)
    expect(src).toContain('return board || lastBoard;');
    expect(src).not.toMatch(/setInterval|setTimeout|MutationObserver|fetch\(/);
    const bar = read('src/extension/venueBar.js');
    expect(bar).toContain('mountVenueBarButton({ ...extra, standalone: true });');
    // ニコ生版の別窓は今までどおり(何も渡さない)
    expect(read('src/extension/venue-entry.js')).toContain('mountVenueStandalone(liveId);');
  });
});

describe('3. 会場の動画枠: 152-4 のエラー画面のまま放置しない', () => {
  it('YouTube の埋め込みを作らず、「元のタブで見る」の案内に置き換える', () => {
    const shim = read('extension-youtube/src/ytNicoShim.js');
    const swap = shim.slice(shim.indexOf('const swapEmbed ='), shim.indexOf('const scan ='));
    expect(swap).not.toContain('youtube.com/embed/');
    expect(swap).toContain('buildYtVenueVideoFallback(document, vid)');
    // Twitch 等は今までどおり枠ごと外す・視聴ページに重ねた会場は本物のプレーヤー
    expect(swap).toContain('if (platformOfStreamKey(vid))');
    expect(swap).toContain('overlay=1');
    const fb = read('extension-youtube/src/ytVenueVideoFallback.js');
    expect(fb).toContain('▶ 元のタブで見る');
    expect(fb).not.toMatch(/setInterval|setTimeout|MutationObserver|fetch\(/);
  });

  it('元の動画のページの住所は YouTube の動画 id のときだけ(ニコ生 lv・ニコ動 sm・録画の鍵は作らない)', () => {
    expect(ytWatchUrlForVideoId('dQw4w9WgXcQ')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    for (const k of ['lv345195632', 'sm9', 'twvod:2400000001', '12345678901', '', 'a b']) {
      expect(ytWatchUrlForVideoId(k)).toBe('');
    }
  });

  it('その動画を開いているタブを選ぶ(watch・live・shorts・m.youtube)。別の動画や別サイトは選ばない', () => {
    const tabs = [
      { id: 1, url: 'https://www.youtube.com/watch?v=otherVideo1' },
      { id: 2, url: 'https://evil.example/watch?v=dQw4w9WgXcQ' },
      { id: 3, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s' },
    ];
    expect(pickYtWatchTabForVideoId(tabs, 'dQw4w9WgXcQ')?.id).toBe(3);
    expect(pickYtWatchTabForVideoId([{ id: 4, url: 'https://m.youtube.com/watch?v=dQw4w9WgXcQ' }], 'dQw4w9WgXcQ')?.id).toBe(4);
    expect(pickYtWatchTabForVideoId([{ id: 5, url: 'https://www.youtube.com/live/dQw4w9WgXcQ' }], 'dQw4w9WgXcQ')?.id).toBe(5);
    expect(pickYtWatchTabForVideoId([{ id: 6, url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' }], 'dQw4w9WgXcQ')?.id).toBe(6);
    expect(pickYtWatchTabForVideoId(tabs.slice(0, 2), 'dQw4w9WgXcQ')).toBe(null);
    expect(pickYtWatchTabForVideoId([{ id: 7, url: 'not a url' }], 'dQw4w9WgXcQ')).toBe(null);
    expect(pickYtWatchTabForVideoId(tabs, 'sm9')).toBe(null);
  });
});

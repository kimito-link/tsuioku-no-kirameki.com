// Twitch 録画の再生チャットで、まとめ贈りのギフトサブを 1 つの贈り物・贈った個数ぶんとして数える(ライブと同じ)。
//   実測の再生チャット(fixtures/twitch-vod-2940252213-replay-chat.slim.html・2026-11-26)は、
//   0:03「みんみんついっち is gifting 10 Tier 1 Subs to けんき's community!」の 1 行と、
//   0:04「みんみんついっち gifted a Tier 1 sub to pcrjm!」の受け取った人ごとの行(本物は 10 行・切り出しは 1 行)を、
//   同じ人のコメントとして描く。前は受け取りの行も 1 件ずつ「コメント」「ギフト」に数え、横の欄が
//   「ギフト 11 件」(まとめ 1 + 受け取り 10)・会場の席と応援者トップもその人を 11 回贈った人として出していた。
//   ライブ(twIrcParse.js の giftPartOf を入口で捨てる)は同じ贈り物を 1 件にしている。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { readVodWatchDom, countTwitchVodPageSignals } from './vodCommentsFromDom.js';
import { dropTwitchVodMassGiftRecipients, normalizeTwitchVodComment, TWITCH_VOD_MASS_GIFT_WINDOW_SEC } from '../twitchVodReplayParser.js';
import { buildViewerBehaviorBoard } from '../viewerBehavior.js';
import { giftRowUnits } from '../youtube/ytMembershipGift.js';
import { parseTwChatLine } from '../twitch/twIrcParse.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const REAL = readFileSync(join(FIX, 'twitch-vod-2940252213-replay-chat.slim.html'), 'utf8');

/** @param {string} html */
function docOf(html) {
  const win = new Window();
  win.document.documentElement.innerHTML = `<head></head><body>${html}</body>`;
  return win.document;
}

/** 実測の 1 行(.vod-message)を 1 つ取り出す。i=0 がまとめ、i=1 が受け取り */
function realLine(/** @type {number} */ i) {
  const doc = docOf(REAL);
  const el = doc.querySelectorAll('.vod-message')[i];
  return String(el?.outerHTML || '');
}

/** 実測の受け取り行の、時刻と受け取った人だけを変えたもの */
function recipientLine(/** @type {string} */ time, /** @type {string} */ to) {
  return realLine(1).replace('>0:04<', `>${time}<`).replace('to pcrjm!', `to ${to}!`);
}

/** 実測と同じ並び: まとめ 1 行 + 受け取り 10 行 */
function realMassOfTen() {
  const lines = [realLine(0)];
  for (let i = 0; i < 10; i += 1) lines.push(recipientLine('0:04', i === 0 ? 'pcrjm' : `viewer${i}`));
  return `<div class="video-chat">${lines.join('')}</div>`;
}

/** 横の欄(動画の欄)と同じ集計 */
function sidePanel(/** @type {any[]} */ authors) {
  const board = buildViewerBehaviorBoard({ visiblePeople: authors, nowMs: Date.parse('2026-12-22T00:00:00Z'), contentKind: 'video', platform: 'twitch' });
  return { gifts: board.giftCountTotal, comments: board.commentsTotal };
}

describe('Twitch 録画: まとめ贈りの受け取り行をコメント・ギフトに数えない', () => {
  it('実測の切り出し(まとめ 1 行 + 受け取り 1 行)→ その人のコメント 1・ギフト 10(まとめの 10 件)', () => {
    const read = readVodWatchDom(docOf(REAL), { platform: 'twitch' });
    expect(read.authors).toHaveLength(1);
    expect(read.authors[0].id).toBe('tw:minto_vtuber');
    expect(read.authors[0].commentCount).toBe(1);
    expect(read.authors[0].giftCount).toBe(10);
    expect(read.authors[0].comments).toHaveLength(1);
    expect(read.authors[0].comments?.[0]).toMatchObject({ paid: true, giftName: 'サブスクギフト', giftCount: 10, amount: 0 });
    expect(read.authors[0].comments?.[0].text).toContain('is gifting 10 Tier 1 Subs');
    expect(countTwitchVodPageSignals(docOf(REAL))).toMatchObject({ faces: 1, texts: 1, gifts: 10 });
  });

  it('実測と同じ並び(まとめ + 受け取り 10 行)→ 横の欄は「ギフト 10 件」・コメント 1。ライブの同じ贈り物も 10 件', () => {
    const html = realMassOfTen();
    const read = readVodWatchDom(docOf(html), { platform: 'twitch' });
    expect(sidePanel(read.authors)).toEqual({ gifts: 10, comments: 1 });
    // 計器の「画面」の数も同じ数え方
    expect(countTwitchVodPageSignals(docOf(html))).toMatchObject({ texts: 1, gifts: 10 });
    // ライブ: まとめ(submysterygift)は 1 行・giftCount 10、受け取り(subgift + community-gift-id)は入口で捨てる
    const mystery = parseTwChatLine('@badges=;display-name=みんみんついっち;id=m1;login=minto_vtuber;msg-id=submysterygift;msg-param-mass-gift-count=10;msg-param-sub-plan=1000;room-id=1;tmi-sent-ts=1;user-id=42 :tmi.twitch.tv USERNOTICE #kenki521');
    const part = parseTwChatLine('@badges=;display-name=みんみんついっち;id=m2;login=minto_vtuber;msg-id=subgift;msg-param-community-gift-id=777;msg-param-recipient-display-name=pcrjm;msg-param-sub-plan=1000;room-id=1;tmi-sent-ts=2;user-id=42 :tmi.twitch.tv USERNOTICE #kenki521');
    expect(mystery).toMatchObject({ kind: 'membership_gift', giftCount: 10 });
    expect(part?.giftPartOf).toBe('777');
    const liveRows = [mystery, part].filter((r) => r && !r.giftPartOf);
    expect(liveRows.reduce((n, r) => n + giftRowUnits(r), 0)).toBe(sidePanel(read.authors).gifts);
  });

  it('まとめの無い 1 件だけの贈り物は残す。まとめの件数を超えた受け取り行・幅の外の行も残す', () => {
    const single = readVodWatchDom(docOf(`<div class="video-chat">${recipientLine('5:00', 'solo')}</div>`), { platform: 'twitch' });
    expect(single.authors[0]).toMatchObject({ commentCount: 1, giftCount: 1 });

    const mk = (/** @type {string} */ text, /** @type {string} */ offsetText) => normalizeTwitchVodComment({ author: 'A', authorLogin: 'a', text, offsetText, ...(/is gifting (\d+)/.test(text) ? { giftCount: Number(/is gifting (\d+)/.exec(text)?.[1]) } : { giftCount: 1 }) });
    const items = [
      mk('A is gifting 2 Tier 1 Subs to c\'s community!', '1:00'),
      mk('A gifted a Tier 1 sub to x!', '1:01'),
      mk('A gifted a Tier 1 sub to y!', '1:01'),
      mk('A gifted a Tier 1 sub to z!', '1:02'), // 2 件を超えた分: 別の贈り物
      mk('A is gifting 1 Tier 1 Sub to c\'s community!', '3:00'),
      mk('A gifted a Tier 1 sub to w!', `${3 + Math.ceil((TWITCH_VOD_MASS_GIFT_WINDOW_SEC + 1) / 60)}:01`), // 幅の外
    ];
    const kept = dropTwitchVodMassGiftRecipients(items).map((it) => it.text);
    expect(kept).toEqual([
      'A is gifting 2 Tier 1 Subs to c\'s community!',
      'A gifted a Tier 1 sub to z!',
      'A is gifting 1 Tier 1 Sub to c\'s community!',
      'A gifted a Tier 1 sub to w!',
    ]);
  });

  it('開いた直後の種(まとめの行)と DOM(受け取りの行)に分かれていても、受け取りの行を外す。別の人の行は外さない', () => {
    const seed = [{ commentId: 's1', login: 'minto_vtuber', displayName: 'みんみんついっち', offsetSec: 3, text: "みんみんついっち is gifting 10 Tier 1 Subs to けんき's community! They've gifted a total of 10 in the channel!" }];
    const other = realLine(1)
      .replace(/data-a-user="minto_vtuber"/, 'data-a-user="someone_else"')
      .replace('みんみんついっち gifted', 'someone_else gifted');
    const html = `<div class="video-chat">${realLine(1)}${other}</div>`;
    const read = readVodWatchDom(docOf(html), { platform: 'twitch' }, { twSeedRows: seed });
    const minto = read.authors.find((a) => a.id === 'tw:minto_vtuber');
    expect(minto).toMatchObject({ commentCount: 1, giftCount: 10 });
    expect(read.authors.find((a) => a.id === 'tw:someone_else')).toMatchObject({ commentCount: 1, giftCount: 1 });
  });
});

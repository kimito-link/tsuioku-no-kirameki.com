// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  launchFreshScreenshotContext, commentKey, giftKey, waitForSavedRows,
  assertEmptyStart, waitForVenueDisplay, waitForSpeechDisplay, waitForPanelDisplay, useAndClose, captureVerified, pollCheck
} from './lib/store-shots-check.mjs';

const source = fs.readFileSync(fileURLToPath(import.meta.url).replace(/store-shots\.test\.js$/, 'store-shots.mjs'), 'utf8');
const comments = [
  { commentNo: '1', userId: '20000001', nickname: 'そらいろ', text: 'こんばんは！' },
  { commentNo: '2', userId: '20000002', nickname: 'もちもち', text: 'すごい上手' }
];
const gifts = [
  { userId: '20000001', nickname: 'そらいろ', itemId: 'g0', point: 500 },
  { userId: '20000002', nickname: 'もちもち', itemId: 'g1', point: 300 }
];

function clock() {
  let t = 0;
  return { now: () => t, sleep: async (ms) => { t += ms; }, timeoutMs: 1500, intervalMs: 500 };
}

describe('ストア画像の保存内容の確認', () => {
  it('コメントとギフトがそろえば順番が違っても通る', async () => {
    await expect(waitForSavedRows('コメント', async () => [...comments].reverse(), () => comments, commentKey, clock())).resolves.toBeUndefined();
    await expect(waitForSavedRows('ギフト', async () => gifts, () => gifts, giftKey, clock())).resolves.toBeUndefined();
  });

  it('コメントやギフトが足りないままなら失敗する', async () => {
    await expect(waitForSavedRows('コメント', async () => comments.slice(0, 1), () => comments, commentKey, clock())).rejects.toThrow('コメントが 1 件');
    await expect(waitForSavedRows('ギフト', async () => gifts.slice(0, 1), () => gifts, giftKey, clock())).rejects.toThrow('ギフトが 1 件');
    await expect(waitForSavedRows('ギフト', async () => [], () => gifts, giftKey, clock())).rejects.toThrow('ギフトが 0 件');
  });

  it('余分な記録、同じ件数でも違う名前・本文・ポイントはすぐ失敗する', async () => {
    const cases = [
      [[...comments, comments[0]], comments, commentKey],
      [[comments[0], { ...comments[1], nickname: '別の人' }], comments, commentKey],
      [[comments[0], { ...comments[1], text: '別の文' }], comments, commentKey],
      [[gifts[0], { ...gifts[1], point: 1 }], gifts, giftKey],
      [[...gifts, gifts[0]], gifts, giftKey]
    ];
    for (const [actual, expected, key] of cases) {
      let reads = 0;
      await expect(waitForSavedRows('記録', async () => { reads++; return actual; }, () => expected, key, clock())).rejects.toThrow();
      expect(reads).toBe(1);
    }
  });

  it('読み出しの一時的な失敗のあと、遅れて保存されても待つ', async () => {
    let reads = 0;
    await waitForSavedRows('ギフト', async () => {
      reads++;
      if (reads === 1) throw new Error('一時的な失敗');
      return reads === 2 ? gifts.slice(0, 1) : gifts;
    }, () => gifts, giftKey, clock());
    expect(reads).toBe(3);
    await expect(pollCheck(async () => { throw new Error('読めない'); }, clock())).rejects.toThrow('読めない');
  });

  it('開始前に記録があれば失敗する', () => {
    expect(() => assertEmptyStart([], [])).not.toThrow();
    expect(() => assertEmptyStart(comments, [])).toThrow();
    expect(() => assertEmptyStart([], gifts)).toThrow();
  });

  it('起動するたびに空の別プロファイルを使い、閉じたら消す', async () => {
    const profiles = [];
    const chromium = {
      launchPersistentContext: async (profile) => {
        expect(fs.readdirSync(profile)).toEqual([]);
        profiles.push(profile);
        fs.writeFileSync(profile + '/previous', '1');
        return { close: async () => {} };
      }
    };
    const a = await launchFreshScreenshotContext(chromium, {});
    const b = await launchFreshScreenshotContext(chromium, {});
    expect(profiles[0]).not.toBe(profiles[1]);
    await a.close();
    await b.close();
    for (const p of profiles) expect(fs.existsSync(p)).toBe(false);
    await expect(launchFreshScreenshotContext({
      launchPersistentContext: async (profile) => { profiles.push(profile); throw new Error('起動失敗'); }
    }, {})).rejects.toThrow('起動失敗');
    expect(fs.existsSync(profiles[2])).toBe(false);
  });

  it('撮影が途中で失敗しても閉じて、失敗はそのまま伝える', async () => {
    let closed = 0;
    const ctx = { close: async () => { closed += 1; } };
    await expect(useAndClose(ctx, async () => { throw new Error('件数が違う'); })).rejects.toThrow('件数が違う');
    expect(closed).toBe(1);
    await expect(useAndClose(ctx, async (c) => c === ctx)).resolves.toBe(true);
    expect(closed).toBe(2);
  });
});

function drawVenue({ records = '2', official = '2', giftPts = '800', seats = 2, pickup = 'すごい上手' } = {}) {
  const seatHtml = comments.slice(0, seats).map((c) =>
    '<div class="nlsb-seat"><span class="nl-story-userlane-meta__id">' + c.userId + '</span></div>').join('');
  const stat = (k, v) => '<span data-stat="' + k + '"><span class="nlsb-stat__val">' + v + '</span></span>';
  document.body.innerHTML = '<div id="nlsb-venue-root"><div class="nlsb-title">会場参加者 2人</div>' +
    stat('records', records) + stat('comments', official) + stat('giftPts', giftPts) + seatHtml +
    '<div class="nlsb-seat nlsb-is-empty"></div><div class="nlsb-pickup__main">' +
    '<a class="nlsb-pickup__meta">もちもち ・ ID:20000002</a><span class="nlsb-pickup__body">' + pickup + '</span></div></div>';
}
const expected = () => ({ comments: 2, giftPoints: 800, people: comments.map(({ userId }) => ({ userId })), pickupCandidates: comments, requirePickupText: true });
const page = { evaluate: async (fn, arg) => fn(arg) };

describe('会場の表示と撮影の順序', () => {
  it('表示が正しいときだけ通る', async () => {
    drawVenue();
    await expect(waitForVenueDisplay(page, expected(), clock())).resolves.toBeUndefined();
  });

  for (const [name, change] of Object.entries({
    記録: { records: '1' },
    公式コメント: { official: '1' },
    ギフトpt: { giftPts: '0' },
    席: { seats: 1 }
  })) {
    it(name + 'が違えば失敗する', async () => {
      drawVenue(change);
      await expect(waitForVenueDisplay(page, expected(), clock())).rejects.toThrow(name);
    });
  }

  it('表示が遅れたら待ち、名前だけの PICK UP に同じ人の文を入れる', async () => {
    drawVenue({ seats: 1 });
    const c = clock();
    const sleep = c.sleep;
    c.sleep = async (ms) => { await sleep(ms); drawVenue({ pickup: '' }); };
    await waitForVenueDisplay(page, expected(), c, true);
    expect(document.querySelector('.nlsb-pickup__body').textContent).toBe('すごい上手');
  });

  it('横の欄は、記録・公式コメント・ギフトptの全部が見本と合うまで待つ', async () => {
    const draw = ({ records = '1,180', note = '公式 1180 件 · 最新まで取り込み済み', official = '1,180', gift = '1,150' } = {}) => {
      document.body.innerHTML = '<b id="liveStatComments">' + records + '</b><i id="liveStatCommentsOfficial">' + note + '</i>' +
        '<b id="officialStatNicoComments">' + official + '</b><b id="officialStatNicoGiftPts">' + gift + '</b>';
    };
    const wait = () => waitForPanelDisplay(page, { comments: 1180, giftPoints: 1150 }, clock());
    draw();
    await expect(wait()).resolves.toBeUndefined();
    for (const [name, change] of Object.entries({ 記録: { records: '1,160' }, 公式との差: { note: '記録が先行' }, 公式コメント: { official: '—' }, ギフトpt: { gift: '0' } })) {
      draw(change);
      await expect(wait(), name).rejects.toThrow(name);
    }
  });

  it('発言一覧は、本人の見本と同じ件数と文がそろうまで待つ', async () => {
    const mine = [{ text: 'こんばんは！' }, { text: '神回' }];
    const draw = (note, texts, hidden = false) => {
      document.body.innerHTML = '<div class="nlsb-speech-panel"' + (hidden ? ' style="display:none"' : '') + '><span class="nlsb-roster-title">そらいろ の発言' + note + '</span><div class="nlsb-roster-list">' +
        texts.map((t) => '<div class="nlsb-roster-row"><span class="nlsb-roster-who">' + t + '</span></div>').join('') + '</div></div>';
    };
    const wait = (options = clock()) => waitForSpeechDisplay(page, { name: 'そらいろ', rows: mine }, options);
    draw('', []);
    await expect(wait(), '読み込み中').rejects.toThrow('発言');
    draw('（全 1 件）', ['神回']);
    await expect(wait(), '件数不足').rejects.toThrow('発言');
    draw('（全 2 件）', ['神回', '別の文']);
    await expect(wait(), '違う文').rejects.toThrow('発言');
    draw('（全 2 件）', ['神回', 'こんばんは！'], true);
    await expect(wait(), '隠れている').rejects.toThrow('発言');
    draw('', []);
    const c = clock();
    const sleep = c.sleep;
    c.sleep = async (ms) => { await sleep(ms); draw('（全 2 件）', ['神回', 'こんばんは！']); };
    await expect(wait(c)).resolves.toBeUndefined();
  });

  it('値が合っていても、親ごと隠れていれば撮らない', async () => {
    const hide = () => { document.body.innerHTML = '<div style="display:none">' + document.body.innerHTML + '</div>'; };
    drawVenue();
    hide();
    await expect(waitForVenueDisplay(page, expected(), clock())).rejects.toThrow('記録');
    for (const [selector, name] of [['.nlsb-title', '会場参加者'], ['.nlsb-seat', '席'], ['.nl-story-userlane-meta__id', '席'], ['.nlsb-pickup__meta', 'PICK UP']]) {
      drawVenue();
      document.querySelector(selector).style.display = 'none';
      await expect(waitForVenueDisplay(page, expected(), clock()), selector).rejects.toThrow(name);
    }
    drawVenue();
    document.querySelector('#nlsb-venue-root').style.opacity = '0';
    await expect(waitForVenueDisplay(page, expected(), clock()), '透明').rejects.toThrow('記録');
    document.body.innerHTML = '<b id="liveStatComments">2</b><i id="liveStatCommentsOfficial">公式 2 件</i><b id="officialStatNicoComments">2</b><b id="officialStatNicoGiftPts">800</b>';
    const panel = () => waitForPanelDisplay(page, { comments: 2, giftPoints: 800 }, clock());
    await expect(panel()).resolves.toBeUndefined();
    hide();
    await expect(panel()).rejects.toThrow('記録');
    document.body.innerHTML = '<div class="nlsb-speech-panel"><span class="nlsb-roster-title">そらいろ の発言（全 1 件）</span><div class="nlsb-roster-row"><span class="nlsb-roster-who">神回</span></div></div>';
    const speech = () => waitForSpeechDisplay(page, { name: 'そらいろ', rows: [{ text: '神回' }] }, clock());
    await expect(speech()).resolves.toBeUndefined();
    document.querySelector('.nlsb-roster-title').style.display = 'none';
    await expect(speech(), '見出しだけ隠れている').rejects.toThrow('発言');
    document.querySelector('.nlsb-roster-title').style.display = '';
    hide();
    await expect(speech()).rejects.toThrow('発言');
  });

  it('保存、表示、PICK UP の順に確かめてから撮り、どれかが失敗したら撮らない', async () => {
    const run = async (fail = '') => {
      const calls = [];
      const step = (name) => async () => { calls.push(name); if (name === fail) throw new Error(name); };
      let error = null;
      try {
        await captureVerified({ verifySaved: step('saved'), verifyDisplay: step('display'), prepare: step('pickup'), capture: step('capture') });
      } catch (e) { error = e; }
      return { calls, error };
    };
    expect((await run()).calls).toEqual(['saved', 'display', 'pickup', 'capture']);
    for (const fail of ['saved', 'display', 'pickup']) {
      const r = await run(fail);
      expect(r.error).toBeTruthy();
      expect(r.calls).not.toContain('capture');
    }
  });
});

describe("ストア画像の撮影", () => {
  it('1枚目は公式の見本数をそろえ、保存したコメントを読み込んでから撮る', () => {
    const end = source.indexOf("sideBySide(ctx, page, panel, '1-panel')");
    const first = source.slice(source.indexOf("if (only.includes('1'))"), end);
    expect(first).not.toContain('panel.reload()');
    expect(first).toContain('await talk(page, rows.length, 20);');
    expect(first).toContain('viewers: 348, comments, adPoints');
    expect(first).toContain('waitForPanelDisplay(inner, { comments: rows.length, giftPoints })');
  });
  it('コメントとギフトはページからの通常の取り込みで渡し、保存先へ直接書かない', () => {
    expect(source).toContain("type: 'NLS_INTERCEPT_CHAT_ROWS'");
    expect(source).toContain("type: 'NLS_INTERCEPT_GIFT_USERS'");
    expect(source).toContain('await sendComments(page, rows);');
    expect(source).toContain("waitForSavedRows('保存されたギフト'");
    expect(source.match(/launchFreshScreenshotContext\(chromium,/g)).toHaveLength(2);
    expect(source).not.toContain('chromium.launchPersistentContext');
    expect(source).not.toMatch(/nls_comments_/);
    expect(source).not.toMatch(/nls_gift_events_/);
    expect(source).not.toContain('panelSummaryStorageKey');
    for (const name of ['1-panel', '2-venue.png', '3-voice.png']) {
      const at = source.indexOf(name);
      const start = source.lastIndexOf('await captureVerified({', at);
      expect(start, name).toBeGreaterThan(-1);
      const block = source.slice(start, at);
      expect(block, name).toContain('verifySaved');
      expect(block, name).not.toContain('});\n\n');
    }
  });
  it('レポートは撮影時だけ集計の説明を省く', () => {
    const report = source.slice(source.indexOf('async function shootReport'));
    expect(report).toContain('.mkt-header__source,.mkt-header__sub,.mkt-op-why{display:none!important}');
  });
});

/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setFixedLabel } from './noPageTranslate.js';
import { installPageTranslateProbe, pageTranslateCell, pageTranslateSaver, readPageTranslate } from './pageTranslateProbe.js';

const NOW = Date.UTC(2026, 11, 23);
/** Chrome のページ翻訳が書き換えたあとの形 */
const translated = (text) => `<font style="vertical-align: inherit;"><font style="vertical-align: inherit;">${text}</font></font>`;

beforeEach(() => {
  document.documentElement.className = '';
  document.body.innerHTML = '';
});

describe('文字の書き換わりを数える', () => {
  it('会場の「送信」が「応募」になったら1か所。ページ本文の翻訳は数えない', () => {
    document.documentElement.className = 'nlsb-venue-open translated-ltr';
    document.body.innerHTML = `<p>${translated('こんにちは')}</p><div id="nlsb-root"><button>送信</button></div>`;
    const btn = document.querySelector('button');
    setFixedLabel(btn, '送信');
    expect(readPageTranslate(document, { wholePage: false })).toEqual({ translated: true, rewritten: 0, samples: [] });
    btn.innerHTML = translated('応募');
    expect(readPageTranslate(document, { wholePage: false })).toEqual({ translated: true, rewritten: 1, samples: ['応募'] });
  });

  it('<font> を使わずに文字だけ変えられても、控えと違えば数える', () => {
    document.body.innerHTML = '<div id="nlsb-root"><button></button></div>';
    const btn = document.querySelector('button');
    setFixedLabel(btn, '送信');
    btn.textContent = 'Submit';
    expect(readPageTranslate(document, { wholePage: false })).toMatchObject({ rewritten: 1, samples: ['Submit'] });
  });

  it('コメントや名前の文字は例に残さない', () => {
    document.body.innerHTML = `<div class="nl-lane"><span>${translated('だれかの名前')}</span></div>`;
    expect(readPageTranslate(document, { wholePage: true })).toMatchObject({ rewritten: 1, samples: [] });
  });
});

describe('状態ページのカード', () => {
  const area = () => {
    const bag = {};
    return { bag, get: async (k) => ({ [k]: bag[k] }), set: async (o) => { Object.assign(bag, structuredClone(o)); } };
  };

  it('まだ見ていなければ未測定、0なら緑', () => {
    expect(pageTranslateCell(null, NOW).level).toBe('na');
    expect(pageTranslateCell({ venue: { pages: { a: { at: NOW, translated: true, rewritten: 0 } } } }, NOW)).toMatchObject({ level: 'ok', text: 'ページ翻訳中でも0か所' });
  });

  it('書き換わったら赤で、場所と文字を出す。直ったあとも1日は黄色で残す', async () => {
    const a = area();
    const save = pageTranslateSaver(a, 'k');
    const bad = { at: NOW, site: 'www.tiktok.com', translated: true, rewritten: 2, samples: ['応募', '動き'] };
    await save({ ...bad, lastBad: bad });
    expect(pageTranslateCell({ venue: a.bag.k }, NOW)).toMatchObject({
      level: 'bad', text: expect.stringContaining('会場(www.tiktok.com)で2か所。例「応募」「動き」'),
    });
    await save({ at: NOW + 1, site: 'www.tiktok.com', translated: false, rewritten: 0, samples: [], lastBad: bad });
    expect(pageTranslateCell({ venue: a.bag.k }, NOW + 3)).toMatchObject({ level: 'warn' });
    expect(pageTranslateCell({ venue: a.bag.k }, NOW + 25 * 3600_000).level).toBe('na');
  });

  it('別のタブが0か所でも、書き換わっているページは赤のまま。閉じたページは「いま」に入れない', async () => {
    const a = area();
    const bad = { at: NOW, site: 'www.tiktok.com', translated: true, rewritten: 5, samples: [] };
    await pageTranslateSaver(a, 'k')({ ...bad, lastBad: bad });
    await pageTranslateSaver(a, 'k')({ at: NOW + 1, site: 'www.youtube.com', translated: false, rewritten: 0, samples: [], lastBad: null });
    expect(pageTranslateCell({ venue: a.bag.k }, NOW + 2)).toMatchObject({ level: 'bad', text: expect.stringContaining('www.tiktok.com') });
    expect(pageTranslateCell({ venue: a.bag.k }, NOW + 10 * 60_000)).toMatchObject({ level: 'warn' });
  });
});

describe('見回り', () => {
  beforeEach(() => { vi.useFakeTimers({ now: NOW }); });
  afterEach(() => { vi.useRealTimers(); });

  /** 見張りは1ページに1つなので、試験ごとに新しい文書を使う */
  const pageWith = (html) => {
    const doc = document.implementation.createHTMLDocument('');
    Object.defineProperty(doc, 'location', { value: { hostname: 'www.tiktok.com' } });
    doc.body.innerHTML = html;
    return doc;
  };

  it('書けなかったら次の見回りで書き、数が同じでも2分おきに書き直す', async () => {
    const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    installPageTranslateProbe({ doc: pageWith(`<div id="nlsb-root">${translated('応募')}</div>`), wholePage: false, save });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(save).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(100_000);
    expect(save).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(save).toHaveBeenCalledTimes(3);
    expect(save.mock.lastCall[0]).toMatchObject({ at: NOW + 140_000, rewritten: 1, lastBad: { rewritten: 1 } });
  });

  it('会場を作り直しても見張りは増えない', async () => {
    const save = vi.fn().mockResolvedValue(true);
    const doc = pageWith('');
    for (let i = 0; i < 3; i += 1) installPageTranslateProbe({ doc, wholePage: false, save });
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

// @vitest-environment happy-dom
// 一言の無いスーパーチャットを、円以外の通貨でも耳で分かる金額で読むか(2026-12-23)。
//   チャット欄の行(yt-live-chat-paid-message-renderer)→ parseYtChatElement(本文「$5.00のスーパーチャット」)
//   → buildVoiceReadingText(会場・コメビュ・スマホへ送る声がみな通る)で、VOICEVOX / PC の声に渡る文を見る。
import { afterEach, describe, expect, it } from 'vitest';
import { parseYtChatElement, parsePurchaseAmount } from './youtube/ytChatParse.js';
import { buildVoiceReadingText } from './voicevoxClient.js';
import { setVoiceSymbolSkip } from './voiceReadingNormalize.js';
import { speakForeignCurrencyAmounts } from './voiceForeignAmount.js';

/** 本物のチャット欄と同じ入れ子の、一言の無いスーパーチャットの行(個人の情報は入れていない) @param {string} amountText */
function paidRowWithoutMessage(amountText) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
<yt-live-chat-paid-message-renderer class="style-scope yt-live-chat-item-list-renderer" modern="" id="ChwKGkNNYVEwTVRhNnBjREZUOGRyUVlkYkY0QUdn">
  <div id="card" class="style-scope yt-live-chat-paid-message-renderer">
    <div id="header" class="style-scope yt-live-chat-paid-message-renderer">
      <div id="header-content" class="style-scope yt-live-chat-paid-message-renderer">
        <div id="header-content-primary-column" class="style-scope yt-live-chat-paid-message-renderer">
          <div id="single-line" class="style-scope yt-live-chat-paid-message-renderer">
            <div id="author-name-chip" class="style-scope yt-live-chat-paid-message-renderer">
              <yt-live-chat-author-chip class="style-scope yt-live-chat-paid-message-renderer">
                <span id="author-name" dir="auto" class="style-scope yt-live-chat-author-chip">おうえんさん</span>
              </yt-live-chat-author-chip>
            </div>
            <div id="purchase-amount-column" class="style-scope yt-live-chat-paid-message-renderer">
              <div id="purchase-amount" class="style-scope yt-live-chat-paid-message-renderer">
                <yt-formatted-string class="style-scope yt-live-chat-paid-message-renderer">${amountText}</yt-formatted-string>
              </div>
            </div>
          </div>
        </div>
        <span id="timestamp" class="style-scope yt-live-chat-paid-message-renderer">11:02 AM</span>
      </div>
    </div>
    <div id="content" class="style-scope yt-live-chat-paid-message-renderer"></div>
  </div>
</yt-live-chat-paid-message-renderer>`.trim();
  return wrap.firstElementChild;
}

/** チャット欄の行から、読み上げに渡る文まで @param {string} amountText */
function spokenFromChatRow(amountText) {
  const row = parseYtChatElement(paidRowWithoutMessage(amountText));
  return { row, spoken: buildVoiceReadingText({ name: '', text: row?.text }) };
}

afterEach(() => setVoiceSymbolSkip(true));

describe('一言の無いスーパーチャット: 円以外の金額を耳で分かる言い方で読む', () => {
  // it.each の題は「$」を差し込みの印として読むので、ふつうの it で並べる
  for (const [amountText, amount, currency, expected] of /** @type {const} */ ([
    ['$5.00', 5, 'USD', '5ドルのスーパーチャット'],
    ['$888.00', 888, 'USD', '888ドルのスーパーチャット'],
    ['₩888', 888, 'KRW', '888ウォンのスーパーチャット'],
    ['€2,00', 2, 'EUR', '2ユーロのスーパーチャット'],
    ['₩10,000', 10000, 'KRW', '10,000ウォンのスーパーチャット'],
    ['CA$5.00', 5, 'CAD', '5カナダドルのスーパーチャット'],
  ])) {
    it(`${amountText} → 本文はそのまま・声は「${expected}」`, () => {
      const { row, spoken } = spokenFromChatRow(amountText);
      // 吹き出し(画面)の本文は今まで通り記号つき
      expect(row).toMatchObject({ kind: 'superchat', amount, currency, text: `${amountText}のスーパーチャット` });
      expect(spoken).toBe(expected);
      expect(spoken).not.toMatch(/[$€₩]/);
    });
  }

  it('円はこれまで通り「1,000円」と読む(対照)', () => {
    const { row, spoken } = spokenFromChatRow('￥1,000');
    expect(row).toMatchObject({ amount: 1000, currency: 'JPY', text: '￥1,000のスーパーチャット' });
    expect(spoken).toBe('1,000円のスーパーチャット');
  });

  it('記号を読まない設定を切っても同じ(記号を言葉にするのは金額の形のときだけ)', () => {
    setVoiceSymbolSkip(false);
    expect(spokenFromChatRow('$5.00').spoken).toBe('5ドルのスーパーチャット');
    expect(spokenFromChatRow('￥1,000').spoken).toBe('1,000円のスーパーチャット');
  });

  it('名前も読むときは「名前、金額」の順', () => {
    const { row } = spokenFromChatRow('€2,00');
    expect(buildVoiceReadingText({ name: row?.name, text: row?.text })).toBe('おうえんさん、2ユーロのスーパーチャット');
  });
});

describe('speakForeignCurrencyAmounts', () => {
  for (const [text, expected] of [
    ['2,00 €のスーパーチャット', '2ユーロのスーパーチャット'],
    ['1.234,56 €', '1,234.56ユーロ'],
    ['£3.50', '3.5ポンド'],
    ['NT$150.00', '150台湾ドル'],
    ['R$10,00', '10レアル'],
    ['SGD 20.00', '20シンガポールドル'],
    ['SGD20.00のスーパーチャット', '20シンガポールドルのスーパーチャット'],
    ['₪1,234.50', '1,234.5シェケル'],
    ['さっき$5投げた', 'さっき5ドル投げた'],
  ]) {
    it(`${text} → ${expected}`, () => {
      expect(speakForeignCurrencyAmounts(text)).toBe(expected);
    });
  }

  it('記号の表は parsePurchaseAmount と同じ(読める金額はみな言葉になる)', () => {
    for (const text of ['HK$20.00', 'A$2.00', 'NZ$3.00', 'MX$50.00', 'US$1.00', 'S$4.00', '₹100.00', '₱50.00', '₫20,000', '฿100.00']) {
      expect(parsePurchaseAmount(text).amount).toBeGreaterThan(0);
      expect(speakForeignCurrencyAmounts(text)).toMatch(/^[0-9][0-9.,]*[^\x20-\x7e]+$/);
    }
  });

  for (const text of ['￥1,000', '¥500', '100 Bits', '500pt', 'USDT', '$', 'ABCA$5', '3:00から']) {
    it(`${text} は変えない(円・Bits・pt・金額でない英字)`, () => {
      expect(speakForeignCurrencyAmounts(text)).toBe(text);
    });
  }

  it('Bits と pt の読み上げは今まで通り', () => {
    expect(buildVoiceReadingText({ name: '', text: '100 Bits' })).toBe('100 Bits');
    expect(buildVoiceReadingText({ name: '', text: 'ギフト、ハートを500pt' })).toBe('ギフト、ハートを500ポイント');
  });

  it('888 のポイントや Bits を拍手にせず、後ろの拍手は読む', () => {
    expect(buildVoiceReadingText({ text: '888pt、888 Bits、888' })).toBe('888ポイント、888 Bits、パチパチ');
  });

  it.each(['888ビッツ', '888 Kicks を贈りました', '888コイン', '888スコア', 'バラ ×888'])(
    'ギフトの単位や個数を保つ %s', (text) => {
      expect(buildVoiceReadingText({ text })).toBe(text);
    }
  );
});

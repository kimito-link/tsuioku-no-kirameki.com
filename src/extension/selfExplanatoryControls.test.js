// 主な操作部品に「押すと何が起きるか」の一言(title か aria-label)があることを守る。
// 横の欄・ポップアップ(popup.html → yt-sidepanel.html)・コメビュ(comeview.html → yt-comeview.html)・
// 応援ライブビュー(live-view.html)・会場(venueBar.js / venueComposeBox.js)。yt-*.html は生成物なので元の HTML を見る。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

/** id を持つ開始タグを取り出す(複数行の属性もそのまま) */
function openTag(html, id) {
  const needle = `id="${id}"`;
  const at = html.indexOf(needle);
  if (at < 0) return null;
  return html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1);
}

/** 開始タグの直後から閉じタグまでの見えている文字 */
function visibleText(html, tag) {
  const at = html.indexOf(tag) + tag.length;
  const end = html.indexOf('</', at);
  return html.slice(at, end).replace(/<[^>]*>/g, '').replace(/\s+/g, '');
}

const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];

/** 開発の言葉・英字だけの説明は利用者向けにしない */
const DEV_WORDS = /JSON|API|DOM|storage|race|fail|snapshot|fallback|デバッグ/i;

function expectFriendlyHint(hint, shown) {
  expect(hint, '説明が空').toBeTruthy();
  const text = String(hint).trim();
  expect(text.length).toBeGreaterThanOrEqual(6);
  expect(text).toMatch(/[ぁ-んァ-ヶ一-龠]/);
  expect(text).not.toMatch(DEV_WORDS);
  // 見えている文字をそのまま繰り返すだけの説明は読み上げが二重になる
  if (shown) expect(text.replace(/\s+/g, '')).not.toBe(shown);
}

const CASES = {
  'extension/popup.html': [
    'commentInput',
    'postCommentBtn',
    'cheerToggleBtn',
    'openComeviewBtn',
    'openComeviewVoiceBtn',
    'reloadWatchTabBtn',
    'shareCardBtn',
    'lastBroadcastReopenBtn',
    'extensionContextBannerReload',
    'enableGiftRankingFetchBtn',
    'nameplateOnBtn',
    'nameplateOffBtn',
    'nameplateOnBtnInline',
    'nameplateOffBtnInline',
    'emotionColorCheer',
    'emotionColorPlain',
    'emotionColorHarsh',
    'emotionColorForget',
    'storyGrowthCollapseBtn',
    'voiceDeviceRefresh',
    'voiceMicCheck',
    'voiceSrCheck',
    'speechTranscriptToggle',
    'saveCustomFrame',
    'resetCustomFrame',
    'copyFrameCode',
    'toggleFrameCodeInput',
    'applyFrameCode',
    'calibrationExportJsonBtn',
    'calibrationExportCsvBtn',
    'calibrationClearBtn'
  ],
  'extension/comeview.html': ['cvBtnVoice', 'cvBtnVoiceName', 'cvBtnWindow', 'cvBtnObs', 'cvBtnPause'],
  'extension/live-view.html': ['lvPublishBtn']
};

describe('主な操作部品に、押すと何が起きるかの一言がある', () => {
  for (const [file, ids] of Object.entries(CASES)) {
    const html = read(file);
    for (const id of ids) {
      it(`${file} #${id}`, () => {
        const tag = openTag(html, id);
        expect(tag, `${id} が見つからない`).toBeTruthy();
        const hint = attr(tag, 'title') || attr(tag, 'aria-label');
        const shown = /^<(textarea|input|select)\b/.test(tag) ? '' : visibleText(html, tag);
        expectFriendlyHint(hint, shown);
      });
    }
  }
});

describe('会場の操作部品(会場はスクリプトで作るので元のソースを見る)', () => {
  const bar = `${read('src/extension/venueBar.js')}\n${read('src/lib/venueToggleButton.js')}`;
  const compose = read('src/lib/venueComposeBox.js');
  const titleOf = (src, name) => (src.match(new RegExp(`\\b${name}\\.title = '([^']+)'`)) || [])[1];

  for (const name of ['toggle', 'close', 'rosterBtn', 'diagBtn', 'comeviewBtn', 'voiceBtn', 'venueWindowBtn', 'tuckBtn']) {
    it(`venueBar.js ${name}`, () => expectFriendlyHint(titleOf(bar, name), ''));
  }
  it('しまっている間の「会場に戻る」にも説明が付き、開いたときの説明へ戻る', () => {
    expect(bar).toMatch(/toggle\.title = tucked \? '[^']+' : TOGGLE_TITLE_OPEN;/);
  });
  it('venueComposeBox.js 送信ボタン', () => expectFriendlyHint(titleOf(compose, 'btn'), '送信'));
});

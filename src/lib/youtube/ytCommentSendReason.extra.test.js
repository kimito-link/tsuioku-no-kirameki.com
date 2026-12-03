import { describe, it, expect } from 'vitest';
import { YT_COMMENT_SEND_REASON_JA, ytCommentSendReasonText } from './ytCommentSendReason.js';

describe('YT_COMMENT_SEND_REASON_JA', () => {
  it('凍結されている', () => {
    expect(Object.isFrozen(YT_COMMENT_SEND_REASON_JA)).toBe(true);
  });

  it('キー一覧が想定どおりである', () => {
    expect(Object.keys(YT_COMMENT_SEND_REASON_JA)).toEqual([
      'no-tab',
      'no-chat-frame',
      'no-input',
      'not-signed-in',
      'chat-restricted',
      'no-send-button',
      'send-disabled',
      'still-in-box',
      'value-not-set',
      'empty',
    ]);
  });

  it('各理由コードで貼られたとおりの文を持つ', () => {
    expect(YT_COMMENT_SEND_REASON_JA['no-tab']).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(YT_COMMENT_SEND_REASON_JA['no-chat-frame']).toBe('チャット欄が見つかりません。視聴ページでチャットを表示してください。');
    expect(YT_COMMENT_SEND_REASON_JA['no-input']).toBe('チャットの入力欄がありません（チャットが閉じている・窓が狭くてコメント欄が隠れている・アーカイブ・コメント制限中かもしれません。窓を広くすると出ることがあります）。');
    expect(YT_COMMENT_SEND_REASON_JA['not-signed-in']).toBe('YouTube にログインしていないので送れません。YouTube 側でログインしてください。');
    expect(YT_COMMENT_SEND_REASON_JA['chat-restricted']).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(YT_COMMENT_SEND_REASON_JA['no-send-button']).toBe('送信ボタンが見つかりません。YouTube の画面が変わったかもしれません。');
    expect(YT_COMMENT_SEND_REASON_JA['send-disabled']).toBe('YouTube 側で送信できない状態です（低速モード・メンバー限定など）。');
    expect(YT_COMMENT_SEND_REASON_JA['still-in-box']).toBe('送信ボタンを押しましたが、文字が入力欄に残っています。YouTube 側の画面を確認してください。');
    expect(YT_COMMENT_SEND_REASON_JA['value-not-set']).toBe('公式の入力欄に文字を入れられませんでした。YouTube 側の画面を確認してください。');
    expect(YT_COMMENT_SEND_REASON_JA.empty).toBe('コメントが空です。');
  });
});

describe('ytCommentSendReasonText / 基本の理由', () => {
  it('各理由コードで定数と同じ文を返す', () => {
    expect(ytCommentSendReasonText('no-tab')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-chat-frame')).toBe('チャット欄が見つかりません。視聴ページでチャットを表示してください。');
    expect(ytCommentSendReasonText('no-input')).toBe('チャットの入力欄がありません（チャットが閉じている・窓が狭くてコメント欄が隠れている・アーカイブ・コメント制限中かもしれません。窓を広くすると出ることがあります）。');
    expect(ytCommentSendReasonText('not-signed-in')).toBe('YouTube にログインしていないので送れません。YouTube 側でログインしてください。');
    expect(ytCommentSendReasonText('chat-restricted')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(ytCommentSendReasonText('no-send-button')).toBe('送信ボタンが見つかりません。YouTube の画面が変わったかもしれません。');
    expect(ytCommentSendReasonText('send-disabled')).toBe('YouTube 側で送信できない状態です（低速モード・メンバー限定など）。');
    expect(ytCommentSendReasonText('still-in-box')).toBe('送信ボタンを押しましたが、文字が入力欄に残っています。YouTube 側の画面を確認してください。');
    expect(ytCommentSendReasonText('value-not-set')).toBe('公式の入力欄に文字を入れられませんでした。YouTube 側の画面を確認してください。');
    expect(ytCommentSendReasonText('empty')).toBe('コメントが空です。');
  });

  it('知らない理由は空文字を返す', () => {
    expect(ytCommentSendReasonText('unknown-reason')).toBe('');
    expect(ytCommentSendReasonText('no_tab')).toBe('');
    expect(ytCommentSendReasonText('NO-TAB')).toBe('');
    expect(ytCommentSendReasonText('No-Tab')).toBe('');
    expect(ytCommentSendReasonText(' no-tab')).toBe('');
    expect(ytCommentSendReasonText('no-tab ')).toBe('');
    expect(ytCommentSendReasonText('no-tab\n')).toBe('');
    expect(ytCommentSendReasonText(' ')).toBe('');
    expect(ytCommentSendReasonText('　')).toBe('');
  });

  it('空文字・null・undefined・引数なしは空文字を返す', () => {
    expect(ytCommentSendReasonText('')).toBe('');
    expect(ytCommentSendReasonText(null)).toBe('');
    expect(ytCommentSendReasonText(undefined)).toBe('');
    expect(ytCommentSendReasonText()).toBe('');
  });

  it('falsy な異常入力は空文字を返す', () => {
    expect(ytCommentSendReasonText(0)).toBe('');
    expect(ytCommentSendReasonText(false)).toBe('');
    expect(ytCommentSendReasonText(NaN)).toBe('');
  });

  it('文字列でない異常入力は空文字を返す', () => {
    expect(ytCommentSendReasonText(123)).toBe('');
    expect(ytCommentSendReasonText(1)).toBe('');
    expect(ytCommentSendReasonText(true)).toBe('');
    expect(ytCommentSendReasonText({})).toBe('');
    expect(ytCommentSendReasonText([])).toBe('');
    // String(['no-tab']) は 'no-tab' になるので、知らない理由ではなくその文言になる。
    expect(ytCommentSendReasonText(['no-tab'])).toBe(YT_COMMENT_SEND_REASON_JA['no-tab']);
  });

  it('全角文字・絵文字を含む理由は知らない理由として空文字を返す', () => {
    expect(ytCommentSendReasonText('ｎｏ－ｔａｂ')).toBe('');
    expect(ytCommentSendReasonText('のーたぶ')).toBe('');
    expect(ytCommentSendReasonText('no-tab😀')).toBe('');
    expect(ytCommentSendReasonText('😀')).toBe('');
    expect(ytCommentSendReasonText('empty🎉')).toBe('');
  });

  it('巨大な理由は空文字を返す', () => {
    expect(ytCommentSendReasonText('x'.repeat(10000))).toBe('');
    expect(ytCommentSendReasonText('no-tab'.repeat(1000))).toBe('');
    expect(ytCommentSendReasonText('あ'.repeat(10000))).toBe('');
    expect(ytCommentSendReasonText('😀'.repeat(5000))).toBe('');
  });
});

describe('ytCommentSendReasonText / platform によるサービス名置き換え', () => {
  it('twitch では YouTube が Twitch に置き換わる', () => {
    expect(ytCommentSendReasonText('no-tab', undefined, 'twitch')).toBe('この配信の Twitch タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-send-button', undefined, 'twitch')).toBe('送信ボタンが見つかりません。Twitch の画面が変わったかもしれません。');
  });

  it('kick では YouTube が Kick に置き換わる', () => {
    expect(ytCommentSendReasonText('no-tab', undefined, 'kick')).toBe('この配信の Kick タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('send-disabled', undefined, 'kick')).toBe('Kick 側で送信できない状態です（低速モード・メンバー限定など）。');
  });

  it('whowatch では YouTube が ふわっち に置き換わる', () => {
    expect(ytCommentSendReasonText('no-tab', undefined, 'whowatch')).toBe('この配信の ふわっち タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('value-not-set', undefined, 'whowatch')).toBe('公式の入力欄に文字を入れられませんでした。ふわっち 側の画面を確認してください。');
  });

  it('showroom では YouTube が SHOWROOM に置き換わる', () => {
    expect(ytCommentSendReasonText('no-tab', undefined, 'showroom')).toBe('この配信の SHOWROOM タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('still-in-box', undefined, 'showroom')).toBe('送信ボタンを押しましたが、文字が入力欄に残っています。SHOWROOM 側の画面を確認してください。');
  });

  it('mixch では YouTube が ミクチャ に置き換わる', () => {
    expect(ytCommentSendReasonText('no-tab', undefined, 'mixch')).toBe('この配信の ミクチャ タブが見つかりません。視聴ページを開いてください。');
  });

  it('tiktok では YouTube が TikTok に置き換わる', () => {
    expect(ytCommentSendReasonText('no-tab', undefined, 'tiktok')).toBe('この配信の TikTok タブが見つかりません。視聴ページを開いてください。');
  });

  it('abema では YouTube が ABEMA に置き換わる', () => {
    expect(ytCommentSendReasonText('no-tab', undefined, 'abema')).toBe('この配信の ABEMA タブが見つかりません。視聴ページを開いてください。');
  });

  it('twitcasting では YouTube が ツイキャス に置き換わる', () => {
    expect(ytCommentSendReasonText('no-tab', undefined, 'twitcasting')).toBe('この配信の ツイキャス タブが見つかりません。視聴ページを開いてください。');
  });

  it('not-signed-in は YouTube が2回とも置き換わる', () => {
    expect(ytCommentSendReasonText('not-signed-in', undefined, 'twitch')).toBe('Twitch にログインしていないので送れません。Twitch 側でログインしてください。');
    expect(ytCommentSendReasonText('not-signed-in', undefined, 'kick')).toBe('Kick にログインしていないので送れません。Kick 側でログインしてください。');
    expect(ytCommentSendReasonText('not-signed-in', undefined, 'whowatch')).toBe('ふわっち にログインしていないので送れません。ふわっち 側でログインしてください。');
    expect(ytCommentSendReasonText('not-signed-in', undefined, 'showroom')).toBe('SHOWROOM にログインしていないので送れません。SHOWROOM 側でログインしてください。');
    expect(ytCommentSendReasonText('not-signed-in', undefined, 'mixch')).toBe('ミクチャ にログインしていないので送れません。ミクチャ 側でログインしてください。');
    expect(ytCommentSendReasonText('not-signed-in', undefined, 'tiktok')).toBe('TikTok にログインしていないので送れません。TikTok 側でログインしてください。');
    expect(ytCommentSendReasonText('not-signed-in', undefined, 'abema')).toBe('ABEMA にログインしていないので送れません。ABEMA 側でログインしてください。');
    expect(ytCommentSendReasonText('not-signed-in', undefined, 'twitcasting')).toBe('ツイキャス にログインしていないので送れません。ツイキャス 側でログインしてください。');
  });

  it('YouTube を含まない文は platform を変えても変わらない', () => {
    expect(ytCommentSendReasonText('no-chat-frame', undefined, 'twitch')).toBe('チャット欄が見つかりません。視聴ページでチャットを表示してください。');
    expect(ytCommentSendReasonText('no-input', undefined, 'kick')).toBe('チャットの入力欄がありません（チャットが閉じている・窓が狭くてコメント欄が隠れている・アーカイブ・コメント制限中かもしれません。窓を広くすると出ることがあります）。');
    expect(ytCommentSendReasonText('chat-restricted', undefined, 'tiktok')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(ytCommentSendReasonText('empty', undefined, 'abema')).toBe('コメントが空です。');
  });

  it('未指定・null・undefined・空文字では YouTube のままである', () => {
    expect(ytCommentSendReasonText('no-tab')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, undefined)).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, null)).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, '')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
  });

  it('それ以外の platform では YouTube のままである', () => {
    expect(ytCommentSendReasonText('no-tab', undefined, 'youtube')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, 'YOUTUBE')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, 'YouTube')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, 'TWITCH')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, 'Twitch')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, ' twitch')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, 'twitch ')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, 'unknown')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
  });

  it('全角・絵文字・巨大な platform では YouTube のままである', () => {
    expect(ytCommentSendReasonText('no-tab', undefined, 'ｔｗｉｔｃｈ')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, 'twitch😀')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, '😀')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, 'x'.repeat(10000))).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('no-tab', undefined, 123)).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
  });

  it('知らない理由に platform を付けても空文字のままである', () => {
    expect(ytCommentSendReasonText('unknown-reason', undefined, 'twitch')).toBe('');
    expect(ytCommentSendReasonText('', undefined, 'kick')).toBe('');
    expect(ytCommentSendReasonText(null, undefined, 'kick')).toBe('');
    expect(ytCommentSendReasonText(undefined, undefined, 'abema')).toBe('');
  });
});

describe('ytCommentSendReasonText / note の付加', () => {
  it('chat-restricted で note があるときだけ案内を足す', () => {
    expect(ytCommentSendReasonText('chat-restricted', '作り物の案内')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「作り物の案内」');
  });

  it('note の前後は削られる', () => {
    expect(ytCommentSendReasonText('chat-restricted', ' 作り物の案内 ')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「作り物の案内」');
    expect(ytCommentSendReasonText('chat-restricted', '\t\n 作り物の案内 \n\t')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「作り物の案内」');
    expect(ytCommentSendReasonText('chat-restricted', '　作り物の案内　')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「作り物の案内」');
  });

  it('note の中身の空白・全角文字・絵文字はそのまま残る', () => {
    expect(ytCommentSendReasonText('chat-restricted', '作り物 の 案内')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「作り物 の 案内」');
    expect(ytCommentSendReasonText('chat-restricted', '作り物のＡＢＣ案内１２３')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「作り物のＡＢＣ案内１２３」');
    expect(ytCommentSendReasonText('chat-restricted', '作り物の案内😀🎉')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「作り物の案内😀🎉」');
  });

  it('platform に応じたサービス名で案内を足す（指定例）', () => {
    expect(ytCommentSendReasonText('chat-restricted', ' 作り物の案内 ', 'kick')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。Kick の案内:「作り物の案内」');
  });

  it('各 platform のサービス名で案内を足す', () => {
    expect(ytCommentSendReasonText('chat-restricted', '作り物の案内', 'twitch')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。Twitch の案内:「作り物の案内」');
    expect(ytCommentSendReasonText('chat-restricted', '作り物の案内', 'whowatch')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。ふわっち の案内:「作り物の案内」');
    expect(ytCommentSendReasonText('chat-restricted', '作り物の案内', 'showroom')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。SHOWROOM の案内:「作り物の案内」');
    expect(ytCommentSendReasonText('chat-restricted', '作り物の案内', 'mixch')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。ミクチャ の案内:「作り物の案内」');
    expect(ytCommentSendReasonText('chat-restricted', '作り物の案内', 'tiktok')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。TikTok の案内:「作り物の案内」');
    expect(ytCommentSendReasonText('chat-restricted', '作り物の案内', 'abema')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。ABEMA の案内:「作り物の案内」');
    expect(ytCommentSendReasonText('chat-restricted', '作り物の案内', 'twitcasting')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。ツイキャス の案内:「作り物の案内」');
    expect(ytCommentSendReasonText('chat-restricted', '作り物の案内', 'YOUTUBE')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「作り物の案内」');
    expect(ytCommentSendReasonText('chat-restricted', '作り物の案内', 'unknown')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「作り物の案内」');
  });

  it('空白だけの note は足さない', () => {
    expect(ytCommentSendReasonText('chat-restricted', '')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(ytCommentSendReasonText('chat-restricted', ' ')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(ytCommentSendReasonText('chat-restricted', '   ')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(ytCommentSendReasonText('chat-restricted', '\t\n\r ')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(ytCommentSendReasonText('chat-restricted', '　')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(ytCommentSendReasonText('chat-restricted', ' 　 \t ')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
  });

  it('null・undefined・未指定の note は足さない', () => {
    expect(ytCommentSendReasonText('chat-restricted', null)).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(ytCommentSendReasonText('chat-restricted', undefined)).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(ytCommentSendReasonText('chat-restricted')).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(ytCommentSendReasonText('chat-restricted', 0)).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
    expect(ytCommentSendReasonText('chat-restricted', false)).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。');
  });

  it('文字列でない note は文字列化されてから判定される', () => {
    expect(ytCommentSendReasonText('chat-restricted', 123)).toBe('この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「123」');
  });

  it('他の reason では note を足さない', () => {
    expect(ytCommentSendReasonText('no-tab', '作り物の案内')).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
    expect(ytCommentSendReasonText('not-signed-in', '作り物の案内')).toBe('YouTube にログインしていないので送れません。YouTube 側でログインしてください。');
    expect(ytCommentSendReasonText('no-send-button', '作り物の案内', 'twitch')).toBe('送信ボタンが見つかりません。Twitch の画面が変わったかもしれません。');
    expect(ytCommentSendReasonText('empty', '作り物の案内')).toBe('コメントが空です。');
    expect(ytCommentSendReasonText('send-disabled', ' 作り物の案内 ', 'kick')).toBe('Kick 側で送信できない状態です（低速モード・メンバー限定など）。');
  });

  it('知らない理由では note を付けても空文字のままである', () => {
    expect(ytCommentSendReasonText('unknown-reason', '作り物の案内')).toBe('');
    expect(ytCommentSendReasonText('', '作り物の案内')).toBe('');
    expect(ytCommentSendReasonText(null, '作り物の案内')).toBe('');
    expect(ytCommentSendReasonText(undefined, '作り物の案内', 'kick')).toBe('');
    expect(ytCommentSendReasonText('CHAT-RESTRICTED', '作り物の案内')).toBe('');
    expect(ytCommentSendReasonText(' chat-restricted', '作り物の案内')).toBe('');
    expect(ytCommentSendReasonText('chat-restricted ', '作り物の案内')).toBe('');
  });

  it('巨大な note は chat-restricted のときだけそのまま足される', () => {
    const huge = '作'.repeat(10000);
    expect(ytCommentSendReasonText('chat-restricted', huge)).toBe(`この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「${huge}」`);
    expect(ytCommentSendReasonText('chat-restricted', `  ${huge}  `)).toBe(`この配信のチャットは制限されています（メンバー限定・チャンネル登録者限定など）。YouTube の案内:「${huge}」`);
    expect(ytCommentSendReasonText('no-tab', huge)).toBe('この配信の YouTube タブが見つかりません。視聴ページを開いてください。');
  });
});
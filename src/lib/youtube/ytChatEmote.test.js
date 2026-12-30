// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { parseYtChatElement } from './ytChatParse.js';
import { ytReplayItemToRecord } from './ytReplayChatJson.js';
import { ytCommentRowFromEntity } from './ytCommentNextPage.js';
import { ytCommentExtrasFromViewModel } from './ytVideoWatchMeta.js';
import { videoCommentRowsForStore } from '../videoWatch/videoCommentRows.js';
import { videoArchiveRowsFromRecordRows } from '../videoWatch/videoCommentArchive.js';
import { hydrateVideoWatchCardBehavior } from '../videoWatch/videoWatchCardStorage.js';
import { prepareYtCommentsForIdb } from './ytStreamStorePolicy.js';
import { bubbleEmotePlan, splitTextByEmotes, ytEmoteUrl } from '../platform/streamEmotes.js';
import { comeviewVoiceBodyOf } from '../comeviewInstantRender.js';
import { buildSupportActivityTimeline } from '../supportActivityTimeline.js';
import { withEmoteSegments } from '../venueSpeech.js';
import { acceptVoiceNowPlaying, buildVoiceNowPlaying, spokenPickupPicked } from '../venuePickupPlayback.js';
import { appendPickupRows } from '../venuePickupRing.js';
import { applyVenuePickupView, buildVenuePickupView, createVenuePickupBanner } from '../venuePickupBanner.js';

// 形は 2026-12-28 に会社PC の本物のライブ3本で見たもの(番号と絵の場所は伏せ字)
const SHARED = 'UCkszU2WH9gy1mb0dV-11UJg/AbCdEfGhIjK';
const MEMBER = 'UCaaaaaaaaaaaaaaaaaaaaaa/AbCdEfGhIjK';
const pic = (name, size = 24) => `https://yt3.ggpht.com/sample_${encodeURIComponent(name).replaceAll('%', '')}_0123456789=w${size}-h${size}-c-k-nd`;
const img = (id, alt, tip) => `<img data-emoji-id="${id}" alt="${alt}" shared-tooltip-text="${tip}" src="${pic(alt)}">`;
const FANGS = img(SHARED, 'face-purple-smiling-fangs', ':face-purple-smiling-fangs:');
const PAT = img(MEMBER, 'pat', ':_pat:');

const chatRow = (message) => {
  document.body.innerHTML = `<yt-live-chat-text-message-renderer id="A1"><span id="author-name">@foo</span><span id="message">${message}</span></yt-live-chat-text-message-renderer>`;
  return parseYtChatElement(document.body.firstElementChild);
};

describe('YouTube の絵の絵文字(チャット欄の画面)', () => {
  it('★絵文字だけのコメントは、名前と一緒に絵の場所を持つ', () => {
    expect(chatRow(FANGS)).toMatchObject({
      text: 'face-purple-smiling-fangs',
      emotes: [{ name: 'face-purple-smiling-fangs', url: pic('face-purple-smiling-fangs', 72) }]
    });
  });
  it('メンバー限定は、ふつうの英単語と見分けられる名前(_pat)で持つ', () => {
    expect(chatRow(`nice pat${PAT}`)).toMatchObject({ text: 'nice pat _pat', emotes: [{ name: '_pat', url: pic('pat', 72) }] });
  });
  it('ふつうの絵文字はその字のまま。絵の場所は付けない', () => {
    const row = chatRow('ありがとう<img alt="🙏" shared-tooltip-text=":folded_hands:" src="https://fonts.gstatic.com/s/e/notoemoji/1f64f/72.png">');
    expect(row.text).toBe('ありがとう🙏');
    expect(row).not.toHaveProperty('emotes');
  });
  it('絵の場所が知らない形なら、絵にしない', () => {
    expect(chatRow(FANGS.replace('yt3.ggpht.com', 'example.com'))).not.toHaveProperty('emotes');
  });
});

it('リプレイの JSON からも、ライブと同じ名前と絵になる', () => {
  const emoji = (id, name) => ({ emoji: { emojiId: id, isCustomEmoji: true, shortcuts: [`:${name}:`, `:${name.slice(1)}:`], image: { thumbnails: [{ url: pic('pat') }, { url: pic('pat', 48) }] } } });
  const row = ytReplayItemToRecord({
    liveChatTextMessageRenderer: { id: 'A1', authorName: { simpleText: '@foo' }, message: { runs: [{ text: 'nice' }, emoji(MEMBER, '_pat')] }, timestampUsec: '1762212485000000' }
  });
  expect(row).toMatchObject({ text: 'nice _pat', emotes: [{ name: '_pat', url: pic('pat', 72) }] });
});

it('YouTube の絵は記録にも残る(同じ名前でもチャンネルで絵が違うため)。Kick は残さない', () => {
  const kick = { id: 'k1', text: 'KEKW', emotes: [{ name: 'KEKW', url: 'https://files.kick.com/emotes/37226/fullsize' }] };
  const [yt, kk] = prepareYtCommentsForIdb('abcdefghijk', [{ ...chatRow(PAT), id: 'y1' }, kick]);
  expect(yt.emotes).toEqual([{ name: '_pat', url: pic('pat', 72) }]);
  expect(kk).not.toHaveProperty('emotes');
});

it('日本語に空白なしでくっついた絵文字も絵になる', () => {
  const { text, emotes } = chatRow(`ありがとう${FANGS}${FANGS}また来ます`);
  const dict = new Map(emotes.map((e) => [e.name, e.url]));
  expect(splitTextByEmotes(text, dict).map((s) => (s.t === 'text' ? s.v : '(絵)')).join('')).toBe('ありがとう(絵) (絵)また来ます');
});

it('日本語の名前の絵文字(メンバー限定)も絵になり、読み上げない', () => {
  const row = chatRow(`草${img(MEMBER, 'ごうきゅう', ':_ごうきゅう:')}${img(MEMBER, 'ごう', ':_ごう:')}だ`);
  expect(row.text).toBe('草_ごうきゅう_ごうだ');
  const plan = bubbleEmotePlan(row.text, row.emotes);
  expect(plan.segments.map((s) => (s.t === 'text' ? s.v : `(${s.name})`)).join('')).toBe('草(_ごうきゅう)(_ごう)だ');
  expect(plan.voiceText).toBe('草 だ');
});

it('コメント一覧の読み上げは、絵文字の名前を読まない', () => {
  const [item] = buildSupportActivityTimeline([{ ...chatRow(`やったね${img(SHARED, 'yougotthis', ':yougotthis:')}`), id: 'c1', userId: 'u1', capturedAt: 1 }], [], { order: 'asc' });
  expect(comeviewVoiceBodyOf(item)).toBe('やったね');
});

describe('PICK UP', () => {
  const show = ({ text, emotes }, opts) => {
    const plan = bubbleEmotePlan(text, emotes);
    const [entry] = appendPickupRows([], [{ key: 'k1', userId: 'u1', name: 'foo', text: plan.text, segments: plan.segments }], 1_700_000_000_000);
    const els = createVenuePickupBanner(document);
    applyVenuePickupView(els, buildVenuePickupView({ entry }, opts));
    return els.body;
  };
  it('★絵文字だけのコメントは絵で出る(名前の文字は出ない)', () => {
    const body = show(chatRow(FANGS));
    expect(body.querySelector('.nl-emote').style.backgroundImage).toContain(pic('face-purple-smiling-fangs', 72));
    expect(body.textContent).toBe('');
  });
  it('長いコメントを切っても、絵文字の名前の途中では切らない', () => {
    const body = show(chatRow(`あいうえおか${FANGS}きくけこさ`), { maxChars: 8 });
    expect(body.querySelectorAll('.nl-emote')).toHaveLength(1);
    expect(body.textContent).toBe('あいうえおかき…');
  });
  it('コメント一覧の声から届いた1件も絵で出る', () => {
    const { text, emotes } = chatRow(`やったね${FANGS}`);
    const heard = acceptVoiceNowPlaying(buildVoiceNowPlaying({ text, emotes }, 'lv1', 1), 'lv1', 1);
    const { why, entry } = spokenPickupPicked(heard);
    const { segments } = buildVenuePickupView({ why, entry: withEmoteSegments(entry, {}) });
    expect(segments.map((s) => s.t)).toEqual(['text', 'emote']);
  });
  it('先に文字で出ていても、絵が分かったら描き直す', () => {
    const els = createVenuePickupBanner(document);
    const entry = { text: 'KEKW', userId: 'u1' };
    applyVenuePickupView(els, buildVenuePickupView({ entry }));
    applyVenuePickupView(els, buildVenuePickupView({ entry: withEmoteSegments(entry, { KEKW: 'https://files.kick.com/emotes/37226/fullsize' }) }));
    expect(els.body.querySelectorAll('.nl-emote')).toHaveLength(1);
  });
});

// 形は 2026-12-28 に会社PC の本物の動画のコメント欄で見たもの(絵の場所は伏せ字)
describe('YouTube の動画のコメントの絵文字', () => {
  const cry = (size) => `https://yt3.googleusercontent.com/sample_cry_0123456789=${size}-c-k-nd`;
  const small = cry('s16-w24-h24');
  const big = cry('w72-h72');
  const run = (startIndex, length, url) => ({ startIndex, length, element: { type: { imageType: { image: { sources: [{ url, width: 16, height: 16 }] } } } } });
  const entity = (content, attachmentRuns) => ({
    properties: { commentId: 'UgzAAAAAAAAAAAAAAAAAAA', content: { content, attachmentRuns } },
    author: { channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa', displayName: '@foo' },
  });

  it('★ページのデータは、絵の場所を attachmentRuns から読む。ふつうの絵文字は字のまま', () => {
    const smile = 'https://www.youtube.com/s/gaming/emoji/7ff574f2/emoji_u1f600.png';
    const row = ytCommentRowFromEntity(entity('泣いた:_ごうきゅう::face-purple-crying:😀 9:30', [run(3, 8, small), run(11, 20, small), run(31, 2, smile)]));
    expect(row.text).toBe('泣いた_ごうきゅうface-purple-crying😀 9:30');
    expect(row.emotes).toEqual([{ name: '_ごうきゅう', url: big }, { name: 'face-purple-crying', url: big }]);
  });
  it('★置き場が lh3 の絵も絵にする(face-red-heart-shape など)。Google の外の置き場は通さない', () => {
    const at = (host) => `https://${host}/sample_heart_0123456789=s16-w24-h24-c-k-nd`;
    const row = ytCommentRowFromEntity(entity('好き:face-red-heart-shape:', [run(2, 22, at('lh3.googleusercontent.com'))]));
    expect(row.text).toBe('好きface-red-heart-shape');
    expect(row.emotes).toEqual([{ name: 'face-red-heart-shape', url: 'https://lh3.googleusercontent.com/sample_heart_0123456789=w72-h72-c-k-nd' }]);
    for (const host of ['lh3.googleusercontent.com.evil.example', 'evil.example', 'xlh3.googleusercontent.com']) expect(ytEmoteUrl(at(host))).toBe('');
  });
  it('絵の無いコメントは今までどおり(コロンの文字も残す)', () => {
    const row = ytCommentRowFromEntity(entity('好き :heart: 1:03', undefined));
    expect(row.text).toBe('好き :heart: 1:03');
    expect(row).not.toHaveProperty('emotes');
  });
  it('画面の行も同じ名前と絵になる', () => {
    document.body.innerHTML = `<ytd-comment-view-model><yt-attributed-string id="content-text">泣いた<img alt="ごうきゅう" src="${small}"><img alt="😀" src="https://www.youtube.com/s/gaming/emoji/7ff574f2/emoji_u1f600.png"></yt-attributed-string></ytd-comment-view-model>`;
    expect(ytCommentExtrasFromViewModel(document.body.firstElementChild, '')).toMatchObject({ text: '泣いた_ごうきゅう😀', emotes: [{ name: '_ごうきゅう', url: big }] });
  });
  it('控えて読み戻したあとも、会場と横の欄が絵の場所を持つ', () => {
    const rows = videoArchiveRowsFromRecordRows(videoCommentRowsForStore([ytCommentRowFromEntity(entity(':_ごうきゅう:', [run(0, 8, small)]))], { videoId: 'v', platform: 'youtube' }));
    const board = hydrateVideoWatchCardBehavior({ behavior: { platform: 'youtube', rows: [] } }, rows);
    expect(board.emotes).toEqual([{ name: '_ごうきゅう', url: big }]);
    expect(splitTextByEmotes(rows[0].text, new Map(board.emotes.map((e) => [e.name, e.url])))).toEqual([{ t: 'emote', name: '_ごうきゅう', url: big }]);
  });
});

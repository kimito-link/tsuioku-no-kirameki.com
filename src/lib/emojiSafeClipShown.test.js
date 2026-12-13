import { describe, expect, it } from 'vitest';
import { recentPeopleForBlock } from './phoneBlocklist.js';
import { splitCreatorViewerReplies } from './viewerBehavior.js';

/** 対になっていないサロゲート(画面では「�」)が残っていないか */
const hasLoneSurrogate = (s) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

describe('画面に出す短い抜き出しで、絵文字を途中で切らない', () => {
  it('スマホの「隠す人」一覧の直近コメント(40字): 切れ目が絵文字の真ん中でも「�」にならない', () => {
    // 39字の後ろに 😀。40字で切ると対の前半だけ残っていた
    const text = `${'あ'.repeat(39)}😀おわり`;
    const [p] = recentPeopleForBlock([{ userId: '1', name: 'A', text }]);
    expect(hasLoneSurrogate(p.text)).toBe(false);
    expect(p.text).toBe('あ'.repeat(39));
  });
  it('動画ページの返信の本文(180字): 切れ目が絵文字の真ん中でも「�」にならない', () => {
    const text = `${'い'.repeat(179)}🤣のこり`;
    const { viewerReplies } = splitCreatorViewerReplies([{ id: 'u1', name: 'B', text, at: 1, isReply: true }]);
    const shown = viewerReplies[0]?.text || '';
    expect(hasLoneSurrogate(shown)).toBe(false);
    expect(shown).toBe('い'.repeat(179));
  });
});

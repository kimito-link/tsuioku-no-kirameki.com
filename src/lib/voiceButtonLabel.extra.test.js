import { describe, it, expect, vi } from 'vitest';
import {
  VOICE_LABEL_REPLAY,
  VOICE_LABEL_VIDEO,
  syncVoiceButtonLabel,
  voiceButtonLabelFor,
} from './voiceButtonLabel.js';

function makeBtn(initial = {}) {
  const attrs = new Map(Object.entries(initial));
  const setCalls = [];
  return {
    setCalls,
    getAttribute(name) {
      return attrs.has(name) ? attrs.get(name) : null;
    },
    setAttribute(name, value) {
      setCalls.push([name, String(value)]);
      attrs.set(name, String(value));
    },
    hasAttribute(name) {
      return attrs.has(name);
    },
    removeAttribute(name) {
      attrs.delete(name);
    },
    querySelector() {
      return null;
    },
  };
}

describe('VOICE_LABEL_* constants', () => {
  it('定数の文言が実装どおりである', () => {
    expect(VOICE_LABEL_VIDEO).toBe(
      '動画のページでは読み上げは使えません（ライブ配信で、いま届くコメントを読みます）',
    );
    expect(VOICE_LABEL_REPLAY).toBe(
      'アーカイブでは読み上げは使えません（ライブ配信で、いま届くコメントを読みます）',
    );
    expect(VOICE_LABEL_VIDEO).not.toBe(VOICE_LABEL_REPLAY);
  });
});

describe('voiceButtonLabelFor', () => {
  it('false のときは開始側の説明を返す', () => {
    expect(voiceButtonLabelFor(false)).toBe(
      '読み上げを始めます。VOICEVOX が必要です。',
    );
  });

  it('falsy な値はすべて開始側の説明になる', () => {
    const expected = '読み上げを始めます。VOICEVOX が必要です。';
    expect(voiceButtonLabelFor(0)).toBe(expected);
    expect(voiceButtonLabelFor('')).toBe(expected);
    expect(voiceButtonLabelFor(null)).toBe(expected);
    expect(voiceButtonLabelFor(undefined)).toBe(expected);
    expect(voiceButtonLabelFor(NaN)).toBe(expected);
    expect(voiceButtonLabelFor(0n)).toBe(expected);
  });

  it('引数なしのときは開始側の説明になる', () => {
    expect(voiceButtonLabelFor()).toBe(
      '読み上げを始めます。VOICEVOX が必要です。',
    );
  });

  it('truthy な非 boolean 値は停止側の説明になる', () => {
    const expected = '読み上げを止めます';
    expect(voiceButtonLabelFor(1)).toBe(expected);
    expect(voiceButtonLabelFor(-1)).toBe(expected);
    expect(voiceButtonLabelFor('false')).toBe(expected);
    expect(voiceButtonLabelFor('0')).toBe(expected);
    expect(voiceButtonLabelFor(' ')).toBe(expected);
    expect(voiceButtonLabelFor({})).toBe(expected);
    expect(voiceButtonLabelFor([])).toBe(expected);
    expect(voiceButtonLabelFor(1n)).toBe(expected);
  });
});

describe('syncVoiceButtonLabel: 異常な btn', () => {
  it('null / undefined / 引数なしでは何もせず例外も出ない', () => {
    expect(() => syncVoiceButtonLabel(null)).not.toThrow();
    expect(() => syncVoiceButtonLabel(undefined)).not.toThrow();
    expect(() => syncVoiceButtonLabel()).not.toThrow();
  });

  it('falsy なプリミティブでは何もしない', () => {
    expect(() => syncVoiceButtonLabel(0)).not.toThrow();
    expect(() => syncVoiceButtonLabel('')).not.toThrow();
    expect(() => syncVoiceButtonLabel(false)).not.toThrow();
    expect(() => syncVoiceButtonLabel(NaN)).not.toThrow();
  });

  it('getAttribute が関数でないオブジェクトでは何もしない', () => {
    expect(() => syncVoiceButtonLabel({})).not.toThrow();
    expect(() => syncVoiceButtonLabel([])).not.toThrow();
    expect(() => syncVoiceButtonLabel('button')).not.toThrow();
    expect(() => syncVoiceButtonLabel(123)).not.toThrow();
    expect(() =>
      syncVoiceButtonLabel({ getAttribute: 'not-a-function' }),
    ).not.toThrow();
    expect(() =>
      syncVoiceButtonLabel({ getAttribute: null, setAttribute: vi.fn() }),
    ).not.toThrow();
  });

  it('hasAttribute が無いと TypeError になる（実装は hasAttribute を呼ぶ）', () => {
    const btn = {
      getAttribute: () => null,
      setAttribute: vi.fn(),
    };
    expect(() => syncVoiceButtonLabel(btn)).toThrow(TypeError);
    expect(btn.setAttribute).not.toHaveBeenCalled();
  });

  it('getAttribute が例外を投げるとそのまま伝播する', () => {
    const btn = {
      hasAttribute: () => false,
      getAttribute: () => {
        throw new Error('合成エラー');
      },
      setAttribute: vi.fn(),
    };
    expect(() => syncVoiceButtonLabel(btn)).toThrow('合成エラー');
    expect(btn.setAttribute).not.toHaveBeenCalled();
  });
});

describe('syncVoiceButtonLabel: ラベルが空のとき', () => {
  it('data-nl-voice-label が無い場合は title / aria-label を書かない', () => {
    const b = makeBtn({});
    syncVoiceButtonLabel(b);
    expect(b.setCalls).toEqual([]);
    expect(b.getAttribute('title')).toBeNull();
    expect(b.getAttribute('aria-label')).toBeNull();
  });

  it('data-nl-voice-label が空文字の場合は書かない', () => {
    const b = makeBtn({ 'data-nl-voice-label': '' });
    syncVoiceButtonLabel(b);
    expect(b.setCalls).toEqual([]);
    expect(b.getAttribute('title')).toBeNull();
  });

  it('空白だけのラベルは空ではないのでそのまま書かれる', () => {
    const b = makeBtn({ 'data-nl-voice-label': '   ' });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe('   ');
    expect(b.getAttribute('aria-label')).toBe('   ');
  });

  it("文字列 '0' のラベルは書かれる", () => {
    const b = makeBtn({ 'data-nl-voice-label': '0' });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe('0');
    expect(b.getAttribute('aria-label')).toBe('0');
  });
});

describe('syncVoiceButtonLabel: 印の判定と優先順位', () => {
  it('動画の印は値が空文字でも存在すれば有効である', () => {
    const b = makeBtn({
      'data-nl-voice-label': '合成ラベルA',
      'data-nl-video-voice-disabled': '',
    });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe(VOICE_LABEL_VIDEO);
    expect(b.getAttribute('aria-label')).toBe(VOICE_LABEL_VIDEO);
  });

  it("動画の印は値が '0' / 'false' でも存在すれば有効である", () => {
    for (const v of ['0', 'false']) {
      const b = makeBtn({
        'data-nl-voice-label': '合成ラベルB',
        'data-nl-video-voice-disabled': v,
      });
      syncVoiceButtonLabel(b);
      expect(b.getAttribute('title')).toBe(VOICE_LABEL_VIDEO);
    }
  });

  it('動画の印とアーカイブの印が両方あるときは動画が優先される', () => {
    const b = makeBtn({
      'data-nl-voice-label': '合成ラベルC',
      'data-nl-video-voice-disabled': '1',
      'data-nl-replay-voice-disabled': '1',
    });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe(VOICE_LABEL_VIDEO);
    expect(b.getAttribute('aria-label')).toBe(VOICE_LABEL_VIDEO);
  });

  it("アーカイブの印は '1' 以外では有効にならず元のラベルに戻る", () => {
    for (const v of ['0', 'true', '', '01', ' 1', '1 ', '１', 'yes']) {
      const b = makeBtn({
        'data-nl-voice-label': '合成ラベルD',
        'data-nl-replay-voice-disabled': v,
      });
      syncVoiceButtonLabel(b);
      expect(b.getAttribute('title')).toBe('合成ラベルD');
      expect(b.getAttribute('aria-label')).toBe('合成ラベルD');
    }
  });

  it('アーカイブの印があっても元のラベルが無関係にアーカイブ用になるのは値が正確に 1 のときだけ', () => {
    const b = makeBtn({
      'data-nl-voice-label': '',
      'data-nl-replay-voice-disabled': '1',
    });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe(VOICE_LABEL_REPLAY);
  });

  it('動画の印があるときは元のラベルが空でも動画用ラベルが書かれる', () => {
    const b = makeBtn({
      'data-nl-voice-label': '',
      'data-nl-video-voice-disabled': 'anything',
    });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe(VOICE_LABEL_VIDEO);
  });
});

describe('syncVoiceButtonLabel: 書き込みの抑制', () => {
  it('title と aria-label が既に同じなら setAttribute は呼ばれない', () => {
    const b = makeBtn({
      'data-nl-voice-label': '合成ラベルE',
      title: '合成ラベルE',
      'aria-label': '合成ラベルE',
    });
    syncVoiceButtonLabel(b);
    expect(b.setCalls).toEqual([]);
  });

  it('title だけ違うときは title だけ書く', () => {
    const b = makeBtn({
      'data-nl-voice-label': '合成ラベルF',
      title: '古い合成タイトル',
      'aria-label': '合成ラベルF',
    });
    syncVoiceButtonLabel(b);
    expect(b.setCalls).toEqual([['title', '合成ラベルF']]);
  });

  it('aria-label だけ違うときは aria-label だけ書く', () => {
    const b = makeBtn({
      'data-nl-voice-label': '合成ラベルG',
      title: '合成ラベルG',
      'aria-label': '古い合成ラベル',
    });
    syncVoiceButtonLabel(b);
    expect(b.setCalls).toEqual([['aria-label', '合成ラベルG']]);
  });

  it('2回連続で呼んでも2回目は書き込まない', () => {
    const b = makeBtn({ 'data-nl-voice-label': '合成ラベルH' });
    syncVoiceButtonLabel(b);
    expect(b.setCalls).toHaveLength(2);
    b.setCalls.length = 0;
    syncVoiceButtonLabel(b);
    expect(b.setCalls).toEqual([]);
    expect(b.getAttribute('title')).toBe('合成ラベルH');
  });

  it('OFF 用ラベルでも title と aria-label の両方に書かれる', () => {
    const b = makeBtn({
      'data-nl-voice-label': voiceButtonLabelFor(false),
    });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe(
      '読み上げを始めます。VOICEVOX が必要です。',
    );
    expect(b.getAttribute('aria-label')).toBe(
      '読み上げを始めます。VOICEVOX が必要です。',
    );
  });
});

describe('syncVoiceButtonLabel: 文字種・巨大な値・非文字列', () => {
  it('全角文字だけのラベルをそのまま書く', () => {
    const label = 'ヨミアゲ　テスト１２３ＡＢＣ';
    const b = makeBtn({ 'data-nl-voice-label': label });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe(label);
    expect(b.getAttribute('aria-label')).toBe(label);
  });

  it('絵文字を含むラベルをそのまま書く', () => {
    const label = '🎤 合成テスト ✨🔊';
    const b = makeBtn({ 'data-nl-voice-label': label });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe(label);
    expect(b.getAttribute('aria-label')).toBe(label);
  });

  it('絵文字だけのラベルをそのまま書く', () => {
    const label = '🎤🎤🎤';
    const b = makeBtn({ 'data-nl-voice-label': label });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe(label);
  });

  it('改行・タブを含むラベルをそのまま書く', () => {
    const label = '合成\nラベル\tテスト';
    const b = makeBtn({ 'data-nl-voice-label': label });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe(label);
  });

  it('巨大なラベルでも切り捨てずに書く', () => {
    const label = 'あ'.repeat(10000) + '🎤'.repeat(1000);
    const b = makeBtn({ 'data-nl-voice-label': label });
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('title')).toBe(label);
    expect(b.getAttribute('title')).toHaveLength(label.length);
    expect(b.getAttribute('aria-label')).toBe(label);
  });

  it('getAttribute が数値 0 を返すと空扱いで書かない', () => {
    const setAttribute = vi.fn();
    const btn = {
      hasAttribute: () => false,
      getAttribute: (name) =>
        name === 'data-nl-voice-label' ? 0 : null,
      setAttribute,
    };
    syncVoiceButtonLabel(btn);
    expect(setAttribute).not.toHaveBeenCalled();
  });

  it('getAttribute が false を返すと空扱いで書かない', () => {
    const setAttribute = vi.fn();
    const btn = {
      hasAttribute: () => false,
      getAttribute: (name) =>
        name === 'data-nl-voice-label' ? false : null,
      setAttribute,
    };
    syncVoiceButtonLabel(btn);
    expect(setAttribute).not.toHaveBeenCalled();
  });

  it('getAttribute が数値を返すと文字列化して書く', () => {
    const written = new Map();
    const btn = {
      hasAttribute: () => false,
      getAttribute: (name) => {
        if (written.has(name)) return written.get(name);
        return name === 'data-nl-voice-label' ? 12345 : null;
      },
      setAttribute: (name, value) => written.set(name, value),
      querySelector: () => null,
    };
    syncVoiceButtonLabel(btn);
    expect(written.get('title')).toBe('12345');
    expect(written.get('aria-label')).toBe('12345');
  });

  it('getAttribute が toString を持つオブジェクトを返すと文字列化して書く', () => {
    const written = new Map();
    const raw = { toString: () => '合成オブジェクトラベル' };
    const btn = {
      hasAttribute: () => false,
      getAttribute: (name) => {
        if (written.has(name)) return written.get(name);
        return name === 'data-nl-voice-label' ? raw : null;
      },
      setAttribute: (name, value) => written.set(name, value),
      querySelector: () => null,
    };
    syncVoiceButtonLabel(btn);
    expect(written.get('title')).toBe('合成オブジェクトラベル');
    expect(written.get('aria-label')).toBe('合成オブジェクトラベル');
  });
});
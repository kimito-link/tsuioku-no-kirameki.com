import { describe, it, expect, vi } from 'vitest';
import { replayClassAnimation } from './replayClassAnimation.js';

function createEl(initial = []) {
  const set = new Set(initial);
  const el = {
    classList: {
      contains: vi.fn((c) => set.has(c)),
      add: vi.fn((c) => {
        set.add(c);
      }),
      remove: vi.fn((c) => {
        set.delete(c);
      }),
    },
    _set: set,
  };
  return el;
}

describe('replayClassAnimation', () => {
  describe('正常系: クラスが付いていない場合', () => {
    it('付いていないクラスは add して true を返す', () => {
      const el = createEl([]);
      const result = replayClassAnimation(el, 'syn-anim-a');
      expect(result).toBe(true);
      expect(el.classList.add).toHaveBeenCalledTimes(1);
      expect(el.classList.add).toHaveBeenCalledWith('syn-anim-a');
      expect(el.classList.remove).not.toHaveBeenCalled();
      expect(el._set.has('syn-anim-a')).toBe(true);
    });

    it('1文字のクラス名でも add して true を返す', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, 'a')).toBe(true);
      expect(el.classList.add).toHaveBeenCalledWith('a');
      expect(el._set.has('a')).toBe(true);
    });

    it('空白1文字のクラス名は空文字ではないので add して true を返す', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, ' ')).toBe(true);
      expect(el.classList.add).toHaveBeenCalledWith(' ');
      expect(el._set.has(' ')).toBe(true);
    });

    it('others を省略しても動く', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, 'syn-anim-b')).toBe(true);
      expect(el.classList.add).toHaveBeenCalledTimes(1);
      expect(el.classList.remove).not.toHaveBeenCalled();
    });

    it('others に undefined を明示してもデフォルトの空配列として動く', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, 'syn-anim-c', undefined)).toBe(true);
      expect(el.classList.add).toHaveBeenCalledWith('syn-anim-c');
      expect(el.classList.remove).not.toHaveBeenCalled();
    });

    it('others が空配列でも動く', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, 'syn-anim-d', [])).toBe(true);
      expect(el.classList.add).toHaveBeenCalledTimes(1);
    });
  });

  describe('正常系: クラスが既に付いている場合', () => {
    it('既に付いているクラスは add も remove もせず false を返す', () => {
      const el = createEl(['syn-anim-a']);
      const result = replayClassAnimation(el, 'syn-anim-a');
      expect(result).toBe(false);
      expect(el.classList.add).not.toHaveBeenCalled();
      expect(el.classList.remove).not.toHaveBeenCalled();
      expect(el._set.has('syn-anim-a')).toBe(true);
    });

    it('既に付いていて false を返すときも others は外される', () => {
      const el = createEl(['syn-anim-a', 'syn-other-1', 'syn-other-2']);
      const result = replayClassAnimation(el, 'syn-anim-a', [
        'syn-other-1',
        'syn-other-2',
      ]);
      expect(result).toBe(false);
      expect(el.classList.add).not.toHaveBeenCalled();
      expect(el.classList.remove).toHaveBeenCalledTimes(2);
      expect(el.classList.remove).toHaveBeenCalledWith('syn-other-1');
      expect(el.classList.remove).toHaveBeenCalledWith('syn-other-2');
      expect(el._set.has('syn-anim-a')).toBe(true);
      expect(el._set.has('syn-other-1')).toBe(false);
      expect(el._set.has('syn-other-2')).toBe(false);
    });
  });

  describe('others の扱い', () => {
    it('others のうち付いているものだけ remove し、付いていないものは remove しない', () => {
      const el = createEl(['syn-other-1']);
      const result = replayClassAnimation(el, 'syn-anim-a', [
        'syn-other-1',
        'syn-other-absent',
      ]);
      expect(result).toBe(true);
      expect(el.classList.remove).toHaveBeenCalledTimes(1);
      expect(el.classList.remove).toHaveBeenCalledWith('syn-other-1');
      expect(el.classList.remove).not.toHaveBeenCalledWith('syn-other-absent');
      expect(el.classList.add).toHaveBeenCalledWith('syn-anim-a');
    });

    it('others に cls 自身が入っていても、付いていない cls は外されず add される', () => {
      const el = createEl(['syn-other-1']);
      const result = replayClassAnimation(el, 'syn-anim-a', [
        'syn-anim-a',
        'syn-other-1',
      ]);
      expect(result).toBe(true);
      expect(el.classList.remove).toHaveBeenCalledTimes(1);
      expect(el.classList.remove).toHaveBeenCalledWith('syn-other-1');
      expect(el.classList.remove).not.toHaveBeenCalledWith('syn-anim-a');
      expect(el.classList.add).toHaveBeenCalledWith('syn-anim-a');
    });

    it('others に cls 自身が入っていても、既に付いている cls は外さない', () => {
      const el = createEl(['syn-anim-a']);
      const result = replayClassAnimation(el, 'syn-anim-a', ['syn-anim-a']);
      expect(result).toBe(false);
      expect(el.classList.remove).not.toHaveBeenCalled();
      expect(el.classList.add).not.toHaveBeenCalled();
      expect(el._set.has('syn-anim-a')).toBe(true);
    });

    it('others に同じクラスが重複していても remove は1回だけ呼ばれる', () => {
      const el = createEl(['syn-other-1']);
      const result = replayClassAnimation(el, 'syn-anim-a', [
        'syn-other-1',
        'syn-other-1',
        'syn-other-1',
      ]);
      expect(result).toBe(true);
      // 1回目の remove で Set から消えるため、2回目以降の contains は false になる
      expect(el.classList.remove).toHaveBeenCalledTimes(1);
      expect(el.classList.remove).toHaveBeenCalledWith('syn-other-1');
    });

    it('others に空文字・null・undefined が混ざっても付いていなければ remove しない', () => {
      const el = createEl([]);
      const result = replayClassAnimation(el, 'syn-anim-a', ['', null, undefined]);
      expect(result).toBe(true);
      expect(el.classList.remove).not.toHaveBeenCalled();
      expect(el.classList.add).toHaveBeenCalledWith('syn-anim-a');
    });

    it('others に空文字が含まれ、空文字クラスが付いていれば remove する', () => {
      const el = createEl(['']);
      const result = replayClassAnimation(el, 'syn-anim-a', ['']);
      expect(result).toBe(true);
      expect(el.classList.remove).toHaveBeenCalledTimes(1);
      expect(el.classList.remove).toHaveBeenCalledWith('');
      expect(el._set.has('')).toBe(false);
    });

    it('巨大な others でも付いているものだけ remove する', () => {
      const others = Array.from({ length: 1000 }, (_, i) => `syn-other-${i}`);
      const el = createEl(['syn-other-0', 'syn-other-999']);
      const result = replayClassAnimation(el, 'syn-anim-a', others);
      expect(result).toBe(true);
      expect(el.classList.remove).toHaveBeenCalledTimes(2);
      expect(el.classList.remove).toHaveBeenCalledWith('syn-other-0');
      expect(el.classList.remove).toHaveBeenCalledWith('syn-other-999');
      expect(el.classList.add).toHaveBeenCalledWith('syn-anim-a');
    });

    it('others が null の場合は反復できないため TypeError を投げる', () => {
      const el = createEl([]);
      expect(() => replayClassAnimation(el, 'syn-anim-a', null)).toThrow(TypeError);
      expect(el.classList.add).not.toHaveBeenCalled();
    });

    it('others が文字列の場合は文字単位で反復し、付いている文字だけ remove する', () => {
      const el = createEl(['a', 'c']);
      const result = replayClassAnimation(el, 'syn-anim-x', 'abc');
      expect(result).toBe(true);
      expect(el.classList.remove).toHaveBeenCalledTimes(2);
      expect(el.classList.remove).toHaveBeenCalledWith('a');
      expect(el.classList.remove).toHaveBeenCalledWith('c');
      expect(el.classList.remove).not.toHaveBeenCalledWith('b');
    });
  });

  describe('異常な入力: el', () => {
    it('el が null なら false を返す', () => {
      expect(replayClassAnimation(null, 'syn-anim-a')).toBe(false);
    });

    it('el が undefined なら false を返す', () => {
      expect(replayClassAnimation(undefined, 'syn-anim-a')).toBe(false);
    });

    it('el を省略すると false を返す', () => {
      expect(replayClassAnimation()).toBe(false);
    });

    it('el が classList の無いオブジェクトなら false を返し何も触らない', () => {
      const el = {};
      expect(replayClassAnimation(el, 'syn-anim-a')).toBe(false);
      expect(el).toEqual({});
    });

    it('el の classList が null なら false を返す', () => {
      const el = { classList: null };
      expect(replayClassAnimation(el, 'syn-anim-a')).toBe(false);
    });

    it('el の classList が undefined なら false を返す', () => {
      const el = { classList: undefined };
      expect(replayClassAnimation(el, 'syn-anim-a')).toBe(false);
    });

    it('el が null で others があっても false を返し例外にならない', () => {
      expect(replayClassAnimation(null, 'syn-anim-a', ['syn-other-1'])).toBe(false);
    });

    it('el が falsy な 0 / 空文字 / false でも false を返す', () => {
      expect(replayClassAnimation(0, 'syn-anim-a')).toBe(false);
      expect(replayClassAnimation('', 'syn-anim-a')).toBe(false);
      expect(replayClassAnimation(false, 'syn-anim-a')).toBe(false);
    });
  });

  describe('異常な入力: cls', () => {
    it('cls が空文字なら false を返し classList を何も触らない', () => {
      const el = createEl(['syn-other-1']);
      const result = replayClassAnimation(el, '', ['syn-other-1']);
      expect(result).toBe(false);
      expect(el.classList.contains).not.toHaveBeenCalled();
      expect(el.classList.add).not.toHaveBeenCalled();
      expect(el.classList.remove).not.toHaveBeenCalled();
      expect(el._set.has('syn-other-1')).toBe(true);
    });

    it('cls が undefined なら false を返し classList を何も触らない', () => {
      const el = createEl([]);
      const result = replayClassAnimation(el, undefined);
      expect(result).toBe(false);
      expect(el.classList.contains).not.toHaveBeenCalled();
      expect(el.classList.add).not.toHaveBeenCalled();
      expect(el.classList.remove).not.toHaveBeenCalled();
    });

    it('cls が null なら false を返し classList を何も触らない', () => {
      const el = createEl([]);
      const result = replayClassAnimation(el, null);
      expect(result).toBe(false);
      expect(el.classList.contains).not.toHaveBeenCalled();
      expect(el.classList.add).not.toHaveBeenCalled();
      expect(el.classList.remove).not.toHaveBeenCalled();
    });

    it('cls を省略すると false を返し classList を何も触らない', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el)).toBe(false);
      expect(el.classList.contains).not.toHaveBeenCalled();
      expect(el.classList.add).not.toHaveBeenCalled();
      expect(el.classList.remove).not.toHaveBeenCalled();
    });

    it('cls が 0 なら falsy として false を返し何も触らない', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, 0)).toBe(false);
      expect(el.classList.contains).not.toHaveBeenCalled();
      expect(el.classList.add).not.toHaveBeenCalled();
      expect(el.classList.remove).not.toHaveBeenCalled();
    });

    it('cls が false なら false を返し何も触らない', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, false)).toBe(false);
      expect(el.classList.add).not.toHaveBeenCalled();
      expect(el.classList.remove).not.toHaveBeenCalled();
    });
  });

  describe('境界値・特殊文字・巨大な値', () => {
    it('巨大なクラス名でも add して true を返す', () => {
      const huge = 's'.repeat(10000);
      const el = createEl([]);
      expect(replayClassAnimation(el, huge)).toBe(true);
      expect(el.classList.add).toHaveBeenCalledTimes(1);
      expect(el.classList.add).toHaveBeenCalledWith(huge);
      expect(el._set.has(huge)).toBe(true);
    });

    it('巨大なクラス名が既に付いていれば false を返す', () => {
      const huge = 's'.repeat(10000);
      const el = createEl([huge]);
      expect(replayClassAnimation(el, huge)).toBe(false);
      expect(el.classList.add).not.toHaveBeenCalled();
    });

    it('全角文字のクラス名でも add して true を返す', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, 'テスト用アニメーション全角')).toBe(true);
      expect(el.classList.add).toHaveBeenCalledWith('テスト用アニメーション全角');
      expect(el._set.has('テスト用アニメーション全角')).toBe(true);
    });

    it('全角文字のクラス名が既に付いていれば false を返す', () => {
      const el = createEl(['テスト用アニメーション全角']);
      expect(replayClassAnimation(el, 'テスト用アニメーション全角')).toBe(false);
      expect(el.classList.add).not.toHaveBeenCalled();
    });

    it('全角英数字と半角英数字は別クラスとして扱う', () => {
      const el = createEl(['ｓｙｎ１２３']);
      expect(replayClassAnimation(el, 'syn123')).toBe(true);
      expect(el.classList.add).toHaveBeenCalledWith('syn123');
      expect(el._set.has('ｓｙｎ１２３')).toBe(true);
      expect(el._set.has('syn123')).toBe(true);
    });

    it('絵文字のクラス名でも add して true を返す', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, '✨💫🎉')).toBe(true);
      expect(el.classList.add).toHaveBeenCalledWith('✨💫🎉');
      expect(el._set.has('✨💫🎉')).toBe(true);
    });

    it('絵文字のクラス名が既に付いていれば false を返す', () => {
      const el = createEl(['✨💫🎉']);
      expect(replayClassAnimation(el, '✨💫🎉')).toBe(false);
      expect(el.classList.add).not.toHaveBeenCalled();
    });

    it('絵文字を含む others は付いているものだけ remove する', () => {
      const el = createEl(['✨', '🎉']);
      const result = replayClassAnimation(el, 'syn-anim-a', ['✨', '💫', '🎉']);
      expect(result).toBe(true);
      expect(el.classList.remove).toHaveBeenCalledTimes(2);
      expect(el.classList.remove).toHaveBeenCalledWith('✨');
      expect(el.classList.remove).toHaveBeenCalledWith('🎉');
      expect(el.classList.remove).not.toHaveBeenCalledWith('💫');
    });

    it('スペースを含むクラス名もそのまま1つの値として add する', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, 'syn anim a')).toBe(true);
      expect(el.classList.add).toHaveBeenCalledWith('syn anim a');
      expect(el._set.has('syn anim a')).toBe(true);
    });

    it('改行やタブを含むクラス名もそのまま add する', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, 'syn\nanim\t')).toBe(true);
      expect(el.classList.add).toHaveBeenCalledWith('syn\nanim\t');
    });

    it('大文字と小文字は別クラスとして扱う', () => {
      const el = createEl(['SYN-ANIM-A']);
      expect(replayClassAnimation(el, 'syn-anim-a')).toBe(true);
      expect(el.classList.add).toHaveBeenCalledWith('syn-anim-a');
    });

    it('連続で呼ぶと1回目は true、2回目は既に付いているので false になる', () => {
      const el = createEl([]);
      expect(replayClassAnimation(el, 'syn-anim-a')).toBe(true);
      expect(replayClassAnimation(el, 'syn-anim-a')).toBe(false);
      expect(el.classList.add).toHaveBeenCalledTimes(1);
    });

    it('段階切り替えのように cls を変えると新しいクラスは add され古い others は外れる', () => {
      const el = createEl(['syn-stage-1']);
      const result = replayClassAnimation(el, 'syn-stage-2', ['syn-stage-1']);
      expect(result).toBe(true);
      expect(el.classList.remove).toHaveBeenCalledWith('syn-stage-1');
      expect(el.classList.add).toHaveBeenCalledWith('syn-stage-2');
      expect(el._set.has('syn-stage-1')).toBe(false);
      expect(el._set.has('syn-stage-2')).toBe(true);
    });
  });
});
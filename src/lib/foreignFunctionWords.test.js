import { describe, expect, it } from 'vitest';
import { extractCommentTopics, isBlockedTopicWord, tokensForTopic } from './commentTopics.js';
import { suggestUniqueWords, tokenizeSimple } from './commenterCulturalAnalytics.js';
import { tokenizeComment } from './broadcastNarrativeBuilder.js';
import { isForeignFunctionWord } from './foreignFunctionWords.js';

const rowsOf = (/** @type {string[]} */ texts) => texts.map((text, i) => ({ userId: `u${i}`, name: `n${i}`, text }));
const wordsOf = (/** @type {string[]} */ texts) => extractCommentTopics({ rows: rowsOf(texts) }).topics.map((t) => t.word);

describe('外国語のどの話でも出る語を話題にしない', () => {
  it('スペイン語の TikTok ライブで el・que・oa ではなく中身のある語を出す', () => {
    const words = wordsOf([
      'el streaming a lo grande', 'qué bueno el juego', 'el sorteo cuando es', 'que pasa con el sorteo',
      'cómo está el juego', 'oa que tal', 'oa oa', 'jajajaja que risa', 'tu compañero está en el piso',
    ]);
    expect(words).toContain('sorteo');
    expect(words).toContain('juego');
    for (const w of ['el', 'que', 'oa', 'est', 'está']) expect(words).not.toContain(w);
  });

  it('スペイン語の Twitch 配信で、話題にならない動詞とお礼・笑いを出さない', () => {
    for (const w of ['hacer', 'tener', 'llegar', 'estuvo', 'algún', 'gracias', 'xd', 'XDDD']) expect(isBlockedTopicWord(w), w).toBe(true);
    for (const w of ['torneo', 'navidad', 'zelda', 'escudo', 'jugar', 'cine', 'casa', 'Dale', 'Saber', 'dice', 'era', 'Han', 'sera', 'Deja']) expect(isForeignFunctionWord(w), w).toBe(false);
  });

  it('主な言語の機能語・縮約・笑い声を外す', () => {
    for (const w of ['The', 'el', 'qué', 'está', 'não', 'você', 'c’est', "don't", 'you’re', 'nicht', 'perché', 'yang', 'что', '진짜', '这个', 'không',
      'jajaja', 'hahaha', 'rsrs', 'ㅋㅋㅋ', 'хахаха']) expect(isBlockedTopicWord(w), w).toBe(true);
  });

  it('中身のある語と日本語は残す', () => {
    for (const w of ['sorteo', 'juego', 'booyah', "l'équipe", 'spiel', 'игра', '게임', '游戏', 'uno', 'war', 'ai', 'hija', 'google', 'Ben', 'KO', 'ガチャ', 'パパ', '現在', '可能'])
      expect(isForeignFunctionWord(w), w).toBe(false);
  });

  it('アクセント記号や縮約の入った語を途中で切らない', () => {
    expect(tokensForTopic('compañero está')).toEqual(['compañero', 'está']);
    expect(tokensForTopic("don't stop")).toEqual(['stop', "don't"]);
    for (const tokenize of [tokenizeSimple, tokenizeComment]) expect(tokenize("compañero está don't")).toEqual(['compañero', 'está', "don't"]);
  });

  it('レポートのよく出る言葉からも外す', () => {
    const allComments = Array.from({ length: 4 }, () => ({ text: 'el sorteo que' }));
    expect(suggestUniqueWords({ allComments })).toEqual([{ word: 'sorteo', count: 4 }]);
  });
});

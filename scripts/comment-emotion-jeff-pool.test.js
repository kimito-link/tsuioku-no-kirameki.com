import { describe, expect, it } from 'vitest';
import { checkJeffPool, loadJeffPool } from './comment-emotion-jeff-pool.mjs';

const doc = loadJeffPool();
const checked = checkJeffPool(doc);
const byText = new Map(doc.items.map((row) => [row.text, row]));

describe('Jeff で洗った合成コメント（製品には入れない）', () => {
  it('数千件の記録は、今の正本の3値と一致する', () => {
    expect(checked.problems).toEqual([]);
    expect(checked.stats.pool).toBe(2721);
    expect(checked.stats.emotionDisagree).toBe(795);
    expect(checked.stats.adoptedEmotion).toBe(680);
    expect(checked.stats.unresolvedEmotion).toBe(115);
  });

  it('採用した感情は、規則が正本か Jeff の片方と一致した食い違いだけ', () => {
    const adopted = doc.items.filter((row) => row.adoptedEmotion);
    expect(adopted).toHaveLength(680);
    expect(checked.stats.grammarJeff).toBe(537);
    expect(checked.stats.grammarCanon).toBe(143);
    for (const row of adopted) {
      const matchesJeff = row.grammarEmotion === row.jeffEmotion;
      const matchesCanon = row.grammarEmotion === row.canonical;
      expect(matchesJeff || matchesCanon).toBe(true);
      expect(matchesJeff && matchesCanon).toBe(false);
      expect(row.jeffEmotion).not.toBe(row.canonical);
    }
  });

  it('正本も Jeff も中立で食い違わない語は、規則が負でも足さない', () => {
    for (const text of ['きっしょ', 'きしょい', 'デブ', 'ハゲ', 'チビ', 'デブュー']) {
      const row = byText.get(text);
      expect(row.grammarEmotion === 'negative' || text === 'デブュー').toBe(true);
      expect(row.canonical).toBe('neutral');
      expect(row.jeffEmotion).toBe('neutral');
      expect(row.adoptedEmotion).toBeUndefined();
    }
    expect(byText.get('デブュー').grammarEmotion).toBe('neutral');
  });

  it('食い違った例は、規則の側だけをラベルにする', () => {
    expect(byText.get('きもち')).toMatchObject({
      adoptedEmotion: 'jeff', grammarEmotion: 'neutral', canonical: 'negative', jeffEmotion: 'neutral',
    });
    expect(byText.get('好きじゃない')).toMatchObject({
      adoptedEmotion: 'jeff', grammarEmotion: 'negative', canonical: 'positive', jeffEmotion: 'negative',
    });
    expect(byText.get('卑怯者')).toMatchObject({
      adoptedEmotion: 'jeff', grammarEmotion: 'negative', canonical: 'neutral', jeffEmotion: 'negative',
    });
    expect(byText.get('ブス')).toMatchObject({
      adoptedEmotion: 'jeff', grammarEmotion: 'negative', canonical: 'neutral', jeffEmotion: 'negative',
    });
    expect(byText.get('草')).toMatchObject({
      adoptedEmotion: 'canonical', grammarEmotion: 'positive', canonical: 'positive', jeffEmotion: 'neutral',
    });
    expect(byText.get('きもい')).toMatchObject({
      adoptedEmotion: 'canonical', grammarEmotion: 'negative', canonical: 'negative', jeffEmotion: 'neutral',
    });
    expect(byText.get('悪くない')).toMatchObject({
      adoptedEmotion: 'jeff', grammarEmotion: 'positive', jeffEmotion: 'positive',
    });
  });

  it('迷惑は Jeff が 0.5 以上のときだけ足し、中身は規則', () => {
    expect(checked.stats.adoptedNuisance).toBe(146);
    expect(checked.stats.grammarNuisanceTrue).toBe(7);
    expect(byText.get('チャンネル登録お願いします').grammarNuisance).toBe(true);
    expect(byText.get('卑怯者').adoptedNuisance).toBe(true);
    expect(byText.get('卑怯者').grammarNuisance).toBe(false);
    expect(byText.get('きっしょ').adoptedNuisance).toBeUndefined();
  });

  it('重みは Apache-2.0、コードは MIT。外部 API には送っていない', () => {
    expect(doc.model.weights).toBe('mstrasser/jeff-base');
    expect(doc.model.revision).toBe('v1.4');
    expect(doc.model.weightsLicense).toBe('Apache-2.0');
    expect(doc.model.codeLicense).toBe('MIT');
    expect(doc.model.base).toBe('Qwen/Qwen3.5-0.8B');
    for (const row of doc.items) {
      expect(row.text.includes('nicovideo.jp')).toBe(false);
      expect(row.text.includes('jeffhub')).toBe(false);
    }
  });
});

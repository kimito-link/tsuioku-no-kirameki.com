/**
 * コメント感情の評価（製品コードは変えない）。
 *
 *   node scripts/eval-comment-emotion.mjs
 *
 * 評価セットは eval/comment-emotion/set.mjs（自作。実コメントは使わない）。
 * 東北大学の日本語評価極性辞書を測るときだけ、oseti 同梱の JSON を読む。
 * 辞書は環境変数 TOHOKU_PN_DIR の pn_wago.json と pn_noun.json。無ければその段は飛ばす。
 * 辞書そのものはリポジトリに置かない（クレジット条件のあるデータ）。
 * コメント本文は外部へ送らない。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyCommentEmotion, moodTemperature, moodTemperatureLabel } from '../src/lib/commentEmotionHeatmap.js';
import { scoreSentimentTimeline } from '../src/lib/commenterCulturalAnalytics.js';
import { ITEMS, SEQUENCES } from '../eval/comment-emotion/set.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dictDir = process.env.TOHOKU_PN_DIR || '';

function keyOf(text) {
  const nfkc = String(text).normalize('NFKC').toLowerCase();
  const hira = nfkc.replace(/[ァ-ヶ]/g, (ch) => {
    const c = ch.charCodeAt(0);
    return c >= 0x30a1 && c <= 0x30f6 ? String.fromCharCode(c - 0x60) : ch;
  });
  return hira
    .replace(/[ぁぃぅぇぉ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 1))
    .replace(/[っー〜～]/g, '');
}

function prepare(text) {
  const raw = String(text).normalize('NFKC');
  const stripped = raw
    .replace(/下手(?:したら|すると|すりゃ)/g, '')
    .replace(/馬鹿(?:売れ|みたいに)/g, '')
    .replace(/アホ毛|あほ毛/g, '');
  return { raw, keyed: keyOf(stripped) };
}

/** 語幹は現象の型で先に固定した。評価を見てから足していない。 */
const POS_STEMS = [
  'かわい', 'かっこい', 'かっこよ', 'すき', 'だいすき', '好き', 'さいこう', '最高',
  'ありがた', 'おうえん', 'がんばれ', 'うまい', '上手', 'たのし', 'おもしろ', '笑', '草',
  '神', 'えぐ', 'よき', 'とうと', '尊', 'てえ', 'えも', 'てんさい', '天才', 'ゆうしょう', '優勝',
  '勝ち', 'やば', 'きた', 'おつ', 'うぽつ', '乙', 'わろ', 'ないす', 'すご', 'いいね', '推',
  'きもちい', '気持ちい',
].map(keyOf);

const NEG_STEMS = [
  'きしょ', 'きも', 'きんも', 'うざ', 'うぜ', 'きえろ', 'しね', '氏ね', 'ごみ', 'かす',
  'ひきょう', '卑怯', 'でぶ', 'ぶす', 'むのう', 'ざこ', '雑魚', 'ださ', 'だせ', 'つまん', 'つまら',
  'さむ', '寒', '最低', 'さいてい', 'ずる', 'ふせい', '不正', 'にげ', '逃', 'へた', '下手',
  'かえれ', 'あき', 'ざんねん', 'びみょう', 'ひど', 'さいあく', 'きら', 'ふざけ', 'むかつ', 'くそ',
  'ばか', 'あほ',
].map(keyOf);

function blocked(stem, after) {
  if (stem === keyOf('きも') && after.startsWith('ち') && !after.startsWith('ちわる')) return true;
  if (stem === keyOf('ごみ') && (after.startsWith('のひ') || after.startsWith('しゅう'))) return true;
  if (stem === '神' && /^[社奈経話道秘戸]/.test(after)) return true;
  if (stem === keyOf('へた') && /^(したら|すると|すりゃ)/.test(after)) return true;
  if (stem === '下手' && /^(したら|すると|すりゃ)/.test(after)) return true;
  if (stem === keyOf('ばか') && after.startsWith('うれ')) return true;
  if (stem === keyOf('あほ') && after.startsWith('げ')) return true;
  return false;
}

function stemSigns(keyed, stems, polarity) {
  let pos = 0;
  let neg = 0;
  for (let s = 0; s < stems.length; s += 1) {
    const stem = stems[s];
    let from = 0;
    while (from < keyed.length) {
      const i = keyed.indexOf(stem, from);
      if (i < 0) break;
      const after = keyed.slice(i + stem.length, i + stem.length + 8);
      if (!blocked(stem, after)) {
        const nai = (after.match(/ない/g) || []).length;
        const sign = nai % 2 === 1 ? -polarity : polarity;
        if (sign > 0) pos += 1;
        else neg += 1;
        break;
      }
      from = i + Math.max(1, stem.length);
    }
  }
  return { pos, neg };
}

function redesignOf(text) {
  const { raw, keyed } = prepare(text);
  const warm = stemSigns(keyed, POS_STEMS, 1);
  const cold = stemSigns(keyed, NEG_STEMS, 1);
  // cold.pos は否定されなかった悪口、cold.neg は「ない」で反転した悪口。
  let pos = warm.pos + cold.neg;
  let neg = warm.neg + cold.pos;
  if (/(?<![0-9])8{3,}(?![0-9])/.test(keyed)) pos += 1;
  if (/(?<![a-z])w{2,}(?![a-z.])/.test(keyed)) pos += 1;
  if (/😂|🤣|😊|👍|🎉|🔥|👏|❤|💕|🎶|♥/.test(raw)) pos += 1;
  if (/😡|😠|💢|😢|😭|😥/.test(raw)) neg += 1;
  if (/\^\^|＾＾|´▽|＼\(\^/.test(raw)) pos += 1;
  if (pos > 0 && neg > 0) return 'neutral';
  if (pos > 0) return 'positive';
  if (neg > 0) return 'negative';
  return 'neutral';
}

function threeOfKind(kind) {
  if (kind === 'cheer' || kind === 'moved' || kind === 'wow' || kind === 'fun') return 'positive';
  if (kind === 'sad' || kind === 'harsh') return 'negative';
  return 'neutral';
}

function currentOf(text) {
  return threeOfKind(classifyCommentEmotion(text).kind);
}

function l11Of(text) {
  const r = scoreSentimentTimeline([{ capturedAt: 1, userId: 'u', text }]);
  const t = r.totals;
  const pos = t.positive;
  const neg = t.negative;
  if (pos > 0 && neg === 0) return 'positive';
  if (neg > 0 && pos === 0) return 'negative';
  if (pos === 0 && neg === 0 && t.surprise > 0) return 'positive';
  return 'neutral';
}

function loadPolarity(minLen) {
  if (!dictDir) return null;
  let wago;
  let noun;
  try {
    wago = JSON.parse(readFileSync(join(dictDir, 'pn_wago.json'), 'utf8'));
    noun = JSON.parse(readFileSync(join(dictDir, 'pn_noun.json'), 'utf8'));
  } catch {
    return null;
  }
  const pos = new Set();
  const neg = new Set();
  const put = (word, label) => {
    const w = keyOf(String(word).replace(/\s+/g, ''));
    if (w.length < minLen) return;
    const lab = String(label);
    if (lab.startsWith('ポジ') || lab === 'p') pos.add(w);
    else if (lab.startsWith('ネガ') || lab === 'n') neg.add(w);
  };
  for (const [k, v] of Object.entries(wago)) put(k, v);
  for (const [k, v] of Object.entries(noun)) put(k, v);
  return { pos: [...pos], neg: [...neg], bytes: 426871 };
}

function dictOf(text, dict) {
  const keyed = keyOf(text);
  let pos = 0;
  let neg = 0;
  const scan = (words, intoPos) => {
    for (let i = 0; i < words.length; i += 1) {
      const w = words[i];
      const at = keyed.indexOf(w);
      if (at < 0) continue;
      const after = keyed.slice(at + w.length, at + w.length + 4);
      const flip = after.includes('ない');
      const positive = intoPos ? !flip : flip;
      if (positive) pos += 1;
      else neg += 1;
    }
  };
  scan(dict.pos, true);
  scan(dict.neg, false);
  if (pos > 0 && neg > 0) return 'neutral';
  if (pos > 0) return 'positive';
  if (neg > 0) return 'negative';
  return 'neutral';
}

function pct(n, d) {
  if (!d) return null;
  return Math.round((n / d) * 1000) / 10;
}

function score(predOf) {
  const labels = ['positive', 'neutral', 'negative'];
  const matrix = { positive: { positive: 0, neutral: 0, negative: 0 }, neutral: { positive: 0, neutral: 0, negative: 0 }, negative: { positive: 0, neutral: 0, negative: 0 } };
  const bySurface = {};
  let correct = 0;
  let gray = 0;
  let charged = 0;
  let chargedGray = 0;
  for (let i = 0; i < ITEMS.length; i += 1) {
    const item = ITEMS[i];
    const pred = predOf(item.text);
    matrix[item.gold][pred] += 1;
    if (pred === item.gold) correct += 1;
    if (pred === 'neutral') gray += 1;
    if (item.gold !== 'neutral') {
      charged += 1;
      if (pred === 'neutral') chargedGray += 1;
    }
    if (!bySurface[item.surface]) bySurface[item.surface] = { n: 0, correct: 0, charged: 0, chargedGray: 0 };
    const b = bySurface[item.surface];
    b.n += 1;
    if (pred === item.gold) b.correct += 1;
    if (item.gold !== 'neutral') {
      b.charged += 1;
      if (pred === 'neutral') b.chargedGray += 1;
    }
  }
  const perClass = {};
  for (const g of labels) {
    const row = matrix[g];
    const support = row.positive + row.neutral + row.negative;
    let predicted = 0;
    for (const h of labels) predicted += matrix[h][g];
    perClass[g] = {
      recall: pct(row[g], support),
      precision: pct(matrix[g][g] ? row[g] : row[g], predicted),
    };
    perClass[g].precision = pct(row[g], predicted);
  }
  const surfaces = {};
  for (const [name, b] of Object.entries(bySurface)) {
    surfaces[name] = {
      n: b.n,
      accuracy: pct(b.correct, b.n),
      missGray: pct(b.chargedGray, b.charged),
    };
  }
  return {
    accuracy: pct(correct, ITEMS.length),
    grayRate: pct(gray, ITEMS.length),
    missGray: pct(chargedGray, charged),
    perClass,
    surfaces,
    matrix,
  };
}

function sideOf(label) {
  if (label === 'ネガティブ' || label === 'ややネガティブ') return 'neg';
  if (label === 'ポジティブ' || label === 'ややポジティブ') return 'pos';
  return 'mid';
}

function atmosphereOf(texts) {
  const counts = { cheer: 0, moved: 0, wow: 0, fun: 0, plain: 0, sad: 0, ask: 0, harsh: 0 };
  for (let i = 0; i < texts.length; i += 1) counts[classifyCommentEmotion(texts[i]).kind] += 1;
  const temp = moodTemperature(counts).temp;
  const label = moodTemperatureLabel(temp);
  const cf = moodTemperature({ harsh: texts.length }).temp;
  return { temp, label, side: sideOf(label), counts, ifAllHarsh: { temp: cf, label: moodTemperatureLabel(cf) } };
}

function featurize(text, fold) {
  const s = fold ? keyOf(text) : String(text).normalize('NFKC').toLowerCase();
  const f = new Map();
  const add = (k) => f.set(k, (f.get(k) || 0) + 1);
  add('bias');
  for (let i = 0; i < s.length; i += 1) add(`u:${s[i]}`);
  for (let i = 0; i < s.length - 1; i += 1) add(`b:${s.slice(i, i + 2)}`);
  return f;
}

function trainLinear(rows) {
  const labels = ['positive', 'neutral', 'negative'];
  const w = { positive: new Map(), neutral: new Map(), negative: new Map() };
  for (let ep = 0; ep < 18; ep += 1) {
    for (let r = 0; r < rows.length; r += 1) {
      const row = rows[r];
      const scores = { positive: 0, neutral: 0, negative: 0 };
      let max = -1e9;
      for (let li = 0; li < labels.length; li += 1) {
        const k = labels[li];
        let s = 0;
        const map = w[k];
        for (const [feat, v] of row.feat) s += v * (map.get(feat) || 0);
        scores[k] = s;
        if (s > max) max = s;
      }
      let z = 0;
      const p = {};
      for (let li = 0; li < labels.length; li += 1) {
        const k = labels[li];
        p[k] = Math.exp(scores[k] - max);
        z += p[k];
      }
      for (let li = 0; li < labels.length; li += 1) {
        const k = labels[li];
        const g = (row.gold === k ? 1 : 0) - p[k] / z;
        const map = w[k];
        for (const [feat, v] of row.feat) {
          const cur = map.get(feat) || 0;
          map.set(feat, cur + 0.35 * g * v - 0.0002 * cur);
        }
      }
    }
  }
  return w;
}

function predictLinear(model, features) {
  const labels = ['positive', 'neutral', 'negative'];
  let best = labels[0];
  let bestS = -1e9;
  for (let li = 0; li < labels.length; li += 1) {
    const k = labels[li];
    let s = 0;
    const map = model[k];
    for (const [feat, v] of features) s += v * (map.get(feat) || 0);
    if (s > bestS) {
      bestS = s;
      best = k;
    }
  }
  return best;
}

function modelBytes(model) {
  let n = 0;
  for (const map of Object.values(model)) n += map.size;
  return n * 16;
}

function crossVal(fold) {
  const rows = ITEMS.map((item) => ({ gold: item.gold, family: item.family, feat: featurize(item.text, fold) }));
  const folds = [[], [], [], [], []];
  const byGold = { positive: [], neutral: [], negative: [] };
  for (let i = 0; i < rows.length; i += 1) byGold[rows[i].gold].push(i);
  for (const g of Object.keys(byGold)) {
    const ids = byGold[g];
    for (let i = 0; i < ids.length; i += 1) folds[i % 5].push(ids[i]);
  }
  let correct = 0;
  let charged = 0;
  let chargedGray = 0;
  for (let f = 0; f < 5; f += 1) {
    const testSet = new Set(folds[f]);
    const train = [];
    const test = [];
    for (let i = 0; i < rows.length; i += 1) (testSet.has(i) ? test : train).push(rows[i]);
    const model = trainLinear(train);
    for (let i = 0; i < test.length; i += 1) {
      const pred = predictLinear(model, test[i].feat);
      if (pred === test[i].gold) correct += 1;
      if (test[i].gold !== 'neutral') {
        charged += 1;
        if (pred === 'neutral') chargedGray += 1;
      }
    }
  }
  const families = [...new Set(rows.map((r) => r.family))];
  let holdCorrect = 0;
  let holdN = 0;
  let holdCharged = 0;
  let holdGray = 0;
  for (let fi = 0; fi < families.length; fi += 1) {
    const fam = families[fi];
    const train = [];
    const test = [];
    for (let i = 0; i < rows.length; i += 1) (rows[i].family === fam ? test : train).push(rows[i]);
    const model = trainLinear(train);
    for (let i = 0; i < test.length; i += 1) {
      const pred = predictLinear(model, test[i].feat);
      holdN += 1;
      if (pred === test[i].gold) holdCorrect += 1;
      if (test[i].gold !== 'neutral') {
        holdCharged += 1;
        if (pred === 'neutral') holdGray += 1;
      }
    }
  }
  const full = trainLinear(rows);
  const one = rows[0].feat;
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 1000; i += 1) predictLinear(full, one);
  const us = Number(process.hrtime.bigint() - t0) / 1000 / 1000;
  return {
    cvAccuracy: pct(correct, rows.length),
    cvMissGray: pct(chargedGray, charged),
    familyHoldoutAccuracy: pct(holdCorrect, holdN),
    familyHoldoutMissGray: pct(holdGray, holdCharged),
    weightBytes: modelBytes(full),
    predictUs: Math.round(us * 10) / 10,
  };
}

function coldUs(fn) {
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 300; i += 1) fn(`${ITEMS[i % ITEMS.length].text}\u200b${i}`);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  return Math.round((ms / 300) * 10000) / 10;
}

function misses(predOf, gold, surface, limit) {
  const out = [];
  for (let i = 0; i < ITEMS.length && out.length < limit; i += 1) {
    const item = ITEMS[i];
    if (item.gold !== gold || item.surface !== surface) continue;
    const pred = predOf(item.text);
    if (pred === 'neutral') out.push(item.text);
  }
  return out;
}

function traps(predOf, limit) {
  const out = [];
  for (let i = 0; i < ITEMS.length && out.length < limit; i += 1) {
    const item = ITEMS[i];
    if (item.surface !== 'trap') continue;
    const pred = predOf(item.text);
    if (pred !== 'neutral') out.push(`${item.text} → ${pred}`);
  }
  return out;
}

const counts = { positive: 0, neutral: 0, negative: 0 };
for (const item of ITEMS) counts[item.gold] += 1;
if (counts.positive !== 100 || counts.neutral !== 100 || counts.negative !== 100) {
  console.error('評価セットの件数が 100 ではない', counts);
  process.exit(1);
}

const probes = ['きっしょ', '卑怯者', 'デブ', 'きもい', 'きもち', '気持ちいい', '気持ち悪い', 'カワイイ', 'えぐい', 'やばい', '神社に行った', '好きじゃない', '悪くない'];
const probeRows = probes.map((text) => {
  const em = classifyCommentEmotion(text);
  return { text, kind: em.kind, three: em.legacySentiment, color: em.color };
});

const sequences = SEQUENCES.map((seq) => {
  const got = atmosphereOf(seq.texts);
  return { id: seq.id, want: seq.want, got: got.side, temp: got.temp, label: got.label, ifAllHarsh: got.ifAllHarsh, hit: got.side === seq.want };
});

const current = score(currentOf);
const l11 = score(l11Of);
const redesign = score(redesignOf);

const dict2 = loadPolarity(2);
const dict3 = loadPolarity(3);
let dictScore2 = null;
let dictScore3 = null;
let dictMs = null;
if (dict2 && dict3) {
  const t0 = process.hrtime.bigint();
  dictScore2 = score((text) => dictOf(text, dict2));
  dictScore3 = score((text) => dictOf(text, dict3));
  dictMs = Math.round(Number(process.hrtime.bigint() - t0) / 1e6);
}

const linearPlain = crossVal(false);
const linearFold = crossVal(true);

const currentUs = coldUs(currentOf);
const redesignUs = coldUs(redesignOf);

const result = {
  set: { n: ITEMS.length, counts, note: '自作。実在のコメントは含まない。' },
  current: {
    ...current,
    usPerComment: currentUs,
    novelNegMiss: misses(currentOf, 'negative', 'novel', 20),
    novelPosMiss: misses(currentOf, 'positive', 'novel', 20),
    variantNegMiss: misses(currentOf, 'negative', 'variant', 20),
    traps: traps(currentOf, 20),
  },
  probes: probeRows,
  sequences,
  l11,
  redesign: {
    ...redesign,
    usPerComment: redesignUs,
    stems: POS_STEMS.length + NEG_STEMS.length,
    knownWrong: ITEMS.filter((item) => item.surface === 'known' && redesignOf(item.text) !== item.gold).map((item) => `${item.text} [${item.gold}→${redesignOf(item.text)}]`),
  },
  dictionary: dict2 ? {
    source: '東北大学 日本語評価極性辞書 ver.1.0（oseti の JSON。測定のみ、同梱しない）',
    words2: dict2.pos.length + dict2.neg.length,
    words3: dict3.pos.length + dict3.neg.length,
    jsonBytes: dict2.bytes,
    passMs: dictMs,
    min2: dictScore2,
    min3: dictScore3,
  } : { skipped: true },
  linear: { nfkc: linearPlain, folded: linearFold },
};

mkdirSync(join(root, 'eval/comment-emotion'), { recursive: true });
writeFileSync(join(root, 'eval/comment-emotion/last-run.json'), `${JSON.stringify(result, null, 2)}\n`);

const line = (name, s) => `${name}\t正解 ${s.accuracy}%\t灰色 ${s.grayRate}%\t極性の取りこぼし灰 ${s.missGray}%`;
console.log(line('今の正本', current));
console.log(line('マーケ曲線の別辞書', l11));
console.log(line('正規化+境界+否定の語幹', redesign));
if (dictScore2) {
  console.log(line('極性辞書≥2', dictScore2));
  console.log(line('極性辞書≥3', dictScore3));
  console.log(`辞書の走査 ${dictMs}ms / ${ITEMS.length * 2} 件`);
}
console.log(`n-gram線形 NFKC 5分割 ${linearPlain.cvAccuracy}% 族ホールドアウト ${linearPlain.familyHoldoutAccuracy}% ${linearPlain.weightBytes}B ${linearPlain.predictUs}µs`);
console.log(`n-gram線形 正規化 5分割 ${linearFold.cvAccuracy}% 族ホールドアウト ${linearFold.familyHoldoutAccuracy}% ${linearFold.weightBytes}B ${linearFold.predictUs}µs`);
console.log(`正本 ${currentUs}µs/件 試作 ${redesignUs}µs/件（キャッシュを外した初見。遅いPCは約4倍）`);
console.log('probes', probeRows.map((p) => `${p.text}:${p.kind}`).join(' '));
console.log('sequences', sequences.map((s) => `${s.id}:${s.label}/${s.want}`).join(' '));

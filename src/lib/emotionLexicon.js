/**
 * 赤と青の判定に使う語の正本（辞書の層）。
 *
 * 判定の手順（表記ゆれ・否定・境界）は commentEmotionHeatmap.js、語はこのファイルだけに置く。
 * - BASE_CUES: 2026-12-08 までの手書きの語。
 * - OWN_WORDS: 自前で足した語。1語ずつ足し、自作300件・検証165件・中立57文の
 *   付け間違いが増えないことを確かめてから入れる（eval/comment-emotion/）。
 *   公開辞書の一括投入はしない（付け間違いが1件→15件に増えた・2026-12-08）。
 *   参考にしてよい辞書: 東北大の評価極性辞書（表記を付ける）、ML-Ask（BSD）。
 *   使わない: SNOW D18、JIWC、WRIME、高村の単語感情極性表。
 * - 疑問はマイナスにしない。いじり文化があるので軽い煽りは harsh ではなく sad に置く。
 */

const BASE_CUES = {
  cheer: [
    /ありがと/, /感謝/, /応援して/, /応援/, /大好き/, /好き/, /推し/, /推す/,
    /頑張/, /がんばれ/, /神/, /thanks/i, /👍/, /🙏/, /🎉/, /🔥/, /❤/, /💗/,
    // 2026-12-08: 配信で多いのに「ふつう」になっていたほめ言葉・拍手
    /かわい(?!そ)/, /可愛(?!そ)/, /カワイ(?!ソ)/, /かっこい/, /かっこよ/, /カッコい/, /カッコよ/, /格好い/,
    /ナイス/, /nice/i, /うまい/, /上手/, /お上手/, /えらい/, /偉い/, /888/, /８８８/, /👏/,
    /すき/, /えぐ/, /よき/, /尊/, /とうと/, /てえ/, /えも/, /やば/, /きた/, /おつ/, /うぽつ/, /乙/,
    /わろ/, /いいね/, /天才/, /優勝/, /勝ち/, /きもちい/, /気持ちい/, /うまく/,
  ],
  moved: [
    /感動/, /泣け/, /泣いた/, /嬉し/, /うれし/, /癒さ/, /いやさ/,
    /素敵/, /素晴/, /優し/, /あったか/,
  ],
  wow: [
    /すごい/, /すごく/, /すご/, /すげえ/, /すげー/, /凄/, /神回/, /神すぎ/,
    /wow/i, /えっ/, /びっくり/, /驚き/, /マジ/,
  ],
  fun: [
    /楽し/, /面白/, /おもしろ/, /笑った/, /笑える/, /爆笑/, /草/,
    /最高/, /lol/i, /😂/, /🤣/, /😆/, /♪/, /(?<![a-z])w{2,}(?![a-z.])/i,
  ],
  sad: [
    /悲し/, /かなし/, /残念/, /寂し/, /さみし/, /切ない/, /微妙/, /😢/, /😭/, /😥/,
    // 「分かりにくい・聞き取りにくい」は質問ではなく困りごと(軽いネガティブ)。疑問を中立にした 2026-12-08 に移した。
    /分かりにく/, /わかりにく/, /聞き取りにく/, /聞きにく/, /聞こえにく/,
    // 2026-12-08: 軽い辛口・いじり(ニコ生などでは愛情表現のこともあるので「きつい」ではなく軽いネガティブ)
    /つまら/, /下手/, /へたくそ/, /ヘタクソ/, /帰れ/, /飽きた/, /あきた/, /馬鹿/, /ばか/, /バカ/, /あほ/, /アホ/,
    /つら/, /辛(?!口|い(?:ラーメン|カレー|もの|の(?:が|は|も)))/,
    // 2026-12-24: 天気の「寒い」は青にしない(出さない設定で消えるため)。しらけの「寒い」だけ
    /^寒い?$/, /(?:ネタ|ギャグ|ノリ).?寒/, /寒(?:い|すぎる)(?:ネタ|ギャグ|ノリ|空気)/,
  ],
  ask: [
    /\?/, /どうして/, /なぜ/, /なんで/, /でしょうか/, /のかな/,
  ],
  harsh: [
    /最悪/, /嫌い/, /きらい/, /怒/, /ひどい/, /ひどく/, /酷い/, /ふざけ/,
    /うざ/, /ゴミ/, /消えろ/, /きも/, /(?:^|[\s。、])は\?/, /死ね(?![るなばま])/, /😡/, /😠/, /💢/,
    /きしょ/, /きんも/, /うぜ/, /きえろ/, /しね/, /氏ね/, /かす/, /ひきょう/, /卑怯/,
    /でぶ/, /ぶす/, /ぶさい/, /むのう/, /無能/, /ざこ/, /雑魚/, /ださ/, /だせ/,
    /つまん/, /最低(?!気温|限|でも)/, /さいてい/, /ずる/, /ふせい/, /不正/, /逃げ/, /にげ/,
    /くそ/, /むかつ/, /悪く/, /わるく/, /嫌/, /気持ち悪/, /きもちわる/,
  ],
};

/**
 * 自前で足した語（2026-12-09）。kind は BASE_CUES と同じ種類。
 * @type {ReadonlyArray<{ kind: 'cheer'|'moved'|'wow'|'fun'|'sad'|'ask'|'harsh', re: RegExp }>}
 */
export const OWN_WORDS = Object.freeze([
  { kind: 'cheer', re: /さいこう/ },
  { kind: 'cheer', re: /サイコー/ },
  { kind: 'fun', re: /たのし/ },
  { kind: 'cheer', re: /ありがた/ },
  { kind: 'cheer', re: /きちゃ/ },
  { kind: 'wow', re: /(?<![a-z])pog/i },
  { kind: 'fun', re: /(?<![a-z])(?:lul|kekw)(?![a-z])/i },
  { kind: 'cheer', re: /let'?s go+(?![a-z])/i },
  { kind: 'cheer', re: /推せ/ },
  { kind: 'cheer', re: /💕/ },
  { kind: 'fun', re: /🎶/ },
  { kind: 'moved', re: /すてき/ },
  { kind: 'moved', re: /癒し/ },
  { kind: 'cheer', re: /いい声/ },
  { kind: 'cheer', re: /声がいい/ },
  { kind: 'cheer', re: /センスある/ },
  { kind: 'cheer', re: /センスの塊/ },
  { kind: 'cheer', re: /有能/ },
  { kind: 'cheer', re: /さすが(?!に)/ },
  { kind: 'cheer', re: /流石/ },
  { kind: 'cheer', re: /助かる/ },
  { kind: 'cheer', re: /たすかる/ },
  { kind: 'cheer', re: /見事/ },
  { kind: 'cheer', re: /グッジョブ/ },
  { kind: 'cheer', re: /(?<![a-z])gj(?![a-z])/i },
  { kind: 'cheer', re: /good job/i },
  { kind: 'cheer', re: /かっけ/ },
  { kind: 'cheer', re: /最強/ },
  { kind: 'cheer', re: /ファインプレー/ },
  { kind: 'cheer', re: /惚れ/ },
  { kind: 'cheer', re: /おめでと/ },
  { kind: 'cheer', re: /^祝/ },
  { kind: 'harsh', re: /価値な/ },
  { kind: 'harsh', re: /むだな時間/ },
  { kind: 'sad', re: /退屈/ },
  { kind: 'sad', re: /たいくつ/ },
  { kind: 'harsh', re: /詐欺(?!メール)/ },
  { kind: 'harsh', re: /(?<!う)さぎ/ },
  { kind: 'harsh', re: /ステマ(?!規制)/ },
  { kind: 'harsh', re: /嘘つき/ },
  { kind: 'harsh', re: /うそつき/ },
  { kind: 'harsh', re: /嘘松/ },
  { kind: 'harsh', re: /(?<![a-z])cringe/i },
  { kind: 'harsh', re: /(?<![a-z])trash(?! can)/i },
  { kind: 'sad', re: /(?<![a-z])boring/i },
  { kind: 'sad', re: /(?<![a-z])yikes/i },
  { kind: 'sad', re: /(?<![a-z])boo+(?![a-z])/i },
  { kind: 'harsh', re: /サイテー/ },
  { kind: 'sad', re: /ヘタ/ },
  { kind: 'sad', re: /センスない/ },
  { kind: 'sad', re: /センスねえ/ },
  { kind: 'sad', re: /見てられな/ },
  { kind: 'sad', re: /見てらんな/ },
  { kind: 'sad', re: /聞いてられな/ },
  { kind: 'sad', re: /がっかり/ },
  { kind: 'sad', re: /しょうもな/ },
  { kind: 'sad', re: /しょーもな/ },
  { kind: 'sad', re: /くだらな/ },
  { kind: 'sad', re: /くだらね/ },
  { kind: 'harsh', re: /不快/ },
  { kind: 'harsh', re: /不愉快/ },
  { kind: 'harsh', re: /気分悪/ },
  { kind: 'sad', re: /もう見ない/ },
  { kind: 'sad', re: /二度と来ない/ },
  { kind: 'harsh', re: /炎上しろ/ },
  { kind: 'harsh', re: /オワコン/ },
  { kind: 'harsh', re: /おわこん/ },
  { kind: 'sad', re: /終わってる/ },
  { kind: 'sad', re: /うるさい/ },
  { kind: 'harsh', re: /うるせ/ },
  { kind: 'harsh', re: /黙れ/ },
  { kind: 'harsh', re: /だまれ/ },
  { kind: 'harsh', re: /民度低/ },
  { kind: 'harsh', re: /案件くさ/ },
  { kind: 'harsh', re: /偽善/ },
  { kind: 'cheer', re: /有難/ },
  { kind: 'cheer', re: /良かった(?!ら)/ },
  { kind: 'cheer', re: /よかった(?!ら)/ },
]);

/** 判定が使う語の一覧（BASE_CUES に OWN_WORDS を足したもの）。 */
export const EMOTION_CUES = Object.freeze(Object.fromEntries(
  Object.entries(BASE_CUES).map(([kind, pats]) => [
    kind,
    Object.freeze([...pats, ...OWN_WORDS.filter((w) => w.kind === kind).map((w) => w.re)]),
  ]),
));

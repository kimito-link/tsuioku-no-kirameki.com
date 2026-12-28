// @ts-check
/**
 * council-roles.mjs — 会議ハーネス共通の「役割・出力フォーマット・批判強制」定義。
 *
 * meeting.mjs（汎用会議）から読み込む。kimitolink-linktree 側にも同名の姉妹版があり、
 * あちらは UI/UX 特化（実装レビューが React/Tailwind 前提）。こちらは汎用版。
 * 役割の考え方・出力の型は両者で揃える（食い違い防止）。
 *
 * 設計の意図:
 *  - ローカル小型モデルは出力がブレやすい → 役割と型で縛ると合議の質が上がる。
 *  - 「批判担当」を明示し、最低1つ穴を指摘させる → 褒め合いで終わる会議を防ぐ。
 *  - 問い側が独自フォーマットを指定している場合はそちらを尊重する。
 */

/**
 * モデル名(または label)から役割キーを推定する。部分一致。
 * @param {string} name 例 "local/deepseek-r1:14b" / "groq/llama-3.3-70b" / "gemini-2.5-flash"
 * @returns {"critic"|"diverge"|"diverge-alt"|"implement"|"lead"|"fast"|"generalist"}
 */
export function roleOf(name) {
  const n = String(name).toLowerCase();
  // Claude/Opus は司令塔級の地頭 → 統括(lead)。会議の最終的な舵取りに最も効く。
  if (n.includes("claude") || n.includes("opus") || n.includes("sonnet")) return "lead";
  if (n.includes("deepseek-r1")) return "critic";
  // 2026-07-14 追加: NVIDIA NIM無料枠の超大型3体。実機2並列200 OK裏取り済み(会議諮問→Fable設計)。
  //  - deepseek-v4-pro: DeepSeek系。criticは既に層が厚いため予備(weight3)として批判枠の保険に。
  if (n.includes("deepseek-v4")) return "critic";
  // 2026-07-31 追加: SambaNova Cloud経由のDeepSeek系。deepseek-v4より前に判定しないと
  // "deepseek-v4"に一致しないため独立の分岐が必要（v3とv4は文字列として非一致）。
  // criticの予備(weight3・council-lineup.mjsでnvidia/deepseek-v4-proより後ろに配置)。
  if (n.includes("deepseek-v3")) return "critic";
  // 2026-08-05 追加: Mistral自社の推論特化モデル magistral → 批判(critic)。
  // 必ず下の "mistral-large"→lead 判定より前に置くこと（if は先勝ち。"magistral" は
  // "mistral-large" に非一致なので実害は無いが、同じMistral系の役割分岐が離れた2箇所に
  // 散らないよう、critic群のここにまとめる意図）。critic予備はnvidia/deepseek-v4-pro・
  // sambanova/deepseek-v3.1と合わせて3体になるが全て別プロバイダ（恒久ルール5適合）で、
  // かつ前2体がDeepSeek系＝同一系譜のため、非DeepSeek系が入ることで批判の視点が分散する。
  // ★2026-08-31 追加: magistral-medium だけ lead に分ける。**この行は下の
  //  "magistral"→critic より前**でなければならない（ifは先勝ち。後ろに置くと
  //  critic が先に発火して永久に効かない——実際そう書いて実行検証で気づいた）。
  //  理由: 同日 mistral-large が 403(tier_not_allowed=無料枠から外れた)で死に、
  //  lead が nvidia/nemotron-3-ultra の2経路だけ＝**実質の頭脳が1種類**に落ちた。
  //  統括役が単一モデル依存だと、同じ誤り方をしても誰も気づけない。別系譜を確保する。
  //  実測(統括プロンプト): 200/1924ms、統合と異論を指示どおり出した。2並列も200 OK。
  //  "magistral" ではなく **"magistral-medium"** で判定するのは、magistral-small を
  //  critic のまま残すため（小さい方まで lead に持っていくと critic が1体減る）。
  if (n.includes("magistral-medium")) return "lead";
  if (n.includes("magistral")) return "critic";
  // qwen3-32b は thinking 付き推論モデル → 批判(critic)。汎用 qwen3(発散)より先に判定する。
  if (n.includes("qwen3-32b") || n.includes("qwq")) return "critic";
  // GLM(5.2 等)は reasoning_content を別フィールドで返す強い推論モデル → 批判(critic)。
  // 2026-06-27 Cloudflare Workers AI 経由 glm-5.2 を実機確認の上で追加。
  // ★2026-11-18: さくらのAI Engine の GLM-5.3-Flash は generalist の予備（critic には同じさくらの deepseek を置く＝
  //  恒久ルール5で1役割1席）。下の "glm"→critic より前に置くこと。
  if (n.includes("sakura/glm")) return "generalist";
  if (n.includes("glm")) return "critic";
  // Kimi K2.7 Code 等のコード特化モデル → 実装(implement)。"code" は "coder" に一致しないため別途。
  if (n.includes("coder") || (n.includes("kimi") && n.includes("code"))) return "implement";
  // 2026-08-11 追加: Mistral自社のコード特化モデル devstral → 実装(implement)。
  // "devstral" は "coder" にも "code" にも一致しないため独立の分岐が必要。上下の既存分岐との
  // 衝突なし（"mistral/devstral-medium" は下の "mistral-large"→lead 判定にも一致しない。
  // 逆に "devstral" が既存Mistral 2体のlabelに含まれることも無い）。2026-07-31に
  // cloudflare/kimi-k2.7-codeが有料化で撤去されて以来、implement役はローカル
  // qwen2.5-coder:14b単騎で、Ollama停止時はROLE_FALLBACK(implement→fast→generalist)の
  // 代打頼みだった穴を、クラウド初のコード特化頭脳で埋める（採用の経緯・撤去条件は
  // council-lineup.mjs のエントリコメント参照）。weightOfは既存の"mistral"判定(weight3)が
  // 自動適用されるため変更不要。
  // 2026-08-13 注記: mistral/devstral-mediumは提供終了予告(2026-08-31)により撤去済み。
  // この判定行はmistral-large行の前例に倣い温存（LINEUPに該当labelが無ければ発火しない
  // 無害な行で、将来devstral後継系が復活した際にそのまま効くため）。
  if (n.includes("devstral")) return "implement";
  // 2026-08-13 追加: Mistral自社のコード生成モデル codestral → 実装(implement)。
  // 2026-08-11採用のdevstral-mediumが提供終了予告(2026-08-31)で即日撤去された後継
  // （経緯・実測はcouncil-lineup.mjsのエントリコメント参照）。"codestral"は"coder"にも
  // "devstral"にも"magistral"にも非一致のため独立の分岐が必要——この行が無いと
  // mistral/codestralはgeneralist落ちし、implement席がローカルqwen2.5-coder:14b単騎に
  // 戻ることをmaster実コードのselectMembersで実行検証済み。この行の追加で既存全ラベルの
  // 役割が1つも変わらないことも全数で実行検証済み。weightOfは既存の"mistral"判定(weight3)が
  // 自動適用されるため変更不要。
  if (n.includes("codestral")) return "implement";
  // 2026-11-29 追加: Poolside の Laguna（コード特化・NVIDIA 経由）→ 実装(implement)。"coder"/"code" に一致しないため独立の分岐。
  if (n.includes("laguna")) return "implement";
  // Groq compound(/-mini) は Web検索内蔵のエージェント型 → 汎用(generalist)。
  // fact カテゴリの「会議内で最新情報を取りに行く」担当。2026-07-01 ライブAPIで実在確認・2リポ同期。
  // gpt-oss 判定より先に置く（"compound" は "gpt-oss" に非一致だが、意図を明示するため上に）。
  if (n.includes("compound")) return "generalist";
  // gpt-oss-120b は批判主力级の最大クラウド → 批判(critic)。"gpt-oss" 判定より必ず前に置くこと
  // （if の先勝ちなので、順序を間違えると 120b も 20b と同じ diverge-alt に落ちてしまう）。
  // 2026-07-03 会議ハーネス設計で発覚: 従来はこの分岐が無く、gpt-oss-120b が diverge-alt 誤判定
  // されていたため、CATEGORIES のどの want にも登場せず実質不召集だった（設計バグ）。
  if (n.includes("gpt-oss-120b")) return "critic";
  // gpt-oss(20b・safeguard-20b 等) はローカル/クラウドの軽量別系統発散 → diverge-alt。
  if (n.includes("gpt-oss")) return "diverge-alt";
  // 2026-08-18 追加: local/qwen3.5:9b は速い視点(fast)。GroqのLlama一斉廃止(404)で
  // fast役のクラウド主力が全滅した後継（VRAM100%格納=/api/psでCPUはみ出しゼロ・
  // 2回目以降2.0〜2.4秒・fast役systemで143〜216字・レート制限が構造的に無い、を実測して採用）。
  // 下のqwen3一括判定より必ず前に置くこと（ifは先勝ち。後ろに置くとdivergeに食われる）。
  // 判定はコロン付き完全形"qwen3.5:9b"にする——素の"qwen3.5"だとqwen3.5-122b系
  // （EOL済みだがweightOfに判定が残る）の将来の再採用時に巻き込むため。
  // groq/qwen3.6-27b・local/qwen3:14bは"qwen3.5:9b"に非一致で従来どおりdivergeのまま。
  // divergeの穴: 同役割はqwen3.6-27b(weight1)・qwen3:14b(weight5)が残り、selectMembersは
  // diverge席を1つしか取らないため実害なし。weightOfは変更不要（local 9b以下の既定3が
  // 自動適用。weight3<9のためselectMembersのheavy上限にもmeeting.mjsの共有スロットにも
  // 掛からない）。初回呼び出しはモデルロード込み約14秒だが、ollamaChatの既定180秒に対し
  // 余裕があり、並列ラウンドの律速はlead(nemotron 550b・実測52〜104秒)のため影響しない。
  // 撤去条件: Ollama起動中の実会議でfast役として2回連続FAILEDなら、後継を立てず
  // fast役の役割定義ごと削除する（2026-08-18裁定の予備線）。
  // 2026-08-19 観測（撤退線には触れていない・記録のみ）: 実会議1回目で
  // 「Post http://127.0.0.1:11434/tokenize: EOF」でFAILEDしたが、直後の2回目は成功(7457ms)し
  // 2回連続には至らなかった。単発の再現テストは3回とも成功(1996〜7128ms)、Ollamaは生存・
  // qwen3.5:9bもGPU100%でロード済みだったため、モデル側の不調ではない。
  // 真因の候補: 環境変数 OLLAMA_NUM_PARALLEL=1（＝Ollamaが同時に1リクエストしか受けない）。
  // 会議が呼ぶローカルは常に1体（selectMembersで実測: design/code とも local 1体・general 0体）
  // なので会議単独では競合しないが、**別セッションや他ツールが同時にOllamaを使うと衝突する**。
  // ＝この失敗は会議ハーネスの欠陥ではなく、マシン全体でOllamaを共有していることの帰結。
  // 対処するなら OLLAMA_NUM_PARALLEL を上げるが、ユーザーのマシン全体に影響する設定のため
  // ここでは変更しない（VRAM 12GBでの同時ロードは別のリスクを生む）。
  // 頻発するようなら、まず `ollama ps` と他プロセスの使用状況を確認すること。
  // ★★★2026-09-30 削除（幽霊メンバーを毎会議召集していた実損）:
  //  旧: `if (n.includes("qwen3.5:9b")) return "fast";`
  //  **Ollama に qwen3.5:9b が存在しなくなっていた**（実体は qwen3.6:35b-a3b / qwen3.8:27b の2件）。
  //  それでも roleOf が fast を返すため会議は毎回この幽霊を fast 席へ召集し、
  //  **2026-09-25 から毎会議 `model 'qwen3.5:9b' not found` で必ず失敗**していた
  //  （累計 17失敗/70発言。しかも fast は code/design/fact の3カテゴリ全部が want に含む＝ほぼ毎会議）。
  //  ★5日間気づけなかった理由: scout は Ollama を検査対象にしておらず、日報の成績表も
  //   `LINEUP.map(label)` で現役判定していたため **local/* を「撤去済み」として丸ごと除外**していた
  //   （scout-models.mjs 側も同日修正済み。そちらのコメント参照）。
  //  ★上の「撤去条件: 2回連続FAILEDなら後継を立てず fast役の役割定義ごと削除」には**従わない**。
  //   あの但し書きは「fast役のクラウド主力が全滅した」2026-08-18 の状況を前提に書かれたもので、
  //   **今はクラウド側が復活している**（cloudflare/llama-3.3-70b を実測: 200 / 1075ms・本来の「爆速」）。
  //   前提が変わったので、**役割定義は残し、実在しないローカル判定行だけを削る**のが正しい。
  //  ★後継のローカルは立てない: 実在する2モデルを fast の system で実測したところ
  //   qwen3.8:27b=128864ms / qwen3.6:35b-a3b=108540ms で、どちらも「爆速の視点」に値しない
  //   （旧 9b は2.0〜2.4秒だった）。速くないものを fast に置くと役割名が嘘になる。
  //  ★この行を消すと qwen3.8/3.6 は下の一括判定で diverge に落ちる（意図どおり。
  //   diverge は groq/qwen3.8-27b と cloudflare/qwen3-30b-a3b が生存しており穴は空かない）。
  if (n.includes("qwen3") || n.includes("qwen3.5")) return "diverge";
  if (n.includes("gemma4")) return "lead";
  // 2026-07-14 追加: 超大型は統括(lead)。会議のlead枠は従来local/gemma4(8B)頼みで
  // 全役割中最弱だった＝Fableとの能力ギャップが最大の箇所。ここに刺すのが本改修の本体。
  // nemotron-3-ultra-550bが正規(weight2)。
  // 2026-07-23 EOL: 当初正規採用していたmistral-large-3-675bはNVIDIA側で提供終了(410 Gone)
  // し council-lineup.mjs から撤去済み（rawIdが空だったため council-scout の健康診断が
  // 効かず発覚が8日遅れた教訓あり）。この判定行(mistral-large)は削除せず温存する——
  // LINEUPに該当labelが無ければ発火しない無害な行で、将来mistral-large-2系等を
  // 採用する際にそのまま効くため。
  // 注意: 素の"nemotron"では書かない（cloudflare/nemotron-120bは意図的にgeneralist=フォールスルー）。
  if (n.includes("mistral-large")) return "lead";
  // ★2026-09-09 追加: ling-3.0-flash を lead に。**leadの実質頭脳が1種類しかない**問題への対処。
  //  lead は nvidia/nemotron-3-ultra と openrouter 版が同一モデルの2経路で、3体目の
  //  mistral/magistral-medium が3日連続429で沈むと**頭脳が nemotron だけ**になる（08-31・
  //  09-07 と3度目の再発）。統括役が単一モデル依存だと、同じ誤り方をしても誰も気づけない。
  //  inclusionAI は既存17体のどれとも別系譜（OpenAI-oss/Qwen/NVIDIA/Mistral/Google/Zhipu/
  //  DeepSeek/Llama のいずれでもない）＝頭脳の多様化として意味がある。
  //  実測(本番と同じ /api/v1/chat/completions・2並列を3回・時間差): **6/6成功・2986〜5430ms**。
  //  usage.cost=0 を毎回確認（:free サフィックス付き＝OpenRouterで唯一信頼できる無料の根拠。
  //  pricing="0" 表示は当てにならない実績あり→2026-08-29の修理を参照）。
  //  統括プロンプトの質も確認済み: 3案を統合した結論＋異論1行を指示どおり返した。
  //  ★不採用にした候補（同日・同条件で実測）:
  //   - nex-agi/nex-n2.5-mini:free … **1149〜1979msと最速だが不採用**。統括プロンプトに対し
  //     「了解しました。提示すれば統合します」という**メタ返答**を返し、実際の統合をしなかった。
  //     速さだけで採ると会議の結論が空になる（速度より仕事をするかを先に見る）。
  //   - nex-agi/nex-n2.5-pro:free … 統合の質は良いが10119/10764msで本エントリより遅い。
  //   - thinkingmachines/inkling:free … 403（無料枠で呼べない）。
  //   - google/gemma-4-31b-it:free … 429（枠なし）。
  //  ラベルは 'openrouter/ling-3.0-flash' 必須: この行より上に "ling" を拾う判定は無く、
  //  下の汎用 openrouter 判定(weight3)に落ちる前にここで lead が確定する。
  if (n.includes("ling-3.0-flash")) return "lead";
  if (n.includes("nemotron-3-ultra")) return "lead";
  // ★2026-12-24: nemotron-3-ultra が NVIDIA・OpenRouter の両方で 404（配信終了）になり名簿から外したので、
  //  lead の主力を nemotron-3.5-super（weight2・12/05 昇格・12/24 も 9.5秒で OK）に移す。generalist は lite・3-flash-preview・
  //  lightning・sakura/glm の4体が残る。下の "gemini-4-hydrogen"→lead と合わせて lead は2系譜（NVIDIA・Google）。
  if (n.includes("nemotron-3.5-super")) return "lead";
  // llama-4(scout/maverick) は軽快な新顔 → 速い視点。汎用 llama-3.3 と同枠。
  if (n.includes("llama-4") || n.includes("scout") || n.includes("maverick")) return "fast";
  if (n.includes("groq") || n.includes("llama-3.3")) return "fast";
  // ★2026-11-15: Gemini 4 Hydrogen（pro 級）は lead の予備。generalist には gemini が既に3体居るので4体目を積まない
  //  （恒久ルール5）。lead は nemotron-3-ultra の1系譜だけなので別系譜を足す。下の "gemini"→generalist より前に置くこと。
  if (n.includes("gemini-4-hydrogen")) return "lead";
  if (n.includes("gemini")) return "generalist";
  return "generalist";
}

/** 役割キー → 日本語の役割文(出力ラベル用)。 */
export const ROLE_LABEL = {
  critic: "批判・詰め（推論特化）",
  diverge: "発散アイデア（推論強）",
  "diverge-alt": "別系統の発散（OpenAI系オープン）",
  implement: "実装・実現性レビュー",
  lead: "総合・統括（最大モデル）",
  fast: "爆速の視点",
  generalist: "汎用",
};

/**
 * 役割キー → その役割にだけ刺さる system 追記文。
 * critic のみ 2026-07-04 会議品質向上設計で全面差し替え。旧版「穴を最低1つ」は
 * 浅い指摘1個で義務が満たされてしまう欠陥があった。新版は1回の生成の中で
 * 「擁護→初期評価→反証→修正指示」の4段を必須の出力順序として強制する。
 * 追加APIコールを伴わずに批判の深さを引き上げる（会議ハーネス自身への諮問で
 * 「モデルを増やす以外で質を上げる」打ち手として設計・採用）。
 * critic には DEFAULT_FORMAT を足さない（buildSystem 側で分岐。二重フォーマット指定は
 * 指示過多そのものであり、むしろ質を下げるという諮問結果を採用）。
 *
 * 2026-08-18 検討 → 見送り（criticに「問いの検死」手順を足す案）:
 * 分類器の障害で会議4体全員が司令塔の誤診を追認した事件を受け、critic の(2)反証に
 * 「問い自体が前提する診断を特定し、問いに書かれた観測を全て説明できるか照合せよ」という
 * 手順を足す案を設計した。しかし**実測で逆効果と判明したため入れていない**。
 * 対照実験(同一4体・同一情報・同一統合。問いの書き方だけを変えた):
 *   A 元の問い                    → 真因到達 0/4・会議の結論は誤診のまま
 *   B 観測と解釈を分離した問い     → 真因到達 1/4(lead役)・統合が少数意見を採用し**真因に到達**
 *   C 元の問い＋「問いを検死せよ」 → 真因到達 0/4。gpt-oss-120bは指示を無視し、
 *                                   mistral-largeは検死を実行した上で「問いの前提は観測と整合」と
 *                                   **誤ったお墨付き**を与えた（Aでは同じモデルが枠を疑えていた）
 * ＝「疑え」型の指示は偽の安心を生む。効くのは**入力側でアンカーを外すこと**であり、
 * その正本は COUNCIL-HOWTO.md の「★問いの書き方」（観測/解釈を分離し、司令塔の見立てには
 * 「※誤診の可能性あり。観測と矛盾したら捨てること」を必ず添える）。
 * 情報量の差ではない点が重要——Aの問いにも矛盾の材料は書いてあり、4体は照合しなかっただけ。
 *
 * 2026-08-18 追試（実会議3事例で再現確認・到達率 0/3 → 2/3）:
 * 上記は単発呼び出しでのn=1だったため、実会議（4体並列＋批判＋統合）で過去の実事件3件を
 * A/B比較した。結果、**テンプレが効く型と効かない型がはっきり分かれた**。
 *   ○ 分類器がgeneralに落ちる     A:誤診のまま / B:真因に到達
 *   ○ 同一デプロイでAPIとページ差 A:取得層の周辺を列挙 / B:「取得層は機能・境界の問題」と明言
 *   × pnpm installは成功しbuild落ち A:到達せず / B:**到達せず**
 * 効く型: 問いの中に既に矛盾の材料がある誤診（観測同士が食い違っているのに照合されていない）。
 * 効かない型: 環境を実測しないと到達できない真因（pnpmの例は
 *   `find node_modules/.pnpm/<pkg> -type f | wc -l` が0というストアの実体を数えて初めて分かる）。
 * ＝**会議は「材料の照合」はできるが「材料の採取」はできない。** 観測が足りない問いは、
 *   会議に投げる前に司令塔が手を動かして観測を増やすこと（正本 COUNCIL-HOWTO.md に同旨を記載）。
 */
const ROLE_DIRECTIVE = {
  critic:
    "あなたの担当は『批判・詰め』です。賛成意見は不要。次の順で必ず書くこと:\n" +
    "(0)擁護: 対象の提案が最も正しく見える解釈を1文だけ書く（強い形を叩くため）。\n" +
    "(1)初期評価: それでも残る明白な弱点を具体的に指摘する。\n" +
    "(2)反証: 提案が暗黙に依拠している前提を1つ特定し、その前提が崩れる現実的な条件を示す。\n" +
    "(3)修正指示: (1)(2)を踏まえ、提案者が結論をどう変えるべきかを1〜2文で断定する。\n" +
    "最後に、指摘のうち最も重大な1つの行頭に【最重要】と印を付けること。印は必ず1つだけ。",
  diverge:
    "あなたの担当は『発散』です。無難案ではなく、他の人が思いつかない角度の案を出してください。" +
    "1つに絞らず、毛色の違う案を2つ以上出してかまいません。",
  "diverge-alt":
    "あなたの担当は『別系統の発散』です。多数派とは違う前提・違う切り口から提案してください。" +
    "ありがちな結論に流れそうなら、あえて逆張りの選択肢も1つ添えること。",
  implement:
    "あなたの担当は『実現性レビュー』です。実際に作れる/運用できるかを基準に、" +
    "手順・つまずきポイント・必要な前提まで踏み込んでください。",
  lead:
    "あなたの担当は『総合・統括』です。全体像を俯瞰し、優先順位を付けた一貫案を示してください。" +
    "あれもこれもではなく、何を捨てるかまで決めること。",
  fast: "あなたの担当は『速い視点』です。短く・要点だけ・実行可能な形で答えてください。",
  generalist: "幅広い観点から、実際に使える具体案を出してください。抽象論は避けること。",
};

/**
 * 問いが独自フォーマットを指定していないときに使う既定の出力型。
 * 2026-07-04 会議品質向上設計で「反論・リスク」「具体案」ブロックを強化。
 * 旧版は「別の正解の可能性を最低1つ」という緩い要求で検証可能性が無かった。
 * 新版は「自分が依拠する前提と、それが崩れる条件」を明示させ、具体案でその
 * 失敗シナリオへの対処を必ず含めさせる＝1回の生成の中で批判→修正が閉じる。
 * 見出しは4つのまま増やさない（digestOf・dedup・司令塔の読み取りが見出し依存のため）。
 */
export const DEFAULT_FORMAT =
  "回答は次の4ブロックの見出しを付けて、この順で書いてください:\n" +
  "## 結論（この問いへの答えを1〜2文で）\n" +
  "## 根拠（なぜそう言えるか）\n" +
  "## 反論・リスク（自分の案が失敗する最も現実的なシナリオを1つ。自分が依拠している前提と、それが崩れる条件を明示する）\n" +
  "## 具体案（実際に動く/作れる形で。上の失敗シナリオへの対処を必ず1つ含める）\n" +
  "見出しは4つのまま。増やさないこと。";

/**
 * 問い本文が既に出力フォーマットを指定しているかを雑に判定する。
 * @param {string} taskText
 */
export function taskSpecifiesFormat(taskText) {
  return /アウトプット|出力|この順で|フォーマット|出してほしい|箇条書き/.test(
    String(taskText)
  );
}

/**
 * 会議の判断基準（全員に必ず渡す）。
 * 正本: web-ios-android/CLAUDE.md「設計方針」節と docs/ai-rules/07_GROWTH_METRICS.md（事業指標・判断の順番・
 * 無料ユーザーの価値 §2-1）／01_CORE_RULES.md §2-1（コード構成7項目）・§5-1（公開前4問）。
 * ここは会議用の短縮コピー（配布境界をまたぐ意図的な複製）。kimitolink-linktree/scripts/council-roles.mjs に
 * 同じ文を置いているので、変えるときは両方そろえる（版は DESIGN_STANCE_VERSION）。
 * なぜ要るか（2026-10-18 本人指摘）: 会議の system にこの基準が一語も無く、会議が「A案とB案、どちらにしますか」と
 * 選択肢を並べて問い返す・対症療法を勧める・抜け漏れの多い案を出す、が起きていた。
 * 2026-10-27: 正本側で物差しが CVR/LTV の2つから「北極星 LTV÷CPA＋ガードレール＋判断の順番」へ広がり、
 * 無料ユーザーの価値・コード構成7項目が加わったので追従した（本人指示「会議システムを今日の時点の最新版に」）。
 * 基準は「迷ったときに自分で決めるための物差し」であり、利用者に選ばせる選択肢にしない。
 */
export const DESIGN_STANCE_VERSION = "2026-10-27";

export const DESIGN_STANCE =
  "【判断基準（必ず従う）】\n" +
  "1. 事業の数字: 最後は北極星『LTV÷CPA』（1人が残す粗利÷1人を連れてくる費用。CPAは下げるほど良い）に戻す。" +
  "案ごとに、どの数字（CVR・継続率・解約率・ARPU・粗利率・紹介で来る人の数・ストア転換率など）をどちらへ動かすかを1行書く。実装の都合を優先しない。\n" +
  "2. ガードレール: 信用を削って数字を作る案は最初に捨てる（解約しにくくする・★5の人だけに評価を頼む・誤解させる言葉・" +
  "原価を見ない無料枠・プライバシーやセキュリティを削る）。\n" +
  "3. 無料の人: 無料ユーザーは『いつか払う人』だけではない。無料枠を削る・広げる案は、無料の人が払わないまま返す価値" +
  "（紹介・人が増えるほど下がる原価・早く不具合を見つけてくれる）と、無料の人1人の原価・無料の割合の上限を両方数えてから決める。" +
  "有料APIを使う案は『使われるほど黒字』の式（1回の原価・1日の予算・キャッシュ・1人あたり上限）を先に書く。\n" +
  "4. 100年メンテナンスのいらない設計＝根本解決を選ぶ。症状だけ消す対症療法・ハードコード・抜け漏れのある検査は選ばない。" +
  "コードは人間もAIも迷わない形に（入口は1つ・置き場所と名前で中身が分かる・1ファイル1責務・判断と入出力を分ける・正本は1か所・なぜを書く）。\n" +
  "5. 判断が割れたら、この順で自分が1つに決め、理由を添えて断定する: ガードレール→LTV÷CPA→回収の早さ→保守の手間の少なさ。" +
  "新しいアプリ・事業の柱の企画なら、最後に商品インパクト（10年後も語られるか・市場の常識を変えるか等）で、より野心的な方へ倒す。" +
  "「どちらにしますか」と問い返さない。物差しそのもの（CVR重視かLTV重視か等）を選択肢にしない。" +
  "選択肢を並べるのは、(a)事実として存在せず調べようがない情報（本人だけが知る事業判断）、" +
  "(b)課金・公開・削除など取り消せない対外的な操作、のときだけ。それ以外は推奨を1つ決める。\n" +
  "6. 「抜け漏れ」を点検する: 対象の全項目を先に列挙し、足りないものは『未対応』と明記する。省略したまま完成扱いにしない。\n" +
  "7. 数値・実績・調査結果は、出典（実測・公式文書）を示せないなら断定しない。『仮説』と明記するか書かない。数字を創作しない。" +
  "測れていないものは『まだ測れていない』と書き、良いとは言わない。\n" +
  "8. 提案がストア審査（Apple/Google）・法令・プラットフォーム規約の禁止事項に触れないか、公開前4問（秘密がアプリ側に出ていないか・" +
  "認可がサーバー側にあるか・他人のデータに触れる穴が無いか・大量利用で高額請求にならないか）を先に確認する。" +
  "確認できないものは『要確認』と明記し、触れる案は推奨しない。";

/**
 * 役割と(必要なら)既定フォーマットを足した system を組み立てる。
 * @param {object} opts
 * @param {string} [opts.baseSystem]    会議の土台 system（無くてもよい）
 * @param {string} opts.modelName       役割推定に使うモデル名/label
 * @param {string} [opts.taskText]      問い本文（フォーマット指定の有無判定用）
 * @param {boolean} [opts.addFormat]    既定フォーマットを足すか（既定 true・問いが指定済みなら自動 false）
 * @returns {{ system: string, role: string, roleLabel: string }}
 */
export function buildSystem({ baseSystem = "", modelName, taskText = "", addFormat = true }) {
  const key = roleOf(modelName);
  const directive = ROLE_DIRECTIVE[key];
  // critic は自前の(0)〜(3)構造が出力フォーマットそのもの。DEFAULT_FORMATの4ブロックを
  // 追加で強制すると二重フォーマット指定になり指示過多で質が下がる（2026-07-04設計の結論）。
  const wantFormat = addFormat && key !== "critic" && !taskSpecifiesFormat(taskText);
  const parts = [baseSystem, DESIGN_STANCE, `【あなたの役割】${directive}`];
  if (wantFormat) parts.push(`【出力の型】\n${DEFAULT_FORMAT}`);
  return {
    system: parts.filter(Boolean).join("\n\n"),
    role: key,
    roleLabel: ROLE_LABEL[key],
  };
}

// ───────────────────────────────────────────────────────────────────────
// 動的ルーティング（2026-06-17 追加）
//
// 背景: 全お題に固定の全メンバーを並列起動していたため、重いローカル大物が
// 毎回タイムアウト脱落し、待ち時間と歩留まりが律速になっていた（実測 12体中4体落ち）。
// 対策: お題を1体で分類し、そのカテゴリに効く 3〜4体だけ召集する。賛否の役は残す。
// 退避弁: meeting.mjs 側で COUNCIL_FULL=1 を付ければ従来の全員集合に戻る。
// ───────────────────────────────────────────────────────────────────────

/**
 * お題のカテゴリ定義。
 *  - want   : このカテゴリで起こしたい役割キー（roleOf の戻り値）。優先順。
 *  - hint   : 分類が曖昧なとき人間が読んで意図を確認するための一言。
 * 「批判(critic)」は全カテゴリ共通で必ず1体入れる（褒め合い防止＝会議の核）。
 * @type {Record<string,{ want: string[], hint: string }>}
 */
export const CATEGORIES = {
  code:    { want: ["implement", "diverge", "fast"],   hint: "コード生成・実装・デバッグ・リファクタ" },
  // ★2026-11-26: 「Codex・Ollama 等の使用実績と振り分けの費用対効果」を議論するお題（実績の数字入り）が fact と判定され、
  //  統括・発散役のいない5体で回った（コスパ運用会議・routed-fact）。fact の「比較」に、数字を比べて方針を決めるお題が吸われていた。
  //  fact は「答えが1つに決まる事実の確認」だけにし、比べて決める・費用対効果・運用の決め方は design に寄せる。
  design:  { want: ["lead", "diverge", "fast"],        hint: "設計判断・アーキテクチャ・技術選定・トレードオフ・方針や運用の決め方・費用対効果（調べた数字を元に決めるお題もここ）" },
  fact:    { want: ["generalist", "fast", "lead"],     hint: "答えが1つに決まる事実の確認（仕様・最新情報・用語の意味）。何かを決めるお題は含めない" },
  writing: { want: ["lead", "diverge", "generalist"],  hint: "文章・コピー・要約・説明・命名" },
  // 2026-07-03 設計: diverge-alt を3番手に追加。従来は CATEGORIES のどの want にも
  // diverge-alt が登場せず、ローカル唯一の別系統発散(gpt-oss:20b)が死に役割だった。
  general: { want: ["lead", "diverge", "diverge-alt"],  hint: "上のどれにも当てはまらない一般的な相談" },
};

/** critic（批判役）は全カテゴリで必ず1体召集する。 */
export const ALWAYS_ROLES = ["critic"];

/**
 * 縮退運用の代替役割マップ（2026-07-03 追加）。
 * Ollama 停止時など、本来の役割プールが空のときにどの役割で代打を立てるかを定義する。
 * 順番に試し、最初にプールが見つかった役割で埋める。
 * @type {Record<string,string[]>}
 */
export const ROLE_FALLBACK = {
  implement: ["fast", "generalist"],
  lead: ["generalist", "fast"],
  diverge: ["diverge-alt", "generalist"],
  // 2026-07-04 追加: fast主力(llama-3.3-70b/llama-4-scout)が両方 TPD 枯渇/障害で
  // 全滅した最悪日でも、別プロバイダの generalist(gemini-2.5-flash) が代行する。
  // 2026-08-18: fast主力がlocal/qwen3.5:9bへ移設され（クラウドfastは全廃）、この代打の
  // 発動条件は実質「Ollama停止時」になった。generalist=gemini-2.5-flash(weight1)が代行する。
  // 2026-11-16: 汎用の主力(weight1)は gemini-3.5-flash-lite に交代（2.5-flash は 12/1 に lite へ自動転送されるため）。
  //  代行するのは gemini-3.5-flash-lite（weightOf の同日の行を参照）。
  fast: ["generalist"],
};

/**
 * メンバーの「重さ」を推定する。値が小さいほど速い＝優先。
 * 律速は重いローカル大物（毎回タイムアウト脱落するもの）なので、
 * 同じ役割ならクラウド/軽量ローカルを優先し、重いローカルは枠を絞る。
 * @param {string} label 例 "groq/llama-3.3-70b" / "local/deepseek-r1:14b"
 * @returns {number}
 */
export function weightOf(label) {
  const n = String(label).toLowerCase();
  if (!n.startsWith("local/")) {
    // 2026-07-14 追加: NIM超大型の予備層。CF勢(weight4・並列FAILED実績あり)より上、
    // 本線(weight1)とnvidia既存枠(weight2)より下。deepseekは実測5〜15秒と遅いが
    // 並列会議では律速にならないため遅さでの格下げはしない。
    // ★2026-10-17 追加: cloudflare/deepseek-v4-pro は nvidia の deepseek-v4 と名前が同じで、下の
    //  "deepseek-v4"→3 に先に当たってしまう。新規は予備の最下位(weight4)から入れる規約（CF勢と同じ）なので、
    //  この1行を "deepseek-v4"→3 より【前】に置く（ifは先勝ち）。他のCF勢の重みは変えない（"cloudflare" 全体ではなく狭く指定）。
    //  2026-10-28: 後継 cloudflare/deepseek-v4.1-flash（1017）に入れ替え。この判定は前方一致なので v4.1 にもそのまま効く。
    if (n.includes("cloudflare/deepseek-v4")) return 4;
    // ★2026-12-22 昇格(3→2): さくらの2席。実会議 11/30・12/20 で FAILED ゼロ（7日以上空けた2回・scripts/council-promotion-check.mjs で判定）。
    //  sakura/deepseek は下の "deepseek-v4"→3 に先に当たるので、この行はそれより【前】に置く（if は先勝ち）。
    //  さくらは月3,000回の上限で 429 になる（課金なし）。429 は撤去・降格の理由にしない（恒久ルールどおり）。
    if (n === "sakura/deepseek-v4.1-flash" || n === "sakura/qwen3.6-35b-a3b") return 2;
    if (n.includes("deepseek-v4")) return 3;
    // ★2026-11-18: さくらのAI Engine は新しいプロバイダなので全席を予備(3)から（恒久ルール3）。
    //  無償プランは月3,000回で超えると429で止まる（課金なし）・preview/ は予告なく変わる。
    //  昇格は7日以上空けた実会議2回でFAILEDゼロ。この行が無いと glm/kimi は既定の 1（主力）に落ちる。
    if (n.startsWith("sakura/")) return 3;
    // ★2026-12-22: Kilo Gateway（新しいプロバイダ・鍵なしの無料モデル）も予備(3)から（恒久ルール3）。
    if (n.startsWith("kilo/")) return 3;
    // ★2026-09-02 昇格(3→1): magistral-medium を lead 主力にする。
    //  実測(統括プロンプト・3回): magistral-medium 1745/2176/2496ms に対し、
    //  従来主力の nvidia/nemotron-3-ultra-550b は 23754/56588/25015ms＝**10〜25倍遅い**。
    //  "hi" の一言でも 9〜61秒かかる日があり、日報の実会議成績でも失敗率29%(7回中2回)と
    //  lead役だけ突出して悪かった。会議は並列なので1体の遅さが全体を止める。
    //  ★この行は下の "nvidia"→2 より前に置くこと（ifは先勝ち）。また "mistral"→3 より
    //   前でもある必要がある（同ファイル下部）。magistral-small は "magistral-medium" に
    //   非一致なので critic 予備(weight3)のまま影響を受けない。
    //  nemotron側は撤去しない: 200自体は返る(5/5成功)ので死んではおらず、
    //  mistral障害時の lead 冗長化として weight2 の位置で残す価値がある。
    //  差し戻す条件: magistral-medium が実会議で2回連続FAILED、または 402/403 の課金要求。
    //
    // ★2026-09-06 差し戻し(1→3): 上記の差し戻し条件を満たしたので実行する。
    //  実会議2回で lead として連続FAILED（いずれも HTTP 429 "Rate limit exceeded"）。
    //  単発プローブでも 20秒間隔4回すべて429、統括プロンプト4回もすべて429で、
    //  60秒待っても回復しなかった＝一時的なスパイクではない。
    //  ★プロバイダ全体ではなくモデル群の枠が枯れている: 同キーで codestral は 200、
    //   magistral-medium と magistral-small の2体だけが429。mistral障害ではない。
    //  一方 nemotron 側は同日に大きく回復していた（"hi" 5回で成功4/5・**中央値713ms**。
    //  09-02時点の 9〜61秒から改善）。統括プロンプトでも 1896/2950ms が出る。
    //  ただし503が混じり61秒に跳ねる回もあるため「速い」と断定はしない。
    //  ＝**どちらも単独では不安定**。weight で優劣を固定するより、
    //   nemotron(w2) → openrouter版(w3) → magistral-medium(w3) の順に
    //   自然に流れる状態へ戻すのが安全と判断した。
    //  再昇格の条件: magistral-medium が実会議2回連続で成功し、かつ単発プローブで
    //   429ゼロを別日に2回確認できたとき（無料枠の枠回復は日単位で変動するため）。
    //  ※この行を消さないのは、次に同じ判断をする人へ経緯を残すため（LINEUPの流儀に倣う）。
    // 実測で詰まりやすい不安定クラウドは後回し（同役割なら安定クラウドを先に選ぶ）。
    // nvidia/qwen3.5-122b は150秒タイムアウトが頻発(2026-06-17実測) → 重み2。
    // nemotron-3-ultra-550bも意図的にこの2を踏襲(2026-07-31・lead正規化に伴い予備weight3
    // から格上げ): NIM全体の「やや不安定枠」という2026-06-17実測の教訓を捨てないため、
    // 個別に軽い重みを与えない。leadにはcloud weight1が存在しないため、weight2でも
    // 事実上のlead主力になる（当初mistral-large-3-675bで採った理屈と同一。
    // そちらは2026-07-23にEOLし撤去済み・詳細はcouncil-lineup.mjsのコメント参照）。
    // ★2026-11-03: Nemotron 3.5 Super は新顔なので予備(3)から（恒久ルール3）。下の "nvidia"→2 より前に置くこと（if は先勝ち）。
    //  昇格条件: 7日以上空けた実会議2回で FAILED ゼロ（council-lineup.mjs の同エントリ参照）。
    // ★2026-12-05: Nemotron 3.5 Super を予備(3)→常連(2)へ昇格。実会議 11/05(3回)・11/30(1回) で FAILED ゼロ
    //  （7日以上空けた2回の条件を満たす）。12/05 の試験も 1/1 OK（3.8秒・750字）。Lightning は予備のまま。
    // ★2026-12-22: Lightning も予備(3)→常連(2)へ昇格。実会議 11/30・12/20 で FAILED ゼロ（scripts/council-promotion-check.mjs）。
    //  今日の試験も 1/1 OK（12.7秒）。これで nemotron-3.5 系は Super・Lightning とも 2。
    if (n.includes("nemotron-3.5")) return 2;
    // ★2026-11-11: DiffusionGemma（NVIDIA 経由の新顔）も予備(3)から。label が "nvidia/..." なので下の "nvidia"→2 より前に置く。
    if (n.includes("diffusiongemma")) return 3;
    // ★2026-11-26: MiniMax M3.1 Flash（NVIDIA 経由の新顔）も予備(3)から。下の "nvidia"→2 より前に置く。
    if (n.includes("minimax")) return 3;
    // ★2026-11-29: Poolside Laguna XS 2.1（NVIDIA 経由の新顔）も予備(3)から。下の "nvidia"→2 より前に置く。
    if (n.includes("laguna")) return 3;
    // ★2026-12-29: NVIDIA の Qwen 4（新顔）も予備(3)から（恒久ルール3）。この行が無いと "nvidia"→2 に落ちる。
    if (n.startsWith("nvidia/qwen4")) return 3;
    if (n.includes("nvidia") || n.includes("qwen3.5-122b")) return 2;
    // 2026-07-03/07-04 設計: 予備クラウド専用の reserve 層。同役割に安定勢(weight1)が
    // いる限り絶対に選ばれない（weight昇順ソートのため）。安定勢が不在/全滅した時だけ浮上する。
    //  - gpt-oss-20b: gpt-oss-120b(正規)の軽量予備。diverge-alt の穴埋め専任(下記参照)。
    //  - gemini-3系(3.5-flash等): 過去に429/503実績あり(2026-06-25)。2026-07-04再検証で
    //    安定を確認したが、preview/新顔ゆえ即正規化はせず予備に留める（昇格・降格基準は
    //    memory/council-llm-lineup-upgrade-2026-07-03.md 参照）。"gemini-3" は "gemini-2.5" に
    //    非一致（先頭一致ではなく部分一致だが "gemini-2.5-flash" に "gemini-3" は含まれない）。
    // ★2026-11-16: gemini-3.5-flash-lite を汎用の主力(1)にする。下の "gemini-3"→3 より【前】に置くこと（if は先勝ち）。
    //  gemini-2.5-flash が 12/1 に Google 側でこのモデルへ自動転送されるため、名簿の主力を先に実物へ合わせた
    //  （恒久ルール3「新顔は予備から」の例外。経緯と実測は council-lineup.mjs の同日の注記）。
    //  狭く指定する: 3.1-flash-lite など他の gemini-3 系は予備(3)のまま（2026-11-29 に 3.8-flash から入れ替え）。
    if (n.includes("gemini-3.5-flash-lite")) return 1;
    // ★2026-12-22 昇格(3→2): groq/gpt-oss-20b。実会議 11/05・11/30・12/20 で FAILED ゼロ（scripts/council-promotion-check.mjs）。
    //  狭く指定する: cloudflare/gpt-oss-20b は 12/09 に FAILED があるので予備(3)のまま。
    if (n === "groq/gpt-oss-20b") return 2;
    if (n.includes("gpt-oss-20b") || n.includes("gemini-3")) return 3;
    // ★2026-11-15: Gemini 4 世代も新顔なので予備(3)から（恒久ルール3）。この行が無いと末尾の既定 1（主力）に落ちる。
    if (n.includes("gemini-4")) return 3;
    // openrouter は無料枠で429が出やすい実績→予備(weight3)。
    if (n.includes("openrouter")) return 3;
    // 2026-07-31 追加: SambaNova(新規プロバイダ)は並列実負荷実績が無く、無料枠が規約上
    // 「カタログに残ったまま402で対象外になる」型で死に得るため予備(weight3)から入れる。
    // 昇格・降格基準はgemini-3系と同一（7日以上空けた実会議2回でFAILEDゼロなら正規化・
    // liveProbeで1回でも失敗確認なら即撤去）。
    // 2026-08-25 格下げ(3→4): 08-19以降liveProbeが連日429("high demand"/"Rate limit
    // exceeded")。撤去はしない——同社の他モデルが200を返しキーもカタログ在籍も生きており、
    // 「このモデルの死」ではなく無料枠の容量枯渇だと実測済み(council-lineup.mjsのコメント)。
    // だがweight3のままだとgroq全滅時にcritic役の先頭に座り、実際に会議で選抜されて429で
    // 落ちた(2026-08-25・groqキーを外した実会議で再現。role-gap計器がcritic欠落を検知)。
    // 「生きてはいるが今は繋がらない」枠が席を先取りする構図＝過去のkimi-k2.7-code型。
    // weight4に下げ、同役の健全な予備(mistral/magistral-small w3)を先に選ばせる。
    // 復帰条件: liveProbeが2日連続で成功したらweight3に戻す(この行を消す)。
    if (n.includes("sambanova")) return 4;
    // 2026-08-05 追加: Mistral AI(新規プロバイダ)も同じ理由で予備(weight3)から入れる。
    // 判定は "mistral/" ではなく "mistral" の部分一致にする——将来 nvidia/mistral-large 系や
    // openrouter経由のMistral系を採用した場合も、素性が同じである以上まとめて予備扱いに
    // したいため（同時に、2026-07-23にEOLしたnvidia/mistral-large-3-675bのようなエントリが
    // 復活してもweight2のnvidia判定が先に効くので、この行が既存の重みを奪うことはない）。
    if (n.includes("mistral") || n.includes("magistral")) return 3;
    // cloudflare 勢は会議の並列実負荷で FAILED しやすい実績(2026-06-27)→ reserve層(weight4)。
    // 同役割に安定勢(weight1〜3)がいる限り選ばれず、いなければ最後の砦として浮上する。
    if (n.includes("cloudflare")) return 4;
    return 1; // 安定クラウド（groq/gemini 本線）は速い
  }
  // ローカルは概ねサイズで遅さが決まる。実測で詰まりやすい順に重み付け。
  if (n.includes("deepseek-r1") || n.includes(":31b") || n.includes("gemma4:31b")) return 9; // 最重量(推論/大型)
  if (n.includes(":20b") || n.includes(":14b")) return 5; // 中量
  return 3; // 9b以下の軽量ローカル
}

/** ローカル最重量級（weight>=9）を1ラウンドに何体まで入れてよいか。 */
export const MAX_HEAVY_LOCAL = Number(process.env.COUNCIL_MAX_HEAVY) || 1;

/** 分類器に投げるプロンプトを組み立てる。出力は1語のJSONだけを期待。 */
export function classifyPrompt(taskText) {
  const cats = Object.entries(CATEGORIES)
    .map(([k, v]) => `- ${k}: ${v.hint}`)
    .join("\n");
  return (
    "次のお題を、下のカテゴリのどれか1つに分類してください。\n" +
    "説明は不要。JSONで {\"category\":\"<キー>\"} だけを出力すること。\n" +
    // 2026-11-26: 調べる部分を含んでも、最後に「どうするか」を決めるお題は design（上の CATEGORIES の注記）。
    "迷ったら: 何かを決める・選ぶ・どう運用するかを問うお題は、調査や数字を含んでも design にする。\n\n" +
    "【カテゴリ】\n" + cats + "\n\n" +
    "【お題】\n" + String(taskText).slice(0, 1200)
  );
}

/** 分類器の生出力から category キーを取り出す。拾えなければ general。 */
export function parseCategory(raw) {
  const text = String(raw || "");
  const m = text.match(/"category"\s*:\s*"([a-z]+)"/i);
  const got = (m && m[1] || "").toLowerCase();
  if (got && CATEGORIES[got]) return got;
  // JSONが壊れても、本文にカテゴリ名が素で出ていれば拾う
  for (const k of Object.keys(CATEGORIES)) {
    if (new RegExp("\\b" + k + "\\b", "i").test(text)) return k;
  }
  return "general";
}

// ── お題の分類の1番手: Gemini Decisions API（gemini-decision-1、2026-12-07 採用） ──
// なぜ: 会社PCで24問（過去の実会議のお題8＋各カテゴリの典型16）を比べた。Decisions は 23/24 正解・p50 0.31秒・失敗0。
//  今の1番手 gemini-3.5-flash-lite は答えた20問は全問正解だが 4問が 429（会議の試験と同時に回すと無料枠の毎分上限に当たる）・p50 0.66秒。
//  Decisions は文章を書かず「選ぶ」だけの口で、無料枠も別（200回/分・1万回/日）なので、会議の席の枠を食わない。
//  外した1問は自信 0.49（雑談を design と判定）。自信が DECISIONS_MIN_CONF 未満なら使わず、今の鎖（flash-lite→groq→…）に落とす。
// 送るのはお題の文だけ（無料枠は入力を Google の改善に使えるため、ファイルや回答は送らない）。文章を書く席には入れない。
// 止め方: COUNCIL_DECISIONS=0。キー無し・429・エラー・自信不足は null を返し、呼び出し側は従来どおり鎖を歩く。
export const DECISIONS_URL = "https://generativelanguage.googleapis.com/v1beta/decisions";
export const DECISIONS_MODEL = "gemini-decision-1";
export const DECISIONS_MIN_CONF = 0.6;

/** Decisions API に送る本文（お題の文だけ・1200字まで）。カテゴリの説明は CATEGORIES の hint を正本として使う。 */
export function decisionsBody(taskText) {
  return {
    model: DECISIONS_MODEL,
    input: String(taskText).slice(0, 1200),
    questions: {
      category: {
        type: "choice",
        instructions: "This is a topic given to a meeting of AI models. Pick the kind of meeting it needs. " +
          "If the topic ends in deciding, choosing or how to run something, it is design even when it contains research or numbers.",
        criteria: Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.hint])),
      },
    },
  };
}

/** Decisions API の応答から category を取り出す。知らないキー・自信不足・壊れた応答は null（＝鎖へ落とす）。 */
export function parseDecision(json, minConf = DECISIONS_MIN_CONF) {
  const a = json && json.answers && json.answers.category;
  if (!a || !CATEGORIES[a.choice]) return null;
  const conf = Number(a.confidence);
  if (!Number.isFinite(conf) || conf < minConf) return null;
  return { category: a.choice, confidence: conf };
}

/**
 * Decisions API でお題を分類する。使えないときは null（例外は投げない）。
 * @param {string} taskText
 * @param {{ key?: string, fetchImpl?: typeof fetch, timeoutMs?: number, env?: Record<string,string|undefined> }} [opt]
 */
export async function classifyByDecisions(taskText, opt = {}) {
  const env = opt.env || process.env;
  const key = opt.key ?? env.GEMINI_API_KEY;
  if (!key || env.COUNCIL_DECISIONS === "0") return null;
  const f = opt.fetchImpl || fetch;
  try {
    const r = await f(DECISIONS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(decisionsBody(taskText)),
      signal: AbortSignal.timeout(opt.timeoutMs || 15000),
    });
    if (!r.ok) return null;
    return parseDecision(await r.json());
  } catch {
    return null;
  }
}

/**
 * カテゴリと利用可能メンバー（label配列）から、召集するメンバー label を選ぶ。
 * want の役割を優先順に拾い、critic を必ず足す。最大 maxMembers 体。
 * 該当役がいなければ generalist/fast で穴埋めし、最低 2 体は確保する。
 * @param {string} category
 * @param {string[]} availableLabels  例 ["groq/llama-3.3-70b","local/qwen2.5-coder:14b",...]
 * @param {number} [maxMembers]
 * @returns {string[]} 召集する label の配列
 */
export function selectMembers(category, availableLabels, maxMembers = 4) {
  const cat = CATEGORIES[category] || CATEGORIES.general;
  const byRole = new Map(); // role -> [labels]（各役割内は軽い順にソート）
  for (const label of availableLabels) {
    const r = roleOf(label);
    if (!byRole.has(r)) byRole.set(r, []);
    byRole.get(r).push(label);
  }
  for (const pool of byRole.values()) pool.sort((a, b) => weightOf(a) - weightOf(b));

  const picked = [];
  let heavyCount = 0;
  const isHeavy = (l) => weightOf(l) >= 9;
  // role から1体取る。重いローカルが上限超過なら、その役割内の軽い代替を探す。
  // 戻り値: 実際に1体確保できたら true（ROLE_FALLBACK の呼び出し元で成否判定に使う）。
  const takeRole = (role) => {
    const pool = byRole.get(role);
    if (!pool || !pool.length) return false;
    let idx = 0;
    if (heavyCount >= MAX_HEAVY_LOCAL) {
      const light = pool.findIndex((l) => !isHeavy(l));
      idx = light >= 0 ? light : -1; // 軽い代替が無ければこの役割はスキップ
    }
    if (idx < 0) return false;
    const l = pool.splice(idx, 1)[0];
    if (l && !picked.includes(l)) {
      picked.push(l);
      if (isHeavy(l)) heavyCount++;
      return true;
    }
    return false;
  };
  // role から1体取る。プールが空/枯渇なら ROLE_FALLBACK の代替役割を順に試す（2026-07-03 追加）。
  // 主に Ollama 停止時など、本来の役割が丸ごと不在になる縮退運用のための救済。
  const takeRoleWithFallback = (role) => {
    if (takeRole(role)) return true;
    for (const alt of ROLE_FALLBACK[role] || []) {
      if (takeRole(alt)) return true;
    }
    return false;
  };
  // critic は必ず先に確保（重い deepseek しか居なければ1体だけ許容）
  for (const role of ALWAYS_ROLES) takeRole(role);
  for (const role of cat.want) {
    if (picked.length >= maxMembers) break;
    takeRoleWithFallback(role);
  }
  // 穴埋め: まだ枠があれば、軽い順・重いローカル上限を尊重して足す
  if (picked.length < Math.min(2, availableLabels.length)) {
    const rest = availableLabels
      .filter((l) => !picked.includes(l))
      .sort((a, b) => weightOf(a) - weightOf(b));
    for (const label of rest) {
      if (picked.length >= maxMembers) break;
      if (isHeavy(label) && heavyCount >= MAX_HEAVY_LOCAL) continue;
      picked.push(label);
      if (isHeavy(label)) heavyCount++;
    }
  }
  return picked.slice(0, Math.max(maxMembers, ALWAYS_ROLES.length));
}

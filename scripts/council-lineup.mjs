/**
 * 会議メンバー名簿（クラウドのみ。ローカルOllamaは従来通り meeting.mjs 側の
 * MEETING_LOCAL_MODELS/LOCAL_DEFAULT で管理＝ここには入れない）。
 *
 * 2026-07-16 抽出: meeting.mjs にハードコードされていた push(...) 呼び出し列を
 * データ化した（HANDOFF-council-scout-design.md Phase 0）。挙動は変えない
 * リファクタであり、各エントリの日付入りコメントは移設元のものをそのまま保持する
 * （制度的記憶。コメントを消してはならない）。
 *
 * スキーマ:
 *   label:     会議での表示名（例: 'groq/gpt-oss-120b'）
 *   provider:  'groq' | 'gemini' | 'nvidia' | 'cloudflare' | 'openrouter' | 'sambanova' | 'mistral' | 'sakura' | 'anthropic'
 *              実在チェック(verifyLiveModels)の対象グループは 'groq'|'gemini' のみ。
 *   rawId:     プロバイダ側の実モデルID（起動時ライブ実在チェックで /models と突合する用。
 *              空文字なら実在チェック対象外＝素通し）。
 *   apiModel:  実際にAPIへ渡すモデル文字列（rawIdと異なる場合があるため別フィールド。
 *              例: groq/compound は rawId も apiModel も 'groq/compound' で同一）。
 *   opts:      openaiChat/geminiChat への追加パラメータ（reasoning_effort 等）。
 *   timeoutMs: 個別タイムアウト（省略時は各 xxxChat の既定値）。
 *   requires:  このエントリを有効化するのに必要な env キー名の配列（'G'|'N'|'O'|'E'|'CF'|'CF_ACC'|'SN'|'MI'|'SK'）。
 *              meeting.mjs 側で解決済みの真偽フラグと突き合わせて if 判定する。
 *   liveProbe: true なら council-scout が毎日実疎通(chat/completions 1発)を確認する
 *              （2026-07-31追加）。カタログ照合(rawId)では「一覧に存在するが実際は呼べない」
 *              劣化（例: 有料プラン専用化）を検知できないため、その種の事象が実証された
 *              プロバイダにだけ付ける。省略時はfalse相当（カタログ照合のみ）。
 *
 * 【rawIdを空にする場合の必須ルール】(2026-07-31追記):
 * rawId空＝council-scoutのカタログ照合(健康診断)から丸ごと除外される。2026-07-31時点で
 * 17体中9体(53%)がrawId空になっており、その間にnvidia/mistral-large-3-675bのEOL消滅を
 * 8日間検知できなかった実害が出た。今後rawIdを空にする場合は、(a)エントリコメントに
 * 理由を書く、(b)liveProbe:trueで代替監視を付ける、のどちらかを必須とする。
 *
 * 【新規プロバイダ追加時の基本姿勢】(2026-07-31追記・SambaNova採用を機に制定):
 * 1. カード登録不要の無料枠であることを公式ドキュメントで確認してから触る。
 * 2. 実機で2並列以上の200 OKを裏取りしてから採用会議へ（カタログ実在≠呼べる、はglm-5.2で実証済み）。
 * 3. 新規プロバイダのモデルは必ず予備(weight3以上)から入れる。主力(weight1〜2)には最低でも
 *    「7日以上空けた実会議2回でFAILEDゼロ」（gemini-3.5-flash昇格基準の流用）を経ずに置かない。
 * 4. rawId必須（既存ルール）。加えて「カタログに残ったまま課金要求で死ぬ」型があり得る
 *    プロバイダ（プラン自動適用型＝SambaNova・Cloudflare）はliveProbe:true必須。
 *    カタログから消える型（Groq・OpenRouter・NIM）はカタログ照合のみでよい。
 * 5. 同役割の予備に同一プロバイダを重ね積みしない（そのプロバイダが死んだ日に予備が
 *    まとめて消え、冗長化の意味が1体分しかなくなるため）。異なる役割への同一プロバイダ
 *    配置は、両方が予備である限り許容する。
 */
export const LINEUP = [
  { label: 'groq/gpt-oss-120b', provider: 'groq', rawId: 'openai/gpt-oss-120b', apiModel: 'openai/gpt-oss-120b', opts: { reasoning_effort: 'low' }, requires: ['G'] },
  // 2026-08-18 撤去（groq/llama-3.3-70b）: GroqがLlama系を一斉廃止し404（同日、分類器専任の
  //  llama-3.1-8b-instantも同時に死亡。meeting.mjs classify()の撤去コメント参照）。
  //  fast役のweight1主力だったため、死んだままLINEUPに残るとfast役プールの先頭に座り
  //  毎回選ばれて必ず失敗する「死に枠が席を先取りする」kimi-k2.7-code型の構造になる。
  //  verifyLiveModels（groqはカタログ照合対象）が起動時に除外するため平常時の実害は
  //  抑えられていたが、/modelsの取得に失敗した日はnull=素通しで死に枠が復活する
  //  （fail-open）ため、エントリ自体を撤去する。
  //  役割の穴: fast役の後継はlocal/qwen3.5:9b（VRAM100%格納・2回目以降2.0〜2.4秒・
  //  レート制限なしを実測して採用）。Ollama停止時はROLE_FALLBACK fast→["generalist"]
  //  （2026-07-04追加）が別プロバイダで代行する。
  //  roleOfの"llama-3.3"→fast判定行は温存（mistral-large行の前例。LINEUPに該当labelが
  //  無ければ発火しない無害な行で、Llama系が復活した際そのまま効く。同行の"groq"判定は
  //  groq新顔のフォールスルー受け皿として現役のため、行ごと消してはならない）。
  //  meeting.mjs ②統合のpriority配列からも同時に撤去した（cloudflare/glm-5.2撤去
  //  (2026-08-13)と同じ「findが永久に外れる死に要素」化を防ぐため）。

  // 2026-06-22 追加（実機で応答確認済み・無料枠）:
  //  - qwen3-32b: thinking付き推論モデル → 批判(critic)。ローカル deepseek の重さ無しで鋭い批判が出せる。
  //  - llama-4-scout: 軽快な新顔 → 速い視点(fast)。
  // ※ groq/kimi-k2 は同日プローブで access 無し（未開放/要申請）→ 不採用。
  //
  // 2026-07-23 撤去（上の2体・qwen3-32b / llama-4-scout）:
  //   council-scout が 07-20 に Groq カタログから消滅を検知し、07-22・07-23 と3日連続で
  //   不在＋プローブ 404。groq の /models 件数も 17→15 と、ちょうどこの2体分だけ減っている。
  //   一時障害ではなく Groq 側の提供終了と判断し、会議を回さず手動で撤去した。
  //   役割の穴: critic 6→5（層が厚く問題なし）／ fast 2→1（groq/llama-3.3-70b のみ）。
  //   fast が単一プロバイダ依存になるが、council-roles の ROLE_FALLBACK fast:["generalist"]
  //   （2026-07-04 追加）が別プロバイダで代行するため会議は成立する。
  //   復活したら council-scout が「新着候補」として拾うので、その時に再採用を検討する。

  // 2026-07-01 追加（司令塔Claudeがライブ /models で実在裏取り）:
  //  - groq/compound: Web検索を内蔵したエージェント型（Groq無料枠）。fact裏取りの「会議内で最新を取りに行く」担当。
  //    エージェント型ゆえ通常チャットより遅い/長い → タイムアウトを広め(150s)に。役割は roleOf で generalist。
  //  - groq/compound-mini: その速い版。軽い fact 確認向け。
  //  ※ 同日、会議が推した "Mistral-7B-Instruct" / "Llama-3-8b-Instruct" は Groq のライブ一覧に無く【幻覚】→ 不採用。
  //
  // 2026-08-16 撤去（上の2体・compound / compound-mini）: council/*.json 84件の実績解析で発覚。
  //   ★実績: compound は 9回召集され 9回とも HTTP 413 Request Entity Too Large で失敗（成功ゼロ）。
  //     compound-mini は1回召集され429。＝会議に呼ぶたびに必ず落ちる死に枠だった。
  //   ★413は入力サイズを絞っても避けられない: 本日の実機プローブで「あ」×1200字は200、
  //     一方 council に残る実問い1231字は413で再現した。compoundはWeb検索・エージェント展開を
  //     内部で行うため、実効リクエスト量が呼ぶ側から制御不能。「digestを渡さない配置」でも救えない。
  //   ★成功しても害がある: compound系のエラー原文が "Rate limit reached for model
  //     `openai/gpt-oss-120b` ... TPM: Limit 8000" ＝ compound を呼ぶこと自体が、批判役主力かつ
  //     統合役筆頭である gpt-oss-120b の分あたり8000トークンを食う（心臓の酸素を吸う枠だった）。
  //   ★存在理由が発火していない: 採用目的の fact カテゴリは84会議で0回（design 56 / code 16 /
  //     general 5 / writing 2）。「会議内で最新を取りに行く」担当として一度も出番が無かった。
  //   ★weight1のため4経路の先頭に座る地雷だった: weightOfのどの分岐にも掛からず既定1になるため、
  //     (a)generalistプールの先頭＝ROLE_FALLBACK(lead→generalist)が発動するたび必ず選ばれる
  //     （実際7月上旬のOllama停止時にこの経路で召集され413を量産した）、(b)敗者復活の候補
  //     (weightOf<=2)、(c)swapToCloudのanyCloud先頭圏、(d)2体目批判役のfail-open側。
  //   役割の穴: generalist は gemini-2.5-flash(weight1) が先頭に繰り上がり健全。
  //     fact カテゴリの want は generalist/fast/lead で、いずれも他メンバーが埋める。
  //   再採用の条件: 会議メンバーとしては永久に不適（長文の問いで413が本質的・TPMを
  //     gpt-oss-120bと共有）。使うなら classifierOnly と同型の「会議外・短文専用のfact確認
  //     ツール」として別枠で。目安は問い数百字以下で実測413ゼロを2回確認してから。
  //   roleOf の "compound"→generalist 判定行は削除しない（mistral-large行の前例に倣う。
  //     LINEUPに該当labelが無ければ発火しない無害な行）。

  // 2026-06-25 追加（会議ハーネス自身で採否を合議→司令塔Claudeが実機裏取り）:
  //  - qwen3系27b: Groq の thinking 系。発散(diverge)担当。<think>…</think>付きで返すことがあるが
  //    openaiChat 側の stripThinking で除去され本文だけが会議に乗る（2026-08-27時点の3.8は無し）。
  // 2026-08-27 世代交代（qwen3.6-27b → qwen3.8-27b）: 同一プロバイダ・同一役割の後継が出たので
  //  「足す」のではなく「入れ替える」。足すと diverge が groq 2体になり恒久ルール5(同役に同一
  //  プロバイダを積まない)に反するうえ、新顔がweight1で既存主力を押しのけるだけになるため。
  //  実測(本番と同じ /openai/v1/chat/completions・2並列を3回):
  //    3.8 → 272〜455ms・<think>なし   3.6 → 1291〜1875ms・毎回<think>あり
  //  ＝**4〜6倍速く、思考タグに出力予算を食われない**。発散役の実プロンプトでも
  //  3.8は276msで即答し着眼も奇抜だった(3.6は3057msかけて<think>が出力を占有)。
  //  <think>はstripThinkingで除去されるので害はないが、除去される文字にトークンを
  //  払っている分だけ無駄。会議は並列なので1体の遅さが全体の律速になる。
  //  旧: { label: 'groq/qwen3.6-27b', rawId/apiModel: 'qwen/qwen3.6-27b' }（2026-06-25採用）
  //  ※ 会議は「llama-3.3-70b-instant」を批判/速い視点に推したが【実在しない幻覚】。70Bは -versatile のみ。
  //    8B級の -instant は llama-3.1-8b-instant だけ（実機で確認）。幻覚IDは採用しない。
  // ★2026-09-06 opts に max_tokens:800 を追加（既定1600では構造的に落ちる）:
  //  実会議で diverge 役として 429 で失敗し、原文が
  //  "Request too large ... on output tokens per minute" だった。
  //  ★この429は「枠の使い切り」ではなく**1リクエストが上限を超えている**型で、
  //   待っても直らない。実測: max_tokens=1600 → 429 / 800 → 200 / 400 → 429(枠切れ)。
  //   ＝同じ429でも "Request too large"(構造) と "Rate limit reached"(一時) は別物。
  //   前者はエントリ側で絞れば直り、後者は待てば戻る。混同して撤去してはならない。
  //  発散役の出力は「2行×2案」程度なので800で足りる（実プロンプト3回すべて200・len102〜131）。
  //  openaiChat は body に ...extra(=opts) を後置き展開するので、ここの指定が既定1600を上書きする。
  { label: 'groq/qwen3.8-27b', provider: 'groq', rawId: 'qwen/qwen3.8-27b', apiModel: 'qwen/qwen3.8-27b', opts: { max_tokens: 800 }, requires: ['G'] },

  // 2026-07-04 追加（実機 /models 取得で新顔確認・weightOf で予備(weight3)に格下げ）:
  //  - gpt-oss-20b: gpt-oss-120b の軽量版。Ollama停止時に diverge-alt(ローカルgpt-oss:20b専任)が
  //    消滅する穴を、クラウド版で塞ぐための予備。正規のgpt-oss-120b(weight1)は絶対に食わない。
  { label: 'groq/gpt-oss-20b', provider: 'groq', rawId: 'openai/gpt-oss-20b', apiModel: 'openai/gpt-oss-20b', opts: { reasoning_effort: 'low' }, requires: ['G'] },

  // 2026-08-25 追加（diverge-alt役の単騎解消）:
  //  diverge-alt役は上のgroq/gpt-oss-20bの単騎で、groqが落ちると役ごと消えていた。
  //  実測(本番と同じ /ai/v1/ 経由・2並列): 200 OK / 6025ms・7070ms。恒久ルール2充足。
  //  同役はgroq+cloudflareの2社構成となり恒久ルール5も充足。
  //  ★同系統(gpt-oss-20b)をあえて重ねる: 2026-08-13にopenrouter版を「groqと系統が重複」
  //   として見送った経緯があるが、今回は目的が違う——狙いは頭脳の多様化ではなく
  //   **groq障害時に役が消えるのを防ぐ経路の冗長化**。系統が同じでもプロバイダが別なら
  //   その目的は達成される（[[council-llm-lineup-upgrade]]の「経路の冗長化と頭脳の多様化は
  //   別物」という気づきと同じ整理）。
  //  ★groq/gpt-oss-safeguard-20b は不採用: 実測は速い(967ms/1828ms)が同じgroqのため、
  //   groq全滅時に共倒れして冗長化の目的を果たさない（恒久ルール5違反）。速さより経路分散。
  //  ラベルは 'cloudflare/gpt-oss-20b' 必須: 'oss-20b' 等に略すとroleOfがgeneralist誤判定する
  //  （roleOfは部分一致・先勝ちのため。実行検証済み）。
  // ★2026-10-17 opts を実測で決めた（推論モデルが本番の上限 max_tokens 1600 を推論で使い切り、最終回答に至らない問題）:
  //   実会議(COUNCIL_FULL・本番と同じコードパス)で、本文が空・finish_reason=length の reasoning を回答に採用していたため、
  //   日報の成績では「失敗0%」に見えていた（実際は推論の独白が回答になっていた）。meeting.mjs 側で正直に失敗として数えるよう直した。
  //   この枠: 既定は 9570ms・finish=length・推論4700字・本文0字 → reasoning_effort:'low' で 4415ms・finish=stop・702トークン・本文978字（groq/gpt-oss-20b と同じ設定）。
  //   他の変種(chat_template_kwargs / enable_thinking / reasoning.effort)は効かなかった（いずれも finish=length）。
  { label: 'cloudflare/gpt-oss-20b', provider: 'cloudflare', rawId: '@cf/openai/gpt-oss-20b', apiModel: '@cf/openai/gpt-oss-20b', opts: { reasoning_effort: 'low' }, timeoutMs: 60000, requires: ['CF', 'CF_ACC'], liveProbe: true },

  // ★2026-09-03 追加（fast役のクラウド不在を解消＋Llama系0体の是正）:
  //  それまで **fast役はクラウドに1体も居らず**、ローカル local/qwen3.5:9b の単騎だった。
  //  Ollamaが止まっている環境では ROLE_FALLBACK(fast→generalist) で代替されるため会議は
  //  成立するが、「速い視点」という役割そのものは消えていた＝PC依存の穴。
  //  同時に系譜の偏りも是正する: 採用16体の内訳は OpenAI-oss/Qwen/NVIDIA/Mistral 各3・
  //  Google2・Zhipu1・DeepSeek1 で **Llama系が0体**だった。会議は同じ間違い方をする
  //  モデルを増やしても意味がないので、系譜の多様性は冗長化と同じくらい重要。
  //  実測(本番と同じ /ai/v1/ 経由・2並列): 200 OK / 1670ms・3511ms。
  //  fast役の実プロンプト(要約)でも 1391〜2218ms で的確に3行要約した。
  //  恒久ルール2(2並列200 OK)充足。weightは"cloudflare"判定で自動4(reserve層)＝
  //  ローカルqwen3.5:9bが健在な平常時は選ばれず、Ollama停止時にだけ浮上する。
  //  ★同日に測った他のCF候補は見送り（いずれも2並列200だが本エントリより遅い）:
  //   @cf/openai/gpt-oss-120b 7472/8444ms（criticは既に4体で足りている）、
  //   @cf/mistralai/mistral-small-3.1-24b 11352/8103ms、@cf/google/gemma-4-26b 9046/7610ms。
  //  ラベルは 'cloudflare/llama-3.3-70b' 必須: roleOfの"llama-3.3"→fast判定に一致させる
  //  （2026-08-18のgroq/llama-3.3-70b撤去時に「復活したらそのまま効く」として温存した行が、
  //   ここで実際に効く。コメントで残した判定行が後日に効いた実例）。
  { label: 'cloudflare/llama-3.3-70b', provider: 'cloudflare', rawId: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', apiModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', opts: {}, timeoutMs: 60000, requires: ['CF', 'CF_ACC'], liveProbe: true },

  // Cloudflare Workers AI（2026-06-27 実機で 200＋本文を裏取りして採用。X 一覧は鵜呑みにせず叩いて確認）。
  //  - 採用基準: 会議に「無い能力」を足すものだけ。gpt-oss-120b / llama-3.3-70b は Groq 等で既出なので CF では足さない。
  //  - nemotron-3-120b: どこにも無い大型の別頭脳 → 汎用(generalist)。/ai/models/search で実在確認済み。
  //  ※ いずれも openaiChat 流用可（OpenAI互換）。役割は council-roles の roleOf が label から自動付与。
  //  2026-06-27実機確認: 会議の並列実負荷でFAILEDしやすい→ weightOf で reserve層(weight4)に格下げ済み。
  //  timeout はここで明示（nemotronは61秒成功実績があるため45秒では誤殺するので90秒）。
  //  2026-07-31: rawIdをapiModelと同値で埋めた（従来空だったため健康診断の対象外になっていた）。
  //  CFの/ai/models/searchは実測で毎日安定取得できており、素通しにする理由が既に消えている。
  //  liveProbe:true も付与（下記glm-5.2/kimi-k2.7-codeの有料化発覚を受け、カタログ照合だけでは
  //  検知できない「一覧に存在するが無料枠では呼べない」劣化を実疎通で毎日確認する）。
  // ★2026-10-28 記録: 統合(入力1万字超)で推論が上限を使い切り本文なし(finish=length)。max_tokens 3000 も試したが
  //   推論が3304字→9145字に伸びただけで答えに届かず、効果なしのため戻した。統合の順番を gemini-2.5-flash の後ろへ回して対処（meeting.mjs）。
  // ★2026-11-26 撤去: Cloudflare 側で 2026-11-20 に廃止（410 "Model has been deprecated"・council-trial 実測）。
  //  旧: { label: 'cloudflare/nemotron-120b', rawId/apiModel: '@cf/nvidia/nemotron-3-120b-a12b', timeoutMs: 90000 }（2026-06-27採用）

  // 2026-06-27 追加 → 2026-07-31 撤去（cloudflare/glm-5.2, cloudflare/kimi-k2.7-code）:
  //   実機でCloudflare Workers AI /ai/v1/chat/completions を叩いたところ両モデルとも
  //   "AiError: Model is not available on the Workers Free plan: This model requires a
  //   Workers Paid plan." で401/403。モデルカタログ(/ai/models/search)には今も両方
  //   載っており、rawId空(=健康診断対象外)だったためcouncil-scoutは「消滅疑いなし」と
  //   誤診断し続けていた。カタログ照合では原理的に検知不可能な劣化パターン（有料プラン
  //   専用化）であり、これがliveProbe機構(上記)を新設した直接の動機。
  //   役割の穴: glm-5.2(critic)は同役割・同プロバイダの glm-4.7-flash が無料枠で稼働中
  //   →実質的な後退なし。kimi-k2.7-code(implement)はローカルqwen2.5-coder:14bのみが残るが、
  //   weightOfでCF勢(weight4)がローカル(weight5)より軽く扱われていたため、撤去前は
  //   codeカテゴリのimplement枠を死んだkimiが毎回先取りしFAILEDさせていた（現在進行形の実害）。
  //   Ollama停止時はROLE_FALLBACK(implement→fast→generalist)が代打するため会議は成立する。
  //   復活検知は不可: 撤去後もCFカタログに残り続けるため、差分ベースのscoutは二度と
  //   「新着候補」として拾わない。無料化に気づいたら `node scripts/scout-models.mjs
  //   --probe-only @cf/zai-org/glm-5.2 --provider cloudflare` 等で手動裏取りしてから再採用会議へ。

  // 2026-07-04 追加: glm-5.2(不安定)の軽量flash版。並列実負荷での安定性トライアル中。
  // トライアル判定: QUALITY会議2回でFAILEDゼロ→glm-5.2を撤去して一本化。1回でもFAILEDなら本モデルを撤去。
  // 実IDは /ai/models/search で実機確認済み(@cf/zai-org/glm-4.7-flash)。単発疎通は200 OK確認済み。
  // 2026-07-31: glm-5.2が有料化により強制撤去されたため、このモデルがcritic役の一本に
  // 確定した（トライアル判定は事実上「合格」で終了）。rawId埋め＋liveProbe追加は上記と同じ理由。
  // ★2026-10-17 入れ替え（cloudflare/glm-4.7-flash → cloudflare/deepseek-v4-pro-0813・同プロバイダ/同役割critic/同weight4）:
  //  足すのではなく【入れ替え】（同プロバイダ・同役割の予備を重ねない恒久ルール5に触れない）。
  //  実測A: 実会議(COUNCIL_FULL=1・本番と同じ meeting.mjs のコードパス・20体)で glm-4.7-flash の「回答」は
  //   推論の独白だった（先頭が "1.  **Analyze the Request:** ..."・5975字・42670ms）。content が空で
  //   reasoning を回答に採用する経路（openaiChat）が、最終回答に至る前の思考メモをそのまま会議に流していた。
  //   同じ会議の nvidia/deepseek-v4.1-flash も独白（"We need answer in Japanese..."・5898字・105759ms）。
  //   ★この経路の修正は meeting.mjs 側にも入れた（本文が空で finish_reason=length の reasoning は採用しない＝正直に失敗にする）。
  //  実測B（同じ設計判断・本番と同じ指示文・2並列・max_tokens 4000・2026-10-17）:
  //   cloudflare/deepseek-v4-pro-0813 → 21517ms / 26752ms・finish=stop・1106/1658トークン・4見出しを守る。
  //    ★ただし2回に1回は content が空で reasoning のみ(finish=stop)＝不安定。opts.max_tokens を3000に上げて余裕を持たせた。
  //   cloudflare/glm-4.7-flash(旧) → 56021ms(推論で4000を使い切り本文空) / 31532ms(3566トークンでやっと回答)＝遅く不安定。
  //  ★不採用（同条件の実測。"新しい＝使える"ではない）:
  //   - cloudflare/glm-5.3・kimi-k2.6・deepseek-v4-flash-0731: max_tokens 4000でも推論で使い切り本文が空（66〜81秒）。
  //   - gemini-4-argon・gemini-3.1-pro-preview: 429（無料枠にquota無し・恒久ルール1違反）。
  //   - mistral-medium-3.5: 429（Mistral無料枠は全モデル同じ上限に当たる）。
  //   - openrouter/thinkingmachines/inkling:free: 403「agentic harnesses専用」＝API経由では使えない。
  //   - nvidia/moonshotai/kimi-k2.6: 404（このアカウントでは未提供）。nvidia/z-ai/glm-5.3: 157秒で上限・タイムアウト。
  //  昇格基準は新規予備と同じ: 7日以上空けた実会議2回でFAILEDゼロなら正規化。降格基準: weight4のまま据え置き。
  //  旧: { label: 'cloudflare/glm-4.7-flash', rawId/apiModel: '@cf/zai-org/glm-4.7-flash', timeoutMs: 60000 }（2026-07-04採用）
  // ★2026-10-17 追補（上の入れ替えの設定）: 既定・reasoning_effort=low・enable_thinking=false(直下)・reasoning.effort=low は
  //   いずれも推論で1600を使い切り finish=length・本文0字（max_tokens 3000でも実会議で上限に当たる回があった）。
  //   chat_template_kwargs.enable_thinking=false だけが finish=stop・1045トークン・本文1624字・推論0字・20310ms。
  //   ★推論を切って直接答えさせる設定（深い推論は捨てる）。max_tokens は余裕を見て2400。
  // ★2026-10-28 世代交代（cloudflare/deepseek-v4-pro-0813 → cloudflare/deepseek-v4.1-flash-1017・同プロバイダ/同役割critic/同weight4）:
  //  本人指示「会議に使うLLMモデルのメンバーを最新のものにして」。足さずに【入れ替え】（恒久ルール5）。
  //  1017 は 2026-10-19 に Workers AI へ追加（developers.cloudflare.com/changelog/post/2026-10-19-deepseek-v4.1-flash-workers-ai/）。
  //  実測（りんくのPC・本番と同じ /ai/v1/chat/completions・buildSystem の critic system・日本語の設計お題・
  //   temperature 0.6・2並列×2回・2026-10-28 10:28〜10:46 JST）:
  //   v4.1-flash-1017 + enable_thinking:false + max_tokens 2400 → 200×4・5.5〜8.4秒・finish=stop×4・本文581〜818字・推論0字・日本語84〜88%・(0)〜(3)の型どおり
  //   v4-pro-0813（旧・同設定）                                  → 200×4・9.8〜15.9秒・finish=stop×4・本文579〜879字
  //   ＝中身は同等で約2倍速い。usage.neurons も 50〜89 と軽い（v4-pro 既定は654〜714）。
  //   ★enable_thinking:false は必須: 既定（推論あり）だと max_tokens 1600 を推論で使い切り本文0字（finish=length×4）。
  //  ★同日に試して不採用にした新顔（同条件。"新しい＝使える"ではない）:
  //   - @cf/qwen/qwen3.8-27b（low+3000）: 内容は今の qwen3-30b より良いが 36〜58秒、60秒で1本時間切れ。
  //     08-25 の「2本目だけ76秒」と同じ傾向が続いている。今の qwen3-30b は同条件で 8.9〜10.9秒・stop×4 で健全なので据え置き。
  //   - @cf/openai/gpt-oss-120b: 2並列の2本目が「!!!!…」を1600字出して壊れる回が2回、お題の誤読が1回。
  //   - @cf/moonshotai/kimi-k2.7-code: 403 は出なくなった（無料で呼べる）が、1600では推論で上限を使い切り本文0字×4。neurons 594〜687/回と重い。
  //   - @cf/zai-org/glm-5.3・nvidia minimax-m3.1-flash・nvidia step-5-preview: 1600では本文0字（finish=length）。step-5 は1本150秒で時間切れ。
  //   - gemini-3.8-flash: 3回・計6本とも 503「high demand」か時間切れ（採用中の 3.7-flash も同時刻に全滅＝今日は判定不能）。
  //   - nvidia/nemotron-3.5-bolt-e4b: 短い疎通 200/441ms のみ（4B の小型。本番条件は未試験）。
  //  昇格基準は新規予備と同じ: 7日以上空けた実会議2回でFAILEDゼロなら正規化。
  //  旧: { label: 'cloudflare/deepseek-v4-pro', rawId/apiModel: '@cf/deepseek-ai/deepseek-v4-pro-0813', opts: { chat_template_kwargs: { enable_thinking: false }, max_tokens: 2400 } }（2026-10-17採用）
  { label: 'cloudflare/deepseek-v4.1-flash', provider: 'cloudflare', rawId: '@cf/deepseek-ai/deepseek-v4.1-flash-1017', apiModel: '@cf/deepseek-ai/deepseek-v4.1-flash-1017', opts: { chat_template_kwargs: { enable_thinking: false }, max_tokens: 2400 }, timeoutMs: 90000, requires: ['CF', 'CF_ACC'], liveProbe: true },

  // 2026-06-?? 追加 → 2026-07-31 撤去（nvidia/qwen3.5-122b）:
  //   本改修でrawIdを空('')からapiModelと同値('qwen/qwen3.5-122b-a10b')に埋め、
  //   council-scoutの健康診断が初めて機能した結果、実行直後にカタログ不在を検知
  //   （adoptedHealthに`nvidia:qwen/qwen3.5-122b-a10b`のmissingStreak=1が記録された）。
  //   念のため実機で直接叩いて確認したところ HTTP 410 Gone（mistral-large-3-675bと
  //   同一のEOLパターン）。NIM現行モデル一覧(102件)にも不在。復活の見込みなし。
  //   役割の穴: diverge役はgroq/qwen3.6-27b・ローカルqwen3.5:9b/qwen3:14bが健在で
  //   問題なし。もともとweight2(NIM不安定枠)の予備的な位置づけだったため実害は小さい。
  //   rawId空のまま8日以上放置されていれば同じくmistral-large型の長期未検知になっていた
  //   （rawId全数埋めの効果を初回実行で即座に実証した事例として記録）。

  // 2026-08-25 追加（diverge役の単騎解消）:
  //  当時のdiverge役はクラウドではgroq/qwen3.6-27bの単騎で、groqが落ちるとローカル頼みだった
  //  （critic4・lead3・generalist3に対しdiverge1）。本エントリはその2枚目。
  //  実測(本番と同じ /ai/v1/chat/completions 経由・2並列): 200 OK / 1933ms・2558ms＝恒久ルール2充足。
  //  恒久ルール5(同一プロバイダを同役の予備に積まない)も充足: diverge役は groq + cloudflare の2社構成。
  //  ★不採用にした対抗馬 @cf/qwen/qwen3.8-27b: 内容の質は本モデルより明確に上（「前提を一度壊す」
  //   「予算10倍/10分の1」など発散役として的確な着眼を返した）が、2並列の2本目が 76,497ms＝1分超。
  //   会議は複数モデルを並列で回すため1体の停滞が全体を止める。質より安定を採った。
  //   なお /ai/run/ で叩くと本モデルより3倍遅い程度に見えるが、本番経路では桁違いに悪化する——
  //   ★エンドポイントを本番と揃えずに採否を判断してはならない（/ai/run/ と /ai/v1/ で挙動が違う）。
  //  weightは既存の"cloudflare"判定により自動でweight4（reserve層）＝新顔を予備から入れる
  //  恒久ルール3と一致するため個別の重み付けは足さない（weightOfに例外行を増やさない）。
  //  つまり平常時はgroq/qwen3.6-27b(weight1)が選ばれ、本エントリはgroqが落ちた時だけ浮上する。
  //  rawId=apiModelなのでcouncil-scoutの健康診断とliveProbeの対象に入る。
  // ★2026-10-17 opts を実測で決めた（推論モデルが本番の上限 max_tokens 1600 を推論で使い切り、最終回答に至らない問題）:
  //   実会議(COUNCIL_FULL・本番と同じコードパス)で、本文が空・finish_reason=length の reasoning を回答に採用していたため、
  //   日報の成績では「失敗0%」に見えていた（実際は推論の独白が回答になっていた）。meeting.mjs 側で正直に失敗として数えるよう直した。
  //   この枠: 既定でも収まる回があるが不安定(実会議で推論6855字・finish=length の回あり)。reasoning_effort:'low' で 1006→609トークン・本文は同等(485字)に減った。
  // ★2026-10-17 max_tokens: 3000 を追加: reasoning_effort:'low' でも実会議で推論6855字・finish=length に当たる回があった(3回中2回)。余裕を持たせる。
  // ★2026-11-26 撤去: Cloudflare 側で 2026-11-20 に廃止（410 "Model has been deprecated"・council-trial 実測）。
  //  旧: { label: 'cloudflare/qwen3-30b-a3b', rawId/apiModel: '@cf/qwen/qwen3-30b-a3b-fp8', opts: { reasoning_effort: 'low', max_tokens: 3000 } }（2026-07-?? 採用）
  // ★2026-11-26 後継（diverge の予備 weight4＝"cloudflare" の既定）: @cf/qwen/qwen3.8-27b。上で「2並列の2本目が76秒」で見送った対抗馬。
  //  実測（scripts/council-trial.mjs・本番と同じ max_tokens 1600 / temperature 0.6・りんくのPC・11/26・3回ずつ）:
  //   - 既定（推論あり）: 0/3＝推論で上限を使い切り本文0字（34〜74秒）。
  //   - chat_template_kwargs.enable_thinking=false: 3/3 OK・15.0/33.7/37.8秒・本文874/1130/1048字。→ これで採用。
  //  Workers Paid 専用ではない（/ai/models/search の properties に require_workers_paid が無い）。
  //  diverge は groq/qwen3.8-27b（w1）と同じ系譜だが、groq が枯れた日の別プロバイダの受け皿という役目（qwen3-30b と同じ位置）。
  //  timeoutMs 90000: 本番条件で最大38秒、以前は2並列で76秒の回があったため。
  { label: 'cloudflare/qwen3.8-27b', provider: 'cloudflare', rawId: '@cf/qwen/qwen3.8-27b', apiModel: '@cf/qwen/qwen3.8-27b', opts: { chat_template_kwargs: { enable_thinking: false } }, timeoutMs: 90000, requires: ['CF', 'CF_ACC'], liveProbe: true },

  // 2026-07-14 追加 → 2026-07-23 EOL（nvidia/mistral-large-3-675b）:
  //   会議のlead(統括)枠が従来local/gemma4(8B)頼みで全役割中最弱だった穴を埋める本命として
  //   採用したが、NVIDIA側が2026-07-23T09:00:00Zに正式にEOL(提供終了)。実機で叩くと
  //   HTTP 410 "has reached its end of life ... and is no longer available"。NIMの現行
  //   モデル一覧からも完全に消滅済み(復活の見込みなし＝メンテ落ちでなく提供終了宣言のため)。
  //   rawIdが空だったため council-scout のカタログ照合が効かず、発覚が2026-07-31まで
  //   8日遅れた。これがrawId全数埋めルール(このファイル冒頭)を新設した最大の動機。
  //   lead役の後継: 同時に予備採用していた nemotron-3-ultra-550b を正規(weight2)に格上げ
  //   （council-roles.mjs weightOf 参照）。roleOfの"mistral-large"判定行は削除しない
  //   （mistral-large-2系など将来の同名系統モデル採用時にそのまま効く無害な行のため）。
  //  - nemotron-3-ultra-550b: 550BのNVIDIA自社大型。lead正規(weight2、2026-07-31格上げ)。
  //  - deepseek-v4-pro: 実測5〜15秒とやや遅いが並列会議では律速にならない。criticの予備(weight3)。
  //    ※ nvidia/llama-3.1-nemotron-ultra-253b-v1 は404で現在アクセス不可・採用禁止。
  //   2026-07-31: rawIdをapiModelと同値で埋めた（NVIDIA NIMのカタログ取得自体は毎日
  //   安定成功しているため、rawId空にしていたことに合理的理由が無かった）。
  // 2026-08-13: timeoutMs: 90000 を撤去し openaiChat の既定(150秒)に委ねる。
  //  実測(150秒制限で単発5回): 69592ms / 104469ms / 88884ms / 52025ms / 150秒超abort。
  //  ＝旧90秒制限では5回中2回がFAILED、うち1回(88884ms)は1.1秒差の薄氷だった。
  //  COUNCIL_QUALITY=1の実会議でも「[FAILED: This operation was aborted]」が実際に発生し、
  //  修正後の会議では103999msで成功＝旧制限なら確実に落ちていた回を拾えている。
  //  ただし150秒でも5回に1回は落ちる＝このモデルは本質的に不安定で、タイムアウト延長は
  //  「落ちる頻度を2/5から1/5に減らす」改善であって根治ではない（根治するならlead役の
  //  振替か、敗者復活の発動条件見直しが必要。本コミットの範囲外）。leadは会議で最も地頭の要る
  //  統括役であり、しかもmeeting.mjsの敗者復活は「有効回答が3体未満」でしか発動しないため、
  //  5体中leadだけが落ちた会議(有効4体)では何の救済も働かない＝最も重要な1票が無言で欠ける。
  //  90秒は既定150秒より厳しい自己制限であり、この縛りは自傷だった（他のNIMエントリは
  //  timeoutMs無指定で既定150秒に委ねている）。weightOfのNIM「やや不安定枠」(weight2)の
  //  扱いは従来どおり変更しない——遅さの評価と、遅い時に殺すかどうかは別の判断。
  //
  // ★2026-09-23 実測更新（2026-08-25の保守計画の前提が古くなっていたので上書きする）:
  //  当時の計画は「現行メンバーの失敗は84件中1件(HTTP 503・再発なし)、timeoutはゼロ＝
  //  測定された問題が無い」と書いてメンバー入替を「やらないこと」に入れていた。**再発している。**
  //  全記録の実測: **17失敗/54発言 (31%)**、内容は一貫して `HTTP 503 Service temporarily overloaded`。
  //  ★CFトークン取り違え修正(09-16)より後だけに絞っても **4失敗/14発言 (29%)** で改善していない
  //   （同時期の cloudflare/gpt-oss-20b は 0失敗/12発言＝あちらの401は完全に解消済み。
  //     つまりこの503は「あの事故の残り」ではなく、このモデル固有の継続的な不安定さ）。
  //  timeoutが0件なのは当時のまま（＝タイムアウト延長の判断は正しかった。問題は別）。
  //  ★それでも今は撤去しない: 503は容量枯渇型で402/403の課金要求ではない（据え置き基準どおり）。
  //   かつ lead は nvidia + openrouter×2 の3経路が生存しており、落ちた回は openrouter 版が代打に入る。
  //  ★次に判断が変わる条件（これを満たしたら lead の主力入替を検討する）:
  //   (a) openrouter 版の :free スラッグがカタログから消える（＝代打が無くなる）
  //   (b) 09-17以降の失敗率が50%を超える（半分落ちるなら主力の意味がない）
  //   (c) 503 が 402/403 の課金要求に変わる
  //  ★★2026-09-26 再測定の結果: **改善している。据え置きで正しい。**
  //    全記録 27%(18/66) ／ **09-17以降 19%(5/26)** ／ **直近3日 8%(1/12)**。
  //    09-23時点の29%から下がっており、条件(b)には達していない（(a)(c)も未該当）。
  //    ★09-23に「31%は高い」と感じて撤去へ動いていたら、改善中のモデルを外していた。
  //     **日数や1回の測定で動かず、条件を数字で決めて測り直す**——これがこの節の価値。
  //     次も同じ3区間（全記録／09-17以降／直近3日）で測ること。
  //  ★数え方: `council/**/*.json` の `rounds` は **dict(`{routed:[...]}`)** であって配列ではない。
  //   配列として回すと key 文字列 'routed' を拾って**全件0件に見える**（2026-09-23に実際に踏んだ）。
  // ★★2026-12-05 推論オフにした（chat_template_kwargs.enable_thinking=false）。本文空の FAILED の根本対策。
  //  症状: 実会議 11/29〜12/04 の16回中4回が「reasoning-only (finish=length)」＝推論5052〜5683字で上限1600を使い切り、本文0字。
  //  原因: 入力の長さではない（落ちた問いは1786〜4035字、通った問いにも4353字がある）。推論の量が毎回ぶれるのが原因。
  //   実会議と同じ system（buildSystem）・同じ問い（落ちた3会議）・同じ本文（max_tokens 1600 / temperature 0.6）で9回測ると
  //   推論は95〜888トークン（今日は9/9 OK）。上限を4000にすると推論が最大2810トークンまで伸び、76〜132秒（150秒切れの手前）。
  //   ＝推論が上限を越える回が一定の割合で必ず来る。待っても上限を上げても無くならない。
  //  確かめた直し方（同じ3会議の問い・各3回）:
  //   - 推論オフ・上限1600のまま: 9/9 OK・推論0・本文1940〜2073字・26〜45秒（今までと同じ速さ）← 採用
  //   - 推論オフ・上限2400: 9/9 OK だが 37〜73秒に遅くなり、本文が長くなるだけ（6/9 は 2400 でも length）
  //   - 推論あり・上限4000: 5/5 OK だが 76〜132秒＝lead が会議全体の律速になる。不採用
  //  生データ: りんくのPC github/_scratch/council-1205/ultra-*.log（コミットしない）。
  //  戻す条件: 推論オフで本文が浅くなったと統合で分かったとき（そのときは上限を上げるのでなく、推論の量を指定できる設定を探す）。
  // ★2026-12-24 撤去（lead の主力 weight2）: 12/24 の点検で 404「Function '8c5526a6-…': Not found for account」を一斉1回＋3回の 4/4。
  //  同じ鍵で nemotron-3.5-super・lightning・laguna は 200 OK＝鍵の失効ではなく、このモデルの配信先が NVIDIA 側で消えた。
  //  /v1/models の一覧には名前が残っている（一覧に載っていても呼べない）。lead の主力は nvidia/nemotron-3.5-super へ（council-roles.mjs）。
  //  旧: { label: 'nvidia/nemotron-3-ultra-550b', rawId/apiModel: 'nvidia/nemotron-3-ultra-550b-a55b', opts: { chat_template_kwargs: { enable_thinking: false } }, requires: ['N'] }
  //  再採用の条件: 別の日の3回試験で 3/3（推論オフ・上限1600のまま）。
  // 2026-08-21 撤去（nvidia/deepseek-v4-pro・criticの予備weight3）:
  //   実疎通で HTTP 410 Gone。原文 "The model 'deepseek-ai/deepseek-v4-pro' has reached its
  //   end of life on 2026-08-07T09:00:00Z and is no longer available."
  //   ＝2026-08-07にEOL済み。NVIDIAカタログ(103件)にも不在で、残るのは deepseek-v4-flash-0731 のみ。
  //   ★14日間気づけなかった: council-scout が 2026-08-05 を最後に実行されていなかったため
  //     （scoutは手動起動で、HANDOFF設計にある "council:scout" npm script が未追加のまま。
  //      毎日の日課という当初設計が実運用では成立していない）。本コミットで npm script を足す。
  //   役割の穴: critic 5→4。予備は cloudflare/glm-4.7-flash・sambanova/deepseek-v3.1・
  //   mistral/magistral-small の3体が別プロバイダで残るため恒久ルール5(同役割の予備に
  //   同一プロバイダを重ね積みしない)を満たす＝後継の補充はしない。
  //   roleOf/weightOf の "deepseek" 判定行は削除しない（mistral-large行の前例に倣う。
  //   将来 deepseek 系を再採用したときそのまま効く無害な行のため）。

  // ★2026-09-23 追加（criticが生存2体まで痩せた問題の解消・18→19体）:
  //  上の 08-21 撤去メモは「予備が3体(cloudflare/glm-4.7-flash・sambanova/deepseek-v3.1・
  //  mistral/magistral-small)別プロバイダで残るので補充しない」と判断していたが、
  //  **その3体のうち2体が死んだ**。実測(2026-09-23):
  //    sambanova/deepseek-v3.1  … 30日連続 疎通失敗（"high demand"）
  //    mistral/magistral-small  … 14日連続 429（クールダウン6秒後の単発でも429）
  //  結果 critic は **生存2体**（groq/gpt-oss-120b・cloudflare/glm-4.7-flash）まで痩せた。
  //  critic は会議で最も要る役割なので、ここを2体で回すのは薄すぎる＝補充する。
  //  ★08-21に「deepseek判定行を消さない」と決めておいたので、roleOf/weightOfは**無変更**で
  //   この行を足すだけで critic/weight3 に載る（当時の判断がそのまま効いた実例）。
  //  実測(本番と同じ /v1/chat/completions・2並列・統括プロンプト):
  //   **2/2成功 52800ms / 29217ms**、本文は3意見を実際に統合した結論を返した
  //   （速いだけでメタ返答しかしない類ではないことを本文で確認済み＝2026-09-09の教訓）。
  //   比較: 同時測定した現役 nvidia/nemotron-3-ultra-550b は 69372ms / 2935ms で、
  //   **新顔の方が遅い側の実測値は速い**。ただし単発11065ms→2並列52800msと振れるので
  //   「速い枠」とは扱わない＝weight3(予備)のまま据える（恒久ルール3: 新顔は予備から）。
  //  恒久ルール5(同役割の予備に同一プロバイダを重ね積みしない)の確認: critic の生存は
  //   groq・cloudflare の2種で、nvidia は critic に**居ない**ので抵触しない。
  //  ★nvidia枠のlead(nemotron)と同じプロバイダになるが、役割が違うので重ね積みではない。
  //   NVIDIA障害時に critic が groq/cloudflare の2体で残ることは実測の生存表で確認済み。
  // ★2026-10-17 opts を実測で決めた（推論モデルが本番の上限 max_tokens 1600 を推論で使い切り、最終回答に至らない問題）:
  //   実会議(COUNCIL_FULL・本番と同じコードパス)で、本文が空・finish_reason=length の reasoning を回答に採用していたため、
  //   日報の成績では「失敗0%」に見えていた（実際は推論の独白が回答になっていた）。meeting.mjs 側で正直に失敗として数えるよう直した。
  //   この枠: 既定は推論5818字で finish=length（実会議 105759ms・独白5898字が回答になっていた）。
  //   chat_template_kwargs.enable_thinking=false で finish=stop・955トークン・本文1328字・推論0字（ただし NIM の応答が遅く 83589ms）。
  //   reasoning_effort:'low' は効かない（79363ms・finish=length）。enable_thinking 単体 / reasoning.effort は 400（NIMが未対応のパラメータ）。
  // ★2026-10-17 timeoutMs: 90000 を追加: 推論を切っても NIM の応答が遅く、実会議(COUNCIL_FULL)で 267243ms（既定150秒のabort後の再試行で完走）。
  //   1体の遅さが会議全体を止める（会議は並列で、律速は最も遅いメンバー）。scout の実疎通と同じ90秒で諦めて失敗として数える（採用基準: 遅さで会議を止める枠は置かない）。
  // ★2026-11-09 timeoutMs 90000→150000: 本番条件の実測で 86.5秒(11/5)・108.9秒(11/9)。90秒だと答えが届く前に打ち切る日が出る。
  //  150秒は openaiChat の既定と同じ。並列会議の律速は lead(nemotron-3-ultra・実測30〜104秒)なので全体は遅くならない。
  // ★2026-11-11 撤去（nvidia/deepseek-v4.1-flash・critic の予備 weight3）:
  //  本番条件の試験(council-trial・りんくのPC・11/11)で 0/2（2回とも120秒タイムアウト）。実会議でも 11/5 の全員集合3回中2回が abort。
  //  150秒に延ばしても届かない日が続く＝席を先取りして失敗するだけの枠になった。critic は groq/gpt-oss-120b(w1) と
  //  cloudflare/deepseek-v4.1-flash(w4・実会議 11/5 で3/3 OK)が残る。roleOf/weightOf の "deepseek-v4" 行は消さない（前例どおり）。
  //  戻す条件: council-trial で3回続けて90秒以内に OK が出たとき。
  //  旧: { label: 'nvidia/deepseek-v4.1-flash', rawId/apiModel: 'deepseek-ai/deepseek-v4.1-flash', opts: { chat_template_kwargs: { enable_thinking: false } }, timeoutMs: 150000 }（2026-09-23採用）

  // ★2026-11-03 追加（会議メンバーを11/3時点の最新へ・generalist の予備 weight3）:
  //  NVIDIA Nemotron 3.5 Super（2026-10-15 公開・120B/12B有効）。名簿の nemotron 系（3-ultra-550b・CF の 3-120b）より新しい世代。
  //  実測（scripts/council-trial.mjs・本番と同じ max_tokens 1600 / temperature 0.6・りんくのPC・11/3 に2回測定）:
  //   推論オフ(enable_thinking=false): 5553ms / 17466ms / 33190ms で3/3 OK（本文569〜895字）。
  //   既定(推論オン): 14823ms EMPTY / 112216ms CUT / 111425ms EMPTY ＝推論で上限を使い切る型。推論オフ必須。
  //  中身: お題（無料枠をログイン済みに1日5回）に「使い捨てアカウント量産でAPI費が膨らむ」を挙げ、
  //   電話番号認証・端末指紋の手順まで書けた（同時に測った名簿メンバーと同等以上）。
  //  ★CF の nemotron-120b は同じ条件で5回中3回 CUT（途中切れ）。その代わりの新しい頭脳として足す。CF 版は統合の最後の砦（meeting.mjs priority）なので今回は撤去しない。
  //  恒久ルール3: 新顔は予備から。label に "nvidia" を含むと weightOf が 2 にするため、council-roles.mjs に "nemotron-3.5"→3 の行を足した。
  //  昇格条件: 7日以上空けた実会議2回で FAILED ゼロ。timeoutMs は NIM の遅さ（33秒実績）を見て90秒。
  { label: 'nvidia/nemotron-3.5-super', provider: 'nvidia', rawId: 'nvidia/nemotron-3.5-super-vl-120b-a12b', apiModel: 'nvidia/nemotron-3.5-super-vl-120b-a12b', opts: { chat_template_kwargs: { enable_thinking: false } }, timeoutMs: 90000, requires: ['N'], liveProbe: true },
  // ★2026-11-05 追加（会議メンバーを11/5時点の最強へ・generalist の予備 weight3）:
  //  NVIDIA Nemotron 3.5 Lightning（30B/3B有効の速い型）。council-roles.mjs の "nemotron-3.5"→3 行がそのまま効く（roles は無変更）。
  //  実測（scripts/council-trial.mjs・本番と同じ max_tokens 1600 / temperature 0.6・りんくのPC・11/5）:
  //   推論オフ(enable_thinking=false): 9638ms / 5614ms / 10834ms で3/3 OK（本文746〜1256字）。
  //   既定(推論オン): 19208ms / 21022ms / 14020ms で3/3 EMPTY ＝推論オフ必須。
  //  中身: 名簿の主力と同じ形（結論→理由→懸念）で答えられた。super(5〜33秒)より速い予備として足す。
  //  昇格条件: 7日以上空けた実会議2回で FAILED ゼロ。
  { label: 'nvidia/nemotron-3.5-lightning', provider: 'nvidia', rawId: 'nvidia/nemotron-3.5-lightning-30b-a3b', apiModel: 'nvidia/nemotron-3.5-lightning-30b-a3b', opts: { chat_template_kwargs: { enable_thinking: false } }, timeoutMs: 90000, requires: ['N'], liveProbe: true },
  // ★2026-11-11 追加（会議メンバーを11/11時点の最新へ・generalist の予備 weight3）:
  //  Google DiffusionGemma 26B（26B/4B有効・拡散型の言語モデル。NVIDIA の無料エンドポイント）。
  //  generalist には nemotron 系が3体（cloudflare/nemotron-120b・nemotron-3.5 super/lightning）居るので、系譜の違う1体を足す。
  //  実測（scripts/council-trial.mjs・本番と同じ max_tokens 1600 / temperature 0.6・りんくのPC・11/11）:
  //   3/3 OK・約7秒・本文約891字・推論オフの指定は不要。中身: お題の弱点を「捨てアカ量産→SMS認証で塞ぐ」まで具体化でき、指摘の質が高かった。
  //  label に "nvidia" を含むので weightOf の "nvidia"→2 に当たる。council-roles.mjs に "diffusiongemma"→3 を足して予備から入れる（恒久ルール3）。
  //  昇格条件: 7日以上空けた実会議2回で FAILED ゼロ。
  // ★2026-11-26 撤去: NVIDIA 側で 2026-11-12 に提供終了（410 "has reached its end of life"・council-trial 実測）。実会議の出番は0回のまま終わった。
  //  旧: { label: 'nvidia/diffusiongemma-26b', rawId/apiModel: 'google/diffusiongemma-26b-a4b-it', timeoutMs: 90000 }（2026-11-11採用）
  // ★2026-11-26 追加（generalist の予備 weight3・diffusiongemma の後の席）: MiniMax M3.1 Flash（NVIDIA の無料エンドポイント）。
  //  MiniMax は名簿のどの系譜とも違う（NVIDIA/Google/Qwen/OpenAI-oss/DeepSeek/Zhipu/Moonshot/Llama のどれでもない）。
  //  実測（りんくのPC・11/26・新しい NVIDIA_API_KEY で。scripts/council-trial.mjs = max_tokens 1600 / temperature 0.6・3回ずつ）:
  //   - 既定（推論あり）: 0/3（120秒切れ・推論だけで本文0・503 "content safety screening is temporarily unavailable"）。
  //   - chat_template_kwargs.enable_thinking=false: 3/3 OK・32.1/50.6/62.3秒・本文802/734/967字。→ これで採用。
  //  遅いので timeoutMs 90000。weightOf に "minimax"→3 を足した（足さないと "nvidia"→2 に落ちる）。
  //  昇格条件: 7日以上空けた実会議2回で FAILED ゼロ。撤去条件: 404/410・402/403（課金の要求）。
  // ★2026-12-22 撤去: 実会議 12/20 で FAILED（出番2回とも失敗・成功0回）。12/22 の試験は一斉1回＋3回の 4/4 とも 120秒切れ（推論オフでも）。
  //  410/402/404 ではないが、席に座るたびに 90秒待って落ちるだけ＝生きている席の邪魔。後の席は kilo/solar-mini-4.5（同じ generalist）。
  //  旧: { label: 'nvidia/minimax-m3.1-flash', rawId/apiModel: 'minimaxai/minimax-m3.1-flash', opts: { chat_template_kwargs: { enable_thinking: false } }, timeoutMs: 90000 }（2026-11-26採用）
  //  再採用の条件: 別の日の3回試験で 3/3 かつ 60秒以内。
  // ★2026-11-29 追加（implement の予備 weight3）: Poolside Laguna XS 2.1（NVIDIA の無料エンドポイント・コード特化）。
  //  implement は cloudflare/qwen2.5-coder-32b（w4）と sakura/kimi-k2.7-code（w3）の2席で、どちらも予備・別系譜を足す価値がある。
  //  Poolside は名簿のどの系譜とも違う。11/26 は NVIDIA の鍵切れ（403）で測れなかった候補。
  //  実測（りんくのPC・11/29・council-trial 本番条件 max_tokens 1600 / temperature 0.6）: 一斉1回＋3回で 4/4・5.2〜10.6秒・本文586〜1,123字・stop。
  //   約2,300字の長い問いでも 2/2（5.6/14.9秒・本文712/719字・stop）。opts なし（推論モデルではない）。
  //  roleOf に "laguna"→implement、weightOf に "laguna"→3 を足した（足さないと generalist／"nvidia"→2 に落ちる）。
  //  昇格条件: 7日以上空けた実会議2回で FAILED ゼロ。撤去条件: 404/410・402/403（課金の要求）。
  { label: 'nvidia/laguna-xs-2.1', provider: 'nvidia', rawId: 'poolside/laguna-xs-2.1', apiModel: 'poolside/laguna-xs-2.1', opts: {}, timeoutMs: 90000, requires: ['N'], liveProbe: true },
  // ★2026-12-29 追加（generalist の予備 weight3）: NVIDIA の qwen/qwen4-35b-a3b。名簿に無い Qwen 4 世代（12/4 公開。無料一覧に出たのはここが初）。
  //  実測（りんくのPC・12/29・本番条件 max_tokens 1600 / temperature 0.6）: 推論オフで 3/3 OK・14.2/19.9/9.6秒・本文913/802/926字・finish=stop。
  //  推論あり（既定）は 3/3 失敗（本文空1・途中切れ2、58〜83秒）＝推論オフ必須。OpenRouter・Kilo では有料のみ（:free なし）。
  //  weightOf に "nvidia/qwen4"→3 を足した（足さないと "nvidia"→2 に落ちる）。昇格条件: 7日以上空けた実会議2回で FAILED ゼロ。撤去条件: 404/410・402/403。
  { label: 'nvidia/qwen4-35b-a3b', provider: 'nvidia', rawId: 'qwen/qwen4-35b-a3b', apiModel: 'qwen/qwen4-35b-a3b', opts: { chat_template_kwargs: { enable_thinking: false } }, timeoutMs: 90000, requires: ['N'], liveProbe: true },
  // ★2026-11-11 試して見送った新顔・据え置き（council-trial 実測・りんくのPC。生データは同PCの council-trial-2026-11-11-*.json）:
  //  - nvidia/nemotron-3.5-bolt-e4b: 3/3 OK・5〜6秒だが内容は無難。generalist の nemotron が既に3体居るので見送り（足すなら diffusiongemma の次）。
  //  - nvidia/nemotron-3-nano-omni-30b-a3b-reasoning（推論オフ必須で3/3）・poolside/laguna-xs-2.1（3/3・12秒）: 同じ理由で見送り。
  //  - cloudflare/deepseek-v4-flash-0731・v4-pro-0813（推論オフで3/3）: 名簿の cloudflare/deepseek-v4.1-flash-1017 の旧版なので見送り。
  //  - cloudflare/glm-5.2（推論オフで3/3・6秒）: Workers Paid 専用モデル＝会議のたびに課金され得るので不採用（11/3 の判断どおり）。
  //  - Kimi K3.1 Pro（moonshotai/kimi-k3.1-pro）: 3回とも 404・NVIDIA の一覧にも無い（11/6・11/9・11/11）。無料で呼べる経路なし。
  //  - Gemini 4 Argon / Gemini 4 Carbon(11/10公開): 一覧にはあるが無料枠のクォータ外で 429。gemini-3.1-pro-preview も同じ。
  //  - mistral-large-4・glm-5.3・kimi-k2.6・step-5・OpenRouter の nemotron 無料版: 本文が空。nvidia/gemma-4-31b-it: 3回とも120秒タイムアウト。
  //  - nemotron-3.5-super: 実会議 11/5 の3回とも OK だが同じ日なので「7日以上空けた2回」を満たさず予備のまま。lightning は実会議の記録まだ0回。
  //  - Kimi K3.1 Pro / Muse Spark Open / Qwen3.8-Max: NVIDIA に無く(404)、OpenRouter では有料のみ（:free 無し）。
  //  - gemini-3.8-flash: 1回 OK(7.0秒) のあと 503 が2回（同時に 3.7-flash も 503 が2回）。まだ混雑。入れ替えは保留。
  //  - Mistral Large 4: Mistral 経由も NVIDIA 経由も本文空（NVIDIA は推論のみで 68〜191秒）。
  //  - GLM 5.3（NVIDIA・CF）/ MiniMax M3.1 / Kimi K2.6・K2.7-code（CF）: 推論オフでも本文空。
  //  - cloudflare/qwen3.8-27b: 推論オフで1回 OK(10.5秒)。groq に同じモデルが主力で居るため見送り。
  //  - meta/muse-glimmer-30b: OK だが 25〜159秒と遅い。nvidia/step-5-preview: 本文に思考メモが混ざる。
  // ★2026-11-09 再測定（council-trial・りんくのPC。名簿の変更は上の deepseek の timeoutMs だけ）:
  //  - nemotron-3.5-lightning(推論オフ) 3/3 OK（13.4〜18.9秒・1226〜1421字）、nemotron-3.5-super(推論オフ) 3/3 OK（4.8〜8.2秒）＝2体とも安定。
  //  - gemini-3.7-flash: 3回とも失敗（120秒/240秒タイムアウト・503）。11/3・11/5 も503が続く。generalist には 2.5-flash(w1)と nemotron-3.5 2体(w3)が居るので
  //    席は埋まる。入れ替え先の gemini-3.8-flash も3回失敗（503・タイムアウト）なので今回は据え置き。
  //  - cloudflare/nemotron-120b: OK / 推論のみ空 / 途中切れ で割れた（11/3・11/5 と同じ傾向）。統合の最後の砦なので据え置き。
  //  - Kimi K3.1 Pro: build.nvidia.com に Free Endpoint と出たが、NVIDIA の /v1/models に無く 404（11/6・11/9 とも）。
  //  - NVIDIA の一覧は 85→84件（増えた0・消えたのは meta/llama-3.2-11b-vision-instruct）。OpenRouter :free の新顔 liquid/lfm-3-1.7b は 429 で未測定。
  //  - SambaNova は今回、多くのモデルが 402「支払い方法の登録が必要」（gemma-4-31B-it だけ OK）。名簿に SambaNova は残っていない。
  //  - Mistral Large 4 は3回とも本文空。GLM 5.3・MiniMax・Step 5 は空かタイムアウト。cloudflare/qwen3.8-27b は推論オフで OK だが groq に同じモデルが主力で居る。
  // ★2026-11-03 試して見送った新顔（同じ council-trial で実測。再挑戦するときの出発点）:
  //  - Gemini 4 Argon / 3.1 Pro: 429 quota（無料枠では呼べない。有料プラン専用）。
  //  - gemini-3.8-flash: 4回とも 503 high demand（名簿の 3.7-flash も同日4回 503）。混雑が引いたら再測定して 3.7 と入れ替える候補。
  //  - Mistral Large 4（Mistral 直・NIM 両方）: 本文空 / 240秒 timeout。mistral-medium-3.5・small-2603・magistral は30秒間隔でも 429。
  //  - Kimi K2.6 / K2.7-code・GLM 5.3（CF・NIM）・MiniMax M3.1・Step 5・Nemotron 3.5 Lightning: 推論で上限を使い切り EMPTY/CUT（推論オフでも直らない or 未対応）。
  //  - cloudflare glm-5.2: 推論オフなら4/4 OK・7秒台と良いが、7/31 に「Workers Paid が必要」で撤去した経緯があり、
  //    今日通った理由は「アカウントが Workers Paid（月$5・2026-11-24 更新）を契約中」だから（りんくが請求画面で確認）。
  //    Paid では1日 10,000 Neurons の無料枠を超えても止まらず従量課金が続く。glm-5.2 は Paid 専用モデルなので、
  //    足すと会議のたびにお金がかかり得る＝無料前提の会議（恒久ルール1）に反するため採らない。
  //    ★同じ理由で、CF の既存メンバー6体も無料枠を超えた日は課金される（Free なら止まっていた）。会議でCF勢を増やすときは使用量を見ること。
  //  - SambaNova DeepSeek-V3.2: 2日連続 timeout / high demand。

  // 2026-07-31 追加: NVIDIA lead正規(nemotron-3-ultra-550b)の別経路予備。OpenRouterの無料
  // モデル一覧(:freeサフィックス)に同一モデルが存在することを発見し、3並列200 OK(360/402/2140ms)
  // で裏取り済み。roleOfはlabelに"nemotron-3-ultra"を含むため自動でlead判定される。
  // 注意: labelに"nvidia"の文字列を含めないこと——weightOfの`n.includes("nvidia")`判定(weight2)
  // に誤爆し、NVIDIA本線と同格になってタイブレークがLINEUP順依存になってしまう。
  // weightOfは変更不要（既存のopenrouter判定でweight3が自動適用される。OpenRouterは429が
  // 出やすい実績があるため個別に軽い重みは与えない）。liveProbeは不要（OpenRouterの無料枠
  // 終了は「カタログから:freeスラッグが消える」形で現れることが本改修のopenrouter/gpt-oss-120b
  // 撤去で実証済みのため、カタログ照合で十分）。
  // 2026-08-13: 上のnvidia本線と同一モデル・同一理由で timeoutMs: 90000 を撤去（既定150秒へ）。
  //  こちらはlead予備だが、本線が落ちた日の代打がまた90秒で落ちては冗長化の意味がない。
  // ★2026-12-24 撤去（lead 予備）: 12/24 の点検で 404「Provider returned error」4/4。一覧に :free は残るが、配信元（NVIDIA）が上の本線と同時に消えた。
  //  旧: { label: 'openrouter/nemotron-3-ultra-550b', rawId/apiModel: 'nvidia/nemotron-3-ultra-550b-a55b:free', opts: {}, requires: ['O'] }
  //  再採用の条件: 本線と同じ（別の日の3回試験で 3/3）。

  // ★2026-09-09 追加（leadの頭脳が1種類しかない問題の解消・17→18体）:
  //  lead は上の nvidia版 と openrouter版 が**同一モデルの2経路**で、3体目の
  //  mistral/magistral-medium が3日連続429で沈むと**実質の頭脳が nemotron だけ**になる。
  //  08-31・09-07 に続き3度目の再発なので、その都度しのぐのをやめて別系譜を常設する。
  //  inclusionAI は既存メンバーのどの系譜にも属さない（頭脳の多様化として意味がある。
  //  「経路の冗長化と頭脳の多様化は別物」＝2026-08-05 のMistral追加時に得た整理と同じ）。
  //  実測(本番と同じ経路・2並列を3回・時間差): **6/6成功・2986〜5430ms**、毎回 usage.cost=0。
  //  統括プロンプトでも3案を統合した結論＋異論1行を指示どおり返した（質を確認済み）。
  //  ★:free サフィックス付きを選んだのは必須条件: OpenRouterの pricing="0" 表示は嘘をつく
  //   （2026-08-29に課金モデルを無料と誤判定してscoutを修理した実績）。cost=0 の実測が根拠。
  //  weightは"openrouter"判定で自動3＝nemotron(w2)の次に並ぶ予備。平常時は選ばれず、
  //  nemotron が落ちた時に**別系譜として**浮上する（同じ誤り方をしない保険）。
  //  rawId=apiModelなのでcouncil-scoutのカタログ照合対象に入る。
  //  ★恒久ルール5（同役に同一プロバイダを重ね積みしない）にlead=openrouter×2で抵触するが、
  //   **意図的な例外**として許容する。ルールの目的は「そのプロバイダが死んだ日に予備が
  //   まとめて消えること」の防止だが、実測でその事態は起きない:
  //     nvidia全滅→lead 3体/頭脳3種類・openrouter全滅→2体/2種類・mistral全滅→3体/2種類
  //   ＝**どのプロバイダが落ちても頭脳2種類以上が残る**。逆に本エントリを入れないと、
  //   mistralが429で沈んでいる平常時に頭脳が1種類（nemotronのみ）に落ちる方が危険だった。
  //   ルールの字面より目的（統括役が単一モデル依存にならないこと）を優先した判断。
  //   将来 openrouter 以外で別系譜のleadが採れたら、そちらへ移して重複を解消してよい。
  // ★★★2026-10-01 差し替え（`-fin` が有料化で死亡 → 同系譜の `-sante` へ）:
  //  旧: rawId/apiModel = `inclusionai/ling-3.0-flash-fin:free`
  //  実測: **404 `This model is unavailable for free. The paid version is available now`**
  //  ＝429の容量枯渇ではなく**課金要求＝死**（上のSambaNova節の撤去条件(c)と同型）。
  //  カタログには `inclusionai/ling-3.0-flash-fin`（:free無し＝有料版）だけが残っていた。
  //  ★これを放置すると lead の頭脳が nemotron 1種類に戻る（この枠を作った理由そのもの。
  //   magistral-medium は429で沈んだままなので、ling が死ぬと上の懸念が即再発する）。
  //  ★後継の選定（OpenRouterの:free 全16件を実測して決めた）:
  //    inclusionai/ling-3.0-flash-sante:free … **2/2成功・4166/4092ms・cost=0**・
  //      統括プロンプトで3案を統合し異論まで返した（質を確認済み）。**roleOf が lead を返す**
  //    dots-studio/dots-3-note-preview:free … 2/2成功だが **11750/12032ms（3倍遅い）**、
  //      かつ **roleOf が generalist** を返すため lead 席の穴を埋められない → 不採用
  //    thinkingmachines/inkling:free … **403 "only available on agentic harnesses"** → 使用不可
  //  ★「別系譜にすべき」という考えは正しいが**今は選べない**: :free 16件のうち roleOf が
  //   lead を返す別系譜が存在しない（inkling は403・dots は generalist）。
  //   同系譜である以上「inclusionAI が無料枠を畳む日にまた死ぬ」リスクは残るが、
  //   **lead の頭脳が1種類に落ちる方が先に効く**ため、速度と質で実測に通ったこちらを採る。
  //   将来 lead 判定になる別系譜の無料モデルが出たら、そちらへ移して系譜リスクを解消してよい。
  //  ★`-fin`（金融特化）→`-sante`（医療特化）とドメインが変わるが、会議の統括役は
  //   汎用の統合能力を使うだけなのでドメイン特化の差は実測の本文で問題にならなかった。
  // ★★★★2026-10-12 撤去（`-sante:free` も有料化。上の行で予告した「inclusionAI が
  //  無料枠を畳む日」が**11日後に来た**。同系譜へ逃げる延命は1回で尽きた）:
  //  実測（OpenRouter カタログ 458件・:free 15件を全件確認）:
  //    inclusionai/ling-3.0-flash-sante      … **存在する（:free 無し＝有料版）**
  //    inclusionai/ling-3.0-flash-sante:free … **消滅**
  //   ＝429の容量枯渇ではなく課金要求＝**死**（撤去条件(c)と同型・自力回復しない）。
  //  ★後継は**今回も居ない**（:free 15件の roleOf を全件実測した結果、lead を返すのは
  //   `nvidia/nemotron-3-ultra-550b-a55b:free` だけ＝**既に上の2行で座っている**）。
  //   そのため席を空けたまま撤去する（埋められない席を埋めたふりをしない）。
  //  ★撤去してよいと判断した根拠＝**lead の頭脳は2系譜のまま維持される**:
  //   nemotron（NVIDIA・2経路＝経路の冗長化）＋ magistral-medium（Mistral・別系譜）。
  //   10-01 のコメントは「magistral は429で沈んだまま」としていたが、**それは死ではない**。
  //   同一キーで `codestral-latest` が **200/414ms** を返す（2026-10-12 実測）＝キーは健全で、
  //   429 はモデル単位の容量上限。恒久ルール「429は容量枯渇＝撤去理由にならない」のとおり、
  //   magistral は別系譜の lead として生きている（容量が戻れば発言する）。
  //  ★再採用の条件: roleOf が lead を返す**別系譜**の `:free` が現れたらこの席に入れる
  //   （同系譜への逃げは今回で2回死んだので繰り返さない）。inclusionAI が `:free` を
  //   復活させた場合は council-scout が「新着候補」で拾う。

  // 2026-07-31 追加: SambaNova Cloud（新規プロバイダ）。Free Tierは支払い方法未登録時に
  // 自動適用されカード登録不要（docs.sambanova.ai/docs/en/models/rate-limitsで確認済み）。
  // 会議ハーネス自身への諮問で「同一無料プロバイダへの二重依存」を懸念されたが、両エントリ
  // とも予備(weight3)のみで採用し、主力は一切置き換えない。SambaNovaが死んだ日に失うのは
  // 予備2枠だけで、会議は今日(2026-07-31)と同じ構成で成立する。
  //  - deepseek-v3.1: criticの予備。nvidia/deepseek-v4-proより後ろに置くこと必須
  //    （weight3同士のタイブレークはJSの安定ソート＝配列順で決まる。v4-proは稼働実績が
  //    あるため先、V3.1は実績ゼロのため後、という優先順位をこの並び順で表現している。
  //    並べ替え禁止）。実機2並列200 OK・600-900ms(2026-07-31)。
  //  - llama-3.3-70b: fastの予備。groq/llama-3.3-70bと完全同一モデルの別経路。
  //    2026-07-23にqwen3-32b/llama-4-scoutが撤去されて以来fastはgroq単騎（このファイル
  //    上部のコメント参照）で単一プロバイダ依存が明記されていた穴を塞ぐのが本採用の主目的。
  //    実機2並列200 OK・600ms(2026-07-31)。
  //  - gpt-oss-120b(SambaNova版)は見送り: 応答7〜14秒でgroq版に速度で明確に劣後し、
  //    criticの冗長化はdeepseek-v3.1で確保済みのため採用価値が薄い。
  //  - MiniMax-M2.7は無料枠対象外（402 "A payment method is required"）のため採用不可。
  //  両エントリとも liveProbe:true 必須: SambaNovaの規約は「カタログに残ったまま402で
  //  無料枠対象外になる」型（MiniMax-M2.7で実証済み）であり、これはcloudflare/glm-5.2の
  //  有料化と同一の、カタログ照合では原理的に検知不可能なパターンのため。
  //  ★2026-08-31 再測(11日連続失敗): 200が2体→**1体に減った**(gemma-4-31B-itのみ。
  //   MiniMax-M2.7が429に転落)。採用中V3.1は12秒間隔で5回叩いて**5回とも429**＝
  //   会議に呼べば必ず落ちる状態が11日続いている。
  //   **それでも撤去しない。** 2026-08-25にweight4へ格下げ済みで、critic役は健全な3体
  //   (groq w1 / mistral w3 / cloudflare w4)が先に並ぶため**実害は既に封じ込め済み**。
  //   いま撤去しても得るものが無く、容量が戻ったとき自動で復帰する余地を失うだけ。
  //   ★撤去する条件を明確にする(毎日「日数が伸びた」で迷わないため):
  //     (a) SambaNovaの**全モデルが429**になる = プロバイダ全体の死。または
  //     (b) カタログからDeepSeek-V3.1が消える。または
  //     (c) 402など**課金要求**に変わる(=無料枠から外れた。cloudflare/glm-5.2型)
  //   429が何日続こうと、200を返すモデルが1体でも同居する限りは容量枯渇であって死ではない。
  //  ★2026-08-27 再測(8日連続失敗): 全7モデル実測で 429×5・200×2(MiniMax-M2.7 / gemma-4-31B-it)。
  //   08-25と**まったく同じパターン**＝キー有効・カタログ在籍・容量枯渇。判定不変で撤去しない。
  //   日数が伸びること自体は新情報ではない（同居する200が消えたら初めて再評価する）。
  //  ★★★2026-09-30 症状が変わった: **429(容量枯渇) → 401(キー失効)**。
  //   条件(c)「課金要求に変わる」と同型の**待っても戻らない型**へ移行したので、扱いが変わる。
  //   実測（全4モデル＋カタログ）:
  //     カタログ(GET /v1/models)      : **200・7件在籍**（読み取りは通る）
  //     DeepSeek-V3.1 (推論)          : 401 `Incorrect API key provided: 10aa54*****a241.`
  //     gemma-4-31B-it / MiniMax-M2.7 : **401**（★9/26まで200を返していた2体も落ちた）
  //     gpt-oss-120b                  : 401
  //   ＝**推論権限だけが失効**。カタログが200なので「サービス障害」でも「ネットワーク」でもない。
  //   ★変数名の取り違え(2026-09-16の真因)は否定済み: `SAMBANOVA_API_KEY` に36文字・先頭`10aa54`が
  //    入っており、401のエラー文が返す伏せ字`10aa54*****a241`と一致＝キーは正しく渡っている。
  //    **値そのものが無効化された**（自然回復しない。人がキーを再発行するしかない）。
  //   ★それでも**この行は消さない**: キーを再発行すれば同じ行のまま復活するため、
  //    撤去すると再発行時に「どのモデルを積んでいたか」が失われる。
  //    liveProbeが毎日401を報告し続けるので、放置されて忘れられることはない。
  //   ★再発行するなら **https://cloud.sambanova.ai/apis**（「Manage API Keys」画面・実在確認済み）。
  //    取得後は `SAMBANOVA_API_KEY` を差し替えるだけでよい（LINEUP側の変更は不要）。
  //   ★critic役への影響はゼロ: この枠(weight4)が死んでいても critic は
  //    groq/gpt-oss-120b + nvidia/deepseek-v4.1-flash + cloudflare/glm-4.7-flash の3体・3プロバイダが生存。
  //  ★2026-09-26 再測(37日連続失敗・日報が撤去を推奨してきたので条件を実測で確認した):
  //   **8/25・8/27と完全に同一**。429×5・200×2で、200なのは今回も MiniMax-M2.7(812ms) と
  //   gemma-4-31B-it(980ms)。カタログも7件在籍のまま（DeepSeek-V3.1 も居る）。
  //   → (a)(b)(c) いずれも不成立。**撤去しない**。日報の推奨は日数だけを見た自動生成であり、
  //     ここの3条件が優先する（日報に従って外さないこと）。
  //   ★この日の注意: 最初に DeepSeek-V3.1 と Meta-Llama の2つだけ測って「全モデル429＝
  //    条件(a)成立」と早合点しかけた。**「全モデル」と書いたら本当に全部測る**
  //    （5体目で200が出て判定がひっくり返った）。
  //   ★生存2体は roleOf 上どちらも generalist（critic ではない）ので、
  //    死んでいる critic 予備の差し替えには使えない。かつ generalist は既に3体生存中で、
  //    足すと恒久ルール5（同役割の予備に同一プロバイダを重ね積みしない）に触れる。
  //  ★2026-08-25 追測: 5日連続失敗に伸びたが判定は変わらず撤去しない。同日の全7モデル実測で
  //   429が5体・200が2体（MiniMax-M2.7 / gemma-4-31B-it）＝キーは有効でカタログにも在籍。
  //   30秒あけて2回測っても同結果＝瞬間的なスパイクではないが、プロバイダ全体の容量枯渇である
  //   ことは変わらない。エラー文言は "high demand" から "Rate limit exceeded" に変わったが
  //   どちらも429で、200を返すモデルが同居する以上「このモデルの死」ではない。
  //   ※撤去推奨が日報に出るようになったが、これは liveProbe の連続失敗カウントによるもので、
  //     上の判別（他モデルも同時に落ちているか）を通していない。日報の推奨をそのまま実行しない。
  //  ★2026-08-21 liveProbe 3日連続失敗（08-19/20/21）だが撤去しない。判別の実測:
  //   同一キーで DeepSeek-V3.1 / V3.2 / Meta-Llama-3.3-70B がいずれも429 "is currently
  //   experiencing high demand" を返す一方、MiniMax-M2.7 は200で応答した。＝キーは生きて
  //   おり、カタログにも在籍し、特定モデルだけの死ではない＝無料枠の容量枯渇。
  //   「カタログに残ったまま呼べない」型のうち、402(有料化)=死 と 429(高需要)=一時的 を
  //   取り違えると生きているモデルを撤去してしまう。撤去の判断は必ず
  //   「同プロバイダの他モデルも同時に落ちているか」で切り分ける（全部429なら容量、
  //   1体だけなら本物の劣化）。streakは伸び続けるので警告自体は毎日出る——
  //   数字が増えたことは新情報ではない。
  //   なお MiniMax-M2.7 は下記コメントで「402で無料枠対象外」と記録しているが、本日は
  //   200で応答した＝SambaNovaの無料枠対象は時期で変わる。下の記述は当時の実測として
  //   残す（履歴を書き換えない）が、再検討する際は必ず再測定すること。
  // ★2026-11-05 撤去（sambanova/deepseek-v3.1・critic weight4）: 11/5 の実測で 410 "not available on SambaNova Cloud"。
  //  これまでの 401(キー失効)・429(混雑) と違い、410 はモデル自体の提供終了＝キーを作り直しても戻らない。
  //  同じキーで他の SambaNova モデルは 429/400 を返した（キーとプロバイダは生きている）ので、このモデルだけの死と判断。
  //  critic 役は groq/gpt-oss-120b・nvidia/deepseek-v4.1-flash・cloudflare/deepseek-v4.1-flash・mistral/magistral-small が残る。
  //  roleOf/weightOf の "deepseek-v3"・"sambanova" 判定行は消さない（前例どおり）。
  //  2026-08-18 撤去（上のうち llama-3.3-70b）: 実測で使い物にならない——本日の検証6会議で
  //  召集4回すべて429、単発プローブも3回中3回429（"Meta-Llama-3.3-70B-Instruct-8k is
  //  currently experiencing high demand"）。さらに同日Groqが本線llama-3.3-70bを廃止（404）し、
  //  「groq単騎の穴を塞ぐ別経路」という本採用の主目的そのものが消滅した（経路の冗長化と
  //  頭脳の多様化は別物——死んだ本線の予備経路は冗長化ですらない）。
  //  残置の実害: fast後継local/qwen3.5:9bと同じweight3のため、タイブレーク（JSの安定ソート
  //  ＝allMembersのpush順で、LINEUPのクラウドはローカルより先）で本エントリが常にfast席を
  //  先取りし、毎会議429でFAILEDさせる——kimi-k2.7-code型の実害が確定する。撤去が唯一の
  //  「コードを足さない」解（weight格下げはweightOfに1ラベル専用分岐を足すことになる）。
  //  429は"high demand"文言で一時混雑の可能性も残るため恒久拒否はしない: nvidia/minimax-m3の
  //  前例に倣い、7日以上空けた再測定2回で2並列200 OKなら再検討可。ただしその時点でも
  //  fast席はレート制限の無いローカルで充足しており採用動機は弱い（健康であることと、
  //  会議に足りない頭脳であることは別）。deepseek-v3.1（critic予備）は無関係のため残す＝
  //  SNキーの配線・liveProbe運用は変わらない。

  // 2026-08-05 追加: Mistral AI（新規プロバイダ・フランス独立系）。La Plateformeの無料枠は
  // カード登録不要で、実機で /v1/models 200(chat系39体)＋chat/completions 6モデル全て200を
  // 裏取り済み（mistral-large/medium/magistral-small/small/devstral-medium/ministral-8b・
  // 応答500〜790ms）。2並列も200 OKで429なし。同日に調査したCerebrasが全モデル402
  // "payment required" で全滅したのとは対照的に、本当にカード無しで呼べることを確認した。
  //  採用の主目的は「学習系譜の多様化」。既存クラウド勢はGroq/SambaNova/OpenRouter/CFいずれも
  //  他社製モデル(llama/deepseek/nemotron/glm)を走らせるインフラ業者であり、経路を増やしても
  //  中身の頭脳が被る（openrouter/nemotron-3-ultraはnvidia本線と同一モデルの別経路）。Mistralは
  //  自社開発モデルを自社で提供する唯一のメンバーで、欧州の独立した学習系譜という点で会議に
  //  「無い頭」を足せる（このファイルのCF採用基準「会議に無い能力を足すものだけ」と同じ理屈）。
  //  - mistral-large-latest: leadの予備。roleOfの"mistral-large"判定行(council-roles.mjs)に
  //    そのまま乗る——同行は2026-07-23にnvidia/mistral-large-3-675bがEOLした際「将来
  //    mistral-large-2系等を採用する際にそのまま効く無害な行」として意図的に温存されたもので、
  //    今回その想定通りに再利用される（roleOfへの追加行は不要）。
  //    lead予備は既にopenrouter/nemotron-3-ultra-550bがあるが別プロバイダのため恒久ルール5
  //    （同役割の予備に同一プロバイダを重ね積みしない）に抵触しない。加えてopenrouter版は
  //    nvidia本線と中身が同一モデルであり、真に独立した頭脳のlead予備はこれが初。
  //  - magistral-small-latest: criticの予備。Mistral自社の推論特化モデル。実機で日本語の
  //    批判役プロンプト(system付き)に的確な指摘を返すことを確認済み。<think>タグも
  //    reasoning_contentも使わず通常のcontentで返すため、meeting.mjsのstripThinking/
  //    reasoning救済のどちらも不要（glm-4.7-flash型の特殊対応がいらない）。
  //    critic予備はnvidia/deepseek-v4-pro・sambanova/deepseek-v3.1と合わせて3体になるが、
  //    3体とも別プロバイダ（ルール5適合）。かつ前2体はどちらもDeepSeek系＝同一系譜であり、
  //    ここに非DeepSeek系の批判役が入ることで批判の視点自体が分散する。
  //  両エントリとも weightOf の n.includes("mistral") で予備(weight3)が自動適用される
  //  （council-roles.mjs・恒久ルール3「新規プロバイダは必ず予備から」）。昇格基準は
  //  gemini-3系/SambaNovaと同一（7日以上空けた実会議2回でFAILEDゼロ）。
  //  liveProbe:true 必須と判断: Mistralのダッシュボードは「0% used, Resets in 27 days」という
  //  月次クォータ表示を持つが、枯渇時に429で止まるのか課金に移るのかがAPI側から判別できない
  //  （Pay-As-You-Goは任意オプトインだが、無料枠内でのカタログ表示は変わらない見込み）。
  //  「カタログに残ったまま呼べなくなる」型に該当し得るため、SambaNova・CFと同じ扱いにする。
  //  labelに"large"を含むが weightOf に "large" 判定は無いため誤爆しない（"nvidia"を含めない
  //  のはopenrouter/nemotron採用時と同じ注意点。ここでは"mistral/"プレフィクスなので問題なし）。
  // ★2026-08-31 撤去→差し替え（mistral/mistral-large → mistral/magistral-medium）:
  //  mistral-large-latest が **HTTP 403 "This model is not available in your subscription
  //  tier" (type: tier_not_allowed, code 1910)** を返すようになった。カタログ(/v1/models)には
  //  在籍したままで、同キーの magistral-small / codestral は 200＝キーの問題ではない。
  //  ＝「カタログに残ったまま**課金要求で死ぬ**」型（cloudflare/glm-5.2の有料化と同一）。
  //  mistral-large-2512 も同じ403で、large系は無料枠から丸ごと外れたと判断する。
  //  **これは撤去する**（SambaNovaの429=容量枯渇とは別物。402/403の課金要求は死）。
  //  ★放置すると危険だった理由: lead役は nvidia/nemotron-3-ultra-550b と openrouter版が
  //   **同一モデルの2経路**なので、mistral-largeが死ぬと lead の実質的な頭脳が**1種類**に落ちる。
  //   統括役が単一モデル依存だと、同じ誤り方をしても誰も気づけない。
  //  後継に magistral-medium-latest を採用（roleOfに"magistral-medium"→lead判定を追加）:
  //   実測2並列 200 OK / 2338ms・2638ms、統括プロンプトでも 1924ms で統合＋異論を
  //   指示どおり出した。別系譜(Mistral)なので lead の頭脳が2種類に戻る。
  //  不採用: mistral-medium-latest は 200 だが roleOf 上 generalist で lead の穴を埋めない。
  // ★2026-09-23 現況（この2体は**据え置く**。撤去しない）:
  //  実測: 両方とも14日連続429 "Rate limit exceeded"。クールダウン6秒後の
  //  単発（max_tokens:20の軽い問い）でも429で、**構造的な429ではなく容量枯渇型**。
  //  据え置く理由: 既存の判断基準どおり「429は死ではない。402/403の課金要求が死」
  //  （上の mistral-large 撤去メモと対）。カタログには在籍、同キーの codestral は
  //  200/1437ms で応答＝**キーの問題でもプロバイダ全体の死でもない**。
  //  ★日数の伸び（7→14→…）は新しい情報ではない。次に判断が変わるのは
  //   (a) codestral も同時に429になる（=Mistralキー全体の枯渇）
  //   (b) カタログから magistral 系が消える
  //   (c) 402/403の課金要求に変わる  のいずれかが起きたときだけ。
  //  ★magistral-medium の lead 復帰条件（2026-09-06に降格して以来据え置き）は未達のまま:
  //   「2会議連続成功 ＋ 単発429ゼロを別々の2日で確認」。実会議でも 4発言/2失敗=50%。
  //   lead は nvidia + openrouter×2 の生存3体で回っているので穴は空いていない。
  //  ★magistral-small が死んでいる影響は critic に出ていたので、そちらは
  //   上の nvidia/deepseek-v4.1-flash 追加で埋めた（この2体の据え置きとは別の話）。
  // ★2026-11-11 撤去（mistral/magistral-medium・lead 予備 w3 ／ mistral/magistral-small・critic 予備 w3）:
  //  11/11 の本番条件試験で2体とも 0/3（すべて 429。30秒あけても0.3秒で即 429）。実会議 11/5 の全員集合3回も 0/3。
  //  同じキーで codestral・ministral は 200 を返す＝キーは健全で、magistral 系だけ無料枠の対象外か枠が尽きている状態が
  //  9月から続いている（09-06・09-23・11-03 にも 429 の記録）。「生きていれば発言する」として残してきたが、
  //  weight3 の席を先取りして毎回失敗するだけになっていた（critic では予備の先頭に座り、健全な cloudflare/deepseek(w4) より先に選ばれる）。
  //  roleOf/weightOf の "magistral" 行は消さない（前例どおり。戻すときは下の2行を戻すだけ）。
  //  戻す条件: council-trial で magistral が別日に2回とも 200 で答えたとき。
  //  旧: { label: 'mistral/magistral-medium', rawId/apiModel: 'magistral-medium-latest', requires: ['MI'], liveProbe: true }
  //  旧: { label: 'mistral/magistral-small', rawId/apiModel: 'magistral-small-latest', requires: ['MI'], liveProbe: true }

  // 2026-08-11 追加 → 2026-08-13 撤去（mistral/devstral-medium）: devstral-medium-latest → implementの予備。
  //  2026-07-31にcloudflare/kimi-k2.7-codeが有料化で撤去されて以来、implement役はローカル
  //  qwen2.5-coder:14b単騎（Ollama停止時はROLE_FALLBACKで代打）で、CATEGORIESのcodeカテゴリは
  //  want筆頭がimplementのためコード系のお題で毎回この穴を踏んでいた。roleOfがimplementを返す
  //  クラウドエントリはゼロであり、コード特化頭脳の追加はCF採用基準「会議に無い能力を足す
  //  ものだけ」に適合する（経路の冗長化でなく頭脳の追加）。2026-08-05の実機調査で
  //  200 OK・応答500〜790ms・2並列200 OK・カード登録不要を裏取り済み（上記Mistral採用コメントの
  //  6モデル一斉調査に含まれる）。roleOfに"devstral"→implementの判定行を追加済み
  //  （council-roles.mjs。"devstral"は"coder"にも"code"にも一致しないため）。weightOfは
  //  既存の"mistral"判定でweight3が自動適用（変更不要・実装前に現行コードで検証済み）。
  //  恒久ルール5との関係: Mistralはこれでlead予備・critic予備・implement予備の3役割に散るが、
  //  全て予備で同役割への重ね積みは無く条文適合。Mistralが死んだ日はlead/criticが予備1体ずつ
  //  減るだけ（leadはnvidia正規+openrouter予備、criticはgroq/glm/deepseek系が健在）で、
  //  implementは今日の構成（ローカル単騎+FALLBACK）に戻るだけ＝どの役割も採用前より悪化しない。
  //  優先順位の注意: implement役の競合はlocal/qwen2.5-coder:14b(weight5)のみのため、weight3の
  //  本モデルが事実上のimplement一番手になる（nemotron-3-ultraのlead weight2と同じ「予備の
  //  重みのまま事実上の主力」構図を意図的に受け入れる。LINEUP配列順はこのタイブレークに
  //  関与しない＝weight差で決まる）。ゆえに死んだ場合は「死に枠がimplement席を先取りして
  //  FAILEDさせる」kimi-k2.7-code型の実害が再現し得る——liveProbe:true必須はその検知線。
  //  devstral-small系は見送り: 小型コードモデルの席はローカルqwen2.5-coder:14bで充足しており
  //  「会議に無い能力」にならない。-latestエイリアスは既存Mistral 2体と同じ流儀。
  //  昇格: ルール3の基準(7日以上空けた実会議2回でFAILEDゼロ)を満たしても当面weight3据え置き
  //  （implement役内にweight1〜2の競合が居らず昇格の実益が無い。weightOfのプロバイダ一括判定の
  //  簡潔さを優先）。撤去: liveProbe2日連続失敗／実会議でimplement役として2回連続FAILED
  //  （kimi型実害の再発防止のため標準より厳しく）／カタログ消滅streak>=2 のいずれかで撤去会議へ。
  //  2026-08-13 撤去: 採用のわずか2日後、Mistral /v1/models の実測で devstral 全系列
  //  (devstral-medium-latest / devstral-2512 / devstral-latest / mistral-code-agent-latest)に
  //  deprecation: 2026-08-31T12:00:00Z が付いていることが判明（あと18日で確実に提供終了。
  //  公式ページにも deprecated 明記。無料提供は当初から期間限定と公式発表されており、
  //  採用時の裏取りで見落としていた）。上記コメントが自ら予告していた「死に枠がimplement席を
  //  先取りしてFAILEDさせるkimi-k2.7-code型の実害」が、今回は死亡日が事前に分かっている状態で
  //  確定していたため、liveProbeの事後検知(2日連続失敗)を待たず即日撤去し、下記の
  //  codestral-2508 に置き換えた。8/31まで併用する案は却下: 恒久ルール5（同役割の予備に
  //  同一プロバイダを重ね積みしない）に真正面から抵触する上、selectMembersはimplement席を
  //  1つしか取らずweight3同士のタイブレークは配列順のため、併用しても後継は一度も実会議に
  //  出られない（＝様子見の実益がゼロ）。撤去時点でdevstral自体はまだ動いていた
  //  （実測4並列4/4成功・ただし2968〜34890msと遅くバラつく）が、後継codestralが速度・安定性の
  //  実測で明確に上回るため、稼働期間を残して撤去することに損失は無い。
  //  この「期限が事前告知されて死ぬ」型は既知の死型5パターンのどれとも違う6番目の型で、
  //  唯一の事前検知可能な型。scout-models.mjs の deprecation 監視新設の直接の動機。

  // 2026-08-13 追加（devstral-mediumの後継・implementの予備）: codestral-2508。
  //  経緯は上記devstral撤去コメント参照。implement役「クラウド初のコード特化頭脳」枠を引き継ぐ。
  //  実測裏取り(2026-08-13): 4並列すべて200 OK(1207/1285/1359/1229ms)。実物のimplement役
  //  プロンプト(ROLE_DIRECTIVE+DEFAULT_FORMAT)での日本語実装レビューも200/10084〜12206ms/
  //  3052字/見出し4/4/日本語OK。同条件のdevstralは24110〜62601msだったため速度・安定性は改善。
  //  公式の位置づけは「FIM・低レイテンシのコード生成向け」でSWE-bench等の推論ベンチは非公開
  //  だが、この席の仕事はコードの自律編集ではなく『実現性レビュー』(council-roles.mjs
  //  ROLE_DIRECTIVE.implement)であり、その仕事そのものを実物プロンプトで測って合格している
  //  （別職務のベンチ非公開を理由に実測合格を却下しない）。chat/completionsは公式に対応
  //  エンドポイントとして明記＝想定外の使い方ではない。
  //  IDは固定のcodestral-2508を採用し-latestを使わない: devstralは-latestを使っていたのに
  //  中身に期限が付いていた＝エイリアスは死を防がない。一方で無通知の中身差し替わりにより
  //  「実測で裏取りした個体」と「実戦で走る個体」が食い違う害はエイリアス固有。固定IDが
  //  deprecatedになる時はdeprecationフィールド/カタログ差分として観測できる（scout側の
  //  期限監視とセットで-latestより厳密に安全）。mistral-code-latestというエイリアスは
  //  公式ドキュメント・価格ページ・changelogに記載の無い非公式名（出典は第三者のみ。
  //  "Mistral Code"は企業向け有料IDE製品名でもある）のため使用禁止。
  //  labelは必ず'mistral/codestral'とし'codestral'単体にしないこと——"codestral"は
  //  weightOfの"mistral"判定に非一致でweight1(安定クラウド本線)に誤爆し恒久ルール3違反に
  //  なることをmaster実コードで実行検証済み。roleOfに"codestral"→implementの判定行を追加
  //  （"codestral"は"coder"にも"devstral"にも"magistral"にも非一致。行が無いとgeneralist
  //  落ちしimplement席がローカル単騎に戻ることも実行検証済み）。weightOfは既存の"mistral"
  //  判定でweight3が自動適用（変更不要）。
  //  価格ページ上はPremier(有料)ティア表記だが実機では無料枠キーで呼べている＝
  //  「カタログに残ったまま呼べなくなる」型で死に得るため liveProbe:true 必須。
  //  公式が指定するdevstralの代替 mistral-medium-3-5 は不採用: 実測4並列で成功1/4
  //  (200×1・503×3)、単発の軽いプローブでも3回中2回503、実物のimplement役プロンプトでは
  //  503で回答取得不能。恒久ルール2(実機2並列以上の200 OK)を満たさない。gemini-3.5-flashの
  //  前例(2026-06-25見送り→07-04再検証で採用)に倣い恒久拒否はしない——7日以上空けた
  //  2回の再測定で2並列200 OKかつ503ゼロなら再検討可。ただし同モデルはroleOf上generalistで
  //  implementの穴を埋めず、健康でも採用動機が弱い。
  //  2026-08-16 再測定1回目: 4並列で4/4成功(1487〜2242ms・503ゼロ)。08-13の1/4から回復した
  //  ＝503は恒久的な不調ではなく時期変動だった（gemini-3.5-flashと同じパターン）。ただし
  //  再検討条件「7日以上空けた2回」に対し本日は3日後の1回目のため基準未達で、採用はしない。
  //  次の測定は2026-08-20以降（08-13から7日）。そこで2回目も2並列200 OK・503ゼロなら
  //  条件充足だが、その時点でも「roleOf上generalistでimplementの穴を埋めない＝採用動機が弱い」
  //  という上記の評価は変わらない点に注意（健康であることと、会議に足りない頭脳であることは別）。
  //  なおscoutの新着候補にmistral-medium系のエイリアス(mistral-medium/-3-5/-3.5/-3等)が
  //  毎日並ぶのは正常な挙動: alias展開は「採用中モデルの別名」を候補から除く機能であり、
  //  未採用モデルのエイリアス群は対象外（採用すれば自動的に候補から消える）。
  //  昇格: devstral同様、当面weight3据え置き（implement役内にweight1〜2の競合が居らず
  //  昇格の実益が無い）。撤去: devstralの条件を引き継ぎ標準より厳しく——liveProbe2日連続失敗／
  //  実会議でimplement役として2回連続FAILED／カタログ消滅streak>=2／deprecation付与を検知、
  //  のいずれかで撤去会議へ。
  // ★2026-11-26 撤去: 402 "You need a subscription to access this API."（codestral-2508・codestral-latest とも）。
  //  同じキーで Mistral の全モデル（ministral・mistral-medium・magistral・devstral 系）が 402＝無料枠そのものが無くなった。
  //  撤去条件（402/403＝課金の要求）に当たる。有料プランには入らない（お金がかかる操作）。名簿の Mistral は0体になった。
  //  旧: { label: 'mistral/codestral', rawId/apiModel: 'codestral-2508', requires: ['MI'], liveProbe: true }（2026-08-13採用）

  // 2026-08-25 追加（implement役の単騎解消）:
  //  implement役はmistral/codestralの単騎で、mistralが落ちると実装役が空になっていた。
  //  実測(本番と同じ /ai/v1/chat/completions 経由・2並列): 200 OK / 5875ms・4581ms。
  //  恒久ルール2充足。同役はmistral+cloudflareの2社構成になり恒久ルール5も充足。
  //  weightOfの"cloudflare"判定で自動weight4＝平常時はcodestral(weight3)が選ばれ、
  //  本エントリはmistral全滅時にだけ浮上する（恒久ルール3と一致・例外行を足さない）。
  //  ★不採用にした候補（いずれも実機で呼べず。カタログ在籍と実用可否は別物）:
  //   - @cf/moonshotai/kimi-k2.7-code : 403（無料枠対象外）
  //   - nvidia mistralai/codestral-22b-instruct-v0.1 / bigcode/starcoder2-15b /
  //     deepseek-ai/deepseek-coder-6.7b-instruct : いずれも404。NIMはカタログに
  //     載っていても /v1/chat/completions で呼べないモデルがある（採用前に必ず実機で叩く）。
  { label: 'cloudflare/qwen2.5-coder-32b', provider: 'cloudflare', rawId: '@cf/qwen/qwen2.5-coder-32b-instruct', apiModel: '@cf/qwen/qwen2.5-coder-32b-instruct', opts: {}, timeoutMs: 60000, requires: ['CF', 'CF_ACC'], liveProbe: true },

  // ★2026-11-11 注意（12/1 に中身が変わる）: Google 公式の廃止予定ページで gemini-2.5-flash は「2026-12-01 から
  //  要求を gemini-3.5-flash-lite に自動で回す」とされている（https://aistudio.google.com/docs/deprecations）。
  //  この枠は generalist の主力(w1)で、統合の2番手（meeting.mjs）でもある。12/1 より前に後継を決めて入れ替えること。
  //  候補（11/11 の council-trial で3/3 OK）: gemini-3.8-flash（名簿に予備として居る）・gemini-3.6-flash・gemini-3.5-flash-lite。
  //  統合の2番手は長い入力で4見出しを書き切れるかが要るので、実会議の統合で試してから決める。
  // ★2026-11-16 決定（gemini-2.5-flash → gemini-3.5-flash-lite に交代）: 12/1 の自動転送に先立ち、3.5-flash-lite を汎用の主力(w1)へ。
  //  12/1 以降は 2.5-flash を呼んでも中身は lite になる＝選べるのは「名前を先に実物へ合わせるか」だけ。
  //  lite は 11/12 に普段 3/3・統合 2/2（手順(1)〜(4)と4見出しそろう）で、上の「統合で試してから決める」条件は済んでいる。
  //  3.8-flash・3.6-flash は 503（混雑）が多く、主力・統合の一発工程には不適（下の lite 行の注記）。
  //  ★恒久ルール3（新顔は予備から・7日以上空けた実会議2回で昇格）の例外: 転送で中身が強制的に入れ替わるため。
  //  役の引き継ぎ: 汎用の主力 w1（council-roles.mjs weightOf）・統合の2番手・分類器の1番目（meeting.mjs）。
  //  旧: { label: 'gemini-2.5-flash', provider: 'gemini', rawId: 'gemini-2.5-flash', apiModel: 'gemini-2.5-flash', opts: {}, requires: ['E'] }
  // ★2026-11-12 追加（gemini-2.5-flash の 12/1 転送に備えた後継・generalist の予備 w3 ＋ 統合の3番手）→ 2026-11-16 汎用の主力(w1)・統合の2番手・分類器の1番目へ:
  //  12/1 から gemini-2.5-flash の中身はこのモデルになる（Google 公式）。先に名簿へ入れて、実会議で慣らしておく。
  //  実測（りんくのPC・11/12 10時台）:
  //   普段の答え(council-trial・3回): 3/3 OK・平均2.7秒・985字（2.5-flash は 3/3・12.7秒・1736字）。
  //   統合(11/05 全員集合の digest 10790字・本番条件 maxOutputTokens 8192): 2/2 合格（3.5〜3.9秒・1213〜1374字・手順(1)〜(4)と4見出しそろう）。
  //  比べて落としたもの（同じ日・同じ条件）: gemini-3.8-flash 普段0/3・統合4回中1回（167秒＝本番の90秒では時間切れ）、
  //   gemini-3.6-flash 統合2/2だが普段1/3（503）。どちらも混雑で、統合の一発工程を預けられない。
  //  字数は 2.5-flash の約6割＝中身は薄くなる見込み。12/1 以降に 2.5-flash の枠をどうするかは、実会議の統合を見て決める。
  //  → 2026-11-16 決定: 2.5-flash の枠ごとこのモデルが継いだ（上の 2.5-flash 撤去の注記）。昇格の例外扱いなので、
  //   実会議で FAILED（503・途中切れ）が続いたら日報で拾い、主力から外すかを決め直す。
  { label: 'gemini-3.5-flash-lite', provider: 'gemini', rawId: 'gemini-3.5-flash-lite', apiModel: 'gemini-3.5-flash-lite', opts: {}, requires: ['E'] },

  // 2026-07-04 追加: 2026-06-25には429/503で常用不可だったが、今回の再検証で単発・4並列とも
  // 全て200 OKを確認。Google側の無料枠割当が時期変動していると解釈し、weightOfで予備(weight3)に
  // 留める。昇格基準: 7日以上空けた実会議2回でFAILEDゼロなら正規化。降格基準: 1回でも429/503が
  // 出たら即撤去。3-pro/3-flash-previewは今回も429継続 or 完全重複のため不採用（詳細は
  // memory/council-llm-lineup-upgrade-2026-07-03.md 参照）。
  // ★2026-09-01 世代交代（gemini-3.5-flash → gemini-3.6-flash）:
  //  同一プロバイダ・同一役割(generalist)・同一weight(3)の後継が出たので入れ替える
  //  （足すとgeminiが3体になり同役の重複が増えるだけで、冗長化にならない）。
  //  実測(本番と同じ generateContent・2並列を3回):
  //    3.6 → 3955〜4968ms   3.5(採用中) → 11877〜21149ms
  //  ＝**3〜4倍速い**。3.5は最大21秒で会議の律速になっていた（会議は並列なので
  //  1体の遅さが全体を止める。08-27にgroq/qwen3.6→3.8で入れ替えたのと同じ理由）。
  //  ★不採用にした対抗馬:
  //   - gemini-3.7-flash: 最新だが2並列で30754ms/14316ms＝3.6より明確に遅い。
  //     新しい＝速いとは限らない。世代番号でなく実測で選ぶこと。
  //   - gemini-3.1-pro-preview: **429（無料枠にquotaが割り当てられていない）**。
  //     proは上位モデルでleadの穴埋め候補になり得たが、無料枠では呼べない＝恒久ルール1違反。
  //   - gemini-2.5-pro: 404 "no longer available"（提供終了済み）。
  //  昇格基準は前任から引き継ぐ: 7日以上空けた実会議2回でFAILEDゼロなら正規化。
  //  降格基準: 1回でも429/503が出たら即撤去（Google無料枠は時期変動が大きい実績あり）。
  //  旧: { label: 'gemini-3.5-flash', rawId/apiModel: 'gemini-3.5-flash' }（2026-07-04採用）
  // ★2026-09-07 入れ替え（gemini-3.6-flash → gemini-3.7-flash）: 09-01の判断が逆転した。
  //  09-01時点: 3.6 → 3955〜4968ms / 3.7 → 30754ms・14316ms ＝ 3.7を「遅い」として不採用にした。
  //  09-07実測(3回): 3.7 → 3108/7255/3054ms / 3.6 → 28615/10268/13777ms(うち1回503)。
  //  ＝**完全に逆転**。無料枠の割当は日単位で入れ替わるので、一度の実測を恒久的な性能差と
  //  みなしてはならない（同日 magistral 系も2日連続429で沈み、09-02に主力へ上げた
  //  magistral-medium を09-06に差し戻したのと同じ現象）。
  //  ★教訓: 採用時の実測値は必ず日付とセットで残す。後日ひっくり返るのが常態。
  //  旧: { label: 'gemini-3.6-flash', ... }（2026-09-01採用・当時は3〜4倍速かった）
  //  基準は相対比較に切り替える: 「他の候補より明確に遅くなったら入れ替える」。
  //  Google無料枠は変動が常態と実証されたため「1回でも429/503で即撤去」は適用しない。
  // ★2026-11-11 入れ替え（gemini-3.7-flash → gemini-3.8-flash）:
  //  Google 公式の廃止予定ページ（https://aistudio.google.com/docs/deprecations）で、gemini-3.7-flash は
  //  「エンドポイントは残るが、APIへの要求は自動で gemini-3.8-flash に回す」扱いになっていた＝名前は 3.7 でも中身は 3.8。
  //  11/3〜11/9 に 3.7 と 3.8 が同じ時刻にそろって 503 だったのもこれで説明がつく。名簿の名前を実物に合わせる。
  //  実測（council-trial・11/11）: gemini-3.8-flash 3/3 OK（約13秒・889字）。ただし同じ日の別の時間帯は 120秒タイムアウトと102秒＝混む時間帯は遅い。
  //  weightOf は "gemini-3"→3 のまま（予備）。
  //  旧: { label: 'gemini-3.7-flash', rawId/apiModel: 'gemini-3.7-flash' }（2026-09-07採用）
  // ★2026-11-29 入れ替え（gemini-3.8-flash → gemini-3.1-flash-lite）: 3.8-flash の混雑が引かない。
  //  実測（りんくのPC・11/29・council-trial 本番条件 maxOutputTokens 8192 / temperature 0.6）: 3.8-flash は一斉1回 503・3回試験で
  //   120秒切れ×2・200（95.7秒）×1＝1/4。11/26 の 0/4 と合わせて 1/8（503 は撤去しない決まりだが、席を空けたまま置く理由にはならない）。
  //  11/26 に第一候補とした gemini-3-flash-preview は、一斉1回 OK（7.6秒）のあと 429 "exceeded your current quota" が3回＝無料枠が閉じた（3.1-pro-preview も同じ 429）。
  //  代わりに preview でない gemini-3.1-flash-lite: 一斉1回＋3回で 4/4（2.4/2.8/3.0/34.6秒・本文887〜927字・STOP）、
  //   約2,300字の長い問いでも 2/2（3.0/5.2秒・本文1,020/1,114字）。weightOf は "gemini-3"→3 のまま（予備）。
  //  3.8-flash の再採用条件: 一覧に残り、別の日の3回試験で 3/3 かつ 3.1-flash-lite より明確に良いとき（"gemini-3" の相対比較の基準）。
  //  旧: { label: 'gemini-3.8-flash', rawId/apiModel: 'gemini-3.8-flash' }（2026-11-11採用）
  // ★2026-12-05: 3.1-flash-lite → gemini-3-flash-preview に入れ替え（席数は21のまま）。
  //  3-flash-preview は 11/29 には 429 だったが、12/05 は本番条件で 4/4 OK（8.0〜13.9秒・本文705〜951字・STOP）。
  //  3.1-flash-lite も 12/05 は 1/1 OK（4.2秒・918字）なので、3-flash-preview が 429 を続けるならこの行を下の旧行へ戻す。
  //  旧: { label: 'gemini-3.1-flash-lite', rawId/apiModel: 'gemini-3.1-flash-lite' }（2026-11-29採用）
  { label: 'gemini-3-flash-preview', provider: 'gemini', rawId: 'gemini-3-flash-preview', apiModel: 'gemini-3-flash-preview', opts: {}, requires: ['E'] },

  // ★2026-11-15 追加（lead の予備 weight3）: Google Gemini 4 Hydrogen（無料枠で呼べる Gemini 4 世代。有料価格は $1.50/$7.50 の pro 級）。
  //  役割は lead（総合・統括）にした: council-roles.mjs の roleOf は "gemini"→generalist だが、generalist には既に gemini が3体
  //  （2.5-flash w1・3.5-flash-lite w3・3.8-flash w3）居る＝4体目を積むと恒久ルール5（同役割の予備に同一プロバイダを重ねない）に反する。
  //  lead は nemotron-3-ultra の2経路（nvidia w2・openrouter w3）だけで系譜が1つ、しかも 11/05 の実会議で lead 0/3 と弱い。
  //  pro 級のモデルを別系譜の lead 予備として置く。weightOf は "gemini-4"→3（恒久ルール3・新顔は予備から）。
  //  実測（りんくのPC・11/15。生データは同PCの一時フォルダの council-trial-2026-11-15-*.json / hydrogen-variants-2026-11-15.json）:
  //   - 課金の確認: 同じキーで gemini-4-argon（有料専用）は 429＝キーの project は無料枠のまま。Hydrogen は課金なしで 200。
  //   - council-trial（本番と同じ maxOutputTokens 8192 / temperature 0.6）3回: 503 / 200・63.8秒 / 200・88.7秒（どれも STOP・700字台）。
  //   - 本番条件で2並列: 200×2・56.7秒/58.1秒・STOP・733/760字・思考トークン 1.7k〜2.3k。結論→理由→懸念の形で (1)(2)(3) すべてに答えた。
  //   - 503（high demand）は10本中2〜3本。同じ時間帯の gemini-3.8-flash も同じ割合＝容量の混雑で、このモデル固有の死ではない。
  //   - temperature を外すと遅くなった（83〜90秒）ので geminiChat の既定（0.6）のまま。
  //   - thinkingLevel "low" は 35秒・思考 466 トークンまで縮んだが、成功が1回だけなので採らない（geminiChat は全 gemini 共通のため触らない）。
  //   - GET /models/gemini-4-hydrogen: inputTokenLimit 1,048,576 / outputTokenLimit 65,536 / thinking true。
  //  timeoutMs 150000: 本番条件で57〜89秒かかる。geminiChat の既定 90秒だと答えが届く前に打ち切る日が出る（deepseek-v4.1-flash の 11/09 と同じ判断）。
  //  昇格条件: 7日以上空けた実会議2回で FAILED ゼロ。
  //  撤去条件: 402/403（課金の要求）か、Gemini の一覧から消えたとき。503 だけなら容量の混雑なので撤去しない（ただし日報に記録する）。
  { label: 'gemini-4-hydrogen', provider: 'gemini', rawId: 'gemini-4-hydrogen', apiModel: 'gemini-4-hydrogen', opts: {}, timeoutMs: 150000, requires: ['E'] },

  // ★2026-11-18 追加（2席とも予備 weight3）: さくらのAI Engine（https://api.ai.sakura.ad.jp/v1・OpenAI互換）。
  //  無償プランは月3,000回で、超えると 429 で止まる（課金なし。manual.sakura.ad.jp/cloud/ai-engine/02-howto.html）。
  //  "preview/" のモデルは予告なく変わる・終わる → liveProbe を付けて毎日疎通を見る（恒久ルール4。/models の照合はしていない）。
  //  役割は恒久ルール5に合わせて1役割1席: deepseek=critic・glm=generalist（新しいプロバイダなので重ね積みにならない）。
  //  実測（りんくのPC・11/18。scripts/council-trial.mjs = max_tokens 1600・temperature 0.6・400〜800字の本番の問い）:
  //   - DeepSeek-V4.1-Flash: 200・11.2秒・本文553字・推論3,073字・stop → そのまま採用（opts なし）。
  //   - GLM-5.3-Flash: 1600 では推論2,846字で上限・本文429字で途中切れ（length）。max_tokens 3200 で 200・17.7秒・本文757字・
  //     推論4,860字・stop → max_tokens 3200 で採用。推論は message.reasoning に分かれて返り、本文に混ざらない。
  //   - 短い問い（結論・理由3つ・懸念1つ・400字以内）では3モデルとも 1600 で本文あり・4〜10秒・function calling も可。
  //  昇格条件: 7日以上空けた実会議2回で FAILED ゼロ。撤去条件: 一覧から消えた・402/403（課金の要求）。429 は月の上限なので撤去しない。
  //  ★見送り: preview/Kimi-K2.7-Code（implement 予備の候補）。本番の問いでは推論が止まらず本文が出ない:
  //   1600=本文737字で途中切れ / 3200=推論7,266字・本文0 / reasoning_effort low+3200=推論8,900字・本文0 /
  //   thinking disabled=推論4,310字・本文0（効かない） / chat_template_kwargs.enable_thinking=false=英語の独白が本文に漏れる。
  //   続けて叩くと 429（rate limit exceeded・月の上限ではない）が2回出た。再試験は別の日に max_tokens 6000 前後で。
  // ★2026-11-26 実会議（COUNCIL_FULL・問い2,150字）で2席とも本文0字: deepseek=推論5,541字・glm=推論11,259字で finish=length。
  //  11/18 の試験は400〜800字の問いで、長い問いほど推論が伸びて上限を食い切った。同日りんくのPCで同じ問いを直接投げた実測:
  //   - max_tokens 6000 でも両方 本文0字（reasoning_tokens 6000/6000）＝上限を上げても直らない。
  //   - deepseek + chat_template_kwargs.enable_thinking=false: 200・57秒・finish=stop・本文4,178字・推論0（日本語で書き切り）→ 採用。
  //     reasoning_effort "low" は推論2,169トークンで途中切れ（length）＝不採用。
  //   - glm: enable_thinking=false も thinking.disabled も無視され推論3,200/3,200・本文0 → 推論を止める手が無い。
  //     短い問い（〜800字）では 3200 で本文が出る（11/18）ので、maxPromptChars で長い問いのときだけ席を外す（meeting.mjs が見る）。
  { label: 'sakura/deepseek-v4.1-flash', provider: 'sakura', rawId: 'preview/DeepSeek-V4.1-Flash-1017', apiModel: 'preview/DeepSeek-V4.1-Flash-1017', opts: { max_tokens: 4000, chat_template_kwargs: { enable_thinking: false } }, timeoutMs: 90000, requires: ['SK'], liveProbe: true },
  { label: 'sakura/glm-5.3-flash', provider: 'sakura', rawId: 'preview/GLM-5.3-Flash', apiModel: 'preview/GLM-5.3-Flash', opts: { max_tokens: 3200 }, maxPromptChars: 1000, requires: ['SK'], liveProbe: true },
  // ★2026-11-26 追加（implement の予備 weight3＝weightOf の "sakura/"→3）: さくらの preview/Kimi-K2.7-Code。11/18 に見送った候補の再試験。
  //  mistral/codestral が 402 で抜け、implement は cloudflare/qwen2.5-coder-32b（w4）の単騎になったため、別プロバイダの席を足す。
  //  実測（りんくのPC・11/26・本番と同じ問い・temperature 0.6・30秒間隔で3回）: max_tokens 6000 で 3/3 OK・12.0/15.0/13.4秒・
  //   本文526/470/480字・推論2,554〜3,095字・finish=stop。429 は出なかった。roleOf は "kimi"+"code"→implement。
  //  max_tokens 6000 必須: 1600 だと途中切れ、3200 だと推論で使い切り本文0（11/18 の実測）。
  //  昇格条件: 7日以上空けた実会議2回で FAILED ゼロ。撤去条件: 一覧から消えた・402/403。
  { label: 'sakura/kimi-k2.7-code', provider: 'sakura', rawId: 'preview/Kimi-K2.7-Code', apiModel: 'preview/Kimi-K2.7-Code', opts: { max_tokens: 6000 }, timeoutMs: 90000, requires: ['SK'], liveProbe: true },
  // ★2026-11-29 追加（diverge の予備 weight3＝weightOf の "sakura/"→3）: さくらの preview/Qwen3.6-35B-A3B（11/26 以降に一覧へ出た新顔）。
  //  diverge は groq/qwen3.8-27b（w1）と cloudflare/qwen3.8-27b（w4）の2席で、中身は同じモデル＝経路は2つでも頭脳は1つ。別のモデルを予備に置く。
  //  実測（りんくのPC・11/29・council-trial 本番条件 max_tokens 1600 / temperature 0.6・3回）:
  //   - 既定（推論あり）: 0/3（推論で上限を使い切り本文0）。
  //   - chat_template_kwargs.enable_thinking=false: 3/3・1.8/2.1/2.2秒・本文732〜944字・stop → これで採用。
  //   - 約2,300字の長い問い（推論オフ）でも 2/2・3.2/4.2秒・本文963/1,284字・stop（glm のような maxPromptChars は要らない）。
  //  枠は sakura の他3席と共有（月3,000回・超えると429で止まり課金なし）。roleOf は "qwen3"→diverge。
  //  昇格条件: 7日以上空けた実会議2回で FAILED ゼロ。撤去条件: 一覧から消えた・402/403。
  { label: 'sakura/qwen3.6-35b-a3b', provider: 'sakura', rawId: 'preview/Qwen3.6-35B-A3B', apiModel: 'preview/Qwen3.6-35B-A3B', opts: { chat_template_kwargs: { enable_thinking: false } }, timeoutMs: 90000, requires: ['SK'], liveProbe: true },
  // ★2026-12-22 追加（generalist の予備 weight3＝weightOf の "kilo/"→3）: Kilo Gateway の upstage/solar-mini-4-5-free。
  //  名簿に無い系譜（Upstage・韓国）で、鍵なしで呼べる無料モデル（requires は空。KILO_API_KEY があれば付く）。
  //  実測（りんくのPC・12/22・scripts/council-trial.mjs 本番条件 max_tokens 1600 / temperature 0.6・3回）:
  //   3/3 OK・5.2/2.7/1.4秒・本文745/810/686字・結論→理由→懸念の形で答えた。推論オフの指定は不要。
  //  同じ Kilo の nvidia/nemotron-3-ultra-550b-a55b:free も 6/6 OK だったが、名簿の nvidia・openrouter の nemotron-3-ultra と同じモデル＝足さない。
  //  prime-intellect/intellect-4:free は 429×3＝見送り。
  //  昇格条件: 7日以上空けた実会議2回で FAILED ゼロ。撤去条件: 404/410・402/403（課金の要求）・一覧から消えた。429 は撤去しない。
  // ★2026-12-24 撤去: 12/24 の点検で 429「Sign up for free to continue…」4/4。12/22 には鍵なしで 3/3 だったが、鍵なしの呼び出しが打ち切られた。
  //  決まりでは 429 は撤去しないが、これは混雑ではなく「アカウントが要る」という恒常の拒否（何度呼んでも通らない）＝403 と同じ扱いにした。
  //  旧: { label: 'kilo/solar-mini-4.5', provider: 'kilo', rawId/apiModel: 'upstage/solar-mini-4-5-free', opts: {}, timeoutMs: 90000, requires: [], liveProbe: true }
  //  再採用の条件: KILO_API_KEY（無料アカウントの鍵）が環境に入り、本番条件の3回試験で 3/3。meeting.mjs・council-trial.mjs の kilo の口は残してある。
  // ★★2026-11-26 名簿の点検（会議メンバーを11/26時点の最新へ）。実測はすべて りんくのPC・scripts/council-trial.mjs
  //  （本番と同じ max_tokens 1600 / temperature 0.6。Gemini は maxOutputTokens 8192）。生データは同PCの作業フォルダの
  //  .artifacts/council-1126/trial-all.json・trial-3x.json（コミットしない）。
  //  採用: cloudflare/qwen3.8-27b（diverge 予備・推論オフ 3/3）・sakura/kimi-k2.7-code（implement 予備・max_tokens 6000 で 3/3）。
  //  撤去: cloudflare/nemotron-120b・cloudflare/qwen3-30b-a3b（11/20 廃止・410）・nvidia/diffusiongemma-26b（11/12 EOL・410）・
  //        mistral/codestral（402＝Mistral の無料枠が無くなった）。統合の3番手も nemotron-120b → cloudflare/deepseek-v4.1-flash（meeting.mjs）。
  //  ★同日の続き（鍵を作り直した後）: りんくが新しい NVIDIA_API_KEY を発行し、ユーザー環境変数と .env を差し替えた。
  //   名簿の3体は本番条件3回で復帰を確認: nemotron-3-ultra 3/3（13〜48秒）・3.5-super 3/3（18〜26秒）・3.5-lightning 2/3＋途中切れ1（本文2064字で上限）。
  //   NVIDIA の新顔: minimax-m3.1-flash を採用（上の行）。glm-5.3-flash・step-5-preview は推論オフでも本文0か120秒切れ（0/6）。
  //   moonshotai/kimi-k3.1-pro・mistralai/mistral-large-4-1t-a52b は 6/6・3/3 とも120秒切れ（呼べるが答えが返らない）。いずれも見送り。
  //  （以下は鍵を作り直す前の記録）
  //  ★NVIDIA は全モデルが 403 "Authorization failed"（/v1/models の一覧は取れる・chat だけ403）。実会議の記録では 11/15 23:15 から。
  //   モデルの問題ではなくキー（NVIDIA_API_KEY）の失効なので名簿からは外さない。build.nvidia.com でキーを作り直せば戻る（本人のログインが要る）。
  //   その間 nvidia の3体（nemotron-3-ultra・3.5-super・3.5-lightning）は会議で必ず落ちる。lead は openrouter/nemotron-3-ultra（3/3相当・23秒）と
  //   gemini-4-hydrogen が受け持つ。NVIDIA の新顔（GLM 5.3 Flash・MiniMax M3.1 Flash・Step 5 Preview・Kimi K3.1 Pro・Mistral Large 4・
  //   laguna-xs-2.1・nemotron-3-nano-omni）も同じ403で今回は測れなかった（推論オフも同じ）。meta/muse-glimmer-30b・google/gemma-4-31b-it は 11/24 EOL（410）。
  //   Qwen 4 系は NVIDIA の一覧に出ていない。
  //  昇格: なし。予備席（nemotron-3.5-super・3.5-lightning・diffusiongemma・gemini-4-hydrogen・sakura 2席）の実会議は、
  //   council/auto の記録で 11/15 以降1回も無い。nemotron-3.5-super の3回（すべて 11/05 の同じ日・FAILED 0）だけで「7日以上空けた2回」に届かない。
  //   統括の nvidia/nemotron-3-ultra は 11/05 以降 FAILED が多い（推論で上限を使い切る×6・403×1）が、キーを直すまで判断を保留。
  //  見送り（理由つき）:
  //   - gemini-3.8-flash（名簿・据え置き）: 一斉+指定で 0/4（503 と 180秒超え）。503 は容量の混雑なので撤去しない規約のまま。
  //   - gemini-4-hydrogen thinkingLevel "low"（再測定）: 1/3（200・9.2秒・本文830字・思考920トークン／503×2）。503 が続くので opts は足さない。
  //   - gemini-3-flash-preview: 3/3・8〜9秒・本文777〜902字で良好。ただし generalist の Gemini は既に lite と 3.8 の2席（恒久ルール5）。
  //     3.8-flash の 503 が次回も続くなら、3.8 の席をこれに替える第一候補。gemini-3.1-flash-lite: 2/3（503×1）。
  //   - gemini-4-argon・carbon・neon（新顔）: 429 "exceeded your current quota"＝無料枠では呼べない（有料専用）。
  //   - cloudflare/thinkingmachines/inkling-2-small: 3/3（推論オフでも 3/3・6〜14秒）だが properties に require_workers_paid=true＝Workers Paid 専用。不採用。
  //   - cloudflare/openai/gpt-oss-120b（effort low 3/3）: groq/gpt-oss-120b と同じ系譜で重複。cloudflare/glm-4.7-flash: 既定は 120秒切れ×3、推論オフで 3/3 だが23〜43秒と遅く、旧メンバー。
  //   - cloudflare/qwen3.8 以外の CF 新顔（glm-5.3・gemma-4-26b 等）は推論で上限を使い切り本文0。clairic/clef 系は会話モデルではない（400）。
  //   - openrouter/google/gemma-4-26b-a4b-it:free・gemma-4-31b-it:free: 429×4（枠なし）。inclusionai/ling-3.2-flash:free: 本文0×1・429×3。
  //     11/23 以降に増えた :free は無い（最新は 11/13 の ling-3.2-flash）。nemotron-3.5-super-vl:free・lightning:free・nano-omni:free・ernie-5.5・flint・lfm-3 は本文0。
  //   - sambanova: gemma-4-31B-it は一斉試験で1回 200 だったが、続けて 402×3（支払い方法の登録を要求）。全モデル 402＝不採用（支払い登録はしない）。

  // ★★2026-12-22 名簿の点検（会議メンバーを12/22時点の最新へ）。実測はすべて りんくのPC・scripts/council-trial.mjs（本番条件）。
  //  生データは同PCの github/_scratch/council-1222/（trial-all・retry・trial-zen-kilo。コミットしない）。
  //  名簿21体を一斉に1回: 19/21 OK。落ちたのは nvidia/minimax-m3.1-flash（120秒切れ）と gemini-4-hydrogen（503）。
  //   3回の試し直し: minimax 0/3（全部120秒切れ）→ 撤去。hydrogen 2/3（13秒台・503×1）→ 撤去しない決まりのまま予備に据え置き。
  //   410/402/404 は名簿に0件（410 は新顔の nvidia/mistral-large-4-1t-a52b＝12/15 に提供終了）。
  //  入れ替え: nvidia/minimax-m3.1-flash → kilo/solar-mini-4.5（新しいプロバイダ・鍵なし・3/3）。席数21のまま。
  //  昇格（scripts/council-promotion-check.mjs で council/auto の実会議を数えた。7日以上空けた2回で FAILED ゼロ）:
  //   groq/gpt-oss-20b（3→2・11/05・11/30・12/20）・nvidia/nemotron-3.5-lightning（3→2・11/30・12/20）・
  //   sakura/deepseek-v4.1-flash・sakura/qwen3.6-35b-a3b（3→2・11/30・12/20）。
  //   cloudflare の4席も条件は満たすが、課金の経路なので予備(4)のまま（据え置きの決まり）。cloudflare/gpt-oss-20b は 12/09 の失敗があり対象外。
  //  宿題(a) cloudflare/gpt-oss-20b の reasoning-only（12/09・reasoning_len=88）: 同じ形の問いで 15/15 OK・再現せず。
  //   max_tokens は入力を数えない・途中で切れても CF は本文を返す、を実測で確かめた。88字しか推論が返らずに上限1600を使い切った＝
  //   本文にも推論にも出ない所でトークンが消えている。同じ朝に同じ席が 60秒切れもしており、CF 側の一時的な不調の可能性が高い。
  //   直したこと: meeting.mjs の失敗文に out_tokens（実際に使った出力トークン数）と max_tokens を足した。次に起きたら
  //   「上限まで使ったのか・途中で止まったのか」が記録だけで分かる。参考: 成功時も 1079〜1517/1600 トークン使っており、余裕は少ない。
  //  宿題(b) カタログの「取得失敗: {}」: 200 以外を例外にしていなかったため、失敗が無くても {} と出て、本当の失敗は見えなかった。
  //   council-trial.mjs で 200 以外を「社名: HTTP 番号 本文」で出すようにした。
  //  見送り（理由つき）:
  //   - Qwen4-35B-A3B・MiniMax M4・GLM 5.4: どの /models にも無い（GLM は 5.3 系だけ）。
  //   - OpenCode Zen の *-free 5つ: 全部 429「Free models work in OpenCode; subscribe」＝API からは使えない。
  //   - Z.ai GLM-4.7-Flash: このPCに鍵なしで見送り。Cohere は試用鍵が商用不可＝使わない。
  //   - gemini-3.1-flash-lite（3/3・2秒）・gemini-4-helium（2/3・20〜31秒）・nvidia/nemotron-3-nano-omni（推論オフ 3/3・7〜8秒）:
  //     generalist は足りている（12/14 と同じ判断）。
  //   - Cloudflare の新顔（phonellm-mini-alpha-2・inkling-2-small・deepseek-v4.1-flash-1214・glm-4.7-flash・llama-4-scout・granite 等）は課金の経路＝席を増やさない。
  //   - mistral/codestral-2508・latest: OK だが 12/14 と同じ理由で戻さない。sambanova は全部 402・503。
  //   - openrouter の :free 新顔: 本文0（flint・lfm-3・nemotron-3.5 系）か 429（glm-5.3・gemma-4・intellect-4）。
  // ★★2026-12-14 名簿の点検（会議メンバーを12/14時点の最新へ）。実測はすべて りんくのPC・scripts/council-trial.mjs（本番条件）。
  //  生データは同PCの github/_scratch/council-1214/（trial-all・trial-retry。コミットしない）。
  //  名簿21体を一斉に1回: 20/21 OK。落ちたのは gemini-3.5-flash-lite の 503（試し直し 3回で 2/3・2.4〜8.2秒＝撤去しない決まりのまま主力に据え置き）。
  //   410/402/404 は0件＝撤去なし。追加・入れ替えなし（席数21のまま）。
  //  昇格なし: 12/07 以降の実会議（12/09 の4本）に出たのは常連4〜5体だけで、予備(weight3)は一度も召集されていない＝「7日以上空けた2回」の記録が作れない。
  //  観察（撤去理由ではない）: cloudflare/gpt-oss-20b（w3）が 12/09 の実会議2本で reasoning-only（finish=length・reasoning_len=88）。試験では 1/1（5.9秒・1952字）。
  //  見送り（理由つき）:
  //   - Qwen4-35B-A3B（12/4）・MiniMax M4（12/3）・GLM 5.4（12/2）: groq・NVIDIA・Cloudflare・sakura・OpenRouter(:free)・Gemini のどの /models にも無い。
  //   - mistral/codestral-latest・2508: 11/26 の 402 が解けて 4/4 OK（3.9〜4.5秒・971〜1212字）。ただし同じキーの他モデルは 429 のままで、
  //     無料で呼べているのか課金が有効になったのかを確かめられない＋実装レビューは laguna・kimi-k2.7-code・qwen2.5-coder の3席で足りている＝戻さない。
  //   - gemini-omni-1.2-flash: 429（無料枠なし）。gemini-decision-1: generateContent は 404（Decisions API 専用＝分類器で使用中、席には使わない）。
  //   - gemini-3.5/3.6/3.7/3.8-flash・3.1-flash-lite: OK だが 3-flash-preview より速くない／汎用は足りている。gemini-3.1-pro・4-carbon・4-neon は 429、4-argon は 404。
  //   - nvidia/kimi-k3.1-pro: 120秒切れのあと推論オフで 94秒 1回 OK（不安定のまま）。mistral-large-4・glm-5.3-flash・step-5-preview: 本文0。
  //     nemotron-3-nano-omni: 推論オフで OK だが汎用は足りている。Cloudflare の新顔（phonellm-mini・llama-4-scout・granite-4.0-h-micro・inkling 等）は課金の経路＝席を増やさない。
  //   - openrouter の :free 新顔（muse-ember-1.1・flint・lfm-3 等）は本文0、gemma-4 は 429。sambanova は全部 402。
  // ★★2026-12-07 名簿の点検（会議メンバーを12/07時点の最新へ）。実測はすべて りんくのPC・scripts/council-trial.mjs（本番条件）。
  //  生データは同PCの github/_scratch/council-1207/（trial-all・trial-new・classifier-eval。コミットしない）。
  //  名簿のうち無料の16体（cloudflare・local を除く）を一斉に1回: 15/16 OK。落ちたのは gemini-4-hydrogen の 503 だけ（撤去しない決まりのまま）。
  //   410/402/404 は0件＝撤去なし。追加・入れ替え・昇格もなし（席数21のまま）。
  //  観察: nvidia/nemotron-3-ultra（lead w2）は 12/05 に推論を切った後 33秒・本文1994字で返った（浅くない）。実会議の統合は PR 本文の記録を見る。
  //  分類器: Gemini Decisions API（gemini-decision-1）を1番目に入れた（council-roles.mjs の classifyByDecisions）。24問で 23/24・p50 0.31秒、
  //   今の1番手 gemini-3.5-flash-lite は 20/24（429 が4問）・p50 0.66秒。確信度0.6未満・失敗・鍵なしは今までの連鎖へ落ちる。席には使わない。
  //  見送り（理由つき）:
  //   - nvidia/perplexity-ai/pplx-decider-v1.3（NVIDIA 一覧の新顔）: 404×3。
  //   - sakura/preview/gemma-4-31B-it: 3/3（5〜7秒・651〜730字）。11/29 と同じく generalist は足りている＝足さない。
  //   - sakura/gpt-oss-120b（sakura 一覧にあり名簿に無い）: 6/6（2〜6秒）だが groq/gpt-oss-120b と同じモデル＝重複で足さない。
  //   - nvidia/moonshotai/kimi-k3.1-pro: 503 のあと推論オフで 81秒 1回 OK。120秒の内側ぎりぎりで不安定のまま。
  //   - nvidia/mistralai/mistral-large-4: 120秒切れ。nvidia/z-ai/glm-5.3-flash・stepfun-ai/step-5-preview: 本文0。
  //   - inkling-2-small は Cloudflare（課金）なので測らない。Qwen 4 は groq・NVIDIA・Gemini・sakura・OpenRouter のどの一覧にも無い。
  //   - openrouter の gemma-4 :free は 429。gemini-3.1-pro・4-carbon・4-neon は 429（無料枠なし）、4-argon は 404。
  // ★★2026-12-05 名簿の点検（会議メンバーを12/05時点の最新へ）。実測はすべて りんくのPC・scripts/council-trial.mjs（本番条件）。
  //  生データは同PCの github/_scratch/council-1205/（trial-all・trial-pending・trial-inkling・trial-sakura-glm。コミットしない）。
  //  名簿21体を一斉に1回: 19/21 OK。sakura/GLM-5.3-Flash は1回だけ途中切れ（191字）→ 3回試験で 3/3 OK（13.8〜17.1秒・713〜802字）＝据え置き。
  //   gemini-4-hydrogen は 503（撤去しない決まりのまま）。410/402/404 は0件＝撤去なし。
  //  入れ替え: gemini-3.1-flash-lite → gemini-3-flash-preview（4/4・8.0〜13.9秒・705〜951字。理由は gemini の行）。席数21のまま。
  //  昇格: nvidia/nemotron-3.5-super を予備(3)→常連(2)。実会議 11/05(3回)・11/30(1回) FAILED 0（council-roles.mjs の weightOf）。
  //   groq/gpt-oss-20b も FAILED 0 だが gpt-oss-120b の軽い控えとして予備の設計＝据え置き。
  //   cloudflare/qwen2.5-coder・deepseek-v4.1-flash も FAILED 0 だが Cloudflare は課金＝出番を増やさないため昇格しない。
  //  観察（撤去理由ではない）: nvidia/nemotron-3-ultra（lead w2）は実会議 11/29・11/30・12/04 で推論のみの FAILED が続く。試験では 1/1（19.3秒）。
  //  見送り（理由つき）:
  //   - nvidia/moonshotai/kimi-k3.1-pro: 1/6（120秒切れ1・503 キュー待ち上限×4・200 59.6秒1回）。不安定。
  //   - nvidia/mistralai/mistral-large-4-1t-a52b: 0/3（本文0 108秒・120秒切れ×2）。
  //   - nvidia/z-ai/glm-5.3-flash: 0/6（既定は本文0×3・推論オフは途中切れ×3 217〜419字）。
  //   - nvidia/stepfun-ai/step-5-preview: 一斉では 32.4秒 749字 OK だが、3回試験は 0/6（既定は本文0×3 52〜56秒・推論オフは本文0×2と途中切れ358字）。
  //   - nvidia/thinkingmachines/inkling-2-small（NVIDIA 一覧に新しく出た）: 0/6（途中切れ×4 59〜117秒・120秒切れ×2）。
  //   - nvidia/nemotron-3-nano-omni-reasoning: 推論オフ 10.5秒 OK・既定は本文0、generalist は足りている。
  //   - gemini-3.8-flash（旧メンバー）43.7秒・3.5-flash 12.9秒・3.6-flash 23.9秒・3.7-flash 20.7秒 は OK だが 3-flash-preview より遅い。
  //     gemini-4-argon は 404（新規利用者には提供終了）、4-carbon・4-neon・3.1-pro-preview は 429（無料枠なし）。
  //   - mistral（codestral 200 のあと 429）・sambanova（全部 402）は指示どおり採らない。
  //   - cloudflare は課金なので席を増やさない（inkling-2-small・llama-4-scout 9.2秒・granite 30.8秒 などは OK でも足さない。glm-5.3・gemma-4-26b・glm-4.7-flash は本文0、clairic・clef・eurollm 400、apertus 403）。
  //   - openrouter の :free: flint・ernie-5.5・lfm-3・nemotron-3.5 は本文0、gemma-4 は 429、particle-1 は途中切れ、nano-omni は 1/2。
  //   - groq の新顔は orpheus（音声・規約同意）と allam-2-7b（途中切れ）だけ。sakura にも新顔なし。Qwen 4 は groq・NVIDIA・Cloudflare・sakura・OpenRouter のどれにも無い。
  //  linktree の design-council.mjs: 既定は gemini-3.5-flash-lite（origin/main）。同じ設定で 4.2秒・STOP＝直さない。
  // ★★2026-11-29 名簿の点検（会議メンバーを11/29時点の最新へ）。実測はすべて りんくのPC・scripts/council-trial.mjs（本番条件）。
  //  生データは同PCの github/_scratch/council-1129/（trial-all・trial-r3・longprompt。コミットしない）。
  //  名簿19体を一斉に1回: 17/19 OK。落ちた2体は gemini-3.8-flash・gemini-4-hydrogen の 503（high demand）。410/402 は0件＝提供終了・有料化の撤去なし。
  //  入れ替え: gemini-3.8-flash → gemini-3.1-flash-lite（理由と数字は gemini の行）。
  //  追加（予備 weight3）: nvidia/laguna-xs-2.1（implement）・sakura/qwen3.6-35b-a3b（diverge）。
  //  据え置き:
  //   - gemini-4-hydrogen: 1/4（503×3・200 16.4秒）。503 は撤去しない決まりのまま。
  //   - gemini-3.5-flash-lite（12/1 に 2.5-flash の転送先になる主力）: 4/4・1.8〜2.6秒・本文655〜957字。主力のまま問題なし。
  //   - sakura/kimi-k2.7-code: 4/4・14〜24秒・本文509〜849字・stop（max_tokens 6000）。11/26 と同じ実態で健在。
  //   - nvidia/nemotron-3-ultra-550b（lead w2）: 今日は 1/1（21.5秒）。ただし実会議（council/auto）では 11/05・11/12 に FAILED が多い（11/15 は鍵切れの403）。
  //  昇格: なし。council/auto の実会議は 11/15 が最後で、予備席の出番は 11/05 の1日だけ（「7日以上空けた2回」に届かない）。
  //  見送り（理由つき）:
  //   - gemini-3-flash-preview: 1回 OK のあと 429 "exceeded your current quota"×3＝無料枠が閉じた。gemini-3.1-pro-preview も 429。gemini-4-argon・carbon・neon も 429（有料専用）。
  //   - gemini-3.5-flash・3.6-flash: 120秒切れ。3.7-flash: 503（中身は 3.8 へ転送）。
  //   - nvidia/moonshotai/kimi-k3.1-pro: 2/2 とも120秒切れ。mistralai/mistral-large-4-1t-a52b: 120秒切れ（scout の "hi" は 200・1.2秒）。どちらも答えが返らない。
  //   - nvidia/z-ai/glm-5.3-flash: 既定・推論オフとも本文0（推論のみ）。stepfun-ai/step-5-preview: 途中切れか本文0。
  //   - nvidia/nemotron-3-nano-omni-30b-a3b-reasoning: 推論オフで 4/5 だが既定は本文0、generalist は既に6席＝足さない。
  //   - nvidia/meta/muse-glimmer-30b・google/gemma-4-31b-it: 11/24 に提供終了（410）。council-trial の NVIDIA 候補一覧からも外した。
  //   - sakura/preview/gemma-4-31B-it: 3/3（5.6〜6.4秒）だが generalist は足りている＝足さない（足すなら generalist に穴が出たとき）。
  //   - mistral/codestral-2508: 一斉で1回 200 のあと 402×3（"You need a subscription"）。他の Mistral も codestral-latest を含め全部 402＝不採用（課金しない）。
  //   - sambanova: GLM-5.3・MiniMax-M3.1-Flash・gemma-4-31B-it・gpt-oss-120b すべて 402（支払い方法の登録を要求）。
  //   - openrouter の :free: gemma-4-26b/31b は 429、ernie-5.5-flash・lfm-3・flint・nemotron-3.5 系・nano-omni は本文0、particle-1 は途中切れ。
  //   - cloudflare: inkling-2-small（Workers Paid 専用）・gpt-oss-120b（groq と重複）・glm-4.7-flash（推論オフ15.6秒・旧メンバー）・glm-5.3・gemma-4-26b（本文0）・
  //     granite-4.0-h-micro・llama-4-scout（40秒台）・phonellm-mini-alpha-2（alpha の小型）・apertus-v1.5-8b（403）・eurollm-9b（400）。
  //   - groq の新顔は orpheus（音声・規約同意が要る）と allam-2-7b（途中切れ）だけ。Qwen 4 はどの一覧にも出ていない。

  // 2026-06-?? 追加 → 2026-07-31 撤去（openrouter/gpt-oss-120b）:
  //   本改修でrawIdを空('')から'openai/gpt-oss-120b:free'に埋めた直後の初回実行で
  //   カタログ不在を検知（adoptedHealthにmissingStreak=1として記録）。実機で直接叩いて
  //   確認したところ HTTP 404、エラー本文:「This model is unavailable for free. The
  //   paid version is available now - use this slug instead: openai/gpt-oss-120b」。
  //   OpenRouterが120bの無料枠提供を終了し、20b版のみ無料枠に残す方針に変更した模様
  //   （実際 /models 一覧には 'openai/gpt-oss-20b:free' は存在する）。
  //   役割の穴: このエントリは元々「予備の1票」（コメント参照）。critic役はgroq勢+
  //   nvidia/deepseek-v4-proが健在で実害なし。gpt-oss-20b:freeへの乗り換えは今回は
  //   見送り（groq/gpt-oss-20bと役割・系統が重複するため採用価値が薄い。未検証）。

  // ★2026-08-25 NIMの探索記録（lead役の頭脳を3系統目に増やす試み → 採用ゼロ）:
  //  lead役は nvidia/nemotron-3-ultra-550b と openrouter版が同一モデル(経路違い)で、
  //  実質の頭脳は nemotron と mistral-large の2種類しかない。3種類目を探したが全滅。
  //  ★NIMの /v1/models は「呼べるモデル一覧」ではない。カタログ102件に在籍していても
  //   /v1/chat/completions が404を返すモデルが多数ある（実測: llama-3.1-nemotron-ultra-253b-v1,
  //   mistralai/mistral-large-2-instruct, ai21labs/jamba-1.5-large-instruct, 01-ai/yi-large は
  //   いずれもライブ/v1/modelsに在籍しつつ呼ぶと404）。採用中の nemotron-3-ultra-550b-a55b は
  //   同時刻に200で健在＝キーの問題ではない。
  //  → NIMからのlead補強は打ち止め。他プロバイダに大型が出たときに再検討する。
  //  （council-scoutのカタログ照合はNIMについては「消滅の検知」にしか使えない。
  //    在籍していることは呼べることを意味しないため、採用判断には必ず実機プローブを使う）

  // 2026-08-13 全プロバイダ探索の記録（devstral撤去→codestral採用と同日）: 採用ゼロで確定。
  //  サブエージェント報告を司令塔が全数叩き直した結果、以下4候補すべて見送り。
  //  - mistral/zai-glm-5-2 (aliases: glm-5-2): /v1/modelsに実在・deprecationなし・
  //    4並列200 OK(2642〜5421ms)・通常contentで返る(glm-4.7-flash型の特殊対応不要)と
  //    健康体だが、roleOfの"glm"判定でcriticになり、critic予備には既にmistral/
  //    magistral-small(同一プロバイダ・weight3)が居るため恒久ルール5に真正面から抵触。
  //    magistral-smallとの入替も却下: magistralの採用価値は速度でなく「critic予備で唯一の
  //    非DeepSeek系譜」（同エントリのコメント参照）であり、GLM系譜は既にcloudflare/
  //    glm-4.7-flashがcritic正席に居る。入替はMistral推論系譜を失いGLM系譜を重複させる
  //    ＝批判の視点多様性の純減。速度差はweightOfの既定方針（並列会議では律速に
  //    ならないため遅さで格下げしない）により判断材料にしない。owned_by:mistralaiと
  //    表示され系譜自体に不確実性があるが、GLM系譜でも自社命名でも採用理由が立たない
  //    ためどちらとも裏取り不要と判断。criticは正1+予備4+ローカルの最厚役割で、
  //    selectMembersは毎会議critic1体しか取らず、6体目の実戦投入機会も事実上無い。
  //  - gemini-3.6-flash: 3並列200 OK(2735〜4041ms)だが応答8〜25字（max_tokens 200の
  //    簡易プロンプト）で実物プロンプト未検証。roleOf=generalist・weightOfは"gemini-3"
  //    判定でweight3となり、gemini-3.5-flash(同役割・同プロバイダ・weight3予備)との
  //    重ね積み＝恒久ルール5抵触。同一プロバイダの世代違いは経路も頭脳も増やさない
  //    （「経路の冗長化と頭脳の多様化は別物」のどちらでもない）。lead転用は実物
  //    プロンプト裏取り（codestral採用時の水準）を欠くため不可。再検討条件:
  //    gemini-3.5-flashが撤去基準(429/503)を踏んだ日の後継一番手として、実物プロンプト
  //    裏取りの上で「追加でなく入替」なら可。
  //  - openrouter経由 cohere/north-mini-code:free: 2並列200 OKだが10367/12248msと遅い。
  //    致命点はCohereトライアルキーの「商用利用不可」規約がOpenRouter経由の:freeに
  //    及ぶか未確認であること。本会議は業務判断に使うためライセンス未確認は
  //    fail-closedで採用不可（恒久ルール1「公式ドキュメントで確認してから触る」と
  //    同じ姿勢。公式一次情報で商用可が確認できたら再検討可）。性能面でも実装席は
  //    selectMembersが1つしか取らず、openrouter判定のweight3はmistral/codestralと
  //    同重み・配列順後置で一度も実会議に出られない＝採用の実益もゼロ。
  //  - nvidia/minimax-m3: サブエージェントは708〜816msでlead本命と推したが、司令塔の
  //    再測定で2並列0/2（両方429）。恒久ルール2（実機2並列以上の200 OK）不適合で採用不可。
  //    gemini-3.5-flashの前例（2026-06-25見送り→07-04再検証で採用）に倣い恒久拒否は
  //    しない: 7日以上空けた再測定で2並列200 OKならlead予備候補として再検討可。
  //    leadは今も最弱役割のため、健康でありさえすれば採用動機がある唯一の候補。
  //  lead上限問題は本探索では未解決（nemotron-3-super-120bも31秒で実用外）。lead正規は
  //  nvidia/nemotron-3-ultra-550bのまま変更なし。
  //  教訓: サブエージェントの実測報告は今回、1件が10倍超の乖離（610ms報告→実測10秒台）、
  //  1件が生死逆（lead本命と推薦→実測429×2）だった。実測数値は司令塔の叩き直しを経ない
  //  限り採否の根拠にしない（「会議は素材であって結論ではない」の計測版）。
];

/**
 * requires の略号 → 実際の環境変数名。**この一覧が唯一の正本。**
 *
 * ★2026-08-25 追加（16体中4体が黙って落ちていた事故の再発防止）:
 *  従来この対応表は3箇所に手書きコピーされていた——meeting.mjs の ENV_FLAGS、
 *  COUNCIL-HOWTO.md のトラブルシュート節、council-fable スキルの起動手順。
 *  プロバイダを足すたび3箇所を更新する設計だったため、SambaNova(2026-07-31)と
 *  Mistral(2026-08-05)の追加時に**文書側2箇所とも漏れた**。
 *  結果、スキル経由の会議は SAMBANOVA_API_KEY / MISTRAL_API_KEY が流れず
 *  **16体中12体でしか回っていなかった**（critic 4→2・lead 3→2・implement 2→1）。
 *  meeting.mjs は該当メンバーを無言で skip するため、誰も気づけなかった。
 *  ＝うっかりではなく「正本が複数ある」構造の問題。
 *
 *  以後、**envの一覧を文書に書かない**。手順書は `node scripts/council-env.mjs --ps`
 *  を案内するだけにし、実体はここから生成する。プロバイダを増やすときは
 *  LINEUP に requires を書き、この表に1行足すだけでよい（文書の更新は不要）。
 */
export const ENV_NAMES = {
  G: 'GROQ_API_KEY',
  N: 'NVIDIA_API_KEY',
  O: 'OPENROUTER_API_KEY',
  E: 'GEMINI_API_KEY',
  // ★2026-09-16 変更: Workers AI 用は CF_WORKERS_AI_TOKEN が正。
  //  CLOUDFLARE_API_TOKEN（ゾーンDNS用に発行）ではアカウント系権限が無く Workers AI が
  //  401 になる。CF勢6体が毎回401で落ちていた真因。meeting.mjs / scout-models.mjs 側は
  //  `CF_WORKERS_AI_TOKEN || CLOUDFLARE_API_TOKEN` のフォールバックで両対応にしてある。
  //  正本: web-ios-android/docs/ai-workflows/MULTI-BRAIN-HOWTO.md（権限はWorkers AIだけ）。
  CF: 'CF_WORKERS_AI_TOKEN',
  CF_ACC: 'CLOUDFLARE_ACCOUNT_ID',
  SN: 'SAMBANOVA_API_KEY',
  MI: 'MISTRAL_API_KEY',
  // 2026-11-18 追加: さくらのAI Engine（"<UUID>:<シークレット>" を Bearer で送る）。
  SK: 'SAKURA_AI_ENGINE_TOKEN',
  // 2026-12-29 追加: Ultra の月 $200 API クレジットの鍵（LINEUP の席ではなく meeting.mjs が統括・統合の席に使う）。
  //  council-env.mjs --ps がこのプロセスにだけ流す。ANTHROPIC_API_KEY とは別名にしてあり、PC 全体の Claude Code は拾わない。
  AC: 'ANTHROPIC_CREDIT_API_KEY',
};

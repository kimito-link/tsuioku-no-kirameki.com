/**
 * 外国語の「どの話でも出る語」(冠詞・代名詞・前置詞・あいさつ・笑い声)の正本。
 * いまの話題・レポートのよく出る言葉は、どれもここを通す(サービスや画面ごとに語の一覧を持たない)。
 * アクセント記号は外して比べるので、一覧には記号なしで書く。
 *
 * @module foreignFunctionWords
 */

const LIST = {
  en: `the this that these those there here and but for with from about into than then because while until
    you your he she his her him it its we our us they them their me my who what when where why how which
    is are was were be been am do does did has have had can could will would should not no yes so if or as at by in of on to up an
    all just like very more still one some any im dont cant didnt its thats whats youre get got now too really out off over also
    only even much many well oh ok okay yeah hello hi hey thanks thank`,
  es: `el la los las lo un una unos unas de del al y que en es por para con como pero mas muy si no se te me le les nos su sus tu tus mi mis
    yo ella ellos usted ustedes nosotros este esta esto estos estas ese esa eso esos esas estoy estan estamos soy eres son ser fue hay
    tiene tienes tengo voy vas va vamos quien cual cuando donde porque todo todos toda todas nada algo aqui ahi ahora hoy ya asi tal
    tambien siempre nunca desde hasta entre sobre sin bien uy ay hola oa ola gracias
    algun alguna algunos algunas otro otra otros otras mismo misma cada ni pues entonces luego antes despues
    estar estaba estabas estaban estuvo estuve tener tenia tenian tenemos tienen tuvo tuve hacer hace haces hacen haciendo hago hizo hecho
    haber habia han he poder puede puedes pueden puedo podria querer quiere quieres quieren quiero decir dice dices dicen digo dijo
    llegar llega llego ir iba era eran sera saber sabe sabes creo deja`,
  pt: `os as um uma do da dos das no na nos nas em ao aos com sem pra por que nao sim voce vc vcs eu ele ela eles elas meu minha seu sua
    esse essa isso este isto mas mais muito tem ta to estou sou foi vai vou quem qual quando onde tudo aqui la agora ja tambem oi obrigado obrigada`,
  fr: `le les un une des du de et est ce ces cet cette cest je tu il ils elle elles nous vous que qui quoi dans pour pas plus avec sur mais
    ou suis sont au aux mon ton son ma ta sa mes tes ses leur tres bien trop tout tous comme fait oui non ca moi toi etre avoir par
    quand alors aussi bonjour salut merci`,
  de: `der die das den dem des ein eine einen einem einer ich du er sie es wir ihr mir mich dich dir ist sind bist und oder aber nicht kein
    keine ja nein mit von fur auf zu im um aus bei nach wie wer wo wenn dann noch auch nur schon mal sehr hier doch habe haben wird
    werden kann hallo danke`,
  it: `il gli di della che chi non sono sei per una questo questa cosa anche ma io mi ti ci vi piu perche molto ciao`,
  nl: `het een ik je jij niet dat wat voor zijn met ook maar`,
  pl: `nie jest sie co jak czy ale tak`,
  id: `yang ini itu apa ada aku kamu dia kita di ke dari dan atau tidak gak ga nggak bisa mau udah sudah lagi juga aja saja buat untuk
    dengan kok kak sih dong`,
  tl: `ang ng sa mga ako ikaw ka mo po yung lang naman hindi ito`, // ko は格闘ゲームの KO と同じ字なので入れない
  tr: `bir bu ve ile icin cok ne mu var yok sen ama gibi daha`, // ben(私)は人の名前と同じ字なので入れない
  vi: `khong cua nay cho voi duoc oi va co`,
  ru: `что это как не на так все он она они мы вы ты для но по за от из же бы да нет уже еще или мне меня тебя тут там кто где когда почему
    привет`,
  ko: `이거 그거 저거 이게 그게 진짜 너무 그냥 오늘 지금 뭐야 나는 나도 근데 그리고 제발 정말 완전 많이 아니 안녕 안녕하세요`,
  zh: `这个 那个 什么 怎么 为什么 不是 就是 可以 没有 我们 你们 他们 真的 一个 现在 知道 还是 但是 因为 所以 如果
    這個 那個 什麼 怎麼 為什麼 沒有 我們 你們 他們 一個 還是 因為`,
  th: `ครับ ค่ะ คะ นะ ไม่ มี ที่ เป็น ก็ แล้ว อะไร`,
  ar: `في من على هذا ما لا يا`,
};

const WORDS = new Set(Object.values(LIST).flatMap((s) => s.split(/\s+/)).map(plainForm));

/** 笑い声(jajaja・hahaha・rsrs・xd・хаха・ㅋㅋ)。伸ばし方が人によって違うので形で見る。 */
const LAUGH = /^(?:[jh]*([aei])(?:[jh]+\1)*[jh]*|(?:rs|ks){2,}s*|x+d+|(?:ха|ах|хе){2,}х?|[ㅋㅎ]+)$/;

/** 小文字にし、ラテン文字のアクセント記号を外す(日本語の濁点には触れない) @param {string} w */
function plainForm(w) {
  const f = w.normalize('NFKC').toLowerCase();
  return /\p{Script=Latin}/u.test(f) ? f.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : f;
}

/**
 * 話題や頻出語に出しても意味のない外国語か。c'est・don't のような縮約は、切った全部がそうなら外す。
 * @param {unknown} word
 * @returns {boolean}
 */
export function isForeignFunctionWord(word) {
  const w = plainForm(String(word ?? '').trim());
  if (!w) return false;
  if (WORDS.has(w) || LAUGH.test(w)) return true;
  const parts = w.split(/['’]/);
  return parts.length > 1 && (WORDS.has(parts.join('')) || parts.every((p) => p.length < 2 || WORDS.has(p) || CONTRACTED.has(p)));
}

/** 英語の縮約の後ろ側(you're・we've・I'll) */
const CONTRACTED = new Set(['re', 've', 'll']);

const CUT_WORD = /[\p{Script=Latin}\d]*(?:[^\P{Script=Latin}A-Za-z]|(?<=[A-Za-z])['’](?=[A-Za-z]))[\p{Script=Latin}\d'’]*/gu;

/**
 * アクセント記号や ' の入った語を空白に置く。英字だけを拾う分かち書きが está を「est」、don't を「don」に切るのを防ぐ。
 * 語そのものは segmentJapaneseWords が丸ごと拾う。
 * @param {string} text NFKC 済みの本文
 * @returns {string}
 */
export function withoutCutWords(text) {
  return text.replace(CUT_WORD, ' ');
}

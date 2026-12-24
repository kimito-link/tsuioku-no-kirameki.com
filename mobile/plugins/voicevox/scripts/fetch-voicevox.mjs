/**
 * VOICEVOX の部品(CORE・ONNX Runtime・辞書・音声モデル)を取って、プラグインの中に置く。
 *   大きいのでコミットしない。アプリを組み立てる前に1回走らせる(取った物は .cache/ に残る)。
 *
 * 使い方: node scripts/fetch-voicevox.mjs ios|android
 *
 * 取った物は sha256 を照合し、違えば止まる。利用規約(アプリへの組み込み可・「VOICEVOX:キャラクター名」の表示が要る):
 *   音声モデル    https://github.com/VOICEVOX/voicevox_vvm/releases/download/0.17.1/TERMS.txt
 *   ONNX Runtime https://github.com/VOICEVOX/onnxruntime-builder/releases/tag/voicevox_onnxruntime-1.23.2
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache');
const CORE = 'https://github.com/VOICEVOX/voicevox_core/releases/download/0.17.1';
const ORT = 'https://github.com/VOICEVOX/onnxruntime-builder/releases/download/voicevox_onnxruntime-1.23.2';
const DICT_FILES = {
  'sys.dic': 'ca57d9029691a70a5dfb99afc2844180256161d7130da65b1a867510e129b9a6',
  'matrix.bin': '62fd16b4f64c851d5dc352ef0d5740c5fc83ddc7c203b2b0b1fc5271969a14ce',
  'char.bin': '888ee94c5a8a7a26d24ab3f1b7155441351954fd51ea06b4a2f78bd742492b2f',
  'unk.dic': 'ce97851ecda075914fa3ffe7294a1ab34ee4f6d56ba6bf9197d74143b5dffbfe',
  'left-id.def': 'db1adac8a7f9e5854cd82ea044c85115249206c8181b9d88cf92ae2ee5e87b84',
  'right-id.def': 'db1adac8a7f9e5854cd82ea044c85115249206c8181b9d88cf92ae2ee5e87b84',
  'pos-id.def': '3460aa742053085af47cdfc889a1e0e6f557e89b406e501ba81c9ccc286de0c7',
  'rewrite.def': '7f7c8dfbfe24092e8a149a9b6e0a3a7f1c2cf37d6c3dc29d1cccc6c004da9c1c',
  COPYING: 'f4eca42ebd930e2c6e57fca58319d989bebcd1510cb7714b149c50f5425135ea'
};

const at = (/** @type {string[]} */ ...p) => path.join(ROOT, ...p);

/** @param {string} file @param {string} sha256 */
function verify(file, sha256) {
  const got = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (got !== sha256) throw new Error(`sha256 が違います: ${path.basename(file)}\n  期待 ${sha256}\n  実物 ${got}`);
}

/** @param {string} url @param {string} [sha256] */
async function download(url, sha256) {
  const file = path.join(CACHE, path.basename(url));
  if (!existsSync(file)) {
    console.log(`取得 ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    writeFileSync(`${file}.part`, Buffer.from(await res.arrayBuffer()));
    renameSync(`${file}.part`, file);
  }
  if (sha256) verify(file, sha256);
  return file;
}

/** 新しい空のフォルダに展開して、その場所を返す。 @param {string} archive */
function extract(archive) {
  const dir = path.join(CACHE, `${path.basename(archive)}.d`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  // Windows と macOS の tar は zip も読む。Linux の tar は読まない。
  if (process.platform === 'linux' && /\.(zip|aar)$/.test(archive)) execFileSync('unzip', ['-q', archive, '-d', dir]);
  else execFileSync('tar', ['-xf', archive, '-C', dir]);
  return dir;
}

/** 辞書と音声モデル(どちらの OS も同じ)。 @param {string} dest */
async function placeData(dest) {
  const model = await download('https://github.com/VOICEVOX/voicevox_vvm/releases/download/0.17.1/0.vvm',
    'ecd35374d4182cd883cba5040376f7f888cc6ba248b1c2f4cea07cdb34bb1318');
  // 配布元に sha256 が無いので、展開した中身を1つずつ照合する。
  const dict = path.join(extract(await download('https://github.com/r9y9/open_jtalk/releases/download/v1.11.1/open_jtalk_dic_utf_8-1.11.tar.gz')),
    'open_jtalk_dic_utf_8-1.11');
  rmSync(dest, { recursive: true, force: true });
  for (const [name, sha256] of Object.entries(DICT_FILES)) {
    verify(path.join(dict, name), sha256);
    cpSync(path.join(dict, name), path.join(dest, 'dict', name));
  }
  cpSync(model, path.join(dest, '0.vvm'));
}

async function ios() {
  const core = extract(await download(`${CORE}/voicevox_core-xcframework-0.17.1.zip`,
    'd01e1d511895944a86857d736bc0e0a1a079a4ed68f985477f4f327bdb22ec61'));
  const ort = extract(await download(`${ORT}/voicevox_onnxruntime-ios-xcframework-1.23.2.zip`,
    'c9c33b2653125441d6a2475194ed7971a908687c0d99d8944337b0ca85ea646d'));
  // CFBundleIdentifier に「_」があると App Store の検査に通らない(onnxruntime-builder #136)。
  const slices = ['ios-arm64', 'ios-arm64_x86_64-simulator'];
  for (const slice of slices) {
    const plist = path.join(ort, 'voicevox_onnxruntime.xcframework', slice, 'voicevox_onnxruntime.framework', 'Info.plist');
    const before = readFileSync(plist, 'utf8');
    const after = before.replace('<string>jp.hiroshiba.voicevox.voicevox_onnxruntime</string>', '<string>jp.hiroshiba.voicevox.voicevox-onnxruntime</string>');
    if (after === before) throw new Error(`CFBundleIdentifier が見つかりません: ${plist}`);
    writeFileSync(plist, after);
  }
  const dest = at('ios', 'Frameworks');
  rmSync(dest, { recursive: true, force: true });
  for (const [from, name] of [[core, 'voicevox_core.xcframework'], [ort, 'voicevox_onnxruntime.xcframework']]) {
    cpSync(path.join(from, name), path.join(dest, name), { recursive: true, verbatimSymlinks: true });
    // 配布元の署名の名前(libvoicevox_onnxruntime.1)は CFBundleIdentifier と違い、App Store に断られる(90334)。
    // Xcode は署名し直しても名前を引き継ぐので、先に CFBundleIdentifier の名前で署名しておく(証明書は要らない)。
    for (const slice of slices) {
      execFileSync('codesign', ['--force', '--sign', '-', path.join(dest, name, slice, name.replace('.xcframework', '.framework'))]);
    }
  }
  await placeData(at('ios', 'Sources', 'VoicevoxPlugin', 'Resources', 'voicevox'));
}

async function android() {
  const java = extract(await download(`${CORE}/java_packages.zip`,
    'd30d4d3ab782f033c246285e2c46253633837c69d8a8d0b376cc3f85d6fcc7a1'));
  const aar = extract(path.join(java, 'jp/hiroshiba/voicevoxcore/voicevoxcore-android/0.17.1/voicevoxcore-android-0.17.1.aar'));
  rmSync(at('android', 'libs'), { recursive: true, force: true });
  rmSync(at('android', 'src', 'main', 'jniLibs'), { recursive: true, force: true });
  cpSync(path.join(aar, 'classes.jar'), at('android', 'libs', 'voicevoxcore.jar'));
  for (const [abi, name, sha256] of [
    ['arm64-v8a', 'voicevox_onnxruntime-android-arm64-1.23.2', '43e6fc2a89ea6412d4cc20215042a3b34da22fdf05c1bb76256a686f82378d46'],
    ['x86_64', 'voicevox_onnxruntime-android-x64-1.23.2', '807e2ea50dfb2a309416adb1cee6edc53d3d8eae1d702ad4e6f199a0f91f2d24']
  ]) {
    const so = 'libvoicevox_onnxruntime.so';
    const ort = extract(await download(`${ORT}/${name}.tgz`, sha256));
    cpSync(path.join(aar, 'jni', abi), at('android', 'src', 'main', 'jniLibs', abi), { recursive: true });
    cpSync(path.join(ort, name, 'lib', so), at('android', 'src', 'main', 'jniLibs', abi, so));
  }
  await placeData(at('android', 'src', 'main', 'assets', 'voicevox'));
}

const run = { ios, android }[process.argv[2]];
if (!run) {
  console.error('使い方: node scripts/fetch-voicevox.mjs ios|android');
  process.exit(1);
}
mkdirSync(CACHE, { recursive: true });
await run();
console.log('VOICEVOX の部品を置きました');

// 上げたビルドの処理が終わるのを待ち、TestFlight の【内部】グループへ入れる。
//   外部グループは Apple の審査が要るので触らない。全ビルドを自動で受け取るグループは追加の操作が要らない。
// 環境変数: APPSTORE_CONNECT_KEY_ID / APPSTORE_CONNECT_ISSUER_ID /
//   APP_BUNDLE_ID / IOS_BUILD_NUMBER
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findApp, findBuildByVersion, makeAscClient, sleep } from './lib/asc-api.mjs';

const POLL_MS = 30_000;
const MAX_POLLS = 50;

const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const keyId = process.env.APPSTORE_CONNECT_KEY_ID;
const buildNumber = process.env.IOS_BUILD_NUMBER;
const api = makeAscClient({
  keyId,
  issuerId: process.env.APPSTORE_CONNECT_ISSUER_ID,
  // workflow の「Configure App Store Connect API key」が置いた鍵
  privateKey: path.join(os.homedir(), '.appstoreconnect', 'private_keys', `AuthKey_${keyId}.p8`)
});

const app = await findApp(api, process.env.APP_BUNDLE_ID);
if (!app) throw new Error(`App Store Connect にアプリが無い: ${process.env.APP_BUNDLE_ID}`);

let build = null;
for (let i = 0; i < MAX_POLLS; i += 1) {
  build = await findBuildByVersion(api, app.id, version, buildNumber);
  console.log(`[testflight] ${version} (${buildNumber}): ${build?.processingState ?? '未登録'}`);
  if (build && build.processingState !== 'PROCESSING') break;
  await sleep(POLL_MS);
}
if (build?.processingState !== 'VALID') {
  throw new Error(`ビルドが使える状態にならない: ${build?.processingState ?? '未登録'}`);
}

const groups = (await api('GET', `/v1/apps/${app.id}/betaGroups?limit=50`)).data.filter((g) => g.attributes.isInternalGroup);
if (!groups.length) throw new Error('TestFlight の内部グループが無い');
for (const g of groups) {
  if (g.attributes.hasAccessToAllBuilds) {
    console.log(`[testflight] ${g.attributes.name}: 全ビルドを自動で受け取る`);
    continue;
  }
  await api('POST', `/v1/betaGroups/${g.id}/relationships/builds`, { data: [{ type: 'builds', id: build.id }] });
  console.log(`[testflight] ${g.attributes.name}: 追加した`);
}

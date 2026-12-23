// TestFlight の状態を読むだけの点検(「アプリが TestFlight に出てこない」と言われたときに使う)。何も変えない。
//   公開リポのログに出るので、テスターの名前とメールアドレスは出さない。
// 環境変数: APPSTORE_CONNECT_KEY_ID / APPSTORE_CONNECT_ISSUER_ID / APPSTORE_CONNECT_API_KEY_P8_BASE64 / APP_BUNDLE_ID
import { findApp, makeAscClient } from './lib/asc-api.mjs';

const secret = (process.env.APPSTORE_CONNECT_API_KEY_P8_BASE64 ?? '').trim();
const api = makeAscClient({
  keyId: process.env.APPSTORE_CONNECT_KEY_ID,
  issuerId: process.env.APPSTORE_CONNECT_ISSUER_ID,
  privateKey: secret.includes('BEGIN PRIVATE KEY') ? secret : Buffer.from(secret, 'base64').toString('utf8')
});

function mailKind(email) {
  if (!email) return 'メール無し';
  const domain = email.split('@')[1];
  if (['icloud.com', 'me.com', 'mac.com', 'gmail.com'].includes(domain)) return domain;
  return domain.endsWith('appleid.com') ? 'Apple の非公開メール' : '独自ドメイン';
}

const app = await findApp(api, process.env.APP_BUNDLE_ID);
if (!app) throw new Error(`App Store Connect にアプリが無い: ${process.env.APP_BUNDLE_ID}`);

const builds = await api('GET', `/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=5&include=buildBetaDetail`);
for (const b of builds.data) {
  const detail = builds.included?.find((i) => i.id === b.relationships.buildBetaDetail?.data?.id);
  const a = b.attributes;
  console.log(`[build ${a.version}] ${a.processingState} 期限切れ=${a.expired} 最低iOS=${a.minOsVersion} 暗号化申告=${a.usesNonExemptEncryption} 内部=${detail?.attributes.internalBuildState}`);
}

const groups = await api('GET', `/v1/apps/${app.id}/betaGroups?limit=50`);
for (const g of groups.data) {
  const inGroup = await api('GET', `/v1/betaGroups/${g.id}/builds?limit=50&fields[builds]=version`);
  const testers = await api('GET', `/v1/betaGroups/${g.id}/betaTesters?limit=100`);
  console.log(`[group ${g.attributes.name}] 内部=${g.attributes.isInternalGroup} 全ビルド自動=${g.attributes.hasAccessToAllBuilds} ビルド=${inGroup.data.map((b) => b.attributes.version).join(',')} テスター=${testers.data.length}人`);
  testers.data.forEach((t, i) => {
    console.log(`  テスター${i + 1}: ${t.attributes.state} ${t.attributes.inviteType} (${mailKind(t.attributes.email)})`);
  });
}

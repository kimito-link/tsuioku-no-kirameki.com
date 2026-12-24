# 共有 URL でアプリの同じ画面を開く(アプリ側の受け口)

Web 側: リポ直下 `.well-known/apple-app-site-association` と `assetlinks.json`(JSON で配信・`vercel.json` の headers)。
`ios/` `android/` は生成物(gitignore)なので、`npx cap add` のあとに次を入れる。次のストア提出の版に含める。

- iOS: Associated Domains に `applinks:tsuioku-no-kirameki.com` と `applinks:app.tsuioku-no-kirameki.com`。
  Team ID は `app.config.json` の `stores.appleTeamId`。
- Android: `AndroidManifest.xml` の MainActivity に intent-filter(`android:autoVerify="true"`・scheme https・
  host `tsuioku-no-kirameki.com`・pathPrefix `/live`)。
- 届いた URL は `@capacitor/app` の `appUrlOpen` で受け、パスをそのまま `server.url` と同じホストで開く。

assetlinks.json の `sha256_cert_fingerprints` は Play App Signing の証明書(Play Console → アプリの完全性)の
SHA-256 を入れる。値はこのリポに無いので空のまま。入れるまで Android は自動で開かない。

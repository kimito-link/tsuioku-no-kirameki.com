import os from 'node:os';
import { defineConfig } from 'vitest/config';

const maxWorkers = Math.max(1, Math.min(4, os.cpus()?.length || 4));

export default defineConfig({
  test: {
    // 一時リポを作る検査は、全件と並走すると git の待ちだけで 5 秒を超える。
    testTimeout: 60000,
    environment: 'node',
    // ★happy-dom のテストで、HTML に書いた iframe・CSS・script を本物のネットから取りに行かない(2026-12-11)。
    //   mirrorSanitize.test.js の evil.example や giftPanelShape.test.js の gift.nicovideo.jp に
    //   CI のたびに通信が出て、失敗のログ(ECONNREFUSED・AbortError)が流れていた。
    //   読み込みは「成功した扱い」にするので、load イベントを待つコードの動きは変わらない。
    environmentOptions: {
      happyDOM: {
        settings: {
          disableIframePageLoading: true,
          disableCSSFileLoading: true,
          disableJavaScriptFileLoading: true,
          handleDisabledFileLoadingAsSuccess: true
        }
      }
    },
    globalSetup: ['./scripts/vitest-ensure-dist.mjs'],
    // git フックの中で回しても、テストの git が本物のリポを書き換えないように（tests/setup/isolateGitEnv.js）
    setupFiles: ['tests/setup/isolateGitEnv.js', 'tests/setup/animationCancel.js', 'tests/setup/pageTimers.js'],
    // Windows + Claude Code ターミナルで threads プールがハングして見える退行対策
    pool: 'forks',
    maxWorkers,
    fileParallelism: maxWorkers > 1,
    include: [
      'src/**/*.test.js',
      // アーキテクチャレベルの不変条件（レイヤ依存など）は
      // docs/lane-architecture-redesign.md §5 Phase 0 で導入。
      'tests/contract/**/*.test.js',
      // scripts/ 配下の純関数テスト(2026-07-05: install-local-sounds.mjs の選別ロジック等)。
      'scripts/**/*.test.js'
    ]
  }
});

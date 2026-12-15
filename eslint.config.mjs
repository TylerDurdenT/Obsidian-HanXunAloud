// SPDX-License-Identifier: AGPL-3.0-or-later
// Obsidian 社区目录的自动审核用的就是这套规则（eslint-plugin-obsidianmd 的 recommended），上架前在本机先过一遍
import { defineConfig, globalIgnores } from 'eslint/config'
import obsidianmd from 'eslint-plugin-obsidianmd'

export default defineConfig([
  // 编出来的 main.js、构建和截图的 Node 脚本不是插件的代码
  globalIgnores(['node_modules', 'build', 'main.js', 'esbuild.config.mjs', 'tools']),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.*'] },
      },
    },
  },
  {
    // 从汉埙Reader 原样抄来的，这里不许改（tools/vendor.mjs 核对）。那边的 shared/ 还要转成鸿蒙的 ArkTS，
    // ArkTS 的严格模式不认 object、要写 Object，下标取值也要显式断言，所以这几条规则在这里不适用；要改在汉埙Reader 改
    files: ['vendor/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unnecessary-type-assertion': 'off',
      '@typescript-eslint/no-wrapper-object-types': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      'no-useless-assignment': 'off',
      'obsidianmd/no-global-this': 'off',
      'obsidianmd/prefer-window-timers': 'off',
      'obsidianmd/prefer-active-doc': 'off',
      'obsidianmd/no-static-styles-assignment': 'off',
    },
  },
  {
    // node:test 的 test() 返回 Promise，测试里也常拿假的对象和 any 凑数
    files: ['test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-base-to-string': 'off',
    },
  },
])

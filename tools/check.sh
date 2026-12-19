#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# 一轮做完、开 PR 之前跑这一条，全过才算数（CI 跑的也是它）：
# 抄来的副本没被改过、类型对、过 Obsidian 的规则、测试过、编得出 main.js、仓库里没有不该有的东西
set -e
cd "$(dirname "$0")/.."

echo '== 抄来的副本'
node tools/vendor.mjs check
echo '== 类型'
npx tsc --noEmit -p .
echo '== Obsidian 的规则（社区目录自动审核用的 eslint-plugin-obsidianmd）'
# 社区目录的审核扫整个仓库（tools/、vendor/ 也算），有一条 error 就不过（0.3.0 就是这样没过的），所以整个仓库不许有 error；
# 插件自己的代码连 warning 也压着（设置页那条要等 Obsidian 的新设置接口）
npx eslint . --quiet
npx eslint src --max-warnings 1
echo '== 测试'
npx tsx --test test/*.test.ts
echo '== 编 main.js'
node esbuild.config.mjs production
echo '== 装载冒烟（Chrome 里真的装一遍；没有 Chrome 就跳过）'
node tools/smoke/smoke.mjs
echo '== 仓库卫生'
# 本机路径、看着像密钥的串、录下来的声音不进仓库
if git ls-files -z | xargs -0 grep -nIE '(/home/[a-z]+/|/Users/[A-Za-z]+/|C:\\\\Users\\\\|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,})' -- 2>/dev/null; then
  echo '上面这几行像本机路径或密钥，不能进仓库'
  exit 1
fi
if git ls-files | grep -E '\.(mp3|wav|ogg|m4a)$'; then
  echo '声音文件不进仓库'
  exit 1
fi
echo '全过'

#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# 把当前提交的源码拷成公开发布仓库要的样子（2026-12-15 作者定：开发仓私有，另建公开仓 TylerDurdenT/Obsidian-HanXunAloud 发版）。
# 公开仓放每一版对应的完整源码（AGPL 要给源码）、许可证、README 和发版说明；给开发者和会话看的 CLAUDE.md、AGENTS.md、docs/notes/ 不带过去。
# 用法：tools/public-snapshot.sh <公开仓的本地目录>。它会清空那个目录里除 .git 以外的东西再拷，提交、打标签由人来做。
set -e
cd "$(dirname "$0")/.."
dest="$1"
if [ -z "$dest" ] || [ ! -d "$dest/.git" ]; then
  echo '用法：tools/public-snapshot.sh <公开仓的本地目录>（要先 git clone 好）'
  exit 1
fi
find "$dest" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
git ls-files -z | grep -zvE '^(CLAUDE\.md|AGENTS\.md|docs/notes/)' | xargs -0 -I{} sh -c 'mkdir -p "$1/$(dirname "$2")" && cp "$2" "$1/$2"' _ "$dest" {}
echo "拷好了：$(git rev-parse --short HEAD) → $dest"

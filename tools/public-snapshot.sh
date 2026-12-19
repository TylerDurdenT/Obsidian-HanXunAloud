#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# 把开发仓某一个提交的源码拷成公开发布仓要的样子（2026-12-15 作者定：开发仓私有，另建公开仓 TylerDurdenT/Obsidian-HanXunAloud 发版）。
# 公开仓放每一版对应的完整源码（AGPL 要给源码）、许可证、README 和发版说明；给开发者和会话看的 CLAUDE.md、AGENTS.md、docs/notes/ 不带过去。
# 用法：tools/public-snapshot.sh <公开仓的本地目录> [提交，默认 HEAD]。提交、打标签由人来做。
# 它会清空目标目录里除 .git 以外的东西，所以先核对三件事，任何一件不对就什么都不动（GPT 2026-12-19 审出来的）：
# 目标是公开仓的克隆（origin 指向 Obsidian-HanXunAloud，不是开发仓）、目标里没有没提交的改动和被忽略的文件、拷的是提交过的源码不是工作区。
set -e
cd "$(dirname "$0")/.."
dest="$1"
rev="${2:-HEAD}"
if [ -z "$dest" ] || [ ! -d "$dest/.git" ]; then
  echo '用法：tools/public-snapshot.sh <公开仓的本地目录> [提交]（要先 git clone 好公开仓）'
  exit 1
fi
dest="$(cd "$dest" && pwd)"
if [ "$dest" = "$(pwd)" ]; then
  echo '目标就是开发仓自己，不动。'
  exit 1
fi
url="$(git -C "$dest" remote get-url origin 2>/dev/null || true)"
# 认 https 和 ssh 两种地址，大小写不论，末尾的 .git 可有可无；-dev 结尾的是开发仓，不认
if ! printf '%s\n' "$url" | grep -qiE '[/:]tylerdurdent/obsidian-hanxunaloud(\.git)?/?$'; then
  echo "目标的 origin 是「$url」，不是公开仓 TylerDurdenT/Obsidian-HanXunAloud，不动。"
  exit 1
fi
# --ignored：.gitignore 里的东西（data.json、build/、录下来的 mp3）也会被下面清掉，一样要先挪走
if [ -n "$(git -C "$dest" status --porcelain --ignored)" ]; then
  echo "目标里有没提交的改动，或者被 .gitignore 忽略的文件，清空会删掉它们，先挪走再来（git -C $dest status --ignored）。"
  exit 1
fi
commit="$(git rev-parse --verify "$rev^{commit}")"
find "$dest" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
git archive "$commit" -- . ':(exclude)CLAUDE.md' ':(exclude)AGENTS.md' ':(exclude)docs/notes' | tar -x -C "$dest"
echo "拷好了：$(git rev-parse --short "$commit") → $dest"

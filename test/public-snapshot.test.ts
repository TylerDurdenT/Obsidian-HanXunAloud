// SPDX-License-Identifier: AGPL-3.0-or-later
// 同步公开仓的脚本会清空目标目录，传错目录不能把别的仓库的东西删了（GPT 2026-12-19 审出来的）
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../tools/public-snapshot.sh', import.meta.url))

function repo(origin: string | null): string {
  const dir = mkdtempSync(join(tmpdir(), 'hx-snap-'))
  const git = (...a: string[]) => spawnSync('git', a, { cwd: dir, stdio: 'ignore' })
  git('init', '-q')
  if (origin) git('remote', 'add', 'origin', origin)
  writeFileSync(join(dir, 'keep.txt'), '别人的东西')
  git('add', '.')
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x')
  return dir
}

const run = (dir: string) => spawnSync('sh', [script, dir], { encoding: 'utf8' })

test('目标不是公开仓的克隆（开发仓、别的仓库、没有 origin），什么都不删', () => {
  for (const origin of ['https://github.com/TylerDurdenT/Obsidian-HanXunAloud-dev', 'git@github.com:someone/other.git', null]) {
    const dir = repo(origin)
    try {
      assert.notEqual(run(dir).status, 0)
      assert.equal(readFileSync(join(dir, 'keep.txt'), 'utf8'), '别人的东西')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('公开仓里有没提交的改动，什么都不删', () => {
  const dir = repo('https://github.com/tylerdurdent/obsidian-hanxunaloud')
  try {
    writeFileSync(join(dir, 'draft.txt'), '还没提交')
    assert.notEqual(run(dir).status, 0)
    assert.ok(existsSync(join(dir, 'draft.txt')))
    assert.ok(existsSync(join(dir, 'keep.txt')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('公开仓里有被 .gitignore 忽略的文件（data.json、录下来的 mp3），也什么都不删', () => {
  const dir = repo('https://github.com/tylerdurdent/obsidian-hanxunaloud')
  try {
    writeFileSync(join(dir, '.gitignore'), 'data.json\n')
    spawnSync('git', ['add', '.gitignore'], { cwd: dir, stdio: 'ignore' })
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'ig'], { cwd: dir, stdio: 'ignore' })
    writeFileSync(join(dir, 'data.json'), '{"rate":1.2}')
    assert.notEqual(run(dir).status, 0)
    assert.ok(existsSync(join(dir, 'data.json')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('公开仓干净时拷提交过的源码，开发笔记不带过去', () => {
  const dir = repo('git@github.com:TylerDurdenT/Obsidian-HanXunAloud.git')
  try {
    const r = run(dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.ok(existsSync(join(dir, 'manifest.json')))
    assert.ok(existsSync(join(dir, 'src', 'main.ts')))
    assert.ok(!existsSync(join(dir, 'keep.txt')))
    assert.ok(!existsSync(join(dir, 'CLAUDE.md')))
    assert.ok(!existsSync(join(dir, 'docs', 'notes')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

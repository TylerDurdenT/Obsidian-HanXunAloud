// SPDX-License-Identifier: AGPL-3.0-or-later
// npm run probe：不开 Obsidian，在终端里把三种连法挨个试一次，通的那几种把念出来的 MP3 存进 build/，能放出来听。
// 和插件用的是同一份代码（EdgeTts、connectWs）。云端的代理会改握手，这个要在作者自己的电脑上跑。
// socket.ts 用 window.setTimeout（Obsidian 的规矩，照顾拖出去的独立窗口），Node 里没有 window，先补上
(globalThis as Record<string, unknown>)['window'] = globalThis

import { mkdirSync, writeFileSync } from 'node:fs'
import { EdgeTts, routeName } from '../src/edge/edge'
import { connectWs } from '../src/edge/socket'
import { ROUTES } from '../src/edge/protocol'

/** 终端里的命令行工具，往标准输出写一行（不是插件，不进 Obsidian 的控制台） */
const say = (line: string): void => void process.stdout.write(`${line}\n`)

async function main(): Promise<void> {
  const text = process.argv[2] ?? '你好，这是汉埙朗读的试听。Hello from HanXun Aloud.'
  const voice = process.argv[3] ?? 'zh-CN-XiaoxiaoNeural'
  const edge = new EdgeTts({ connect: connectWs, route: 0 })
  say(`念：${text}（${voice}）`)
  for (const r of await edge.probe(text, voice)) {
    const head = `${r.route + 1}. ${routeName(r.route)}`
    say(r.ok ? `${head}：通了，${r.ms} ms，${r.bytes} 字节${r.words ? '' : '，没拿到每个字的时间'}` : `${head}：不通，${r.error}`)
  }
  mkdirSync('build', { recursive: true })
  for (let i = 0; i < ROUTES.length; i++) {
    const one = new EdgeTts({ connect: connectWs, route: i, pauseMs: 0 })
    try {
      const mp3 = await one.synth(text, voice, 1.15)
      if (one.route === i) {
        writeFileSync(`build/probe-${i + 1}.mp3`, mp3.audio)
        say(`build/probe-${i + 1}.mp3：第 ${i + 1} 种念的（裁过静音、1.15 倍速）`)
      }
    } catch {
      // 上面已经报过
    }
  }
}

void main()

// SPDX-License-Identifier: AGPL-3.0-or-later
// 汉埙Reader 的数据和消息长什么样。为什么这样定，见 docs/specs/v0.1-contracts.md。
// 存到磁盘、传到别的设备的东西（Locator、Progress、Annotation、FileEntry）一旦发出去就只能加字段，不能改名、改含义。
import type { WorkClues } from './identity.js'

/** 书里的一个位置。找回时从精确到粗略依次试：offset，quote，progression。 */
export interface Locator {
  /** 记下这个位置时用的是哪个文件：文件内容 SHA-256 的十六进制前 32 位 */
  fileId: string
  /** 第几章，书脊里的序号，从 0 起；PDF 是页码，从 0 起 */
  section: number
  /** 那一章的文件路径（书重做后序号可能变，路径常常不变）；PDF 留空 */
  href: string
  /** 在 sectionText 给出的这一章文字里的位置，UTF-16 下标 */
  offset: number
  /** 前后各 QUOTE_CONTEXT 个字的上下文和这里的字 */
  quote: Quote
  /** 在这一章里的比例，0～1，最后的退路 */
  progression: number
}

export interface Quote {
  before: string
  exact: string
  after: string
}

/** 一台设备上一本书读到哪了。每台设备只写自己那一条。 */
export interface Progress {
  workId: string
  /** 每台设备装好时随机生成 */
  deviceId: string
  /** 读到哪了：屏幕上第一个字 */
  locator: Locator
  /** 这台设备上这本书的第几次更新，只增不减 */
  rev: number
  /** UTC 的 ISO 8601（toISOString 的写法），只给人看、决定提不提示，不用来裁决 */
  updatedAt: string
  /** 读到全书的几成，0～1，排版引擎按字数算的，书架上显示的百分比就是它。老记录没有 */
  fraction?: number
  // 2026-10-20 到 10-24 这里有过 listen（听到哪了），作者 10-22 改成点「朗读」从眼前这一页读、听书位置不跨设备同步，
  // 10-24 删了。老版本写进同步文件的 listen 照样能读（原样留着），只是谁也不再看它
}

export type AnnotationKind = 'highlight' | 'note' | 'bookmark'

/** 高亮的五种颜色，存名字不存色值：深浅色、以后换配色都按名字换算。认不得的名字画成黄的 */
export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'] as const

/** 笔记、高亮、书签。合并时同一个 id 留 rev 大的，一样大按 deviceId 的字典序挑。 */
export interface Annotation {
  id: string
  workId: string
  kind: AnnotationKind
  start: Locator
  /** 书签的 end 和 start 一样 */
  end: Locator
  /** 高亮的颜色，HIGHLIGHT_COLORS 里的一个名字；书签没有 */
  color?: string
  /** 笔记的字。kind 是 note 时有 */
  note?: string
  /** 标出来的那段字（书签是那一页开头的几十个字），书签和笔记的列表里显示，不用回书里找 */
  text?: string
  /** 怎么标上的：'listen' 是听书时点「记」标的（2026-11-07 加，讨论纪要 10-22 第七节）；手选的没有这个字段。
   *  只是给人看的出处，认不得的值当没有 */
  via?: string
  /** Lamport 修订号：改的时候取「这台设备见过的最大 rev」加一 */
  rev: number
  /** 最后一次改它的设备 */
  deviceId: string
  /** 删除只做标记，不真删，否则还没同步的设备会把它传回来 */
  deleted: boolean
  /** ISO 8601，只给人看 */
  createdAt: string
  updatedAt: string
}

/** 朗读稿里的一句。start、end 是在 sectionText 里的位置，text 是送去合成的字。 */
export interface Sentence {
  n: number
  start: number
  end: number
  text: string
  /** 这句是什么语言（zh、en、fr……），壳按它挑音色；认不出时没有这个字段 */
  lang?: string
  /** 这句在这一章的第几段（换行分开的一块，标题也算一段），从 0 数；手表、锁屏上的上一首、下一首按段跳。老的网页核心没有 */
  para?: number
}

/** 一章的朗读稿，网页核心生成，原生壳照着一句句读。 */
export interface Script {
  fileId: string
  section: number
  /** 切句规则的版本，规则改了就加一 */
  splitter: number
  sentences: Sentence[]
}

/** 挂在一部作品下面的一个文件（原书、重做的版本……）。同步文件里一部作品一份，几台设备都能加。 */
export interface FileEntry {
  /** 见 identity.ts 的 fileId */
  fileId: string
  /** 导入时从这个文件取的线索 */
  clues: WorkClues
  /** 文件名，只给人看（「手机上有雨巷旧事.epub」），不带路径 */
  name: string
  /** 字节数 */
  size: number
  rev: number
  deviceId: string
  /** 从这部作品里拿掉了（认错了书），和笔记一样只做标记 */
  deleted: boolean
}

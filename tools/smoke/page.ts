// SPDX-License-Identifier: AGPL-3.0-or-later
// 在 Chrome 里把插件装上：建一个像 Obsidian 的窗口，new 插件、跑 onload，看侧边栏的印、命令、编辑器扩展都在不在，
// 抛了错就把错写到页面上，tools/smoke/smoke.mjs 读回去。CodeMirror 打进这个包里（Obsidian 里是它自己带的那份）
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { Notice, TFile } from './obsidian-fake'
import type { EditorPosition } from 'obsidian'
import Plugin from '../../src/main'
import { ICON_ID, ICON_SVG } from '../../src/ui/icon'
import { AloudSettingTab } from '../../src/ui/settings-tab'

Object.assign(window, { activeDocument: document })
// 不真的放声音：开始放了就一直停在这句上，插件念到哪句由下面的步骤来定
Object.assign(window, { Audio: class { src = ''; ended = false; currentTime = 0; addEventListener() {} removeAttribute() {} pause() {} async play() {} } })

const out = document.getElementById('out')!
async function run(): Promise<void> {
  // 像 Obsidian 刚启动时那样：有的标签页还没摆好（view 还没有），标签页摆好以后才叫 onLayoutReady
  const ready: Array<() => void> = []
  const leaves = [{ view: undefined }, { view: { containerEl: document.body } }]
  type Capture = (event: ClipboardEvent | DragEvent, editor: object, info: object) => void
  const hooks = new Map<string, Capture>()
  const workspace = {
    on: (event: string, callback: Capture) => {
      hooks.set(event, callback)
      return {}
    },
    onLayoutReady: (f: () => void) => ready.push(f),
    iterateAllLeaves: (f: (leaf: unknown) => void) => leaves.forEach(f),
    getActiveViewOfType: () => null,
    getActiveFile: () => null,
  }
  const store = new Map<string, unknown>()
  const paths: string[] = []
  const folders = new Set<string>()
  const saved = new Map<string, { path: string; name: string; extension: string; stat: { size: number } }>()
  const contents = new Map<string, ArrayBuffer>()
  const app = {
    workspace,
    metadataCache: {
      getFileCache: () => null,
      getFirstLinkpathDest: (path: string) => saved.get(path) ?? [...saved.values()].find((file) => file.name === path) ?? null,
    },
    vault: {
      on: () => ({}),
      getFolderByPath: (path: string) => folders.has(path) ? { path, children: [...saved.values()] } : null,
      getAbstractFileByPath: (path: string) => saved.get(path) ?? null,
      createFolder: (path: string) => { folders.add(path) },
      getFileByPath: (path: string) => saved.get(path) ?? null,
      readBinary: (file: { path: string }) => contents.get(file.path),
      createBinary: (path: string, bytes: ArrayBuffer) => {
        paths.push(path)
        contents.set(path, bytes)
        const file = { path, name: path.split('/').pop()!, extension: path.split('.').pop()!, stat: { size: bytes.byteLength } }
        saved.set(path, file)
        return file
      },
    },
    loadLocalStorage: (key: string) => store.get(key) ?? null,
    saveLocalStorage: (key: string, value: unknown) => store.set(key, value),
    fileManager: { generateMarkdownLink: (file: { path: string }) => '[[' + file.path.split('/').pop() + ']]' },
  }
  const plugin = new (Plugin as unknown as new (app: unknown) => {
    data: unknown
    onload(): Promise<void>
    onunload(): void
    commands: string[]
    extensions: unknown[]
  })(app)
  plugin.data = { imagesEnabled: true }
  await plugin.onload()
  leaves[0] = { view: { containerEl: document.body } }
  for (const f of ready) f()
  if (!document.body.classList.contains('hanxun-aloud-ink-brush')) throw new Error('body 上没挂墨线的类')
  // 侧边栏的图标照 Obsidian 的样子摆：图标的样式按 Lucide 描线图标来，路径一律 fill: none、细描边。
  // 我们的「埙」要照样画得出来（2026-11-18 那次在 Obsidian 里变成了一片空白）
  // 用 adoptedStyleSheets 补上 Obsidian 给图标的样式，图标用 DOMParser 解析（不插 style 元素、不用 innerHTML）
  const sheet = new CSSStyleSheet()
  sheet.replaceSync('.svg-icon{fill:none;stroke:currentColor;stroke-width:2px} .svg-icon path,.svg-icon rect{fill:none;stroke-width:2px}')
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  const holder = document.body.appendChild(document.createElement('div'))
  const icon = new DOMParser().parseFromString(ICON_SVG.includes('xmlns') ? ICON_SVG : ICON_SVG.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'), 'image/svg+xml').documentElement
  holder.append(document.importNode(icon, true))
  const svg = holder.querySelector('svg')
  if (!svg) throw new Error('没有注册「埙」的图标')
  svg.classList.add('svg-icon')
  const shapes = Array.from(svg.querySelectorAll('path, rect'))
  const blank = shapes.filter((el) => getComputedStyle(el).fill === 'none')
  if (shapes.length === 0 || blank.length > 0) throw new Error(`侧边栏的「埙」在 Obsidian 的图标样式下有 ${blank.length} 块画不出来`)
  holder.remove()
  // 编辑器扩展真的装进 CodeMirror 里能不能起来
  const view = new EditorView({ state: EditorState.create({ doc: '第一句。第二句。', extensions: plugin.extensions.flat() as never }), parent: document.body })
  let cursor = 4
  const editor = {
    cm: view,
    posToOffset: (pos: EditorPosition) => pos.ch,
    offsetToPos: (offset: number) => ({ line: 0, ch: offset }),
    getCursor: () => ({ line: 0, ch: cursor }),
    getRange: (a: EditorPosition, b: EditorPosition) => view.state.sliceDoc(a.ch, b.ch),
    replaceRange: (text: string, from: EditorPosition, to: EditorPosition) =>
      view.dispatch({ changes: { from: from.ch, to: to.ch, insert: text } }),
    getValue: () => view.state.doc.toString(),
    transaction: ({ changes }: { changes: Array<{ from: EditorPosition; to: EditorPosition; text: string }> }) =>
      view.dispatch({ changes: changes.map((edit) => ({ from: edit.from.ch, to: edit.to.ch, insert: edit.text })) }),
  }
  const info = { file: { extension: 'md', path: '简牍/摘录.md' } }
  const clipboard = new DataTransfer()
  clipboard.items.add(new File(['image bytes'], 'image.png', { type: 'image/png' }))
  const paste = new ClipboardEvent('paste', { clipboardData: clipboard, cancelable: true })
  hooks.get('editor-paste')?.(paste, editor, info)
  if (!paste.defaultPrevented) throw new Error('没有接管图片粘贴，Obsidian 会存到默认目录')
  view.dispatch({ changes: { from: 0, insert: '加字。' } })
  for (let i = 0; i < 100 && !view.state.doc.toString().includes('![['); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  if (paths.length !== 1 || !paths[0].startsWith('简牍/_localimage/摘录/')) throw new Error('粘贴的图片没有写到笔记旁')
  if (!view.state.doc.toString().startsWith('加字。第一句。![[' + paths[0].split('/').pop())) throw new Error('插图位置没跟着编辑走')

  const coords = view.coordsAtPos(0)!
  const drop = new DragEvent('drop', { dataTransfer: clipboard, clientX: coords.left, clientY: coords.top + 2, cancelable: true })
  hooks.get('editor-drop')?.(drop, editor, info)
  if (!drop.defaultPrevented) throw new Error('没有接管图片拖放')
  for (let i = 0; i < 100 && !view.state.doc.toString().startsWith('![['); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  if (!view.state.doc.toString().startsWith('![[' + paths[0].split('/').pop())) throw new Error('没有在拖放位置插图')
  const textPaste = new ClipboardEvent('paste', { cancelable: true })
  hooks.get('editor-paste')?.(textPaste, editor, info)
  if (textPaste.defaultPrevented) throw new Error('误接管了普通粘贴')

  const cells = new DataTransfer()
  cells.items.add(new File(['preview'], 'image.png', { type: 'image/png' }))
  cells.setData('text/html', '<table><tr><td>A</td><td>B</td></tr></table>')
  cells.setData('text/plain', 'A\tB')
  const officePaste = new ClipboardEvent('paste', { clipboardData: cells, cancelable: true })
  hooks.get('editor-paste')?.(officePaste, editor, info)
  if (officePaste.defaultPrevented) throw new Error('表格粘贴被图片预览劫持')

  // 从设置控件改库根目录、文件名和输出格式，下一次粘贴要用新的值。
  const settings = document.body.appendChild(document.createElement('div'))
  const tab = new AloudSettingTab(app as never, plugin as unknown as Plugin)
  Object.assign(tab, { containerEl: settings, app })
  tab.display()
  const labels = Array.from(settings.querySelectorAll('b'), (label) => label.textContent)
  const edge = labels.indexOf('试试 Edge')
  if (edge < 1 || labels[edge - 1] !== '英文音色' || labels[edge + 1] !== '念到那句的墨线') {
    throw new Error('Edge 测试应在音色后、墨线前')
  }
  const control = (name: string) => {
    const label = Array.from(settings.querySelectorAll('b')).find((el) => el.textContent === name)
    if (!label) throw new Error('找不到设置 ' + name)
    return label.parentElement!.querySelector('input, select, textarea') as HTMLInputElement | HTMLSelectElement
  }
  const select = (name: string, value: string) => {
    const field = control(name)
    field.value = value
    field.dispatchEvent(new Event('change'))
  }
  select('媒体存放位置', 'vault')
  select('媒体文件夹', '图片/${notename}')
  select('媒体文件名模板', '${originalname}')
  select('媒体链接格式', 'markdown')
  select('压缩格式', 'webp')
  select('压缩质量', '62')
  const toggle = control('压缩粘贴或拖入的 PNG') as HTMLInputElement
  toggle.checked = true
  toggle.dispatchEvent(new Event('change'))
  const autoWeb = control('粘贴网页时本地化媒体') as HTMLInputElement
  autoWeb.checked = true
  autoWeb.dispatchEvent(new Event('change'))

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(canvas.width, canvas.height)
  let seed = 19
  for (let offset = 0; offset < pixels.data.length; offset += 4) {
    for (let channel = 0; channel < 3; channel++) {
      seed = Math.imul(seed, 1664525) + 1013904223
      pixels.data[offset + channel] = seed >>> 24
    }
    pixels.data[offset + 3] = 255
  }
  ctx.putImageData(pixels, 0, 0)
  const png = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'))
  const clip = new DataTransfer()
  clip.items.add(new File([png], 'screenshot.png', { type: 'image/png' }))
  hooks.get('editor-paste')?.(new ClipboardEvent('paste', { clipboardData: clip, cancelable: true }), editor, info)
  for (let i = 0; i < 100 && !view.state.doc.toString().includes('screenshot.webp'); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  const savedPath = '图片/摘录/screenshot.webp'
  if (!paths.includes(savedPath)) throw new Error('粘贴时没有使用设置里的目录、文件名和 WebP 格式')
  if (!view.state.doc.toString().includes('../%E5%9B%BE%E7%89%87/%E6%91%98%E5%BD%95/screenshot.webp')) throw new Error('没有插入相对 Markdown 图片链接')

  const dataImage = '![alt](data:image/png;base64,AQID)'
  const web = new DataTransfer()
  web.setData('text/html', '<p>文字 <img alt="alt" src="data:image/png;base64,AQID"></p>')
  const webPaste = new ClipboardEvent('paste', { clipboardData: web, cancelable: true })
  hooks.get('editor-paste')?.(webPaste, editor, info)
  if (!webPaste.defaultPrevented) throw new Error('没有连接网页粘贴设置')
  for (let i = 0; i < 100 && !view.state.doc.toString().includes('文字 ![alt](../'); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  if (!view.state.doc.toString().includes('文字 ![alt](../')) throw new Error('网页粘贴未保留文字并本地化图片')

  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: dataImage + ' ' + dataImage } })
  const actions = new Map<string, () => void>()
  const menu = {
    addItem: (build: (item: unknown) => void) => {
      let title = ''
      const item = {
        setTitle: (value: string) => { title = value; return item },
        // 右键里汉埙朗读的几项用同一个「埙」，不混进别的图标（2026-12-11 作者嫌不齐）
        setIcon: (icon: string) => { if (icon !== ICON_ID) throw new Error('右键菜单的图标不是「埙」：' + icon); return item },
        setSection: () => item,
        onClick: (action: () => void) => { actions.set(title, action); return item },
      }
      build(item)
      return menu
    },
  }
  hooks.get('editor-menu')?.(menu as never, editor, info)
  if (!actions.has('本地化当前笔记的媒体') || !actions.has('本地化此媒体')) throw new Error('右键缺少图片操作')
  actions.get('本地化此媒体')!()
  for (let i = 0; i < 100 && view.state.doc.toString().startsWith(dataImage); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  if (!view.state.doc.toString().startsWith('![alt](../') || !view.state.doc.toString().endsWith(dataImage)) throw new Error('单图菜单没有只处理当前图片')
  const setToggle = (name: string, value: boolean) => {
    const field = control(name) as HTMLInputElement
    field.checked = value
    field.dispatchEvent(new Event('change'))
  }
  for (const name of ['本地化音频', '本地化视频', '保留网络图片原链接']) {
    if ((control(name) as HTMLInputElement).checked) throw new Error(name + ' 应默认关闭')
  }
  const media = '![声音](https://example.test/song.mp3) ![影片](https://example.test/movie.mp4?q=1)'
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: media } })
  setToggle('本地化音频', true)
  actions.get('本地化当前笔记的媒体')!()
  for (let i = 0; i < 100 && editor.getValue().includes('test/song'); i++) await new Promise((resolve) => setTimeout(resolve, 10))
  if (!editor.getValue().includes('/song.mp3) ![影片](https:') || editor.getValue().includes('test/song')) throw new Error('音视频开关未独立生效')
  setToggle('本地化视频', true)
  actions.get('本地化当前笔记的媒体')!()
  for (let i = 0; i < 100 && editor.getValue().includes('test/movie'); i++) await new Promise((resolve) => setTimeout(resolve, 10))
  if (!editor.getValue().endsWith('/movie.mp4)') || !saved.has('图片/摘录/movie.mp4')) throw new Error('视频未本地化')
  const htmlMedia = new DataTransfer()
  htmlMedia.setData('text/html', '<p>片段<video controls><source src="https://example.test/movie.mp4"></video></p>')
  hooks.get('editor-paste')?.(new ClipboardEvent('paste', { clipboardData: htmlMedia, cancelable: true }), editor, info)
  for (let i = 0; i < 100 && editor.getValue().includes('test/movie'); i++) await new Promise((resolve) => setTimeout(resolve, 10))
  if (!editor.getValue().includes('片段![](../')) throw new Error('粘贴网页时没有保存视频')
  setToggle('本地化音频', false)
  setToggle('本地化视频', false)
  setToggle('保留网络图片原链接', true)
  const noExtension = new DataTransfer()
  noExtension.setData('text/plain', '![网页](https://example.test/without-extension)')
  hooks.get('editor-paste')?.(new ClipboardEvent('paste', { clipboardData: noExtension, cancelable: true }), editor, info)
  for (let i = 0; i < 100 && !paths.some((path) => path.endsWith('/without-extension.png')); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  if (!paths.some((path) => path.endsWith('/without-extension.png'))) throw new Error('没有通过文件头识别无后缀图片')

  if (!editor.getValue().includes('<!-- https://example.test/without-extension -->')) throw new Error('未保留原图网址')
  const copied = new DataTransfer()
  copied.items.add(new File([png], 'copy.png', { type: 'image/png' }))
  copied.setData('text/html', '<img src="https://example.test/copy.png">')
  hooks.get('editor-paste')?.(new ClipboardEvent('paste', { clipboardData: copied, cancelable: true }), editor, info)
  for (let i = 0; i < 100 && !editor.getValue().includes('test/copy'); i++) await new Promise((resolve) => setTimeout(resolve, 10))
  if (!editor.getValue().includes('<!-- https://example.test/copy.png -->')) throw new Error('复制图片文件时丢失原网址')
  // 不等待 Obsidian 刷新缓存，也能从刚编辑过的正文和右边界定位库内图片。
  const oldImage = paths[0].split('/').pop()!
  const oldLink = '新写的字 ![[' + oldImage + ']]'
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: oldLink } })
  cursor = oldLink.length
  actions.clear()
  hooks.get('editor-menu')?.(menu as never, editor, info)
  if (!actions.has('本地化此媒体')) throw new Error('缓存未刷新时，在链接末尾找不到图片')
  actions.get('本地化此媒体')!()
  for (let i = 0; i < 100 && view.state.doc.toString() === oldLink; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  if (!view.state.doc.toString().startsWith('新写的字 ![') || view.state.doc.toString() === oldLink) throw new Error('右键没有本地化缓存未刷新的库内图')

  // 远程请求挂住时，原文即时插入，超时后仍能正常接收一张剪贴板图片。
  const slowText = '保留原文 ![图片](https://example.test/slow)'
  const slow = new DataTransfer()
  slow.setData('text/plain', slowText)
  cursor = view.state.doc.length
  const nativeTimeout = window.setTimeout.bind(window)
  Object.assign(window, { setTimeout: (handler: TimerHandler, wait?: number) => nativeTimeout(handler, wait === 10_000 ? 10 : wait) })
  hooks.get('editor-paste')?.(new ClipboardEvent('paste', { clipboardData: slow, cancelable: true }), editor, info)
  if (!view.state.doc.toString().endsWith(slowText)) throw new Error('网页正文应该即时插入')
  await new Promise((resolve) => setTimeout(resolve, 40))
  window.setTimeout = nativeTimeout
  if (!view.state.doc.toString().endsWith(slowText)) throw new Error('下载超时丢失了原文')
  if (!Notice.all.some((msg) => msg.includes('有 1 个媒体文件处理失败'))) throw new Error('下载超时没有给出正确提示')

  const binaryToggle = control('接管粘贴和拖入的图片') as HTMLInputElement
  binaryToggle.checked = false
  binaryToggle.dispatchEvent(new Event('change'))
  autoWeb.checked = false
  autoWeb.dispatchEvent(new Event('change'))
  actions.clear()
  hooks.get('editor-menu')?.(menu as never, editor, info)
  if (!actions.has('本地化当前笔记的媒体')) throw new Error('图片功能开着时，右键应该能手动本地化')
  // 总开关一关，图片相关的选项收起来，右键菜单和粘贴都不再管图片（2026-12-11 作者要默认关）
  const master = control('启用媒体本地化') as HTMLInputElement
  master.checked = false
  master.dispatchEvent(new Event('change'))
  if (binaryToggle.closest<HTMLElement>('div[hidden]') === null) throw new Error('总开关关了，下面的图片选项没有收起来')
  actions.clear()
  hooks.get('editor-menu')?.(menu as never, editor, info)
  if (actions.size !== 0) throw new Error('图片总开关关了，右键仍多出图片菜单')
  const offPaste = new DataTransfer()
  offPaste.items.add(new File(['x'], 'shot.png', { type: 'image/png' }))
  const offEvent = new ClipboardEvent('paste', { clipboardData: offPaste, cancelable: true })
  hooks.get('editor-paste')?.(offEvent, editor, info)
  if (offEvent.defaultPrevented) throw new Error('图片总开关关了，粘贴的图片仍被接管')
  const pickNote = plugin as unknown as { pick(view: object, where: string): unknown }
  const silent = '正文。\n~~~\ncode\n~~~'
  const selection = {
    getMode: () => 'source',
    editor: {
      getValue: () => silent,
      posToOffset: (position: number) => position,
      getCursor: (side: string) => side === 'from' ? silent.indexOf('code') : silent.length,
    },
  }
  if (pickNote.pick(selection, 'cursor')) throw new Error('选择代码块时错误地选中了整篇笔记')
  // 朗读列表：右边栏那一页注册了；文件列表里右键一篇笔记「加入朗读列表」，记进 data.json（2026-12-19）
  if (!(plugin as unknown as { views: string[] }).views.includes('hanxun-aloud-playlist')) throw new Error('朗读列表那一页没注册')
  const noteFile = Object.assign(new TFile(), { path: '作者/第一篇.md', extension: 'md' })
  const listMenu = new Map<string, () => void>()
  const fileMenu = { addItem: (build: (item: unknown) => void) => {
    let title = ''
    const item = { setTitle: (v: string) => { title = v; return item }, setIcon: () => item, setSection: () => item,
      onClick: (f: () => void) => { listMenu.set(title, f); return item } }
    build(item)
    return fileMenu
  } }
  ;(hooks.get('file-menu') as unknown as (menu: unknown, file: unknown) => void)(fileMenu, noteFile)
  listMenu.get('加入朗读列表')?.()
  const listed = (plugin.data as { playlist?: { items: string[] } }).playlist?.items ?? []
  if (listed[0] !== '作者/第一篇.md') throw new Error('右键「加入朗读列表」没把笔记记进列表')
  // 念着的时候在前面加字、切到别的笔记再切回来，点「记」标的还是正在念的那句和前一句；切走时点「记」要说没记上
  const reading = plugin as unknown as {
    edge: { synth: () => Promise<{ audio: Uint8Array, words: [] }> }
    narrator: { jump(i: number): void, cur: number }
    read(mv: object, where: string): boolean
    mark(): boolean
    stopAll(): void
  }
  reading.edge.synth = () => Promise.resolve({ audio: new Uint8Array(1), words: [] })
  const extensions = plugin.extensions.flat() as never
  const load = (doc: string) => view.setState(EditorState.create({ doc, extensions }))
  load('第一句。第二句。第三句。')
  const mine = { path: '念的.md', basename: '念的' }
  const mv = { editor, file: mine as object, contentEl: document.body, getMode: () => 'source' }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
  if (!reading.read(mv, 'top')) throw new Error('没开始念')
  await settle()
  reading.narrator.jump(1)
  await settle()
  view.dispatch({ changes: { from: 0, insert: '加的字。' } })
  const edited = view.state.doc.toString()
  mv.file = {}
  load('别的笔记，一个字都不该动。')
  if (reading.mark() || !Notice.all.at(-1)?.startsWith('这句没记上')) throw new Error('切到别的笔记时点「记」，没说没记上')
  if (view.state.doc.toString() !== '别的笔记，一个字都不该动。') throw new Error('「记」改了别的笔记')
  mv.file = mine
  load(edited)
  if (!reading.mark()) throw new Error('切回来以后记不上')
  if (view.state.doc.toString() !== '加的字。==第一句。第二句。==第三句。') throw new Error('「记」标错了地方：' + view.state.doc.toString())
  reading.narrator.jump(2)
  await settle()
  reading.mark()
  if (view.state.doc.toString() !== '加的字。==第一句。第二句。第三句。==') throw new Error('接着记没有接成一段：' + view.state.doc.toString())
  reading.stopAll()
  // 念着列表时，同步软件把别的电脑改过的 data.json 换了进来：照新的来，正在念的那篇在新列表里还认得出，
  // 之后这边再存什么，也不把别的电脑刚改的盖掉（2026-12-22）
  const synced = plugin as unknown as {
    data: { rate: number, inkForm: string, playlist: { items: string[] }, imageOptions: { linkStyle: string } }
    session: { listAt: number } | null
    read(mv: object, where: string, listAt: number, quiet: boolean): boolean
    saveSettings(): Promise<void>
    onExternalSettingsChange?(): Promise<void>
  }
  if (!synced.read(mv, 'top', 0, true)) throw new Error('没开始念列表')
  await settle()
  synced.data = { ...synced.data, rate: 2, inkForm: 'line', playlist: { ...synced.data.playlist, items: ['别的电脑加的.md', '作者/第一篇.md'] } }
  await synced.onExternalSettingsChange?.()
  if (synced.session?.listAt !== 1) throw new Error('列表换了，正在念的那篇没跟着挪')
  if (!document.body.classList.contains('hanxun-aloud-ink-line')) throw new Error('别的电脑改的墨线没用上')
  // 设置页是同步之前打开的，在上面改一项，两边的改动都要在
  select('媒体链接格式', 'wiki')
  await settle()
  if (synced.data.rate !== 2 || synced.data.playlist.items.length !== 2 || synced.data.imageOptions.linkStyle !== 'wiki') {
    throw new Error('别的电脑刚改的设置被盖掉了：' + JSON.stringify(synced.data))
  }
  // 同步到一半，文件是空的、读不出来：手里的设置照旧
  const whole = synced.data
  synced.data = null as never
  await synced.onExternalSettingsChange?.()
  await synced.saveSettings()
  if (synced.data.rate !== 2 || synced.data.playlist.items.length !== 2) throw new Error('读到空的 data.json，把设置冲成了默认的')
  // 读文件的那一会儿这边正好也改了：这边刚写进去的算数
  synced.data = { ...whole, rate: 1.5 }
  const reload = synced.onExternalSettingsChange?.()
  select('媒体链接格式', 'markdown')
  await reload
  await settle()
  await synced.saveSettings()
  if (synced.data.imageOptions.linkStyle !== 'markdown') throw new Error('重读设置时把这边刚改的冲掉了')
  reading.stopAll()
  settings.remove()
  view.destroy()
  plugin.onunload()
  out.textContent = JSON.stringify({
    ok: true,
    ribbon: document.querySelectorAll('.side-dock-ribbon-action').length,
    commands: plugin.commands,
  })
}
run().catch((e: unknown) => {
  out.textContent = JSON.stringify({ ok: false, error: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) })
})

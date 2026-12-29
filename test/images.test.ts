// SPDX-License-Identifier: AGPL-3.0-or-later
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { TFile, Vault } from 'obsidian'
import { imageSource, mediaExtension, imageFolder, imageName, imageExtension, ImageStorage, markdownImageUrl, remoteImages, replaceImageUrl, sniffImage, imageReferences } from '../src/images/storage'
import { mediaTitle, urlFileName } from '../src/images/title'
import { excludedImageNote } from '../src/images/preferences'
import { readSettings } from '../src/settings'

test('同名笔记在不同目录时，图片仍直接存到各自旁边，不经过 Obsidian 的默认附件目录', async () => {
  const folders = new Set<string>()
  const files = new Map<string, TFile>()
  const writes: string[] = []
  const values = new Map<string, ArrayBuffer>()
  const vault = {
    getFolderByPath: (path: string) => folders.has(path) ? { children: [] } : null,
    getAbstractFileByPath: (path: string) => files.get(path) ?? null,
    createFolder: (path: string) => {
      assert.ok(!folders.has(path), path)
      folders.add(path)
      return Promise.resolve({})
    },
    getFileByPath: (path: string) => files.get(path) ?? null,
    readBinary: (file: TFile) => Promise.resolve(values.get(file.path)),
    createBinary: (path: string, data: ArrayBuffer) => {
      assert.ok(!files.has(path), path)
      writes.push(path)
      values.set(path, data)
      const file = { path, stat: { size: data.byteLength } } as TFile
      files.set(path, file)
      return Promise.resolve(file)
    },
  } as unknown as Vault
  const storage = new ImageStorage(vault)
  const template = '_localimage/${notename}'
  const first = imageFolder(template, '简牍/摘录.md')
  const second = imageFolder(template, '图录/摘录.md')
  const bytes = Uint8Array.of(1, 2, 3).buffer
  const [a, duplicate, b] = await Promise.all([
    storage.save(first, 'png', bytes),
    storage.save(first, 'png', bytes),
    storage.save(second, 'png', bytes),
  ])
  assert.equal(a, duplicate)
  assert.equal(writes.length, 2)
  assert.match(a.path, /\/[a-f0-9]{32}\.png$/)
  assert.ok(a.path.startsWith('简牍/_localimage/摘录/'))
  assert.ok(b.path.startsWith('图录/_localimage/摘录/'))
})

test('根目录、笔记文件名含点，以及无效目录模板', () => {
  assert.equal(imageFolder('_localimage/${notename}', '摘录.一.md'), '_localimage/摘录.一')
  assert.equal(imageFolder('_localimage/${notename}', '摘录 $&.md'), '_localimage/摘录 $&')
  for (const path of ['../逃出', 'C:/外部', '/Attachments', '']) {
    assert.throws(() => imageFolder(path, '简牍/摘录.md'))
  }
})

test('图片 MIME、拖放时缺失 MIME 的图片、非图片', () => {
  assert.equal(imageExtension('image/jpeg', 'a.PNG'), 'jpg')
  assert.equal(imageExtension('', '截图.PNG'), 'png')
  assert.equal(imageExtension('text/html', 'a.png'), null)
  assert.equal(imageExtension('', 'a.pdf'), null)
})

test('Markdown 图片地址跟着笔记位置计算，并编码 URL 特殊字符', () => {
  assert.equal(markdownImageUrl('笔记/A B (1).md', '笔记/图 #1/(x).png'), '%E5%9B%BE%20%231/%28x%29.png')
  assert.equal(markdownImageUrl('A/A.md', 'B/a.png'), '../B/a.png')
})

test('识别网上图片和内嵌图片，不处理正文里的代码示例', () => {
  const source = [
    '![甲](https://example.com/a_(1).png "题注")',
    '![乙](<data:image/png;base64,AQID>)',
    '`![代码](https://example.com/inline.png)`',
    '```md',
    '![代码块](https://example.com/fenced.png)',
    '```',
    '![现有](local.png)',
  ].join('\n')
  const found = remoteImages(source)
  assert.deepEqual(found.map((image) => image.url), ['https://example.com/a_(1).png', 'data:image/png;base64,AQID'])
  assert.equal(source.slice(found[0].from, found[0].to), 'https://example.com/a_(1).png')
})

test('修复旧图片链接时保留替代文字和标题', () => {
  assert.equal(replaceImageUrl('![题注](<旧目录/a b.png> "原题")', 'new/a.png'), '![题注](<new/a.png> "原题")')
})

test('存放位置可相对笔记或库根，排除目录只匹配完整路径', () => {
  assert.equal(imageFolder('.', '简牍/摘录.md'), '简牍')
  assert.equal(imageFolder('.', '摘录.md', 'vault'), '')
  assert.equal(imageFolder('/Attachments/Images', '简牍/摘录.md', 'vault'), 'Attachments/Images')
  assert.throws(() => imageFolder('//server/share', '摘录.md', 'vault'))
  assert.equal(imageFolder('媒体/${notename}', '简牍/摘录.md', 'vault'), '媒体/摘录')
  assert.equal(excludedImageNote('档案\n简牍/子目录', '简牍/子目录/摘录.md'), true)
  assert.equal(excludedImageNote('简牍', '简牍摘录/摘录.md'), false)
})

test('设置升级保留现有存放路径与压缩，新增选项可以独立设置', () => {
  const legacy = readSettings({ imagesEnabled: true, imageFolder: '图/${notename}', imagesToJpeg: true })
  assert.equal(legacy.imageOptions.destination, 'note')
  assert.equal(legacy.imageOptions.compressionQuality, 80)
  assert.equal(legacy.imageOptions.compressLinked, true)
  assert.equal(legacy.imageFolder, '图/${notename}')
  const current = readSettings({ imagesToJpeg: true, imageOptions: {
    destination: 'vault', compressionQuality: 72, compressLinked: false, compressionFormat: 'webp', linkStyle: 'markdown',
  } })
  assert.equal(current.imageOptions.destination, 'vault')
  assert.equal(current.imageOptions.compressionQuality, 72)
  assert.equal(current.imageOptions.compressLinked, false)
  assert.equal(current.imageOptions.compressionFormat, 'webp')
  assert.equal(current.imageOptions.linkStyle, 'markdown')
  assert.equal(readSettings({ imageOptions: { destination: 'invalid', compressionQuality: 0 } }).imageOptions.compressionQuality, 1)
})

test('文件名模板用原名、笔记名、日期和哈希，过滤不合法的字符', () => {
  const date = new Date(2026, 11, 10)
  assert.equal(imageName('${notename}-${date}-${originalname}-${hash}', 'jpg', '123', 'Notes/A.md', 'x?.png', '', date),
    'A-20261210-x--123.jpg')
  assert.equal(imageName('CON', 'png', '123', 'A.md', 'a.png'), '_CON.png')
})

test('自定义文件名遇到不同内容时自动编号，同名同内容可选复用', async () => {
  const files = new Map<string, { path: string; extension: string; stat: { size: number } }>()
  const contents = new Map<string, ArrayBuffer>()
  const vault = {
    getFolderByPath: () => ({ children: Array.from(files.values()) }),
    getAbstractFileByPath: (path: string) => files.get(path),
    getFileByPath: (path: string) => files.get(path),
    createBinary: (path: string, data: ArrayBuffer) => {
      assert.ok(!files.has(path), path)
      const file = { path, extension: 'png', stat: { size: data.byteLength } }
      files.set(path, file)
      contents.set(path, data)
      return Promise.resolve(file)
    },
    readBinary: (file: TFile) => Promise.resolve(contents.get(file.path)),
  } as unknown as Vault
  const storage = new ImageStorage(vault)
  const first = Uint8Array.of(1).buffer
  const second = Uint8Array.of(2).buffer
  const save = (bytes: ArrayBuffer, reuse = true) => storage.save('图', 'png', bytes, {
    template: '${originalname}', reuse, notePath: '摘录.md', original: '截图.png',
  })
  const [a, b] = await Promise.all([save(first), save(second)])
  assert.deepEqual(new Set([a.path, b.path]), new Set(['图/截图.png', '图/截图 1.png']))
  assert.equal(await save(second), b)
  assert.equal((await save(first, false)).path, '图/截图 2.png')
})

test('图片范围包含标题的右括号，单图菜单可以选到完整图片', () => {
  const text = '甲 ![题注](https://example.com/a.png "图 (一)") 乙'
  const ref = remoteImages(text)[0]
  assert.equal(text.slice(ref.start, ref.end), '![题注](https://example.com/a.png "图 (一)")')
  assert.equal(ref.alt, '题注')
})

test('正文里的库内 Wikilink 和 Markdown 图片可以直接识别', () => {
  const source = '刚敲过文字 ![[image.png|200]] 和 ![题注](<附件/截图 1.png>)\n' +
    '`![[only-example.png]]` 和 ![[未必是图]]'
  const images = imageReferences(source)
  assert.deepEqual(images.map((image) => [image.url, image.alt]),
    [['image.png', '200'], ['附件/截图 1.png', '题注'], ['未必是图', '']])
  assert.equal(source.slice(images[0].start, images[0].end), '![[image.png|200]]')
})

test('没有后缀和 MIME 时可以识别常见图像字节', () => {
  assert.equal(sniffImage(Uint8Array.of(0x89, 80, 78, 71, 13, 10, 26, 10).buffer), 'png')
  assert.equal(sniffImage(new TextEncoder().encode('RIFF----WEBP').buffer), 'webp')
  assert.equal(sniffImage(new TextEncoder().encode('<html>login</html>').buffer), null)
})

test('图片功能有总开关，默认关；之前打开过自动处理的旧设置照旧开着', () => {
  assert.equal(readSettings({}).imageTools, false)
  assert.equal(readSettings({ imageTools: true }).imageTools, true)
  assert.equal(readSettings({ imageTools: false, imagesEnabled: true }).imageTools, false)
  assert.equal(readSettings({ imagesEnabled: true }).imageTools, true)
  assert.equal(readSettings({ imageOptions: { localizeOnPaste: true } }).imageTools, true)
  assert.equal(readSettings({ imageOptions: { contextMenu: true } }).imageTools, false)
})

test('默认文件名是「笔记名-说明」：先用图注，再用像样的原名，都没有就只剩笔记名', () => {
  const template = readSettings({}).imageOptions.fileName
  const name = (original: string, caption = '') => imageName(template, 'png', '123', '简牍/摘录.md', original, caption)
  assert.equal(name('a1b2.png', '汉简出土位置'), '摘录-汉简出土位置.png')
  assert.equal(name('流程图.png'), '摘录-流程图.png')
  assert.equal(name('流程图.png', '300'), '摘录-流程图.png') // Obsidian 的图片宽度不是图注
  assert.equal(name('流程图.png', '出土位置|300x200'), '摘录-出土位置.png')
  assert.equal(name('流程图.png', 'Image'), '摘录-流程图.png')
  assert.equal(name('流程图.png', '流程图.png'), '摘录-流程图.png')
  assert.equal(name('image.png'), '摘录.png')
  assert.equal(name('image.png', 'https://example.org/a/b.png'), '摘录.png')
  assert.equal(name('a.png', '图 [1] #甲|乙^丙'), '摘录-图 1 甲 乙 丙.png') // 这几个符号会让双链断掉
  assert.equal(name('a.png', '第一行\n第二行'), '摘录-第一行 第二行.png')
  assert.equal(Array.from(name('a.png', '很'.repeat(300))).length, '摘录-.png'.length + 40)
  // 从别的目录再收一次，不叠两遍笔记名
  assert.equal(name('摘录-流程图.png'), '摘录-流程图.png')
  assert.equal(name('摘录 1.png'), '摘录.png')
  // 只写 ${title} 的，没有说明时也不退回哈希
  assert.equal(imageName('${title}', 'png', '123', '摘录.md', 'image.png'), '摘录.png')
  assert.equal(imageName('${title}_${date}', 'png', '123', '摘录.md', 'image.png', '', new Date(2026, 11, 29)), '20261229.png')
  // 自己写了别的模板的不受影响
  assert.equal(imageName('${hash}', 'png', '123', '摘录.md', 'a.png', '图注'), '123.png')
  assert.equal(imageName('${originalname}', 'png', '123', '摘录.md', 'image.png', '图注'), 'image.png')
})

test('认不出的原名不留：哈希、UUID、随机串、纯数字、image 这类', () => {
  for (const junk of [
    '3f2a9c8e1b7d4e6f0a1b2c3d4e5f6a7b.jpg', '0b7e1c2a-9f3d-4e8b-a1c5-6d2f8e9a0b1c.jpg', 'FvX3k9Qz8LmP2aB7cD1eR4tY.jpg',
    'v2-5e1f0c9a7b3d4e2f8a6c1b0d9e7f3a52_r.jpg', 'GxYz12abCdEfGhI.jpg', '006y8mN6ly1g8a9b2c3d4j30u00u0abc.jpg',
    '640', '0', '1700000000000.png', 'image 3.png', 'image(1).png', 'img_01.png', 'IMG_2034.JPG', 'unnamed.jpg', '图片1.png',
    'Pasted image 20261229143012.png', '',
  ]) assert.equal(mediaTitle(junk), '', junk)
  for (const [raw, good] of [
    ['流程图.png', '流程图'], ['screenshot_2024_10_01_meeting.jpg', 'screenshot_2024_10_01_meeting'],
    ['微信图片_20261229143012.png', '微信图片_20261229143012'], ['iPhone15ProMax.jpg', 'iPhone15ProMax'],
    ['hero-banner.3f2a9c1b.png', 'hero-banner'], ['internationalization.svg', 'internationalization'],
    ['Fig. 2 Overview', 'Fig. 2 Overview'], ['v1.2 架构', 'v1.2 架构'], ['Q3 report.png', 'Q3 report'],
  ]) assert.equal(mediaTitle(raw), good)
})

test('设置里存着上一版默认名的自动换成新默认，自己写的模板不动', () => {
  const saved = (fileName: string) => readSettings({ imageOptions: { fileName } }).imageOptions.fileName
  assert.equal(saved('${notename}-${originalname}'), '${notename}-${title}')
  assert.equal(saved('${hash}'), '${hash}')
  assert.equal(saved('${date}-${originalname}'), '${date}-${originalname}')
})

test('媒体开关只认布尔值，按文件类型分别处理音频和视频', () => {
  const off = readSettings({ imageOptions: { audio: 'true', video: 1 } }).imageOptions
  assert.equal(mediaExtension('audio/mpeg', '', off), null)
  assert.equal(mediaExtension('', 'movie.mp4', off), null)
  const audio = { audio: true, video: false }
  assert.equal(mediaExtension('audio/mpeg; charset=binary', '', audio), 'mp3')
  assert.equal(mediaExtension('', 'song.M4A', audio), 'm4a')
  assert.equal(mediaExtension('video/mp4', 'song.mp3', audio), null)
  assert.equal(mediaExtension('text/html', 'song.mp3', audio), null)
  assert.equal(mediaExtension('application/octet-stream', 'clip.MP4', { ...audio, video: true }), 'mp4')
  assert.equal(mediaExtension('image/jpeg', '', off), 'jpg')
})

test('仅为网络图片保留原网址，再次本地化跳过注释', () => {
  const url = 'https://example.org/a(1).jpg?x=1&y=2'
  const comment = imageSource(url, 'jpg', true)
  assert.equal(comment, '<!-- ' + url + ' -->')
  assert.deepEqual(remoteImages('![[local.jpg]]' + comment), [])
  assert.equal(imageSource(url, 'png', false), '')
  assert.equal(imageSource('data:image/png;base64,AQID', 'png', true), '')
  assert.equal(imageSource('https://example.org/x.mp4', 'mp4', true), '')
  assert.equal(imageSource('local.jpg', 'jpg', true), '')
})

test('从网址取原名：去掉参数、解开编码，内嵌图片没有名字', () => {
  assert.equal(urlFileName('https://example.org/a/%E6%B5%81%E7%A8%8B%E5%9B%BE.png?x=1#y'), '流程图.png')
  assert.equal(urlFileName('https://example.org/100%25%zz.png'), '100%%zz.png')
  assert.equal(urlFileName('data:image/png;base64,AQID'), '')
  assert.equal(urlFileName('/relative.png'), '')
})

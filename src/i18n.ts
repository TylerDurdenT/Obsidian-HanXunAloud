// SPDX-License-Identifier: AGPL-3.0-or-later
// 界面上的字，简体中文和英文两套（2026-11-16 作者定：双语）。Obsidian 选的是中文（zh、zh-TW）用中文，别的都用英文。
// 繁体以后照汉埙Reader 用 OpenCC 转，现在繁体用户看简体。
// 每个键两种语言都要有，少一种编译就不过（satisfies）。
import { getLanguage, moment } from 'obsidian'

export const STRINGS = {
  name: { zh: '汉埙朗读', en: 'HanXun Aloud' },
  cmdRead: { zh: '朗读（选中的字，没选就从光标处读）', en: 'Read aloud (selection, or from the cursor)' },
  cmdReadAll: { zh: '从头朗读这篇笔记', en: 'Read the whole note from the top' },
  cmdStop: { zh: '停止朗读', en: 'Stop reading' },
  cmdPause: { zh: '暂停 / 接着读', en: 'Pause / resume' },
  cmdMp3: { zh: '存成 MP3（选中的字，没选就整篇）', en: 'Save as MP3 (selection, or the whole note)' },
  menuRead: { zh: '朗读选中的字', en: 'Read selection aloud' },
  menuReadHere: { zh: '从这里朗读', en: 'Read aloud from here' },
  menuMp3Sel: { zh: '选中的字存成 MP3', en: 'Save selection as MP3' },
  menuMp3Note: { zh: '这篇笔记存成 MP3', en: 'Save note as MP3' },
  barLocate: { zh: '定位：滚到正在念的那句', en: 'Locate: scroll to the sentence being read' },
  barMark: { zh: '记：把正在念的这句（连同前一句）标成高亮', en: 'Mark: highlight the sentence being read (and the one before)' },
  barPrev: { zh: '上一句', en: 'Previous sentence' },
  barNext: { zh: '下一句', en: 'Next sentence' },
  barPlay: { zh: '接着读', en: 'Resume' },
  barPause: { zh: '暂停', en: 'Pause' },
  barJump: { zh: '点哪里就从那里读', en: 'Click to jump there' },
  barSystem: { zh: '系统声音', en: 'System voice' },
  barSystemDesc: { zh: 'Edge 连不上，正在用系统的声音念，每十句试一次 Edge', en: 'Edge is unreachable, so the system voice is reading; Edge is retried every ten sentences' },
  barMp3: { zh: '这一段存成 MP3', en: 'Save this reading as MP3' },
  fellBack: { zh: 'Edge 连不上（{0}），先用系统的声音接着念，每十句试一次 Edge。', en: 'Can’t reach Edge ({0}). Continuing with the system voice and retrying Edge every ten sentences.' },
  backToEdge: { zh: 'Edge 又连上了，换回 Edge 的声音。', en: 'Edge is back; switching to Edge voices again.' },
  setMenu: { zh: '右键菜单', en: 'Right-click menu' },
  setMenuDesc: { zh: '在编辑器的右键菜单里加上「朗读」和「存成 MP3」。', en: 'Add “Read aloud” and “Save as MP3” to the editor’s right-click menu.' },
  setInk: { zh: '念到那句的墨线', en: 'Line under the sentence' },
  setInkDesc: { zh: '和汉埙阅读一样的四种：毛笔（一笔横画，后段飞白、末了出锋）、细线、水波，或者只留一层很淡的底色。', en: 'The same four styles as HanXun Reader: a brush stroke (dry-brush tail), a thin line, a wave, or just a faint wash.' },
  inkBrush: { zh: '毛笔', en: 'Brush' },
  inkLine: { zh: '细线', en: 'Thin line' },
  inkWave: { zh: '水波', en: 'Wave' },
  inkNone: { zh: '只留底色', en: 'Wash only' },
  setInkPace: { zh: '跟着声音起伏', en: 'Follow the voice' },
  setInkPaceDesc: { zh: '墨线跟着声音变粗变细的快慢：0 不动，1 很缓（默认），5 很灵。系统开了「减少动态效果」时一直不动。', en: 'How much the line breathes with the voice: 0 still, 1 gentle (default), 5 lively. Always still when your system asks for reduced motion.' },
  setMp3Folder: { zh: '存 MP3 的文件夹', en: 'MP3 folder' },
  setMp3FolderDesc: { zh: '空着就跟 Obsidian 的「附件默认存放路径」走。填库里的文件夹（比如 朗读/MP3），没有会自己建；./ 开头的放在笔记所在的文件夹底下（比如 ./听书）。', en: 'Leave empty to follow Obsidian’s attachment folder setting. Or enter a vault folder (e.g. Audio/MP3), created if missing; start with ./ to put it next to the note (e.g. ./audio).' },
  setMp3FolderPh: { zh: '跟着附件设置', en: 'Same as attachments' },
  mp3Long: { zh: '要存的有 {0} 个字，念出来约 {1} 分钟，要请求 Edge {2} 次。Edge 是非官方接口，太频繁可能被限一阵。接着存吗？', en: 'That’s {0} characters, about {1} minutes of audio, in {2} requests to Edge. Edge is an unofficial service and may throttle heavy use. Continue?' },
  mp3Go: { zh: '存', en: 'Save' },
  mp3Cancel: { zh: '算了', en: 'Cancel' },
  mp3Progress: { zh: '正在存成 MP3：{0}/{1} 段', en: 'Saving as MP3: part {0} of {1}' },
  mp3Stop: { zh: '停', en: 'Stop' },
  mp3Done: { zh: '存好了：{0}', en: 'Saved: {0}' },
  mp3Insert: { zh: '插入到笔记', en: 'Insert into note' },
  mp3Open: { zh: '打开', en: 'Open' },
  mp3Reveal: { zh: '打开所在文件夹', en: 'Show in folder' },
  mp3RevealFailed: { zh: '打不开文件夹：{0}', en: 'Could not open the folder: {0}' },
  mp3Failed: { zh: '存 MP3 没成（{0}）', en: 'Couldn’t save the MP3 ({0})' },
  mp3NoteChanged: { zh: '原笔记已切换或修改。MP3 已保存，请手动插入链接。', en: 'The original note changed. The MP3 was saved. Insert its link manually.' },
  mp3Cancelled: { zh: '停下了，没有存', en: 'Stopped; nothing was saved' },
  mp3Busy: { zh: '已经在存一个 MP3 了，等它存完', en: 'Already saving an MP3; wait for it to finish' },
  mp3Fast: { zh: '（语速超过两倍的那一截只在播放时加快，文件里是两倍速）', en: ' (speeds above 2× only apply during playback; the file is at 2×)' },
  greet: { zh: '汉埙朗读 {0} 装好了。左边栏点「埙」开始念，或者在笔记里右键选「朗读」。', en: 'HanXun Aloud {0} is ready. Click the 埙 seal in the left ribbon, or right-click in a note and choose “Read aloud”.' },
  ribbonRead: { zh: '汉埙朗读：读这篇笔记', en: 'HanXun Aloud: read this note' },
  ribbonStop: { zh: '汉埙朗读：停止', en: 'HanXun Aloud: stop' },
  noNote: { zh: '先打开一篇笔记', en: 'Open a note first' },
  nothing: { zh: '这里没有要念的字', en: 'Nothing to read here' },
  edgeDown: { zh: 'Edge 朗读连不上（{0}）。点设置里的「试试 Edge」看是哪一种连法出的错。', en: 'Can’t reach Edge voices ({0}). Use “Test Edge” in settings to see which route failed.' },
  playFailed: { zh: '这一句放不出来（{0}）', en: 'Couldn’t play this sentence ({0})' },
  statusReading: { zh: '朗读 {0}/{1}', en: 'Reading {0}/{1}' },
  statusPaused: { zh: '暂停 {0}/{1}', en: 'Paused {0}/{1}' },
  setRate: { zh: '语速', en: 'Speed' },
  setRateDesc: { zh: '1 是 Edge 的正常语速，默认 1.15（和汉埙阅读一样）。两倍以上的那一截在本机加快。', en: '1 is Edge’s normal pace; default 1.15, same as HanXun Reader. Above 2× the extra speed-up happens locally.' },
  setVoiceZh: { zh: '中文音色', en: 'Chinese voice' },
  setVoiceEn: { zh: '英文音色', en: 'English voice' },
  setVoiceDesc: { zh: '每一句按它自己的语言挑音色，中英混着的笔记不用来回换。别的语言用 Edge 的默认音色。', en: 'Each sentence gets a voice for its own language, so mixed notes need no switching. Other languages use Edge’s default voice.' },
  setTest: { zh: '试试 Edge', en: 'Test Edge' },
  setTestDesc: { zh: '三种连法挨个连一次，各念一句，看哪种通。连不上时把结果发给作者。', en: 'Tries each of the three connection routes once and reports which work. Send the result along with any bug report.' },
  setTestBtn: { zh: '试一下', en: 'Run test' },
  setTesting: { zh: '正在试……', en: 'Testing…' },
  testOk: { zh: '通了，{0} 毫秒，{1} KB{2}', en: 'OK, {0} ms, {1} KB{2}' },
  testNoWords: { zh: '，但没拿到每个字的时间（句子之间会多停一会儿）', en: ', but no word timings (pauses between sentences will be longer)' },
  testFail: { zh: '不通：{0}', en: 'Failed: {0}' },
  testCopy: { zh: '复制结果', en: 'Copy result' },
  testSample: { zh: '你好，这是汉埙朗读的试听。', en: 'Hello, this is a voice preview from HanXun Aloud.' },
  setImageTools: { zh: '启用媒体本地化', en: 'Enable media localization' },
  setImageToolsDesc: { zh: '开启后显示媒体设置、右键菜单和本地化命令。', en: 'Show media settings, context menu actions and the localization command.' },
  cmdLocalizeImages: { zh: '本地化当前笔记的媒体', en: 'Localize media in the current note' },
  menuLocalizeSelectionImages: { zh: '本地化选中的媒体', en: 'Localize selected media' },
  menuLocalizeOneImage: { zh: '本地化此媒体', en: 'Localize this media file' },
  setImages: { zh: '图片与音视频附件', en: 'Image, audio and video attachments' },
  audio: { zh: '本地化音频', en: 'Localize audio' },
  audioDesc: { zh: '接管粘贴和拖入的音频文件，手动本地化时也处理嵌入的音频。与图片共用目录和命名规则。', en: 'Save pasted, dropped and manually localized audio using the image folder and naming rules.' },
  video: { zh: '本地化视频', en: 'Localize video' },
  videoDesc: { zh: '接管粘贴和拖入的视频文件，手动本地化时也处理嵌入的视频。与图片共用目录和命名规则。', en: 'Save pasted, dropped and manually localized video using the image folder and naming rules.' },
  keepImageSource: { zh: '保留网络图片原链接', en: 'Keep original image URLs' },
  keepImageSourceDesc: { zh: '把网址写在本地图片后的 HTML 注释中。复制 Markdown 源码时包含网址，阅读视图只显示本地图。', en: 'Keep the URL in an HTML comment after the local image. Copy Markdown source to include it. Reading view shows only the local image.' },
  setImagesEnabled: { zh: '接管粘贴和拖入的图片', en: 'Save pasted and dropped images' },
  setImagesEnabledDesc: { zh: '在 Markdown 编辑器里粘贴截图或拖入图片文件时，直接存到你选的目录。', en: 'Save screenshots and image files directly to the selected folder when pasted or dropped into a Markdown editor.' },
  setImageWebPaste: { zh: '粘贴网页时本地化媒体', en: 'Localize pasted web media' },
  setImageWebPasteDesc: { zh: '粘贴网页或 Markdown 时，下载嵌入的图片及已开启的音视频，插入本地链接。失败时保留原链接。', en: 'Download images and enabled media from their original servers when pasting web content or Markdown. Links are kept if a download fails.' },
  setImageMenu: { zh: '媒体右键菜单', en: 'Media context menu' },
  setImageMenuDesc: { zh: '右键本地化光标处、选区或整篇笔记里的媒体。', en: 'Localize the current embed, selection or entire note from the context menu.' },
  setImageDestination: { zh: '媒体存放位置', en: 'Media storage location' },
  imageDestinationNote: { zh: '相对于当前笔记', en: 'Relative to the note' },
  imageDestinationVault: { zh: '相对于库根目录', en: 'Relative to the vault root' },
  imageDestinationObsidian: { zh: '跟随 Obsidian 附件设置', en: 'Use Obsidian attachment settings' },
  setImageFolder: { zh: '媒体文件夹', en: 'Media folder' },
  setImageFolderDesc: { zh: '${notename} 会换成笔记名。用 . 表示当前位置。示例路径为 {0}。', en: '${notename} expands to the note name. Use . for the selected base folder. Example path is {0}.' },
  setImageFolderInvalid: { zh: '请填写有效的相对目录。仍使用上次保存的设置。', en: 'Enter a valid relative folder. The last saved setting is still in use.' },
  imageSampleNote: { zh: '笔记/摘录.md', en: 'Notes/Example.md' },
  setImageName: { zh: '媒体文件名模板', en: 'Media filename template' },
  setImageNameDesc: { zh: '支持 ${originalname}（原名）、${notename}（笔记名）、${date}（日期）和 ${hash}（内容哈希）。扩展名自动添加。', en: 'Supports ${originalname}, ${notename}, ${date}, and ${hash} (content hash). The extension is added automatically.' },
  setImageReuse: { zh: '复用同名同内容的媒体文件', en: 'Reuse identical files with the same name' },
  setImageReuseDesc: { zh: '内容不同时自动编号，避免覆盖。用 ${hash} 作文件名可按文件内容去重。', en: 'Files with different contents get a number to avoid overwrites. Use ${hash} as the filename to deduplicate by content.' },
  setImageLink: { zh: '媒体链接格式', en: 'Media link format' },
  setImageLinkDesc: { zh: '用于新插入或本地化的媒体。保留原格式时，新附件跟随 Obsidian 的链接设置。', en: 'Applies to new and localized media. With “Preserve”, new files follow Obsidian’s link settings.' },
  imageLinkPreserve: { zh: '保留原格式', en: 'Preserve' },
  imageLinkWiki: { zh: 'Wikilink', en: 'Wikilink' },
  imageLinkMarkdown: { zh: 'Markdown', en: 'Markdown' },
  setImageFollowNote: { zh: '媒体文件夹随笔记移动和改名', en: 'Move media folder when the note moves or is renamed' },
  setImageFollowNoteDesc: { zh: '用于相对笔记、且包含 ${notename} 的专用媒体目录。', en: 'Applies to note-relative media folders that include ${notename}.' },
  setImageExcludedFolders: { zh: '跳过自动处理的目录', en: 'Folders excluded from automatic processing' },
  setImageExcludedFoldersDesc: { zh: '每行一个库内路径，包含子目录。需要时仍可右键手动处理。', en: 'One vault folder per line, including its subfolders. Manual context menu actions still work.' },
  setImageCompression: { zh: '图片压缩', en: 'Image compression' },
  setImagesToJpeg: { zh: '压缩粘贴或拖入的 PNG', en: 'Compress pasted or dropped PNG images' },
  setImagesToJpegDesc: { zh: '用下方选定的格式和质量保存。', en: 'Save using the format and quality selected below.' },
  setImageCompressLinked: { zh: '压缩本地化的 PNG', en: 'Compress PNG images during localization' },
  setImageCompressLinkedDesc: { zh: '用于下载的网页图片和复制到目标目录的库内图片。', en: 'Applies to downloaded web images and vault images copied into the selected folder.' },
  setImageFormat: { zh: '压缩格式', en: 'Compression format' },
  setImageQuality: { zh: '压缩质量', en: 'Compression quality' },
  setImageQualityDesc: { zh: '当前质量 {0}/100。JPEG 用白色填充透明处，WebP 保留透明度。只有缩小体积才会转换。', en: 'Current quality is {0}/100. JPEG fills transparent areas with white, and WebP preserves transparency. Conversion is used when it makes the file smaller.' },
  setImageMinSize: { zh: '压缩最小大小（KB）', en: 'Minimum size for compression (KB)' },
  setImageMinSizeDesc: { zh: '小于该大小的图片保持原样。0 表示不限制。', en: 'Smaller images keep their original format. Set to 0 for no minimum.' },
  imagesFailed: { zh: '有 {0} 个媒体文件处理失败。', en: 'Couldn’t process {0} media file(s).' },
  imagesSavedWithoutLink: { zh: '编辑位置已变，媒体已存到 {0}。', en: 'The editor location changed. Your media files were saved in {0}.' },
  imagesLocalized: { zh: '已本地化 {0} 个媒体文件。', en: 'Localized {0} media file(s).' },
  imagesNothingToLocalize: { zh: '这篇笔记没有需要本地化的媒体。', en: 'This note has no media to localize.' },
  imagesNoteChanged: { zh: '笔记有新改动，已保留原文。可再运行一次命令。', en: 'The note changed. Your edits were kept. Run the command again to update the links.' },
  imagesMoveFailed: { zh: '媒体文件夹未能跟随笔记移动，文件仍在原处。', en: 'The media folder couldn’t follow the note. The files are still in their original folder.' },
  setAbout: { zh: '关于', en: 'About' },
  setAboutDesc: {
    zh: '汉埙朗读是「秦简汉埙」家族的一员：秦简看得见的字，汉埙听得见的声。读整本书、锁屏听书用汉埙阅读；扫描件识字用秦简OCR；整本书翻译用秦简译校。',
    en: 'HanXun Aloud is part of the QinJian HanXun family: words you can see, voices you can hear. For whole books and lock-screen listening try HanXun Reader; for screenshots and scans, QinJian OCR; for translating whole books, QinJian Translator.',
  },
  setDesktopOnly: {
    zh: '只有电脑版：Edge 的朗读接口要认出是 Edge 浏览器在连，手机版 Obsidian 做不到这一点，所以这一版不支持手机。',
    en: 'Desktop only: Edge’s voice service only answers clients that look like the Edge browser, which Obsidian on phones can’t do, so this version doesn’t run on mobile.',
  },
} as const satisfies Record<string, { zh: string; en: string }>

export type Key = keyof typeof STRINGS

let lang: 'zh' | 'en' | null = null

/** 跟着 Obsidian 的界面语言；测试里可以钉住 */
export function setLang(l: 'zh' | 'en' | null): void {
  lang = l
}

function current(): 'zh' | 'en' {
  if (lang) return lang
  // getLanguage 是 Obsidian 1.8.7 才有的；更老的 Obsidian 手动装上时没有它，退回 moment 的语言（Obsidian 一直跟着界面语言设它）
  const l = typeof getLanguage === 'function' ? getLanguage() : moment.locale()
  return l.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

/** 界面上的一句话，{0} {1} 换成参数 */
export function t(key: Key, ...args: Array<string | number>): string {
  let s: string = STRINGS[key][current()]
  args.forEach((a, i) => {
    s = s.split(`{${i}}`).join(String(a))
  })
  return s
}

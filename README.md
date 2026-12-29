# HanXun Aloud - Edge TTS · 汉埙朗读

[![Obsidian Community Plugin](https://img.shields.io/badge/Obsidian-Community%20Plugin-7C3AED?style=flat-square&logo=obsidian&logoColor=white)](https://community.obsidian.md/plugins/hanxun-aloud)
[![GitHub Release](https://img.shields.io/github/v/release/TylerDurdenT/Obsidian-HanXunAloud?style=flat-square&color=B5603A)](https://github.com/TylerDurdenT/Obsidian-HanXunAloud/releases/latest)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL--3.0--or--later-6B6259?style=flat-square)](LICENSE)
[![Platform: Desktop](https://img.shields.io/badge/Platform-Desktop%20Only-6B6259?style=flat-square)](#desktop-only)

Read your Obsidian notes aloud with Microsoft Edge's free neural voices. The sentence being read is highlighted in the editor, and every sentence gets a voice for its own language, so a note that mixes Chinese and English just works.

![The playback bar under a note being read](docs/images/playbar.png)

[中文说明在下面](#中文)

## What it does

- **Read aloud** the selection, or from the cursor to the end of the note. Another command reads the whole note from the top. The seal icon in the left ribbon starts and stops reading, and the editor's right-click menu has “Read aloud” and “Save as MP3” (you can turn the menu items off in settings).
- **A playback bar** floats at the bottom of the note while it reads: previous and next sentence, a terracotta seal that's the play/pause button (a thin ink line under it moves with the voice), the “记” mark seal, locate, a progress track drawn as bamboo slips (one per sentence, hover to preview, click to jump), a speed ruler (0.5×–3× in steps of 0.05, plus 1×, 1.25×, 1.5×, 2×), save as MP3, and stop.
- **Follows the sentence** in editing, Live Preview and Reading view with a brush stroke under it (a heavier start, a dry-brush tail), over a faint terracotta wash. Prefer a thin line, a wave, or just the wash? Pick it in settings, along with how much the stroke breathes with the voice (gently by default). You can keep reading or writing elsewhere in the note while it reads: it never scrolls on its own, and the bar's locate button jumps to the sentence being read when you want it.
- **Mark what you hear**: tap the “记” seal on the bar (or run the command) and the sentence you just heard, plus the one before it, becomes an Obsidian `==highlight==`, with a soft xun chime.
- **Save as MP3**: the selection or the whole note becomes one MP3 in the note's attachment folder, or a folder you set (`./audio` puts it next to the note), and you can insert it into the note, open it, or show it in its folder with one click. Long notes are synthesized in parts of about 1,200 characters, failed parts are retried, and you're asked first if it's over 20,000 characters.
- **A reading queue**, like a music playlist. Right-click a folder in the file explorer and choose “Add folder to reading queue…” to queue every note in it, ordered by created time, modified time or file name (oldest or newest first, with or without subfolders), or right-click notes to add them. When a note ends, the next one opens in its own tab and is read from the top, so the note you're writing stays put. The queue lives in the right sidebar (the list button on the bar opens it): click a note to play from it, drag to reorder, remove what you don't want. The bar gets previous/next section buttons (the note's top two heading levels) and a next-note button; at the last section, “next section” moves on to the next note. While you play the queue, your keyboard's previous/next track keys skip notes.
- **Keeps going if Edge drops**: it switches to your system's voice, tells you, retries Edge every ten sentences, and switches back when Edge answers.
- **Reads what you'd read**: skips frontmatter, code blocks, comments, embeds, URLs, footnote markers, tags and Markdown symbols. Link text, `[[note|alias]]` aliases and inline code are read. A long row of the same symbol or emoji is said once, not twenty times.
- **A voice per sentence**: Chinese sentences use Xiaoxiao, English ones Ana (change both in settings). About fifty other languages use Edge's default voice for that language.
- **Natural pacing**: Edge pads every sentence with about a second of silence. HanXun Aloud trims it using Edge's word timings, then pauses briefly according to the punctuation.
- Pause, resume and skip sentences from the bar, the status bar, commands (bind your own hotkeys) or your keyboard's media keys.
- **Test Edge** in settings tries each connection route and gives you a report you can copy.

No account, no API key, no Python.

<details>
<summary><strong>Optional extra (off by default):</strong> Save pasted, dropped, and web images/audio/video next to the note</summary>

- **Save images next to the note** (optional, off by default). Turn on “Enable media localization” under **Image, audio and video attachments** first; until then the plugin leaves pastes, drops and the context menu alone. Then turn on “Save pasted and dropped images” to store pasted and dropped image files in `_localimage/${notename}` beside each Markdown note. In **Image, audio and video attachments**, choose a location relative to the note, a vault folder, or the Obsidian default. Files are named after the note plus the image's caption or original name, such as `Notes-flowchart.png`; unreadable names (hashes, random strings) are dropped and files are numbered instead. Set the filename template, duplicate handling, link format, and excluded folders there. PNG compression has independent switches for pasted/dropped and localized images, with JPEG or WebP and adjustable quality. Use the editor context menu to localize the image at the cursor, images in a selection, or the whole note. Localization downloads web images, saves embedded data images and copies existing vault images, updating the links in that note. The originals remain available to other notes.
- **Audio and video** are opt-in separately. Pasted files, dropped files and embedded direct links such as `![clip](https://example.org/clip.mp4)` share the same storage rules. Enable pasted web media localization for automatic downloads. **Keep original image URLs** adds a hidden HTML comment after the local image. Copy Markdown source to include the URL.
- **Image interactions** (Obsidian 1.13 or later, each one off by default). Reveal the Markdown link when you click an image or move the cursor onto it, open the fullscreen viewer only on double-click or not at all, disable drag-resizing, and add copy actions to the context menu and the fullscreen viewer.

</details>

## Desktop only

Edge's voice service only answers clients that present themselves as the Edge browser's Read Aloud extension. Obsidian desktop can do that through Node.js. Obsidian on iOS and Android can't, because a WebView doesn't let a plugin set that header. So this plugin is desktop-only for now. That's a deliberate decision, not an oversight.

## What goes over the network

The text of the sentences being read or saved, and nothing else, is sent to Microsoft's Edge Read Aloud service (`api.msedgeservices.com` or `speech.platform.bing.com`) to be turned into speech. There is no telemetry. Media localization requests embedded files from their original servers. This happens when you run a localization action, or when you turn on localization for pasted web content and paste media. Synthesized audio is only written to disk when you choose “Save as MP3”. The system-voice fallback runs on your computer.

This is the same unofficial service the Edge browser uses. Microsoft doesn't offer it as a public API. It has changed without notice before (most recently in October 2026), and it may again. HanXun Aloud tries three connection routes, corrects for a wrong system clock, and remembers whichever route worked. If all of them fail, it tells you, and "Test Edge" shows which route failed with what error.

## Install

Install from the [Obsidian Community Plugin directory](https://community.obsidian.md/plugins/hanxun-aloud), or inside Obsidian open **Settings → Community plugins → Browse**, search for **HanXun Aloud** (or **Edge TTS**), install and enable it.

To try a pre-release or install manually, use [BRAT](https://github.com/TfTHacker/obsidian42-brat) with `TylerDurdenT/Obsidian-HanXunAloud`, or copy `main.js`, `manifest.json` and `styles.css` from a [release](https://github.com/TylerDurdenT/Obsidian-HanXunAloud/releases) into `<vault>/.obsidian/plugins/hanxun-aloud/`.

## Feedback

If something stops working — especially Edge connectivity — click **Settings → HanXun Aloud → Test Edge**, copy the report, and [open an issue](https://github.com/TylerDurdenT/Obsidian-HanXunAloud/issues/new/choose).

## The family

HanXun Aloud is the Obsidian companion of **HanXun Reader (汉埙阅读)**, the reader app of **QinJian HanXun (秦简汉埙)**: words you can see, voices you can hear. It shares HanXun Reader's Edge voices, sentence splitting and seal. For whole books (EPUB, PDF, TXT) with lock-screen listening, use HanXun Reader itself. For screenshots and scans, **QinJian OCR**. For translating whole books with consistent names, **QinJian Translator**. See [qinjianhanxun.com](https://qinjianhanxun.com).

License: AGPL-3.0-or-later.

---

## 中文

用 Edge 免费的神经网络音色朗读 Obsidian 笔记：念到哪句，编辑器里就标到哪句；每一句按它自己的语言挑音色，中英文混着的笔记不用来回换。

## 能做什么

- **朗读**：有选中的字就读选中的，没有就从光标处读到篇末；另有一条命令从头读整篇。左边栏的「埙」印点一下开始，再点一下停；编辑器的右键菜单里有「朗读」「存成 MP3」（设置里能关）。
- **播放条**：念的时候浮在笔记底下正中：上一句、下一句，中间一方陶土色的「埙」印就是播放暂停（印下沿一道细墨线跟着声音起伏），一方「记」印、定位，进度条画成一排竹简（一句一枚，停在上面看那一句，点哪从哪念），语速尺（0.5 到 3 倍、每格 0.05，另有 1、1.25、1.5、2 四颗常用的），存成 MP3，停。
- **跟着句子走**：编辑模式、实时预览、阅读视图里，正在念的那句底下一笔毛笔（起笔稍重、后段飞白），底下一层很淡的陶土色。想要细线、水波或者只留底色，设置里换；墨线跟着声音起伏多少也能调，默认很缓。念着的时候照样能在别处看、在别处写：它不会自己把笔记滚走，想看念到哪，点播放条上的「定位」。
- **听到就记**：点播放条上的「记」（或者用命令），刚听到的这句连同前一句标成 Obsidian 的 `==高亮==`，响一声很轻的埙音。
- **存成 MP3**：选中的字或整篇存成一个 MP3，放进这篇笔记的附件文件夹，或者设置里填的文件夹（`./听书` 放在笔记旁边），存好了点一下就能插入到笔记、打开听，或者在文件夹里找到它。长的按每段约 1200 字合成、失败的段自动重试，两万字以上先问一句。
- **朗读列表**，像听歌的播放列表。在文件列表里右键一个文件夹，选「把文件夹加入朗读列表…」，里面的笔记按创建时间、修改时间或文件名排好（从早到晚或从晚到早，含不含子文件夹自己选）一起加进来；右键笔记也能加。一篇念完，下一篇在它自己的标签页里打开、从头念，不换掉你正在写的那一页。列表在右边栏（播放条上那颗列表按钮点开）：点一篇从它念起，拖着改顺序，不要的移出去。播放条上多了上一章、下一章（这篇最大的两级标题）和下一篇；念到最后一章再按下一章，就接着念列表里的下一篇。念列表时，键盘上的上一首、下一首是上一篇、下一篇。
- **Edge 断了也不停**：换成系统的声音接着念、告诉你一声，每十句试一次 Edge，通了换回来。
- **念该念的**：跳过开头的 YAML、代码块、注释、嵌入、网址、脚注号、标签和 Markdown 的符号；念链接的字、`[[笔记|别名]]` 的别名、行内代码。一长串一样的符号、表情只念一声。
- **一句一个音色**：中文默认晓晓，英文默认 Ana（设置里能换），另外五十来种语言用 Edge 给那种语言的默认音色。
- **停顿自然**：Edge 每句前后自带约一秒的静音，汉埙朗读按 Edge 报的每个字的时间裁掉，再按句末的标点停一下。
- 播放条、状态栏、命令（快捷键自己绑）、键盘上的媒体键都能暂停、接着读、跳句。
- **试试 Edge**：设置里一个按钮，三种连法挨个连一次，结果能复制下来发给作者。

不用账号、不用密钥、不用装 Python。

<details>
<summary><strong>附加可选功能（默认关闭）：</strong>把粘贴、拖入和网页里的图片与音视频存到笔记旁</summary>

- **图片存到笔记旁**（可选，默认关）。先在「图片与音视频附件」里打开「启用媒体本地化」，没打开时插件不碰粘贴、拖入和右键菜单。再打开「接管粘贴和拖入的图片」，粘贴或拖入的图片文件会直接存进 Markdown 笔记旁的 `_localimage/${notename}`。在「图片与音视频附件」里可以选相对笔记、相对库根或跟随 Obsidian 附件设置，还可设命名模板、同图复用、链接格式和排除目录。文件默认叫「笔记名-说明」，说明取图注或原名，比如「摘录-流程图.png」；哈希、随机串这类认不出的名字不留，改用编号。压缩可以分别针对粘贴拖入和本地化的 PNG，格式可选 JPEG 或 WebP，质量也可调。编辑器右键可以本地化某一张图片、所选范围或整篇笔记。这个操作会下载网页图片、另存内嵌图片，或把库内图片复制过来并更新本篇链接。其他笔记仍可引用原图。
- **本地化音频、视频**分别默认关闭。开启后，粘贴、拖入的文件和笔记里嵌入的直链（如 `![片段](https://example.org/clip.mp4)`）共用上述存储规则。想自动下载粘贴的嵌入内容，再打开「粘贴网页时本地化媒体」。打开「保留网络图片原链接」后，原网址会写进本地图片后的 HTML 注释。复制 Markdown 源码就能带上网址。
- **图片交互**（Obsidian 1.13 以上，每一项都默认关）。单击或光标移到图片上就展开 Markdown 链接，全屏看图改成双击才打开或干脆关掉，不让拖拽缩放，右键菜单和全屏查看器里加上复制图片、复制链接。

</details>

## 只有电脑版

Edge 的朗读接口只回应自称是 Edge 浏览器朗读扩展的连接。Obsidian 电脑版能借 Node.js 做到这一点；手机版（iOS、安卓）里插件改不了这个请求头。所以这一版只支持电脑版，这是有意的取舍，不是忘了做。

## 联网做了什么

要念、要存的那几句话的文字发给微软 Edge 的朗读服务（`api.msedgeservices.com` 或 `speech.platform.bing.com`），换回声音。插件不统计、不上报。本地化网络媒体时会向媒体原站发请求。可以手动执行，也可以在设置里打开粘贴网页时自动本地化。只有点了「存成 MP3」才把合成的朗读声音写进库里。换成系统的声音时在本机念。

这是 Edge 浏览器自己用的非官方接口，微软没有把它当公开服务提供，以前改过不止一次（最近一次是 2026 年 10 月），以后还可能再改。汉埙朗读备着三种连法、会按服务器时间校正电脑时钟、记住上次连上的那种；都连不上会告诉你，「试试 Edge」能看到是哪一种、报的什么错。

## 安装

可以直接打开 [Obsidian 社区插件页](https://community.obsidian.md/plugins/hanxun-aloud)，或在 Obsidian 里打开 **设置 → 第三方插件 → 浏览**，搜 **HanXun Aloud**（或者 **Edge TTS**），安装、启用。

想试还没正式发的版本或手动安装，可以用 [BRAT](https://github.com/TfTHacker/obsidian42-brat) 添加 `TylerDurdenT/Obsidian-HanXunAloud`，或者从[发行版](https://github.com/TylerDurdenT/Obsidian-HanXunAloud/releases)下载 `main.js`、`manifest.json`、`styles.css` 放进 `<库>/.obsidian/plugins/hanxun-aloud/`。

## 问题反馈

如果遇到连不上 Edge 或朗读异常，请点开 **设置 → 汉埙朗读 → 试试 Edge** 复制报告，然后[提一个 Issue](https://github.com/TylerDurdenT/Obsidian-HanXunAloud/issues/new/choose)。

## 家族

汉埙朗读是**汉埙阅读**在 Obsidian 里的小插件，和它用同一套 Edge 音色、同样的切句、同一方「埙」印。汉埙阅读属于「秦简汉埙」家族：秦简看得见的字，汉埙听得见的声。整本书（EPUB、PDF、TXT）锁屏听书就用汉埙阅读本身；截图、扫描件识字用**秦简OCR**；整本书翻译、译名统一用**秦简译校**。见 [qinjianhanxun.com](https://qinjianhanxun.com)。

许可：AGPL-3.0-or-later。

// SPDX-License-Identifier: AGPL-3.0-or-later
// 朗读列表的那一页（右边栏）和「加一个文件夹」的对话框。样子照播放条：一屏只亮正在念的那一篇前面一方小印。
// 一行一篇：点名字从这篇念起，拖着改顺序，右边上移、下移、移出。
// ItemView 的子类用到时才定义（照 folder-suggest.ts）：文件顶上 extends 的话，装插件那一刻就要求它存在。
import { App, ItemView, Modal, Setting, TFile, TFolder, WorkspaceLeaf, setIcon } from 'obsidian'
import { t } from '../i18n'
import { FOLDER_SORTS, sortNotes } from '../playlist/playlist'
import type { FolderSort, Playlist } from '../playlist/playlist'
import { folderSuggest } from './folder-suggest'

export const PLAYLIST_VIEW = 'hanxun-aloud-playlist'

/** 列表那一页要插件做的事 */
export interface PlaylistHost {
  list(): Playlist
  /** 正在念列表里的第几篇；没在念列表时 -1 */
  playing(): number
  playAt(i: number): void
  addActive(): void
  addFolder(folder?: TFolder): void
  remove(i: number): void
  move(from: number, to: number): void
  clear(): void
  /** 列表变了就叫一声（重画） */
  onChange(f: () => void): () => void
}

const SORT_NAMES: Record<FolderSort, 'listSortCtime' | 'listSortMtime' | 'listSortName'> = {
  ctime: 'listSortCtime', mtime: 'listSortMtime', name: 'listSortName',
}

export function playlistView(leaf: WorkspaceLeaf, host: PlaylistHost): ItemView {
  class PlaylistView extends ItemView {
    private off: (() => void) | null = null
    private dragFrom = -1

    getViewType(): string {
      return PLAYLIST_VIEW
    }

    getDisplayText(): string {
      return t('listTitle')
    }

    getIcon(): string {
      return 'list-music'
    }

    async onOpen(): Promise<void> {
      this.off = host.onChange(() => this.draw())
      this.draw()
    }

    async onClose(): Promise<void> {
      this.off?.()
      this.off = null
    }

    private draw(): void {
      const root = this.contentEl
      root.empty()
      root.addClass('hanxun-aloud-list')
      const tools = root.createDiv({ cls: 'hx-list-tools' })
      const tool = (icon: string, label: string, f: () => void) => {
        const b = tools.createEl('button', { cls: 'clickable-icon' })
        setIcon(b, icon)
        b.setAttribute('aria-label', label)
        b.addEventListener('click', f)
      }
      const list = host.list()
      tool('play', t('listPlay'), () => host.playAt(Math.max(0, list.index)))
      tool('file-plus', t('listAddNote'), () => host.addActive())
      tool('folder-plus', t('listAddFolder'), () => host.addFolder())
      tool('trash-2', t('listClear'), () => host.clear())

      if (list.items.length === 0) {
        root.createDiv({ cls: 'hx-list-empty', text: t('listEmpty') })
        return
      }
      const now = host.playing()
      const ol = root.createEl('ol', { cls: 'hx-list-items' })
      list.items.forEach((path, i) => {
        const li = ol.createEl('li', { cls: 'hx-list-item' })
        li.toggleClass('is-now', i === now)
        li.toggleClass('is-last', now < 0 && i === list.index)
        li.draggable = true
        li.addEventListener('dragstart', (e) => {
          this.dragFrom = i
          e.dataTransfer?.setData('text/plain', String(i))
        })
        li.addEventListener('dragend', () => { this.dragFrom = -1 })
        li.addEventListener('dragover', (e) => {
          e.preventDefault()
          li.addClass('is-drop')
        })
        li.addEventListener('dragleave', () => li.removeClass('is-drop'))
        li.addEventListener('drop', (e) => {
          e.preventDefault()
          li.removeClass('is-drop')
          if (this.dragFrom >= 0) host.move(this.dragFrom, i)
          this.dragFrom = -1
        })
        const name = li.createDiv({ cls: 'hx-list-name' })
        const slash = path.lastIndexOf('/')
        name.createDiv({ cls: 'hx-list-title', text: path.slice(slash + 1).replace(/\.md$/i, '') })
        if (slash > 0) name.createDiv({ cls: 'hx-list-folder', text: path.slice(0, slash) })
        name.setAttribute('aria-label', t('listPlayThis'))
        name.addEventListener('click', () => host.playAt(i))
        const act = (icon: string, label: string, f: () => void) => {
          const b = li.createEl('button', { cls: 'clickable-icon hx-list-act' })
          setIcon(b, icon)
          b.setAttribute('aria-label', label)
          b.addEventListener('click', f)
        }
        act('arrow-up', t('listUp'), () => host.move(i, i - 1))
        act('arrow-down', t('listDown'), () => host.move(i, i + 1))
        act('x', t('listRemove'), () => host.remove(i))
      })
    }
  }
  return new PlaylistView(leaf)
}

/** 「把文件夹加进朗读列表」：挑文件夹、排法、含不含子文件夹，替换列表或者接在后面 */
export class AddFolderModal extends Modal {
  constructor(
    app: App,
    private readonly list: Playlist,
    private folder: string,
    private readonly done: (paths: string[], mode: 'append' | 'replace') => void,
  ) {
    super(app)
  }

  onOpen(): void {
    const { contentEl } = this
    this.setTitle(t('listAddFolder'))
    const count = contentEl.createDiv({ cls: 'setting-item-description' })
    const update = () => count.setText(t('listFolderCount', this.notes().length))
    new Setting(contentEl).setName(t('listFolder')).addText((tx) => {
      tx.setPlaceholder('/').setValue(this.folder).onChange((v) => {
        this.folder = v.trim().replace(/^\/+|\/+$/g, '')
        update()
      })
      folderSuggest(this.app, tx.inputEl, (v) => {
        this.folder = v
        update()
      })
    })
    new Setting(contentEl).setName(t('listSort')).addDropdown((d) => {
      for (const s of FOLDER_SORTS) d.addOption(s, t(SORT_NAMES[s]))
      d.setValue(this.list.sort).onChange((v) => {
        this.list.sort = FOLDER_SORTS.find((s) => s === v) ?? 'ctime'
      })
    }).addDropdown((d) => {
      d.addOption('asc', t('listAsc')).addOption('desc', t('listDesc'))
      d.setValue(this.list.desc ? 'desc' : 'asc').onChange((v) => {
        this.list.desc = v === 'desc'
      })
    })
    new Setting(contentEl).setName(t('listRecursive')).addToggle((tg) => tg.setValue(this.list.recursive).onChange((v) => {
      this.list.recursive = v
      update()
    }))
    new Setting(contentEl)
      .addButton((b) => b.setButtonText(t('listAppend')).onClick(() => this.finish('append')))
      .addButton((b) => b.setButtonText(t('listReplace')).setCta().onClick(() => this.finish('replace')))
    contentEl.appendChild(count)
    update()
  }

  private notes(): TFile[] {
    const root = this.folder ? this.app.vault.getFolderByPath(this.folder) : this.app.vault.getRoot()
    if (!root) return []
    const out: TFile[] = []
    const walk = (f: TFolder) => {
      for (const c of f.children) {
        if (c instanceof TFile && c.extension === 'md') out.push(c)
        else if (c instanceof TFolder && this.list.recursive) walk(c)
      }
    }
    walk(root)
    return out
  }

  private finish(mode: 'append' | 'replace'): void {
    const paths = sortNotes(this.notes(), this.list.sort, this.list.desc)
    this.close()
    this.done(paths, mode)
  }

  onClose(): void {
    this.contentEl.empty()
  }
}

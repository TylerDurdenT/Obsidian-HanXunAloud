// SPDX-License-Identifier: AGPL-3.0-or-later
// 设置页填文件夹时，底下列出库里对得上的文件夹，点一下填进去。
// 类在用到的时候才定义：写在文件顶上的话，装插件的那一刻就要有 AbstractInputSuggest，老一点的 Obsidian 没有它，
// 整个插件就装不上了。没有它就不列，照样能手填
import { AbstractInputSuggest, App, TFolder } from 'obsidian'

export function folderSuggest(app: App, input: HTMLInputElement, onPick: (path: string) => void, enabled = () => true): void {
  if (typeof AbstractInputSuggest !== 'function') return
  class FolderSuggest extends AbstractInputSuggest<TFolder> {
    protected getSuggestions(query: string): TFolder[] {
      if (!enabled()) return []
      const q = query.trim().replace(/^\//, '').toLowerCase()
      return this.app.vault.getAllFolders(false).filter((f) => f.path.toLowerCase().includes(q)).slice(0, 50)
    }

    renderSuggestion(folder: TFolder, el: HTMLElement): void {
      el.setText(folder.path)
    }

    selectSuggestion(folder: TFolder): void {
      input.value = folder.path
      onPick(folder.path)
      this.close()
    }
  }
  try {
    new FolderSuggest(app, input)
  } catch (e) {
    console.warn('[hanxun-aloud] 文件夹列不出来，照样能手填', e)
  }
}

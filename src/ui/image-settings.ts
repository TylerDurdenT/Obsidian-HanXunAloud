// SPDX-License-Identifier: AGPL-3.0-or-later
import { Setting } from 'obsidian'
import { t } from '../i18n'
import type { Key } from '../i18n'
import { LIGHTBOX_MODES } from '../images/interact-logic'
import type { ImageInteractOptions } from '../images/interact-logic'
import { DEFAULT_IMAGE_OPTIONS, IMAGE_DESTINATIONS, IMAGE_LINK_STYLES } from '../images/preferences'
import type { ImageOptions } from '../images/preferences'
import { DEFAULT_IMAGE_FOLDER, imageFolder } from '../images/storage'
import type HanXunAloud from '../main'
import { folderSuggest } from './folder-suggest'

const DESTINATION_NAMES = { note: 'imageDestinationNote', vault: 'imageDestinationVault', obsidian: 'imageDestinationObsidian' } as const
const LINK_NAMES = { preserve: 'imageLinkPreserve', wiki: 'imageLinkWiki', markdown: 'imageLinkMarkdown' } as const
const LIGHTBOX_NAMES = { default: 'lightboxDefault', 'double-click': 'lightboxDoubleClick', disabled: 'lightboxDisabled' } as const

export function imageSettings(container: HTMLElement, p: HanXunAloud): void {
  let el = container
  const options = p.prefs.imageOptions
  async function set<K extends keyof ImageOptions>(key: K, value: ImageOptions[K]): Promise<void> {
    options[key] = value
    await p.saveSettings()
  }
  function toggle(name: Key, description: Key, value: boolean, change: (enabled: boolean) => Promise<void>): void {
    new Setting(el).setName(t(name)).setDesc(t(description)).addToggle((tg) => tg.setValue(value).onChange(change))
  }
  new Setting(el).setName(t('setImages')).setHeading()
  // 总开关关着时，下面的选项整块收起来（2026-12-11 作者要默认关）
  let details: HTMLElement | null = null
  toggle('setImageTools', 'setImageToolsDesc', p.prefs.imageTools, async (enabled) => {
    p.prefs.imageTools = enabled
    details?.toggle(enabled)
    await p.saveSettings()
    p.applyImageInteract()
  })
  details = container.createDiv()
  details.toggle(p.prefs.imageTools)
  el = details
  toggle('setImagesEnabled', 'setImagesEnabledDesc', p.prefs.imagesEnabled, async (enabled) => {
    p.prefs.imagesEnabled = enabled
    await p.saveSettings()
  })
  toggle('setImageWebPaste', 'setImageWebPasteDesc', options.localizeOnPaste, (enabled) => set('localizeOnPaste', enabled))
  toggle('audio', 'audioDesc', options.audio, (enabled) => set('audio', enabled))
  toggle('video', 'videoDesc', options.video, (enabled) => set('video', enabled))
  toggle('keepImageSource', 'keepImageSourceDesc', options.keepImageSource, (enabled) => set('keepImageSource', enabled))
  toggle('setImageMenu', 'setImageMenuDesc', options.contextMenu, (enabled) => set('contextMenu', enabled))

  const destination = new Setting(el).setName(t('setImageDestination'))
  const folder = new Setting(el).setName(t('setImageFolder'))
  const sample = () => {
    const file = p.app.workspace.getActiveFile()
    return file?.extension === 'md' ? file.path : t('imageSampleNote')
  }
  const updateFolder = (value: string): string | null => {
    folder.settingEl.toggle(options.destination !== 'obsidian')
    if (options.destination === 'obsidian') return null
    const template = value.trim() || DEFAULT_IMAGE_FOLDER
    try {
      const path = imageFolder(template, sample(), options.destination)
      folder.setDesc(t('setImageFolderDesc', path || '/'))
      return template
    } catch {
      folder.setDesc(t('setImageFolderInvalid'))
      return null
    }
  }
  destination.addDropdown((d) => {
    for (const mode of IMAGE_DESTINATIONS) d.addOption(mode, t(DESTINATION_NAMES[mode]))
    d.setValue(options.destination).onChange(async (value) => {
      const mode = IMAGE_DESTINATIONS.find((candidate) => candidate === value)
      if (mode === undefined) return
      options.destination = mode
      updateFolder(p.prefs.imageFolder)
      await p.saveSettings()
    })
  })
  folder.addText((tx) => {
    const save = async (value: string) => {
      const template = updateFolder(value)
      if (template === null) return
      p.prefs.imageFolder = template
      await p.saveSettings()
    }
    tx.setPlaceholder(DEFAULT_IMAGE_FOLDER).setValue(p.prefs.imageFolder).onChange(save)
    folderSuggest(p.app, tx.inputEl, (path) => void save(path), () => options.destination === 'vault')
  })
  updateFolder(p.prefs.imageFolder)

  new Setting(el).setName(t('setImageName')).setDesc(t('setImageNameDesc')).addText((tx) =>
    tx.setPlaceholder(DEFAULT_IMAGE_OPTIONS.fileName).setValue(options.fileName)
      .onChange((value) => set('fileName', value.trim() || DEFAULT_IMAGE_OPTIONS.fileName)))
  toggle('setImageReuse', 'setImageReuseDesc', options.reuse, (enabled) => set('reuse', enabled))
  new Setting(el).setName(t('setImageLink')).setDesc(t('setImageLinkDesc')).addDropdown((d) => {
    for (const style of IMAGE_LINK_STYLES) d.addOption(style, t(LINK_NAMES[style]))
    d.setValue(options.linkStyle).onChange(async (value) => {
      const style = IMAGE_LINK_STYLES.find((candidate) => candidate === value)
      if (style !== undefined) await set('linkStyle', style)
    })
  })
  toggle('setImageFollowNote', 'setImageFollowNoteDesc', options.followNote, (enabled) => set('followNote', enabled))
  new Setting(el).setName(t('setImageExcludedFolders')).setDesc(t('setImageExcludedFoldersDesc')).addTextArea((tx) => {
    tx.inputEl.rows = 2
    tx.setValue(options.excludedFolders).onChange((value) => set('excludedFolders', value))
  })

  new Setting(el).setName(t('setImageCompression')).setHeading()
  toggle('setImagesToJpeg', 'setImagesToJpegDesc', p.prefs.imagesToJpeg, async (enabled) => {
    p.prefs.imagesToJpeg = enabled
    await p.saveSettings()
  })
  toggle('setImageCompressLinked', 'setImageCompressLinkedDesc', options.compressLinked, (enabled) => set('compressLinked', enabled))
  new Setting(el).setName(t('setImageFormat')).addDropdown((d) =>
    d.addOption('jpeg', 'JPEG').addOption('webp', 'WebP').setValue(options.compressionFormat)
      .onChange((value) => set('compressionFormat', value === 'webp' ? 'webp' : 'jpeg')))
  const quality = new Setting(el).setName(t('setImageQuality')).setDesc(t('setImageQualityDesc', options.compressionQuality))
  quality.addSlider((slider) => slider.setLimits(1, 100, 1).setValue(options.compressionQuality).onChange((value) => {
    quality.setDesc(t('setImageQualityDesc', value))
    return set('compressionQuality', value)
  }))
  new Setting(el).setName(t('setImageMinSize')).setDesc(t('setImageMinSizeDesc')).addText((tx) => {
    tx.inputEl.type = 'number'
    tx.inputEl.min = '0'
    tx.setValue(String(options.compressMinKb)).onChange(async (value) => {
      const kb = Number(value)
      if (Number.isSafeInteger(kb) && kb >= 0) await set('compressMinKb', kb)
    })
  })

  // 和本地化各管各的：不用打开「启用媒体本地化」，但和别的图片功能一样收在总开关下面
  const interact = p.prefs.imageInteract
  const setInteract = async <K extends keyof ImageInteractOptions>(key: K, value: ImageInteractOptions[K]): Promise<void> => {
    interact[key] = value
    await p.saveSettings()
    p.applyImageInteract()
  }
  new Setting(el).setName(t('setImageInteract')).setHeading()
  const addInteractToggle = (name: Key, desc: Key, value: boolean, change: (v: boolean) => Promise<void>): void => {
    new Setting(el).setName(t(name)).setDesc(t(desc)).addToggle((tg) => tg.setValue(value).onChange(change))
  }
  addInteractToggle('setImageRevealClick', 'setImageRevealClickDesc', interact.revealOnClick, (v) => setInteract('revealOnClick', v))
  addInteractToggle('setImageRevealCursor', 'setImageRevealCursorDesc', interact.revealOnCursor, (v) => setInteract('revealOnCursor', v))
  new Setting(el).setName(t('setImageLightbox')).setDesc(t('setImageLightboxDesc')).addDropdown((d) => {
    for (const mode of LIGHTBOX_MODES) d.addOption(mode, t(LIGHTBOX_NAMES[mode]))
    d.setValue(interact.lightbox).onChange(async (value) => {
      const mode = LIGHTBOX_MODES.find((candidate) => candidate === value)
      if (mode !== undefined) await setInteract('lightbox', mode)
    })
  })
  addInteractToggle('setImageBlockResize', 'setImageBlockResizeDesc', interact.blockResize, (v) => setInteract('blockResize', v))
  addInteractToggle('setImageLinkMenu', 'setImageLinkMenuDesc', interact.imageLinkMenu, (v) => setInteract('imageLinkMenu', v))
  addInteractToggle('setImageLightboxActions', 'setImageLightboxActionsDesc', interact.lightboxActions, (v) => setInteract('lightboxActions', v))
  addInteractToggle('setFixVideoClicks', 'setFixVideoClicksDesc', interact.fixVideoClicks, (v) => setInteract('fixVideoClicks', v))
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// 设置页：语速、中英文音色、右键菜单、「试试 Edge」（三种连法挨个试，结果能复制给作者）、关于。
import { apiVersion, App, PluginSettingTab, Setting } from 'obsidian'
import { RATE_MAX, RATE_MIN, RATE_STEP, snapRate, VOICE_LANGS } from '../../vendor/hanxunreader/shared/tts/Voices'
import { routeName } from '../edge/edge'
import { t } from '../i18n'
import { imageSettings } from './image-settings'
import { voiceName } from '../settings'
import { INK_FORMS, InkForm } from '../ink'
import { INK_PACE_MAX } from '../../vendor/hanxunreader/contracts/src/level'
import { folderSuggest } from './folder-suggest'
import type HanXunAloud from '../main'

const INK_NAMES = { brush: 'inkBrush', line: 'inkLine', wave: 'inkWave', none: 'inkNone' } as const

export class AloudSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: HanXunAloud) {
    super(app, plugin)
  }

  display(): void {
    const el = this.containerEl
    el.empty()
    const p = this.plugin

    new Setting(el).setName(t('setRate')).setDesc(t('setRateDesc')).addSlider((s) =>
      s.setLimits(RATE_MIN, RATE_MAX, RATE_STEP).setValue(p.prefs.rate).onChange(async (v) => {
        await p.setRate(snapRate(v))
      }))

    const voices = (lang: string) => VOICE_LANGS.find((l) => l.lang === lang)?.options ?? []
    for (const [lang, key, label] of [['zh', 'voiceZh', 'setVoiceZh'], ['en', 'voiceEn', 'setVoiceEn']] as const) {
      new Setting(el).setName(t(label)).setDesc(t('setVoiceDesc')).addDropdown((d) => {
        for (const o of voices(lang)) d.addOption(o.voice, voiceName(o.voice))
        d.setValue(p.prefs[key]).onChange(async (v) => {
          p.prefs[key] = v
          await p.saveSettings()
          p.voicesChanged()
        })
      })
    }

    const out = el.createEl('pre', { cls: 'hanxun-aloud-probe' })
    out.hide()
    new Setting(el).setName(t('setTest')).setDesc(t('setTestDesc'))
      .addButton((b) => b.setButtonText(t('setTestBtn')).onClick(async () => {
        b.setDisabled(true)
        out.show()
        out.setText(t('setTesting'))
        const reports = await p.edge.probe(t('testSample'), p.prefs.voiceZh)
        const lines = reports.map((r) => `${r.route + 1}. ${routeName(r.route)}: ` +
          (r.ok ? t('testOk', r.ms, Math.round(r.bytes / 102.4) / 10, r.words ? '' : t('testNoWords')) : t('testFail', r.error)))
        lines.push(`${p.manifest.id} ${p.manifest.version} · Obsidian API ${apiVersion} · ${new Date().toISOString()}`)
        out.setText(lines.join('\n'))
        b.setDisabled(false)
      }))
      .addExtraButton((b) => b.setIcon('copy').setTooltip(t('testCopy')).onClick(() => {
        void navigator.clipboard.writeText(out.getText())
      }))
    el.appendChild(out)

    new Setting(el).setName(t('setInk')).setDesc(t('setInkDesc')).addDropdown((d) => {
      for (const f of INK_FORMS) d.addOption(f, t(INK_NAMES[f]))
      d.setValue(p.prefs.inkForm).onChange(async (v) => {
        p.prefs.inkForm = v as InkForm
        await p.saveSettings()
        p.applyInk()
        this.display()
      })
    })
    if (p.prefs.inkForm !== 'none') {
      new Setting(el).setName(t('setInkPace')).setDesc(t('setInkPaceDesc')).addSlider((sl) =>
        sl.setLimits(0, INK_PACE_MAX, 1).setValue(p.prefs.inkPace).onChange(async (v) => {
          p.prefs.inkPace = v
          await p.saveSettings()
        }))
    }

    new Setting(el).setName(t('setMenu')).setDesc(t('setMenuDesc')).addToggle((tg) =>
      tg.setValue(p.prefs.contextMenu).onChange(async (v) => {
        p.prefs.contextMenu = v
        await p.saveSettings()
      }))

    new Setting(el).setName(t('setMp3Folder')).setDesc(t('setMp3FolderDesc')).addText((tx) => {
      tx.setPlaceholder(t('setMp3FolderPh')).setValue(p.prefs.mp3Folder)
      const save = async (v: string) => {
        p.prefs.mp3Folder = v.trim()
        await p.saveSettings()
      }
      tx.onChange(save)
      folderSuggest(this.app, tx.inputEl, (v) => void save(v))
    })

    imageSettings(el, p)

    new Setting(el).setName(t('setAbout')).setHeading()
    el.createEl('p', { text: t('setAboutDesc'), cls: 'setting-item-description' })
    el.createEl('p', { text: t('setDesktopOnly'), cls: 'setting-item-description' })
    el.createEl('a', { text: 'qinjianhanxun.com', href: 'https://qinjianhanxun.com' })
  }
}

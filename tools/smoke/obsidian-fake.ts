// SPDX-License-Identifier: AGPL-3.0-or-later
// 冒烟用的假 obsidian：插件 onload 里用到的那些都有个样子，能在 Chrome 里把插件真的装上一遍、看它抛不抛错。
// 只给 tools/smoke 用，不进插件。DOM 上的那些小工具（createDiv、setText……）借截图用的那份
export * from '../shots/obsidian-shim'

export function htmlToMarkdown(html: string): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  for (const image of Array.from(parsed.querySelectorAll('img'))) {
    image.replaceWith('![' + image.alt + '](' + image.getAttribute('src') + ')')
  }
  return parsed.body.textContent ?? ''
}

export function parseLinktext(value: string): { path: string; subpath: string } {
  const mark = value.indexOf('#')
  return mark === -1 ? { path: value, subpath: '' } : { path: value.slice(0, mark), subpath: value.slice(mark) }
}

export function requestUrl({ url }: { url: string }): Promise<{ status: number; headers: Record<string, string>; arrayBuffer: ArrayBuffer }> {
  if (url.includes('/song.mp3') || url.includes('/movie.mp4')) {
    return Promise.resolve({
      status: 200, headers: { 'Content-Type': url.includes('/song') ? 'audio/mpeg' : 'video/mp4' },
      arrayBuffer: Uint8Array.of(1, 2, 3).buffer,
    })
  }
  if (url === 'https://example.test/slow') return new Promise(() => {})
  return Promise.resolve({
    status: 200, headers: { 'Content-Type': 'application/octet-stream' },
    arrayBuffer: Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a).buffer,
  })
}

export const apiVersion = '1.8.7'
// moment 用截图那份（跟着 getLanguage）
export class Notice {
  static all: string[] = []
  constructor(msg: string | DocumentFragment) {
    Notice.all.push(typeof msg === 'string' ? msg : msg.textContent ?? '')
  }
  hide(): void {}
}
export class Component {
  register(): void {}
  registerEvent(): void {}
  registerDomEvent(): void {}
}
export class MarkdownView {}
export class FileSystemAdapter {}
export class TFile {}
export class Menu {}
export class Modal {}
export class ItemView {}
export class TFolder {}
export class TAbstractFile {}
export class Setting {
  readonly settingEl: HTMLElement
  private readonly label: HTMLElement
  private readonly description: HTMLElement

  constructor(container: HTMLElement) {
    this.settingEl = container.appendChild(document.createElement('section'))
    this.settingEl.toggle = (visible: boolean) => { this.settingEl.hidden = !visible }
    this.label = this.settingEl.appendChild(document.createElement('b'))
    this.description = this.settingEl.appendChild(document.createElement('p'))
  }
  setName(name: string): this { this.label.textContent = name; return this }
  setDesc(desc: string): this { this.description.textContent = desc; return this }
  setHeading(): this { return this }

  addButton(build: (control: unknown) => void): this {
    const button = this.settingEl.appendChild(document.createElement('button'))
    const control = {
      setButtonText: (label: string) => { button.textContent = label; return control },
      setIcon: () => control,
      setTooltip: () => control,
      setDisabled: (disabled: boolean) => { button.disabled = disabled; return control },
      onClick: (action: () => void) => { button.addEventListener('click', action); return control },
    }
    build(control)
    return this
  }
  addExtraButton(build: (control: unknown) => void): this {
    return this.addButton(build)
  }

  addToggle(build: (control: ReturnType<Setting['toggleControl']>) => void): this {
    build(this.toggleControl())
    return this
  }

  private toggleControl() {
    const input = this.settingEl.appendChild(document.createElement('input'))
    input.type = 'checkbox'
    const control = {
      setValue: (value: boolean) => { input.checked = value; return control },
      onChange: (change: (value: boolean) => unknown) => {
        input.addEventListener('change', () => change(input.checked))
        return control
      },
    }
    return control
  }

  private textControl(input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) {
    const control = {
      inputEl: input,
      setValue: (value: string) => { input.value = value; return control },
      setPlaceholder: (value: string) => { input.setAttribute('placeholder', value); return control },
      onChange: (change: (value: string) => unknown) => {
        input.addEventListener('change', () => change(input.value))
        return control
      },
    }
    return control
  }

  addText(build: (control: ReturnType<Setting['textControl']>) => void): this {
    build(this.textControl(this.settingEl.appendChild(document.createElement('input'))))
    return this
  }
  addTextArea(build: (control: ReturnType<Setting['textControl']>) => void): this {
    build(this.textControl(this.settingEl.appendChild(document.createElement('textarea'))))
    return this
  }
  addDropdown(build: (control: unknown) => void): this {
    const input = this.settingEl.appendChild(document.createElement('select'))
    const control = Object.assign(this.textControl(input), {
      addOption: (value: string, label: string) => { input.add(new Option(label, value)); return control },
    })
    build(control)
    return this
  }
  addSlider(build: (control: unknown) => void): this {
    const input = this.settingEl.appendChild(document.createElement('input'))
    input.type = 'range'
    const control = {
      setLimits: (min: number, max: number, step: number) => {
        input.min = String(min); input.max = String(max); input.step = String(step); return control
      },
      setValue: (value: number) => { input.value = String(value); return control },
      onChange: (change: (value: number) => unknown) => {
        input.addEventListener('change', () => change(Number(input.value)))
        return control
      },
    }
    build(control)
    return this
  }
}

export class PluginSettingTab {}
export class AbstractInputSuggest {}
export const icons: Record<string, string> = {}
export function addIcon(id: string, svg: string): void {
  icons[id] = svg
}
const leftRibbon = () => document.querySelector('.side-dock-ribbon')!
const statusBar = () => document.querySelector('.status-bar')!
export class Plugin extends Component {
  app: unknown
  manifest = { id: 'hanxun-aloud', version: '0' }
  data: unknown = null
  commands: string[] = []
  extensions: unknown[] = []
  constructor(app: unknown) {
    super()
    this.app = app
  }
  async loadData(): Promise<unknown> {
    return structuredClone(this.data)
  }
  async saveData(d: unknown): Promise<void> {
    // 真的 Obsidian 存的是那一刻写出来的字，不是同一个对象
    this.data = structuredClone(d)
  }
  addRibbonIcon(icon: string, title: string, cb: () => void): HTMLElement {
    const el = leftRibbon().createDiv({ cls: 'side-dock-ribbon-action', attr: { 'aria-label': title, 'data-icon': icon } })
    el.addEventListener('click', cb)
    return el
  }
  addStatusBarItem(): HTMLElement {
    const el = statusBar().createDiv({ cls: 'status-bar-item' })
    ;(el as unknown as { onClickEvent: (f: () => void) => void }).onClickEvent = (f) => el.addEventListener('click', f)
    return el
  }
  addCommand(c: { id: string }): void {
    this.commands.push(c.id)
  }
  registerEditorExtension(e: unknown): void {
    this.extensions.push(e)
  }
  addSettingTab(): void {}
  views: string[] = []
  registerView(type: string): void {
    this.views.push(type)
  }
}

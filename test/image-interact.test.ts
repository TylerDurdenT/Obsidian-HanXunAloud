// SPDX-License-Identifier: AGPL-3.0-or-later
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CLS_FIX_VIDEO, CLS_NO_RESIZE, CLS_NO_ZOOM, decideClick, decideDblClick,
  DEFAULT_IMAGE_INTERACT, hasAnyInteract, imageLinkAt, interactBodyClasses,
  activeInteract, isDrag, keptSourceAfter, matchImageBySrc, readImageInteract, shouldBlockKey,
} from '../src/images/interact-logic'
import type { ClickInfo, DblClickInfo, ImageInteractOptions } from '../src/images/interact-logic'
import { adoptSettings, readSettings } from '../src/settings'

const baseClick: ClickInfo = {
  button: 0,
  altKey: false,
  otherModifier: false,
  defaultPrevented: false,
  inLivePreviewLineImage: false,
  selectedImage: false,
  zoomAction: false,
  editAction: false,
  readingPreviewImage: false,
  resizeCorner: false,
}

const baseDbl: DblClickInfo = {
  button: 0,
  modifier: false,
  inLivePreviewLineImage: false,
  readingPreviewImage: false,
  resizeCorner: false,
  editAction: false,
}

const opts = (patch: Partial<ImageInteractOptions> = {}): ImageInteractOptions => ({ ...DEFAULT_IMAGE_INTERACT, ...patch })

test('图片交互默认全关，损坏的设置回退到默认，外部同步保留同一对象', () => {
  const fresh = readSettings({})
  assert.equal(hasAnyInteract(fresh.imageInteract), false)
  assert.deepEqual(interactBodyClasses(fresh.imageInteract), [])

  const bad = readImageInteract({ revealOnClick: 'yes', lightbox: 'bogus', blockResize: 1 })
  assert.deepEqual(bad, DEFAULT_IMAGE_INTERACT)

  const mine = readSettings({})
  const ref = mine.imageInteract
  adoptSettings(mine, readSettings({ imageInteract: { revealOnClick: true, lightbox: 'double-click', fixVideoClicks: true } }))
  assert.equal(mine.imageInteract, ref)
  assert.equal(mine.imageInteract.revealOnClick, true)
  assert.equal(mine.imageInteract.lightbox, 'double-click')
  assert.equal(mine.imageInteract.fixVideoClicks, true)
})

test('body 类按需挂载：禁用缩放、禁用灯箱、修复视频点击互不干扰', () => {
  assert.deepEqual(interactBodyClasses(opts({ blockResize: true })), [CLS_NO_RESIZE])
  assert.deepEqual(interactBodyClasses(opts({ lightbox: 'double-click' })), [])
  assert.deepEqual(interactBodyClasses(opts({ lightbox: 'disabled' })), [CLS_NO_ZOOM])
  assert.deepEqual(
    interactBodyClasses(opts({ blockResize: true, lightbox: 'disabled', fixVideoClicks: true })),
    [CLS_NO_RESIZE, CLS_NO_ZOOM, CLS_FIX_VIDEO],
  )
})

test('单击决策：默认放行，开启单击展开时点击图片直接展开链接，放行 </>、角标和修饰键', () => {
  assert.equal(decideClick(opts(), { ...baseClick, inLivePreviewLineImage: true }), 'pass')

  const reveal = opts({ revealOnClick: true })
  assert.equal(decideClick(reveal, { ...baseClick, inLivePreviewLineImage: true }), 'reveal')
  assert.equal(decideClick(reveal, { ...baseClick, inLivePreviewLineImage: true, editAction: true }), 'pass')
  assert.equal(decideClick(reveal, { ...baseClick, inLivePreviewLineImage: true, zoomAction: true }), 'pass')
  assert.equal(decideClick(reveal, { ...baseClick, inLivePreviewLineImage: true, resizeCorner: true }), 'pass')
  assert.equal(decideClick(reveal, { ...baseClick, inLivePreviewLineImage: true, otherModifier: true }), 'pass')
  assert.equal(decideClick(reveal, { ...baseClick, inLivePreviewLineImage: true, button: 2 }), 'pass')
  assert.equal(decideClick(reveal, { ...baseClick, readingPreviewImage: true }), 'pass')
})

test('全屏查看器模式：仅双击/Alt+单击 与 完全禁用 行为准确', () => {
  const dbl = opts({ revealOnClick: true, lightbox: 'double-click' })
  assert.equal(decideClick(dbl, { ...baseClick, inLivePreviewLineImage: true }), 'reveal')
  assert.equal(decideClick(dbl, { ...baseClick, inLivePreviewLineImage: true, altKey: true }), 'lightbox')
  assert.equal(decideClick(dbl, { ...baseClick, readingPreviewImage: true }), 'block')
  assert.equal(decideClick(dbl, { ...baseClick, readingPreviewImage: true, altKey: true }), 'lightbox')
  assert.equal(decideDblClick(dbl, { ...baseDbl, inLivePreviewLineImage: true }), 'lightbox')
  assert.equal(decideDblClick(dbl, { ...baseDbl, readingPreviewImage: true }), 'lightbox')

  const dblOnly = opts({ lightbox: 'double-click' })
  assert.equal(decideClick(dblOnly, { ...baseClick, inLivePreviewLineImage: true, selectedImage: false }), 'pass')
  assert.equal(decideClick(dblOnly, { ...baseClick, inLivePreviewLineImage: true, selectedImage: true }), 'block')
  assert.equal(decideClick(dblOnly, { ...baseClick, inLivePreviewLineImage: true, zoomAction: true }), 'pass')

  const disabled = opts({ lightbox: 'disabled' })
  assert.equal(decideClick(disabled, { ...baseClick, inLivePreviewLineImage: true, zoomAction: true }), 'block')
  assert.equal(decideClick(disabled, { ...baseClick, inLivePreviewLineImage: true, selectedImage: true }), 'block')
  assert.equal(decideClick(disabled, { ...baseClick, readingPreviewImage: true }), 'block')
  assert.equal(decideDblClick(disabled, { ...baseDbl, readingPreviewImage: true }), 'block')
})

test('快捷键与拖拽判定：+ - 0 和 Space 只在选中图片且无修饰键时拦截，鼠标拖拽超过 6px 不算点击', () => {
  const blockResize = opts({ blockResize: true })
  for (const key of ['+', '=', '-', '0']) {
    assert.equal(shouldBlockKey(blockResize, { key, code: '', modifier: false, imageSelected: true }), true)
    assert.equal(shouldBlockKey(blockResize, { key, code: '', modifier: false, imageSelected: false }), false)
    assert.equal(shouldBlockKey(blockResize, { key, code: '', modifier: true, imageSelected: true }), false)
  }
  assert.equal(shouldBlockKey(blockResize, { key: ' ', code: 'Space', modifier: false, imageSelected: true }), false)
  assert.equal(shouldBlockKey(opts({ lightbox: 'disabled' }), { key: ' ', code: 'Space', modifier: false, imageSelected: true }), true)
  assert.equal(shouldBlockKey(opts({ lightbox: 'double-click' }), { key: ' ', code: 'Space', modifier: false, imageSelected: true }), true)

  assert.equal(isDrag({ pointerType: 'mouse', x: 10, y: 10 }, 14, 13), false)
  assert.equal(isDrag({ pointerType: 'mouse', x: 10, y: 10 }, 20, 10), true)
  assert.equal(isDrag({ pointerType: 'touch', x: 10, y: 10 }, 100, 100), false)
  assert.equal(decideDblClick(blockResize, { ...baseDbl, resizeCorner: true }), 'block')
})

test('解析图片链接与保留的 <!-- 原网址 --> 注释，并支持按渲染 src 反查笔记引用', () => {
  const note = [
    '网络图：![示意图](https://example.com/a.png "标题")',
    '本地图：![[_localimage/笔记/shot 1.png|300]]<!-- https://cdn.example.com/orig.jpg -->',
    '纯本地：![图](_localimage/%E7%AC%94%E8%AE%B0/plain.webp)',
  ].join('\n')

  const remoteOffset = note.indexOf('https://example.com')
  const r1 = imageLinkAt(note, remoteOffset)
  assert.ok(r1)
  assert.equal(r1.remoteUrl, 'https://example.com/a.png')
  assert.equal(r1.keptUrl, null)
  assert.equal(r1.markdown, '![示意图](https://example.com/a.png "标题")')

  const localOffset = note.indexOf('_localimage/笔记/shot 1.png')
  const r2 = imageLinkAt(note, localOffset)
  assert.ok(r2)
  assert.equal(r2.remoteUrl, null)
  assert.equal(r2.keptUrl, 'https://cdn.example.com/orig.jpg')
  assert.equal(r2.markdown, '![[_localimage/笔记/shot 1.png|300]]')

  // 光标落在原网址注释里也能认出这张图
  const commentOffset = note.indexOf('cdn.example.com')
  const r2c = imageLinkAt(note, commentOffset)
  assert.equal(r2c?.keptUrl, 'https://cdn.example.com/orig.jpg')
  assert.equal(keptSourceAfter('![[a.png]]<!-- https://a.test/1.png -->', '![[a.png]]'.length), 'https://a.test/1.png')

  // 按渲染后的 app://local/... src 反查，依然能拿到保留的原网址
  const bySrc = matchImageBySrc(note, ['app://local/vault/_localimage/%E7%AC%94%E8%AE%B0/shot%201.png?1700000'])
  assert.equal(bySrc?.keptUrl, 'https://cdn.example.com/orig.jpg')
  const byRemote = matchImageBySrc(note, ['https://example.com/a.png'])
  assert.equal(byRemote?.remoteUrl, 'https://example.com/a.png')
})

test('图片总开关关着时，图片交互一项都不生效（2026-12-11 定的图片功能都收在总开关下）', () => {
  const on: ImageInteractOptions = { revealOnClick: true, revealOnCursor: true, lightbox: 'disabled', blockResize: true, imageLinkMenu: true, lightboxActions: true, fixVideoClicks: true }
  assert.deepEqual(activeInteract(false, on), DEFAULT_IMAGE_INTERACT)
  assert.deepEqual(activeInteract(true, on), on)
  assert.deepEqual(interactBodyClasses(activeInteract(false, on)), [])
})

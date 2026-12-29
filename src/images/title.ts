// SPDX-License-Identifier: AGPL-3.0-or-later
// 媒体文件名里的「说明」：从图注或原文件名里挑出人看得懂的字，挑不出就给空串。

const TITLE_MAX = 40
/** 说了等于没说的名字，后面带编号也一样 */
const GENERIC = /^(?:pasted image|images?|img|pictures?|pics?|photos?|files?|downloads?|unnamed|untitled|blob|图片|图像)[-_ .()\d]*$/i
const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi
const EXTENSION = /\.(?:png|jpe?g|gif|webp|svg|avif|bmp|ico|tiff?|mp3|m4a|ogg|wav|flac|webm|opus|aac|mp4|mov|mkv|ogv|m4v)$/i

/** 一段连着的字母数字像不像随机串：十六进制的哈希，或者大小写数字混着、里面没几个像词的 */
function random(token: string): boolean {
  if (!/^[A-Za-z0-9]+$/.test(token) || !/[A-Za-z]/.test(token)) return false
  if (/^[0-9a-f]{8,}$/i.test(token) && /\d/.test(token)) return true
  if (token.length < 7 || !/\d/.test(token) || !/[a-z]/.test(token)) return false
  const words = token.match(/[A-Z][a-z]{2,}|[a-z]{3,}/g) ?? []
  return words.join('').length * 2 < token.replace(/\d+$/, '').length
}

export function mediaTitle(raw: string): string {
  const text = raw.replace(/\|\s*\d+(?:x\d+)?\s*$/i, '').trim()
  if (/^(?:https?:|data:)/i.test(text)) return ''
  const name = text.replace(EXTENSION, '')
    .replace(/[[\]#^|<>:"/\\?*\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim()
  let kept = name.replace(UUID, '').replace(/[A-Za-z0-9]+/g, (token) => random(token) ? '' : token)
  if (kept !== name) {
    // 去掉随机串以后剩下的零碎（v2、_r）不成词，也不留
    if (!/\p{Script=Han}|[A-Za-z]{3,}/u.test(kept)) return ''
    kept = kept.replace(/([-_. ])[-_. ]+/g, '$1').replace(/^[-_. ]+|[-_. ]+$/g, '')
  }
  if (GENERIC.test(kept) || !/\p{L}/u.test(kept) || /^\d+x\d+$/i.test(kept)) return ''
  return Array.from(kept).slice(0, TITLE_MAX).join('').trim()
}

/** 网址最后一段当原文件名；内嵌的 data: 图片和不完整的网址没有名字 */
export function urlFileName(url: string): string {
  if (!/^https?:\/\//i.test(url)) return ''
  let path: string
  try { path = new URL(url).pathname } catch { return '' }
  return (path.split('/').pop() ?? '').replace(/(?:%[0-9a-f]{2})+/gi, (encoded) => {
    try { return decodeURIComponent(encoded) } catch { return encoded }
  })
}

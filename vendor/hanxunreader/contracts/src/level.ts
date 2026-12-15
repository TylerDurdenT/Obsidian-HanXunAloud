// SPDX-License-Identifier: AGPL-3.0-or-later
// 念到那句底下的墨线跟着声音起伏（「声与纸」，docs/specs/visual-language.md）：壳给的是每 50 毫秒一个、0～100 的音量，
// 原样用太跳（作者 2026-11-07：「墨线跳动得有点太快了」）。这里照老式音量表的「快起慢落」平滑一遍：
// 声音起来时跟得快一点，落下去时慢慢回，再把每一格之间的值插出来，一帧一帧过渡，看起来像呼吸、不像抖。
// 网页核心（墨线）和 Windows 的播放条（印下沿那道线）用同一份。

/** 一格多长（毫秒），和壳给的音量一样 */
export const LEVEL_STEP = 50
/** 墨线起伏的快慢分几档：0 是不动（墨线静着），1 最缓，5 最灵；用户在样式里调（作者 2026-11-08 要能关、能自己调） */
export const INK_PACE_MAX = 5
/** 默认第 3 档，就是 11-07 那一版：大约 100 毫秒追上、350 毫秒回去 */
export const DEFAULT_INK_PACE = 3
/** 每一档每一格往上追多少、往下回多少（0～1） */
const PACES: ReadonlyArray<readonly [number, number]> = [
  [0.15, 0.05], [0.25, 0.09], [0.45, 0.14], [0.65, 0.22], [0.85, 0.35],
]

/** 原始音量（0～100）平滑成 0～1；pace 是起伏的那一档，0（不动）或者认不出来的档给空的，墨线就静着 */
export function smoothLevel(level: readonly number[], pace: number = DEFAULT_INK_PACE): number[] {
  const p = PACES[Math.round(pace) - 1]
  if (!Number.isFinite(pace) || p === undefined) return []
  const [ATTACK, RELEASE] = p
  const out: number[] = []
  let v = 0
  for (const raw of level) {
    const x = Math.max(0, Math.min(1, (Number.isFinite(raw) ? raw : 0) / 100))
    v += (x - v) * (x > v ? ATTACK : RELEASE)
    out.push(v)
  }
  return out
}

/** 开始念了 ms 毫秒，平滑后的音量在这一刻是多少（两格之间直线插值）；过了末尾是 0 */
export function levelAt(smooth: readonly number[], ms: number): number {
  if (smooth.length === 0 || ms < 0) return 0
  const f = ms / LEVEL_STEP
  const i = Math.floor(f)
  if (i >= smooth.length) return 0
  const a = smooth[i] ?? 0
  const b = smooth[i + 1] ?? 0
  return a + (b - a) * (f - i)
}

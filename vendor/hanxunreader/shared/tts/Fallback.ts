// SPDX-License-Identifier: AGPL-3.0-or-later
// Edge 连不上时什么时候换成系统朗读、换了以后什么时候悄悄试回 Edge（作者 2026-10-28 在 Windows 上报的：没断网也换过去了，
// 停了再开又是 Edge）。原来只有 Windows 有这套，鸿蒙一句连不上就整次用系统的声音（审阅 10-30 先修的 bug 第 2 条），
// 所以挪到这里两边共用。不碰平台的接口，云端拿它跑测试（contracts/test/harmony-fallback.test.ts）；合成、放声音在各自的 Narrator。

/** 换成系统朗读以后，每念这么多句试一次 Edge */
export const PROBE_EVERY: number = 10;
/** 合成一句时三种连法转几圈（一圈都不通歇一下再转），都不通才算这一句连不上 */
export const EDGE_ROUNDS: number = 2;
/** 两圈之间歇多久（毫秒） */
export const ROUND_PAUSE_MS: number = 1000;
/** Edge 连上了却连着这么多句没给声音，才当成它出了毛病；一两句的是念不出那几个字，跳过去就行 */
export const MUTE_MAX: number = 3;

/** 一次朗读里 Edge 和系统朗读之间怎么换 */
export class Fallback {
  /** 这一次朗读是 Edge 连不上才换成系统的（用户自己在设置里选系统朗读的不算） */
  fellBack: boolean = false;
  private since: number = 0;
  private probing: boolean = false;
  private mutes: number = 0;

  /** 开始一次新的朗读 */
  reset(): void {
    this.fellBack = false;
    this.mutes = 0;
    this.since = 0;
    this.probing = false;
  }

  /** Edge 合成一句失败了（已经转了 EDGE_ROUNDS 圈）：换成系统朗读 */
  fell(): void {
    this.fellBack = true;
    this.since = 0;
    this.mutes = 0;
  }

  /**
   * Edge 连上了、读完了，这一句却一点声音都没给（音标、没有音色的文字、单独一个符号）。
   * 返回 false 时跳过这一句接着用 Edge；连着 MUTE_MAX 句都这样返回 true，调用的一方换成系统朗读
   */
  muted(): boolean {
    this.mutes++;
    return this.mutes >= MUTE_MAX;
  }

  /** Edge 念出来一句 */
  spoke(): void {
    this.mutes = 0;
  }

  /**
   * 系统朗读要念一句了：这一句要不要顺手悄悄试一次 Edge（试出来的声音不要）。preferSystem 是用户自己选了系统朗读，不试。
   * 返回 true 时调用的一方去试，试完调 probed
   */
  shouldProbe(preferSystem: boolean): boolean {
    if (!this.fellBack || preferSystem || this.probing) {
      return false;
    }
    this.since++;
    if (this.since < PROBE_EVERY) {
      return false;
    }
    this.probing = true;
    return true;
  }

  /** 试的结果：通了返回 true（调用的一方换回 Edge），没通再等 PROBE_EVERY 句 */
  probed(ok: boolean): boolean {
    this.probing = false;
    this.since = 0;
    if (ok) {
      this.fellBack = false;
    }
    return ok;
  }
}

/** 等 ms 毫秒 */
function pause(ms: number): Promise<void> {
  return new Promise<void>((resolve: () => void): void => {
    setTimeout(resolve, ms);
  });
}

/** 把「三种连法转一圈」包成转 rounds 圈，圈与圈之间歇 pauseMs；都不通抛最后那一圈的错 */
export async function withRounds<T>(rounds: number, pauseMs: number, once: () => Promise<T>): Promise<T> {
  let last: Error = new Error('Edge 朗读连不上');
  for (let r = 0; r < rounds; r++) {
    if (r > 0) {
      await pause(pauseMs);
    }
    try {
      return await once();
    } catch (e) {
      last = e as Error;
    }
  }
  throw last;
}

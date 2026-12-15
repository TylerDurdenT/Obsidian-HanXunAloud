// SPDX-License-Identifier: AGPL-3.0-or-later
// 界面上的字。每一句都在资源文件里：resources/base/element/string.json 是英文（系统语言认不出来时用它），
// zh 是简体中文，zh_Hant、zh_TW、zh_HK 是从简体用 OpenCC 转的繁体（台湾用 s2twp、香港用 s2hk，「汉埙」改回应用名的「漢塤」），
// 没请人校过（见 docs/specs/i18n.md）。
// 代码里写 tr('键')，带参数的写 tr('键', a, b)，资源里用 {0} {1} 占位。按哪种语言取由系统定：系统设置里给汉埙
// 单独选的语言、设置页「外观 → 语言」选的（i18n.System.setAppPreferredLanguage），都没有就跟着系统。
//
// 这个文件不碰鸿蒙的接口：取字的办法由入口（EntryAbility）启动时交进来，云端跑测试时交的是读 zh 资源文件的办法。
// 所以模块一载入就算好的常量（数组、对象里的名字）里不能调 tr，那时可能还没交进来：常量里只放键，用的时候再 tr。

let lookup: ((key: string) => string) | null = null;

/** 启动时交进来：按键取这句话 */
export function setLookup(f: (key: string) => string): void {
  lookup = f;
}

/** 界面上的一句话。找不到这个键（不该发生，测试管着）就原样给键，不闪退 */
export function tr(key: string, ...args: (string | number)[]): string {
  let t = key;
  if (lookup !== null) {
    try {
      t = lookup(key);
    } catch (e) {
      t = key;
    }
  }
  for (let i = 0; i < args.length; i++) {
    t = t.split(`{${i}}`).join(String(args[i]));
  }
  return t;
}

/** 网页说读不了一本书时给用户看的那句话：带 code 的翻成界面语言，资源里没有这句（新的网页、老的壳）就用网页给的中文 */
export function failReason(reason: string, code?: string, detail?: string): string {
  if (code === undefined || code === '') {
    return reason;
  }
  const key = `fail_${code}`;
  const t = tr(key, detail ?? '');
  return t !== key ? t : reason;
}

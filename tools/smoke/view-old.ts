// SPDX-License-Identifier: AGPL-3.0-or-later
// 冒烟用：装成一个老一点的 CodeMirror，没有 layer（毛笔那一层用的）。插件要照样装得上，只是不画毛笔
export * from '../../node_modules/@codemirror/view/dist/index.js'
export const layer = undefined

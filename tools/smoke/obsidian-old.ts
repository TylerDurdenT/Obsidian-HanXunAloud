// SPDX-License-Identifier: AGPL-3.0-or-later
// 冒烟用：装成一个老一点的 Obsidian，没有 getLanguage（1.8.7 才有）、没有 AbstractInputSuggest（1.4.10 才有）
export * from './obsidian-fake'
export const getLanguage = undefined
export const AbstractInputSuggest = undefined

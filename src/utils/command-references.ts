/**
 * 命令引用工具
 *
 * 用于将命令引用转换为工具特定格式的工具。
 */

/**
 * 将基于冒号的命令引用转换为基于连字符的格式。
 * 将 `/opsx:` 模式转换为 `/opsx-`，适用于使用连字符语法的工具。
 *
 * @param text - 包含命令引用的文本
 * @returns 命令引用已转换为连字符格式的文本
 *
 * @example
 * transformToHyphenCommands('/opsx:new') // 返回 '/opsx-new'
 * transformToHyphenCommands('Use /opsx:apply to implement') // 返回 'Use /opsx-apply to implement'
 */
export function transformToHyphenCommands(text: string): string {
  return text.replace(/\/opsx:/g, '/opsx-');
}

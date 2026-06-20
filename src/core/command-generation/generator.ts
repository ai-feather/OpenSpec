/**
 * 命令生成器
 *
 * 使用工具适配器生成命令文件的函数。
 */

import type { CommandContent, ToolCommandAdapter, GeneratedCommand } from './types.js';

/**
 * 使用指定的适配器生成单个命令文件。
 * @param content - 与工具无关的命令内容
 * @param adapter - 特定工具的适配器
 * @returns 包含路径和文件内容的已生成命令
 */
export function generateCommand(
  content: CommandContent,
  adapter: ToolCommandAdapter
): GeneratedCommand {
  return {
    path: adapter.getFilePath(content.id),
    fileContent: adapter.formatFile(content),
  };
}

/**
 * 使用指定的适配器生成多个命令文件。
 * @param contents - 与工具无关的命令内容数组
 * @param adapter - 特定工具的适配器
 * @returns 包含路径和文件内容的已生成命令数组
 */
export function generateCommands(
  contents: CommandContent[],
  adapter: ToolCommandAdapter
): GeneratedCommand[] {
  return contents.map((content) => generateCommand(content, adapter));
}

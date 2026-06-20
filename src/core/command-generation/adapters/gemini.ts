/**
 * Gemini CLI 命令适配器
 *
 * 按照 Gemini CLI 的 TOML 规范格式化命令。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * Gemini 命令生成适配器。
 * 文件路径：.gemini/commands/opsx/<id>.toml
 * 格式：包含 description 和 prompt 字段的 TOML
 */
export const geminiAdapter: ToolCommandAdapter = {
  toolId: 'gemini',

  getFilePath(commandId: string): string {
    return path.join('.gemini', 'commands', 'opsx', `${commandId}.toml`);
  },

  formatFile(content: CommandContent): string {
    return `description = "${content.description}"

prompt = """
${content.body}
"""
`;
  },
};

/**
 * Kilo Code 命令适配器
 *
 * 按照 Kilo Code 的工作流规范格式化命令。
 * Kilo Code 工作流不使用前置元数据。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * Kilo Code 命令生成适配器。
 * 文件路径：.kilocode/workflows/opsx-<id>.md
 * 格式：不含前置元数据的纯 Markdown
 */
export const kilocodeAdapter: ToolCommandAdapter = {
  toolId: 'kilocode',

  getFilePath(commandId: string): string {
    return path.join('.kilocode', 'workflows', `opsx-${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    return `${content.body}
`;
  },
};

/**
 * Junie 命令适配器
 *
 * 按照 Junie 的前置元数据规范格式化命令。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * Junie 命令生成适配器。
 * 文件路径：.junie/commands/opsx-<id>.md
 * 前置元数据：description
 */
export const junieAdapter: ToolCommandAdapter = {
  toolId: 'junie',

  getFilePath(commandId: string): string {
    return path.join('.junie', 'commands', `opsx-${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    return `---
description: ${content.description}
---

${content.body}
`;
  },
};

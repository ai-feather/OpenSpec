/**
 * Auggie（Augment CLI）命令适配器
 *
 * 按照 Auggie 的前置元数据规范格式化命令。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * Auggie 命令生成适配器。
 * 文件路径：.augment/commands/opsx-<id>.md
 * 前置元数据：description, argument-hint
 */
export const auggieAdapter: ToolCommandAdapter = {
  toolId: 'auggie',

  getFilePath(commandId: string): string {
    return path.join('.augment', 'commands', `opsx-${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    return `---
description: ${content.description}
argument-hint: command arguments
---

${content.body}
`;
  },
};

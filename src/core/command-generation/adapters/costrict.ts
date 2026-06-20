/**
 * CoStrict 命令适配器
 *
 * 按照 CoStrict 的前置元数据规范格式化命令。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * CoStrict 命令生成适配器。
 * 文件路径：.cospec/openspec/commands/opsx-<id>.md
 * 前置元数据：description, argument-hint
 */
export const costrictAdapter: ToolCommandAdapter = {
  toolId: 'costrict',

  getFilePath(commandId: string): string {
    return path.join('.cospec', 'openspec', 'commands', `opsx-${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    return `---
description: "${content.description}"
argument-hint: command arguments
---

${content.body}
`;
  },
};

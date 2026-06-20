/**
 * CodeBuddy 命令适配器
 *
 * 按照 CodeBuddy 的前置元数据规范格式化命令。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * CodeBuddy 命令生成适配器。
 * 文件路径：.codebuddy/commands/opsx/<id>.md
 * 前置元数据：name, description, argument-hint
 */
export const codebuddyAdapter: ToolCommandAdapter = {
  toolId: 'codebuddy',

  getFilePath(commandId: string): string {
    return path.join('.codebuddy', 'commands', 'opsx', `${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    return `---
name: ${content.name}
description: "${content.description}"
argument-hint: "[command arguments]"
---

${content.body}
`;
  },
};

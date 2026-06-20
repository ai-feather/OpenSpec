/**
 * Continue 命令适配器
 *
 * 按照 Continue 的 .prompt 规范格式化命令。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * Continue 命令生成适配器。
 * 文件路径：.continue/prompts/opsx-<id>.prompt
 * 前置元数据：name, description, invokable
 */
export const continueAdapter: ToolCommandAdapter = {
  toolId: 'continue',

  getFilePath(commandId: string): string {
    return path.join('.continue', 'prompts', `opsx-${commandId}.prompt`);
  },

  formatFile(content: CommandContent): string {
    return `---
name: opsx-${content.id}
description: ${content.description}
invokable: true
---

${content.body}
`;
  },
};

/**
 * Kiro 命令适配器
 *
 * 按照 Kiro 的 .prompt.md 规范格式化命令。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * Kiro 命令生成适配器。
 * 文件路径：.kiro/prompts/opsx-<id>.prompt.md
 * 前置元数据：description
 */
export const kiroAdapter: ToolCommandAdapter = {
  toolId: 'kiro',

  getFilePath(commandId: string): string {
    return path.join('.kiro', 'prompts', `opsx-${commandId}.prompt.md`);
  },

  formatFile(content: CommandContent): string {
    return `---
description: ${content.description}
---

${content.body}
`;
  },
};

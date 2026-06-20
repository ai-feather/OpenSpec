/**
 * Amazon Q Developer 命令适配器
 *
 * 按照 Amazon Q Developer 的前置元数据规范格式化命令。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * Amazon Q 命令生成适配器。
 * 文件路径：.amazonq/prompts/opsx-<id>.md
 * 前置元数据：description
 */
export const amazonQAdapter: ToolCommandAdapter = {
  toolId: 'amazon-q',

  getFilePath(commandId: string): string {
    return path.join('.amazonq', 'prompts', `opsx-${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    return `---
description: ${content.description}
---

${content.body}
`;
  },
};

/**
 * GitHub Copilot 命令适配器
 *
 * 按照 GitHub Copilot 的 .prompt.md 规范格式化命令。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * GitHub Copilot 命令生成适配器。
 * 文件路径：.github/prompts/opsx-<id>.prompt.md
 * 前置元数据：description
 */
export const githubCopilotAdapter: ToolCommandAdapter = {
  toolId: 'github-copilot',

  getFilePath(commandId: string): string {
    return path.join('.github', 'prompts', `opsx-${commandId}.prompt.md`);
  },

  formatFile(content: CommandContent): string {
    return `---
description: ${content.description}
---

${content.body}
`;
  },
};

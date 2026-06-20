/**
 * Cline 命令适配器
 *
 * 按照 Cline 的工作流规范格式化命令。
 * Cline 使用 Markdown 标题而非 YAML 前置元数据。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * Cline 命令生成适配器。
 * 文件路径：.clinerules/workflows/opsx-<id>.md
 * 格式：包含描述的 Markdown 标题
 */
export const clineAdapter: ToolCommandAdapter = {
  toolId: 'cline',

  getFilePath(commandId: string): string {
    return path.join('.clinerules', 'workflows', `opsx-${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    return `# ${content.name}

${content.description}

${content.body}
`;
  },
};

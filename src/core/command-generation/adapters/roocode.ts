/**
 * RooCode 命令适配器
 *
 * 按照 RooCode 的工作流规范格式化命令。
 * RooCode 使用 Markdown 标题而非 YAML 前置元数据。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * RooCode 命令生成适配器。
 * 文件路径：.roo/commands/opsx-<id>.md
 * 格式：包含描述的 Markdown 标题
 */
export const roocodeAdapter: ToolCommandAdapter = {
  toolId: 'roocode',

  getFilePath(commandId: string): string {
    return path.join('.roo', 'commands', `opsx-${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    return `# ${content.name}

${content.description}

${content.body}
`;
  },
};

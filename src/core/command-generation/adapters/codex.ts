/**
 * Codex 命令适配器
 *
 * 按照 Codex 的前置元数据规范格式化命令。
 * Codex 自定义提示位于全局主目录（~/.codex/prompts/），
 * 不通过仓库共享。可通过 CODEX_HOME 环境变量覆盖默认的
 * ~/.codex 位置。
 */

import os from 'os';
import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

/**
 * 返回 Codex 主目录。
 * 遵循 CODEX_HOME 环境变量，默认值为 ~/.codex。
 */
function getCodexHome(): string {
  const envHome = process.env.CODEX_HOME?.trim();
  return path.resolve(envHome ? envHome : path.join(os.homedir(), '.codex'));
}

/**
 * Codex 命令生成适配器。
 * 文件路径：<CODEX_HOME>/prompts/opsx-<id>.md（绝对路径，全局作用域）
 * 前置元数据：description, argument-hint
 */
export const codexAdapter: ToolCommandAdapter = {
  toolId: 'codex',

  getFilePath(commandId: string): string {
    return path.join(getCodexHome(), 'prompts', `opsx-${commandId}.md`);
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

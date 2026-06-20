/**
 * Bob Shell 命令适配器
 *
 * 按照 Bob Shell 的 Markdown 规范格式化命令。
 * 命令存储在 .bob/commands/ 目录下。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';
import { transformToHyphenCommands } from '../../../utils/command-references.js';

/**
 * 对字符串值进行转义以安全输出为 YAML。
 * 如果字符串包含特殊 YAML 字符，则用引号包裹。
 */
function escapeYamlValue(value: string): string {
  // 检查值是否需要引号（包含特殊 YAML 字符，或以空白字符开头/结尾）
  const needsQuoting = /[:\n\r#{}[\],&*!|>'"%@`]|^\s|\s$/.test(value);
  if (needsQuoting) {
    // 使用双引号并转义内部的双引号和反斜杠
    const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
    return `"${escaped}"`;
  }
  return value;
}

/**
 * Bob Shell 命令生成适配器。
 * 文件路径：.bob/commands/opsx-<id>.md
 * 前置元数据：description, argument-hint
 */
export const bobAdapter: ToolCommandAdapter = {
  toolId: 'bob',

  getFilePath(commandId: string): string {
    return path.join('.bob', 'commands', `opsx-${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    // 将 Bob 的命令引用从冒号格式转换为连字符格式
    const transformedBody = transformToHyphenCommands(content.body);

    return `---
description: ${escapeYamlValue(content.description)}
argument-hint: command arguments
---

${transformedBody}
`;
  },
};

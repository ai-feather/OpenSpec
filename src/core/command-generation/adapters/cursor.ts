/**
 * Cursor 命令适配器
 *
 * 按照 Cursor 的前置元数据规范格式化命令。
 * Cursor 使用不同的前置元数据格式和文件命名规范。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';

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
 * Cursor 命令生成适配器。
 * 文件路径：.cursor/commands/opsx-<id>.md
 * 前置元数据：name（以 /opsx-<id> 形式）, id, category, description
 */
export const cursorAdapter: ToolCommandAdapter = {
  toolId: 'cursor',

  getFilePath(commandId: string): string {
    return path.join('.cursor', 'commands', `opsx-${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    return `---
name: /opsx-${content.id}
id: opsx-${content.id}
category: ${escapeYamlValue(content.category)}
description: ${escapeYamlValue(content.description)}
---

${content.body}
`;
  },
};

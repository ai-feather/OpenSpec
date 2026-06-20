/**
 * Claude Code 命令适配器
 *
 * 按照 Claude Code 的前置元数据规范格式化命令。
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
 * 将标签数组格式化为具有适当转义的 YAML 数组。
 */
function formatTagsArray(tags: string[]): string {
  const escapedTags = tags.map((tag) => escapeYamlValue(tag));
  return `[${escapedTags.join(', ')}]`;
}

/**
 * Claude Code 命令生成适配器。
 * 文件路径：.claude/commands/opsx/<id>.md
 * 前置元数据：name, description, category, tags
 */
export const claudeAdapter: ToolCommandAdapter = {
  toolId: 'claude',

  getFilePath(commandId: string): string {
    return path.join('.claude', 'commands', 'opsx', `${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    return `---
name: ${escapeYamlValue(content.name)}
description: ${escapeYamlValue(content.description)}
category: ${escapeYamlValue(content.category)}
tags: ${formatTagsArray(content.tags)}
---

${content.body}
`;
  },
};

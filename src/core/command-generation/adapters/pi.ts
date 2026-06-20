/**
 * Pi 命令适配器
 *
 * 按照 Pi（pi.dev）的提示模板规范格式化命令。
 * Pi 提示模板位于 .pi/prompts/*.md，包含 description 前置元数据。
 */

import path from 'path';
import type { CommandContent, ToolCommandAdapter } from '../types.js';
import { transformToHyphenCommands } from '../../../utils/command-references.js';

const PI_INPUT_HEADING = /^\*\*Input\*\*:[^\n]*$/m;

function injectPiArgs(body: string): string {
  if (body.includes('$@') || body.includes('$ARGUMENTS')) {
    return body;
  }

  return body.replace(
    PI_INPUT_HEADING,
    (heading) => `${heading}\n**Provided arguments**: $@`
  );
}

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
 * Pi 提示模板生成适配器。
 * 文件路径：.pi/prompts/opsx-<id>.md
 * 前置元数据：description
 *
 * Pi 使用文件名（去掉 .md 后缀）作为斜杠命令名称，因此
 * opsx-propose.md → /opsx-propose。正文中的命令引用
 * 会从 /opsx: 转换为 /opsx- 以保持一致性。
 */
export const piAdapter: ToolCommandAdapter = {
  toolId: 'pi',

  getFilePath(commandId: string): string {
    return path.join('.pi', 'prompts', `opsx-${commandId}.md`);
  },

  formatFile(content: CommandContent): string {
    // 将 /opsx: 引用转换为 /opsx-，并注入 $@ 作为模板参数
    const transformedBody = transformToHyphenCommands(content.body);

    return `---
description: ${escapeYamlValue(content.description)}
---

${injectPiArgs(transformedBody)}
`;
  },
};

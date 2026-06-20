import {
  CompletionGenerator,
  CommandDefinition,
  FlagDefinition,
  PositionalDefinition,
} from '../types.js';
import { ZSH_DYNAMIC_HELPERS } from '../templates/zsh-templates.js';

/**
 * 为 OpenSpec CLI 生成 Zsh 自动补全脚本。
 * 遵循 Zsh 补全系统约定，使用 _openspec 函数。
 */
export class ZshGenerator implements CompletionGenerator {
  readonly shell = 'zsh' as const;

  /**
   * 生成 Zsh 自动补全脚本
   *
   * @param commands - 要为其生成补全的命令定义
   * @returns Zsh 自动补全脚本字符串
   */
  generate(commands: CommandDefinition[]): string {
    // 使用 push() 构建命令列表以增强循环清晰度
    const commandLines: string[] = [];
    for (const cmd of commands) {
      const escapedDesc = this.escapeDescription(cmd.description);
      commandLines.push(`    '${cmd.name}:${escapedDesc}'`);
    }
    const commandList = commandLines.join('\n');

    // 使用 push() 构建命令 case 以增强循环清晰度
    const commandCaseLines: string[] = [];
    for (const cmd of commands) {
      commandCaseLines.push(`        ${cmd.name})`);
      commandCaseLines.push(`          _openspec_${this.sanitizeFunctionName(cmd.name)}`);
      commandCaseLines.push('          ;;');
    }
    const commandCases = commandCaseLines.join('\n');

    // 使用 push() 构建命令函数以增强循环清晰度
    const commandFunctionLines: string[] = [];
    for (const cmd of commands) {
      commandFunctionLines.push(...this.generateCommandFunction(cmd));
      commandFunctionLines.push('');
    }
    const commandFunctions = commandFunctionLines.join('\n');

    // 来自模板的动态补全辅助函数
    const helpers = ZSH_DYNAMIC_HELPERS;

    // 使用模板字面量组装最终脚本
    return `#compdef openspec

# Zsh completion script for OpenSpec CLI
# Auto-generated - do not edit manually

_openspec() {
  local context state line
  typeset -A opt_args

  local -a commands
  commands=(
${commandList}
  )

  _arguments -C \\
    "1: :->command" \\
    "*::arg:->args"

  case $state in
    command)
      _describe "openspec command" commands
      ;;
    args)
      case $words[1] in
${commandCases}
      esac
      ;;
  esac
}

${commandFunctions}
${helpers}
compdef _openspec openspec
`;
  }

  /**
   * 为特定命令生成补全函数
   */
  private generateCommandFunction(cmd: CommandDefinition): string[] {
    const funcName = `_openspec_${this.sanitizeFunctionName(cmd.name)}`;
    const lines: string[] = [];

    lines.push(`${funcName}() {`);

    // 如果命令有子命令，处理它们
    if (cmd.subcommands && cmd.subcommands.length > 0) {
      lines.push('  local context state line');
      lines.push('  typeset -A opt_args');
      lines.push('');
      lines.push('  local -a subcommands');
      lines.push('  subcommands=(');

      for (const subcmd of cmd.subcommands) {
        const escapedDesc = this.escapeDescription(subcmd.description);
        lines.push(`    '${subcmd.name}:${escapedDesc}'`);
      }

      lines.push('  )');
      lines.push('');
      lines.push('  _arguments -C \\');

      // 添加命令标志
      for (const flag of cmd.flags) {
        lines.push('    ' + this.generateFlagSpec(flag) + ' \\');
      }

      lines.push('    "1: :->subcommand" \\');
      lines.push('    "*::arg:->args"');
      lines.push('');
      lines.push('  case $state in');
      lines.push('    subcommand)');
      lines.push('      _describe "subcommand" subcommands');
      lines.push('      ;;');
      lines.push('    args)');
      lines.push('      case $words[1] in');

      for (const subcmd of cmd.subcommands) {
        lines.push(`        ${subcmd.name})`);
        lines.push(`          _openspec_${this.sanitizeFunctionName(cmd.name)}_${this.sanitizeFunctionName(subcmd.name)}`);
        lines.push('          ;;');
      }

      lines.push('      esac');
      lines.push('      ;;');
      lines.push('  esac');
    } else {
      // 没有子命令的命令
      lines.push('  _arguments \\');

      // 添加标志
      for (const flag of cmd.flags) {
        lines.push('    ' + this.generateFlagSpec(flag) + ' \\');
      }

      this.appendPositionalSpecs(lines, cmd);
    }

    lines.push('}');

    // 如果存在子命令，生成子命令函数
    if (cmd.subcommands) {
      for (const subcmd of cmd.subcommands) {
        lines.push('');
        lines.push(...this.generateSubcommandFunction(cmd.name, subcmd));
      }
    }

    return lines;
  }

  /**
   * 为子命令生成补全函数
   */
  private generateSubcommandFunction(parentName: string, subcmd: CommandDefinition): string[] {
    const funcName = `_openspec_${this.sanitizeFunctionName(parentName)}_${this.sanitizeFunctionName(subcmd.name)}`;
    const lines: string[] = [];

    lines.push(`${funcName}() {`);
    lines.push('  _arguments \\');

    // 添加标志
    for (const flag of subcmd.flags) {
      lines.push('    ' + this.generateFlagSpec(flag) + ' \\');
    }

    this.appendPositionalSpecs(lines, subcmd);

    lines.push('}');

    return lines;
  }

  /**
   * 为 _arguments 生成标志规范
   */
  private generateFlagSpec(flag: FlagDefinition): string {
    const parts: string[] = [];

    // 处理互斥的短格式和长格式
    if (flag.short) {
      parts.push(`'(-${flag.short} --${flag.name})'{-${flag.short},--${flag.name}}'`);
    } else {
      parts.push(`'--${flag.name}`);
    }

    // 添加描述
    const escapedDesc = this.escapeDescription(flag.description);
    parts.push(`[${escapedDesc}]`);

    // 如果标志接受值，添加值补全
    if (flag.takesValue) {
      if (flag.values && flag.values.length > 0) {
        // 提供特定值补全
        const valueList = flag.values.map(v => this.escapeValue(v)).join(' ');
        parts.push(`:value:(${valueList})`);
      } else {
        // 通用值占位符
        parts.push(':value:');
      }
    }

    // 关闭引号（短格式和长格式都需要）
    parts.push("'");

    return parts.join('');
  }

  /**
   * 生成位置参数规范
   */
  private generatePositionalSpec(positionalType?: string): string {
    switch (positionalType) {
      case 'change-id':
        return "'*: :_openspec_complete_changes'";
      case 'spec-id':
        return "'*: :_openspec_complete_specs'";
      case 'change-or-spec-id':
        return "'*: :_openspec_complete_items'";
      case 'schema-name':
        return "'*: :_openspec_complete_schemas'";
      case 'path':
        return "'*:path:_files'";
      case 'shell':
        return "'*:shell:(zsh bash fish powershell)'";
      default:
        return "'*: :_default'";
    }
  }

  private appendPositionalSpecs(lines: string[], cmd: CommandDefinition): void {
    const positionalSpecs = this.generatePositionalSpecs(cmd);

    if (positionalSpecs.length === 0) {
      if (lines[lines.length - 1].endsWith(' \\')) {
        lines[lines.length - 1] = lines[lines.length - 1].slice(0, -2);
      }
      return;
    }

    for (const [index, spec] of positionalSpecs.entries()) {
      const suffix = index === positionalSpecs.length - 1 ? '' : ' \\';
      lines.push('    ' + spec + suffix);
    }
  }

  private generatePositionalSpecs(cmd: CommandDefinition): string[] {
    if (cmd.positionals && cmd.positionals.length > 0) {
      return cmd.positionals.map((positional, index) =>
        this.generateIndexedPositionalSpec(positional, index + 1)
      );
    }

    if (cmd.acceptsPositional) {
      return [this.generatePositionalSpec(cmd.positionalType)];
    }

    return [];
  }

  private generateIndexedPositionalSpec(
    positional: PositionalDefinition,
    index: number
  ): string {
    const name = this.escapeDescription(positional.name);
    const separator = positional.optional ? '::' : ':';

    switch (positional.type) {
      case 'change-id':
        return `'${index}${separator}${name}:_openspec_complete_changes'`;
      case 'spec-id':
        return `'${index}${separator}${name}:_openspec_complete_specs'`;
      case 'change-or-spec-id':
        return `'${index}${separator}${name}:_openspec_complete_items'`;
      case 'schema-name':
        return `'${index}${separator}${name}:_openspec_complete_schemas'`;
      case 'path':
        return `'${index}${separator}${name}:_files'`;
      case 'shell':
        return `'${index}${separator}${name}:(zsh bash fish powershell)'`;
      default:
        return `'${index}${separator}${name}:'`;
    }
  }

  /**
   * 转义描述中的特殊字符
   */
  private escapeDescription(desc: string): string {
    return desc
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/\[/g, '\\[')
      .replace(/]/g, '\\]')
      .replace(/:/g, '\\:');
  }

  /**
   * 转义值中的特殊字符
   */
  private escapeValue(value: string): string {
    return value
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/ /g, '\\ ');
  }

  /**
   * 清理命令名称以用于函数名
   */
  private sanitizeFunctionName(name: string): string {
    return name.replace(/-/g, '_');
  }
}

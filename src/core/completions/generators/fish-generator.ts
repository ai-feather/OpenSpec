import { CompletionGenerator, CommandDefinition, FlagDefinition } from '../types.js';
import { FISH_STATIC_HELPERS, FISH_DYNAMIC_HELPERS } from '../templates/fish-templates.js';

/**
 * 为 OpenSpec CLI 生成 Fish 自动补全脚本。
 * 遵循 Fish 补全约定，使用 complete 命令。
 */
export class FishGenerator implements CompletionGenerator {
  readonly shell = 'fish' as const;

  /**
   * 生成 Fish 自动补全脚本
   *
   * @param commands - 要为其生成补全的命令定义
   * @returns Fish 自动补全脚本字符串
   */
  generate(commands: CommandDefinition[]): string {
    // 使用 push() 构建顶层命令以增强循环清晰度
    const topLevelLines: string[] = [];
    for (const cmd of commands) {
      topLevelLines.push(`# ${cmd.name} command`);
      topLevelLines.push(
        `complete -c openspec -n '__fish_openspec_no_subcommand' -a '${cmd.name}' -d '${this.escapeDescription(cmd.description)}'`
      );
    }
    const topLevelCommands = topLevelLines.join('\n');

    // 使用 push() 构建命令特定的补全以增强循环清晰度
    const commandCompletionLines: string[] = [];
    for (const cmd of commands) {
      commandCompletionLines.push(...this.generateCommandCompletions(cmd));
      commandCompletionLines.push('');
    }
    const commandCompletions = commandCompletionLines.join('\n');

    // 来自模板的静态辅助函数
    const helperFunctions = FISH_STATIC_HELPERS;

    // 来自模板的动态补全辅助函数
    const dynamicHelpers = FISH_DYNAMIC_HELPERS;

    // 使用模板字面量组装最终脚本
    return `# Fish completion script for OpenSpec CLI
# Auto-generated - do not edit manually

${helperFunctions}
${dynamicHelpers}
${topLevelCommands}

${commandCompletions}`;
  }

  /**
   * 为特定命令生成补全
   */
  private generateCommandCompletions(cmd: CommandDefinition): string[] {
    const lines: string[] = [];

    // 如果命令有子命令
    if (cmd.subcommands && cmd.subcommands.length > 0) {
      // 添加子命令补全
      for (const subcmd of cmd.subcommands) {
        lines.push(
          `complete -c openspec -n '__fish_openspec_using_subcommand ${cmd.name}; and not __fish_openspec_using_subcommand ${subcmd.name}' -a '${subcmd.name}' -d '${this.escapeDescription(subcmd.description)}'`
        );
      }
      lines.push('');

      // 为父命令添加标志
      for (const flag of cmd.flags) {
        lines.push(...this.generateFlagCompletion(flag, `__fish_openspec_using_subcommand ${cmd.name}`));
      }

      // 为每个子命令添加补全
      for (const subcmd of cmd.subcommands) {
        lines.push(`# ${cmd.name} ${subcmd.name} flags`);
        for (const flag of subcmd.flags) {
          lines.push(...this.generateFlagCompletion(flag, `__fish_openspec_using_subcommand ${cmd.name}; and __fish_openspec_using_subcommand ${subcmd.name}`));
        }

        // 为子命令添加位置参数补全
        if (subcmd.acceptsPositional) {
          lines.push(...this.generatePositionalCompletion(subcmd.positionalType, `__fish_openspec_using_subcommand ${cmd.name}; and __fish_openspec_using_subcommand ${subcmd.name}`));
        }
      }
    } else {
      // 没有子命令的命令
      lines.push(`# ${cmd.name} flags`);
      for (const flag of cmd.flags) {
        lines.push(...this.generateFlagCompletion(flag, `__fish_openspec_using_subcommand ${cmd.name}`));
      }

      // 添加位置参数补全
      if (cmd.acceptsPositional) {
        lines.push(...this.generatePositionalCompletion(cmd.positionalType, `__fish_openspec_using_subcommand ${cmd.name}`));
      }
    }

    return lines;
  }

  /**
   * 生成标志补全
   */
  private generateFlagCompletion(flag: FlagDefinition, condition: string): string[] {
    const lines: string[] = [];
    const longFlag = `--${flag.name}`;
    const shortFlag = flag.short ? `-${flag.short}` : undefined;

    if (flag.takesValue && flag.values) {
      // 带有枚举值的标志
      for (const value of flag.values) {
        if (shortFlag) {
          lines.push(
            `complete -c openspec -n '${condition}' -s ${flag.short} -l ${flag.name} -a '${value}' -d '${this.escapeDescription(flag.description)}'`
          );
        } else {
          lines.push(
            `complete -c openspec -n '${condition}' -l ${flag.name} -a '${value}' -d '${this.escapeDescription(flag.description)}'`
          );
        }
      }
    } else if (flag.takesValue) {
      // 接受值但未定义特定值的标志
      if (shortFlag) {
        lines.push(
          `complete -c openspec -n '${condition}' -s ${flag.short} -l ${flag.name} -r -d '${this.escapeDescription(flag.description)}'`
        );
      } else {
        lines.push(
          `complete -c openspec -n '${condition}' -l ${flag.name} -r -d '${this.escapeDescription(flag.description)}'`
        );
      }
    } else {
      // 布尔标志
      if (shortFlag) {
        lines.push(
          `complete -c openspec -n '${condition}' -s ${flag.short} -l ${flag.name} -d '${this.escapeDescription(flag.description)}'`
        );
      } else {
        lines.push(
          `complete -c openspec -n '${condition}' -l ${flag.name} -d '${this.escapeDescription(flag.description)}'`
        );
      }
    }

    return lines;
  }

  /**
   * 生成位置参数补全
   */
  private generatePositionalCompletion(positionalType: string | undefined, condition: string): string[] {
    const lines: string[] = [];

    switch (positionalType) {
      case 'change-id':
        lines.push(`complete -c openspec -n '${condition}' -a '(__fish_openspec_changes)' -f`);
        break;
      case 'spec-id':
        lines.push(`complete -c openspec -n '${condition}' -a '(__fish_openspec_specs)' -f`);
        break;
      case 'change-or-spec-id':
        lines.push(`complete -c openspec -n '${condition}' -a '(__fish_openspec_items)' -f`);
        break;
      case 'schema-name':
        lines.push(`complete -c openspec -n '${condition}' -a '(__fish_openspec_schemas)' -f`);
        break;
      case 'shell':
        lines.push(`complete -c openspec -n '${condition}' -a 'zsh bash fish powershell' -f`);
        break;
      case 'path':
        // Fish 自动补全文件，无需指定
        break;
    }

    return lines;
  }


  /**
   * 转义 Fish 的描述文本
   */
  private escapeDescription(description: string): string {
    return description
      .replace(/\\/g, '\\\\')  // 先处理反斜杠
      .replace(/'/g, "\\'")    // 单引号
      .replace(/\$/g, '\\$')   // 美元符号（防止 $()）
      .replace(/`/g, '\\`');   // 反引号
  }
}

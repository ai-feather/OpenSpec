import { Command } from 'commander';
import { createRequire } from 'module';
import ora from 'ora';
import path from 'path';
import { fileURLToPath } from 'url';
import { promises as fs } from 'fs';
import { AI_TOOLS, OPENSPEC_DIR_NAME } from '../core/config.js';
import { UpdateCommand } from '../core/update.js';
import { ListCommand } from '../core/list.js';
import { ArchiveCommand } from '../core/archive.js';
import { ViewCommand } from '../core/view.js';
import { registerSpecCommand } from '../commands/spec.js';
import { ChangeCommand } from '../commands/change.js';
import { ValidateCommand } from '../commands/validate.js';
import { ShowCommand } from '../commands/show.js';
import { CompletionCommand } from '../commands/completion.js';
import { FeedbackCommand } from '../commands/feedback.js';
import { registerConfigCommand } from '../commands/config.js';
import { registerSchemaCommand } from '../commands/schema.js';
import { registerWorkspaceCommand } from '../commands/workspace.js';
import { registerContextStoreCommand } from '../commands/context-store.js';
import { registerInitiativeCommand } from '../commands/initiative.js';
import { findWorkspaceRoot } from '../core/workspace/index.js';
import {
  statusCommand,
  instructionsCommand,
  applyInstructionsCommand,
  templatesCommand,
  schemasCommand,
  newChangeCommand,
  setChangeCommand,
  DEFAULT_SCHEMA,
  type StatusOptions,
  type InstructionsOptions,
  type TemplatesOptions,
  type SchemasOptions,
  type NewChangeOptions,
  type SetChangeOptions,
} from '../commands/workflow/index.js';
import { maybeShowTelemetryNotice, trackCommand, shutdown } from '../telemetry/index.js';

const program = new Command();
const require = createRequire(import.meta.url);
const { version } = require('../../package.json');

/**
 * 获取嵌套命令的完整命令路径。
 * 例如：'change show' -> 'change:show'
 */
function getCommandPath(command: Command): string {
  const names: string[] = [];
  let current: Command | null = command;

  while (current) {
    const name = current.name();
    // 跳过根命令 'openspec'
    if (name && name !== 'openspec') {
      names.unshift(name);
    }
    current = current.parent;
  }

  return names.join(':') || 'openspec';
}

program
  .name('openspec')
  .description('面向 AI 原生的规格驱动开发系统')
  .version(version);

// 全局选项
program.option('--no-color', '禁用颜色输出');

// 在任何命令运行之前应用全局标志和遥测
// 注意：preAction 接收 (thisCommand, actionCommand)，其中：
// - thisCommand：添加了钩子的命令（根程序）
// - actionCommand：实际正在执行的命令（子命令）
program.hook('preAction', async (thisCommand, actionCommand) => {
  const opts = thisCommand.opts();
  if (opts.color === false) {
    process.env.NO_COLOR = '1';
  }

  // 显示首次运行遥测通知（如果尚未显示过）
  await maybeShowTelemetryNotice();

  // 跟踪命令执行（使用 actionCommand 获取实际的子命令）
  const commandPath = getCommandPath(actionCommand);
  await trackCommand(commandPath, version);
});

// 命令完成后关闭遥测
program.hook('postAction', async () => {
  await shutdown();
});

const availableToolIds = AI_TOOLS.filter((tool) => tool.skillsDir).map((tool) => tool.value);
const toolsOptionDescription = `非交互式配置 AI 工具。使用 "all"、"none" 或以逗号分隔的列表：${availableToolIds.join(', ')}`;

async function hasRepoLocalOpenSpecProject(projectPath: string): Promise<boolean> {
  try {
    const stats = await fs.stat(path.join(projectPath, OPENSPEC_DIR_NAME));
    return stats.isDirectory();
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? (error as { code?: unknown }).code
        : undefined;
    if (code !== 'ENOENT' && code !== 'ENOTDIR') {
      throw error;
    }
    return false;
  }
}

program
  .command('init [path]')
  .description('在你的项目中初始化 OpenSpec')
  .option('--tools <tools>', toolsOptionDescription)
  .option('--force', '自动清理旧文件，无需提示')
  .option('--profile <profile>', '覆盖全局配置方案（core 或自定义）')
  .action(async (targetPath = '.', options?: { tools?: string; force?: boolean; profile?: string }) => {
    try {
      // 验证路径是否为有效目录
      const resolvedPath = path.resolve(targetPath);

      try {
        const stats = await fs.stat(resolvedPath);
        if (!stats.isDirectory()) {
          throw new Error(`路径 "${targetPath}" 不是一个目录`);
        }
      } catch (error: any) {
        if (error.code === 'ENOENT') {
          // 目录不存在，但我们可以创建它
          console.log(`目录 "${targetPath}" 不存在，它将被创建。`);
        } else if (error.message && error.message.includes('not a directory')) {
          throw error;
        } else {
          throw new Error(`无法访问路径 "${targetPath}"：${error.message}`);
        }
      }

      const { InitCommand } = await import('../core/init.js');
      const initCommand = new InitCommand({
        tools: options?.tools,
        force: options?.force,
        profile: options?.profile,
      });
      await initCommand.execute(targetPath);
    } catch (error) {
      console.log(); // 空行用于间距
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

// 隐藏别名：'experimental' -> 'init'，用于向后兼容
program
  .command('experimental', { hidden: true })
  .description('init 的别名（已弃用）')
  .option('--tool <tool-id>', '目标 AI 工具（映射到 --tools）')
  .option('--no-interactive', '禁用交互式提示')
  .action(async (options?: { tool?: string; noInteractive?: boolean }) => {
    try {
      console.log('注意："openspec experimental" 已弃用。请改用 "openspec init"。');
      const { InitCommand } = await import('../core/init.js');
      const initCommand = new InitCommand({
        tools: options?.tool,
        interactive: options?.noInteractive === true ? false : undefined,
      });
      await initCommand.execute('.');
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

program
  .command('update [path]')
  .description('更新 OpenSpec 指令文件')
  .option('--force', '即使工具已是最新也强制更新')
  .action(async (targetPath = '.', options?: { force?: boolean }) => {
    try {
      const resolvedPath = path.resolve(targetPath);
      const updateCommand = new UpdateCommand({ force: options?.force });
      if (await hasRepoLocalOpenSpecProject(resolvedPath)) {
        await updateCommand.execute(resolvedPath);
        return;
      }

      const workspaceRoot = await findWorkspaceRoot(resolvedPath);
      if (workspaceRoot) {
        throw new Error(
          '检测到 OpenSpec 工作区。运行 `openspec workspace update` 以刷新工作区本地指南和技能。'
        );
      }

      await updateCommand.execute(resolvedPath);
    } catch (error) {
      console.log(); // 空行用于间距
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

program
  .command('list')
  .description('列出项目（默认为变更）。使用 --specs 列出规格。')
  .option('--specs', '列出规格而非变更')
  .option('--changes', '显式列出变更（默认）')
  .option('--sort <order>', '排序方式："recent"（默认）或 "name"', 'recent')
  .option('--json', '以 JSON 格式输出（用于程序化处理）')
  .action(async (options?: { specs?: boolean; changes?: boolean; sort?: string; json?: boolean }) => {
    try {
      const listCommand = new ListCommand();
      const mode: 'changes' | 'specs' = options?.specs ? 'specs' : 'changes';
      const sort = options?.sort === 'name' ? 'name' : 'recent';
      await listCommand.execute('.', mode, { sort, json: options?.json });
    } catch (error) {
      console.log(); // 空行用于间距
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

program
  .command('view')
  .description('显示规格和变更的交互式仪表板')
  .action(async () => {
    try {
      const viewCommand = new ViewCommand();
      await viewCommand.execute('.');
    } catch (error) {
      console.log(); // 空行用于间距
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

// 变更命令及其子命令
const changeCmd = program
  .command('change')
  .description('管理 OpenSpec 变更提案');

// 基于名词的命令的弃用通知
changeCmd.hook('preAction', () => {
  console.error('警告："openspec change ..." 命令已弃用。请优先使用动词优先命令（例如，"openspec list"、"openspec validate --changes"）。');
});

changeCmd
  .command('show [change-name]')
  .description('以 JSON 或 Markdown 格式显示变更提案')
  .option('--json', '以 JSON 格式输出')
  .option('--deltas-only', '仅显示增量（仅限 JSON）')
  .option('--requirements-only', '--deltas-only 的别名（已弃用）')
  .option('--no-interactive', '禁用交互式提示')
  .action(async (changeName?: string, options?: { json?: boolean; requirementsOnly?: boolean; deltasOnly?: boolean; noInteractive?: boolean }) => {
    try {
      const changeCommand = new ChangeCommand();
      await changeCommand.show(changeName, options);
    } catch (error) {
      console.error(`错误：${(error as Error).message}`);
      process.exitCode = 1;
    }
  });

changeCmd
  .command('list')
  .description('列出所有活动变更（已弃用：请改用 "openspec list"）')
  .option('--json', '以 JSON 格式输出')
  .option('--long', '显示 id 和标题及计数')
  .action(async (options?: { json?: boolean; long?: boolean }) => {
    try {
      console.error('警告："openspec change list" 已弃用。请改用 "openspec list"。');
      const changeCommand = new ChangeCommand();
      await changeCommand.list(options);
    } catch (error) {
      console.error(`错误：${(error as Error).message}`);
      process.exitCode = 1;
    }
  });

changeCmd
  .command('validate [change-name]')
  .description('校验变更提案')
  .option('--strict', '启用严格校验模式')
  .option('--json', '以 JSON 格式输出校验报告')
  .option('--no-interactive', '禁用交互式提示')
  .action(async (changeName?: string, options?: { strict?: boolean; json?: boolean; noInteractive?: boolean }) => {
    try {
      const changeCommand = new ChangeCommand();
      await changeCommand.validate(changeName, options);
      if (typeof process.exitCode === 'number' && process.exitCode !== 0) {
        process.exit(process.exitCode);
      }
    } catch (error) {
      console.error(`错误：${(error as Error).message}`);
      process.exitCode = 1;
    }
  });

program
  .command('archive [change-name]')
  .description('归档已完成的变更并更新主规格')
  .option('-y, --yes', '跳过确认提示')
  .option('--skip-specs', '跳过规格更新操作（适用于基础设施、工具或仅文档变更）')
  .option('--no-validate', '跳过校验（不推荐，需要确认）')
  .action(async (changeName?: string, options?: { yes?: boolean; skipSpecs?: boolean; noValidate?: boolean; validate?: boolean }) => {
    try {
      const archiveCommand = new ArchiveCommand();
      await archiveCommand.execute(changeName, options);
    } catch (error) {
      console.log(); // 空行用于间距
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

registerSpecCommand(program);
registerConfigCommand(program);
registerSchemaCommand(program);
registerWorkspaceCommand(program);
registerContextStoreCommand(program);
registerInitiativeCommand(program);

// 顶层校验命令
program
  .command('validate [item-name]')
  .description('校验变更和规格')
  .option('--all', '校验所有变更和规格')
  .option('--changes', '校验所有变更')
  .option('--specs', '校验所有规格')
  .option('--type <type>', '当存在歧义时指定项目类型：change|spec')
  .option('--strict', '启用严格校验模式')
  .option('--json', '以 JSON 格式输出校验结果')
  .option('--concurrency <n>', '最大并发校验数（默认为环境变量 OPENSPEC_CONCURRENCY 或 6）')
  .option('--no-interactive', '禁用交互式提示')
  .action(async (itemName?: string, options?: { all?: boolean; changes?: boolean; specs?: boolean; type?: string; strict?: boolean; json?: boolean; noInteractive?: boolean; concurrency?: string }) => {
    try {
      const validateCommand = new ValidateCommand();
      await validateCommand.execute(itemName, options);
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

// 顶层显示命令
program
  .command('show [item-name]')
  .description('显示变更或规格')
  .option('--json', '以 JSON 格式输出')
  .option('--type <type>', '当存在歧义时指定项目类型：change|spec')
  .option('--no-interactive', '禁用交互式提示')
  // 仅限变更的标志
  .option('--deltas-only', '仅显示增量（仅限 JSON，变更）')
  .option('--requirements-only', '--deltas-only 的别名（已弃用，变更）')
  // 仅限规格的标志
  .option('--requirements', '仅限 JSON：仅显示需求（排除场景）')
  .option('--no-scenarios', '仅限 JSON：排除场景内容')
  .option('-r, --requirement <id>', '仅限 JSON：按 ID 显示特定需求（从 1 开始）')
  // 允许未知选项传递给底层命令实现
  .allowUnknownOption(true)
  .action(async (itemName?: string, options?: { json?: boolean; type?: string; noInteractive?: boolean; [k: string]: any }) => {
    try {
      const showCommand = new ShowCommand();
      await showCommand.execute(itemName, options ?? {});
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

// 反馈命令
program
  .command('feedback <message>')
  .description('提交关于 OpenSpec 的反馈')
  .option('--body <text>', '反馈的详细描述')
  .action(async (message: string, options?: { body?: string }) => {
    try {
      const feedbackCommand = new FeedbackCommand();
      await feedbackCommand.execute(message, options);
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

// 自动补全命令及其子命令
const completionCmd = program
  .command('completion')
  .description('管理 OpenSpec CLI 的 Shell 自动补全');

completionCmd
  .command('generate [shell]')
  .description('为 Shell 生成自动补全脚本（输出到 stdout）')
  .action(async (shell?: string) => {
    try {
      const completionCommand = new CompletionCommand();
      await completionCommand.generate({ shell });
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

completionCmd
  .command('install [shell]')
  .description('为 Shell 安装自动补全脚本')
  .option('--verbose', '显示详细的安装输出')
  .action(async (shell?: string, options?: { verbose?: boolean }) => {
    try {
      const completionCommand = new CompletionCommand();
      await completionCommand.install({ shell, verbose: options?.verbose });
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

completionCmd
  .command('uninstall [shell]')
  .description('为 Shell 卸载自动补全脚本')
  .option('-y, --yes', '跳过确认提示')
  .action(async (shell?: string, options?: { yes?: boolean }) => {
    try {
      const completionCommand = new CompletionCommand();
      await completionCommand.uninstall({ shell, yes: options?.yes });
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

// 用于机器可读补全数据的隐藏命令
program
  .command('__complete <type>', { hidden: true })
  .description('以机器可读格式输出补全数据（内部使用）')
  .action(async (type: string) => {
    try {
      const completionCommand = new CompletionCommand();
      await completionCommand.complete({ type });
    } catch (error) {
      // 静默失败以提供优雅的 Shell 自动补全体验
      process.exitCode = 1;
    }
  });

// ═══════════════════════════════════════════════════════════
// 工作流命令（前身为实验性命令）
// ═══════════════════════════════════════════════════════════

// 状态命令
program
  .command('status')
  .description('显示变更的制品完成状态')
  .option('--change <id>', '要显示状态的变更名称')
  .option('--schema <name>', '模式覆盖（从 config.yaml 自动检测）')
  .option('--json', '以 JSON 格式输出')
  .action(async (options: StatusOptions) => {
    try {
      await statusCommand(options);
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

// 指令命令
program
  .command('instructions [artifact]')
  .description('输出用于创建制品或应用任务的丰富指令')
  .option('--change <id>', '变更名称')
  .option('--schema <name>', '模式覆盖（从 config.yaml 自动检测）')
  .option('--json', '以 JSON 格式输出')
  .action(async (artifactId: string | undefined, options: InstructionsOptions) => {
    try {
      // 特殊情况："apply" 不是制品，而是获取应用指令的命令
      if (artifactId === 'apply') {
        await applyInstructionsCommand(options);
      } else {
        await instructionsCommand(artifactId, options);
      }
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

// 模板命令
program
  .command('templates')
  .description('显示模式中所有制品的解析模板路径')
  .option('--schema <name>', `要使用的模式（默认：${DEFAULT_SCHEMA}）`)
  .option('--json', '以 JSON 格式输出，将制品 ID 映射到模板路径')
  .action(async (options: TemplatesOptions) => {
    try {
      await templatesCommand(options);
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

// 模式命令
program
  .command('schemas')
  .description('列出可用的工作流模式及其描述')
  .option('--json', '以 JSON 格式输出（供智能体使用）')
  .action(async (options: SchemasOptions) => {
    try {
      await schemasCommand(options);
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

// 新建命令组及变更子命令
const newCmd = program.command('new').description('创建新项目');

newCmd
  .command('change <name>')
  .description('创建新的变更目录')
  .option('--description <text>', '添加到 README.md 的描述')
  .option('--goal <text>', '与变更一起存储的工作区产品目标')
  .option('--areas <names>', '以逗号分隔的受影响工作区链接名称')
  .option('--initiative <id>', '将仓库本地变更链接到计划')
  .option('--store <id>', '--initiative 的上下文存储 id')
  .option('--store-path <path>', '--initiative 的现有本地上下文存储根目录')
  .option('--schema <name>', `要使用的工作流模式（默认：${DEFAULT_SCHEMA}）`)
  .option('--json', '以 JSON 格式输出')
  .action(async (name: string, options: NewChangeOptions) => {
    try {
      await newChangeCommand(name, options);
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

// 设置命令组
const setCmd = program.command('set').description('设置已签入的 OpenSpec 元数据');

setCmd
  .command('change <name>')
  .description('设置仓库本地变更元数据')
  .option('--initiative <id>', '将仓库本地变更链接到计划')
  .option('--store <id>', '--initiative 的上下文存储 id')
  .option('--store-path <path>', '--initiative 的现有本地上下文存储根目录')
  .option('--json', '以 JSON 格式输出')
  .action(async (name: string, options: SetChangeOptions) => {
    try {
      await setChangeCommand(name, options);
    } catch (error) {
      console.log();
      ora().fail(`错误：${(error as Error).message}`);
      process.exit(1);
    }
  });

export { program };

export function runCli(argv = process.argv): void {
  program.parse(argv);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}

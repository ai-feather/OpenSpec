import { Command } from 'commander';

import { getWorkspaceSkillToolIds } from '../../core/workspace/index.js';
import {
  WorkspaceLinkOptions,
  WorkspaceListOptions,
  WorkspaceOpenOptions,
  WorkspaceSetupOptions,
  WorkspaceUpdateOptions,
} from './types.js';

export interface WorkspaceCommandActions {
  setup(options: WorkspaceSetupOptions): Promise<void>;
  list(options: WorkspaceListOptions): Promise<void>;
  link(
    nameOrPath: string | undefined,
    linkPath: string | undefined,
    options: WorkspaceLinkOptions
  ): Promise<void>;
  relink(
    linkNameInput: string | undefined,
    linkPath: string | undefined,
    options: WorkspaceLinkOptions
  ): Promise<void>;
  doctor(options: WorkspaceLinkOptions): Promise<void>;
  update(
    positionalName: string | undefined,
    options: WorkspaceUpdateOptions
  ): Promise<void>;
  open(
    positionalName: string | undefined,
    options: WorkspaceOpenOptions
  ): Promise<void>;
}

function collectOption(value: string, previous: string[]): string[] {
  return [...previous, value];
}

function addWorkspaceSelectionOptions(command: Command): Command {
  return command
    .option('--workspace <name>', '已知本地工作区视图中的工作区名')
    .option('--json', '以 JSON 格式输出')
    .option('--no-interactive', '禁用提示');
}

export function registerWorkspaceCommandWith(
  program: Command,
  workspaceCommand: WorkspaceCommandActions
): void {
  const workspace = program
    .command('workspace')
    .description('设置和检查协调工作区');

  workspace
    .command('setup')
    .description('设置工作区并链接现有的仓库或文件夹')
    .option('--name <name>', '工作区名')
    .option('--link <link>', '仓库或文件夹链接。使用 <path> 或 <name>=<path>。', collectOption, [])
    .option('--opener <id>', '首选启动器: codex-cli、claude、github-copilot 或 editor')
    .option(
      '--tools <tools>',
      `为智能体安装 OpenSpec 技能。使用 "all"、"none" 或逗号分隔的列表: ${getWorkspaceSkillToolIds().join(', ')}`
    )
    .option('--json', '以 JSON 格式输出')
    .option('--no-interactive', '禁用提示')
    .action(async (options: WorkspaceSetupOptions) => {
      await workspaceCommand.setup(options);
    });

  workspace
    .command('list')
    .description('列出已知的 OpenSpec 工作区')
    .option('--json', '以 JSON 格式输出')
    .action(async (options: WorkspaceListOptions) => {
      await workspaceCommand.list(options);
    });

  workspace
    .command('ls')
    .description('列出已知的 OpenSpec 工作区')
    .option('--json', '以 JSON 格式输出')
    .action(async (options: WorkspaceListOptions) => {
      await workspaceCommand.list(options);
    });

  addWorkspaceSelectionOptions(
    workspace
      .command('link [nameOrPath] [path]')
      .description('将现有仓库或文件夹链接到工作区')
  ).action(async (
    nameOrPath: string | undefined,
    linkPath: string | undefined,
    options: WorkspaceLinkOptions
  ) => {
    await workspaceCommand.link(nameOrPath, linkPath, options);
  });

  addWorkspaceSelectionOptions(
    workspace
      .command('relink <name> <path>')
      .description('更新现有工作区链接的本地路径')
  ).action(async (
    linkName: string | undefined,
    linkPath: string | undefined,
    options: WorkspaceLinkOptions
  ) => {
    await workspaceCommand.relink(linkName, linkPath, options);
  });

  addWorkspaceSelectionOptions(
    workspace
      .command('doctor')
      .description('检查工作区在此机器上可以解析的内容')
  ).action(async (options: WorkspaceLinkOptions) => {
    await workspaceCommand.doctor(options);
  });

  workspace
    .command('update [name]')
    .description('刷新工作区本地的 OpenSpec 指引和智能体技能')
    .option('--workspace <name>', '已知本地工作区视图中的工作区名')
    .option(
      '--tools <tools>',
      `为智能体选择工作区技能。使用 "all"、"none" 或逗号分隔的列表: ${getWorkspaceSkillToolIds().join(', ')}。全局配置方案选择工作流；--tools 选择智能体。`
    )
    .option('--json', '以 JSON 格式输出')
    .option('--no-interactive', '禁用提示')
    .action(async (name: string | undefined, options: WorkspaceUpdateOptions) => {
      await workspaceCommand.update(name, options);
    });

  workspace
    .command('open [name]')
    .description('在智能体或 VS Code 编辑器中打开工作区')
    .option('--workspace <name>', '已知本地工作区视图中的工作区名')
    .option('--initiative <id>', '将计划作为本地工作区视图打开')
    .option('--store <id>', '--initiative 的上下文存储 id')
    .option('--store-path <path>', '--initiative 的现有本地上下文存储根目录')
    .option('--agent <tool>', '为此次会话使用智能体: codex-cli、claude 或 github-copilot')
    .option('--editor', '在 VS Code 编辑器模式下打开工作区')
    .option('--prepare-only', '不支持: 预览界面属于未来的上下文/查询命令')
    .option('--json', '启动后以 JSON 格式输出生成的工作区视图上下文')
    .option('--change <id>', '不支持: 变更范围的打开属于未来的工作区变更规划')
    .option('--no-interactive', '禁用提示')
    .action(async (name: string | undefined, options: WorkspaceOpenOptions) => {
      await workspaceCommand.open(name, options);
    });

  // 此切片中故意不公开 `workspace create` 命令。
}

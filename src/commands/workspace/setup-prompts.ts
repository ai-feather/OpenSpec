import chalk from 'chalk';
import * as nodeFs from 'node:fs';
import * as path from 'node:path';

import {
  inferLinkName,
  resolveExistingDirectory,
  validateLinkNameForCommand,
} from './operations.js';
import { workspacePromptTheme, workspaceSelectTheme } from './prompt-theme.js';
import { asErrorMessage } from './types.js';

const fs = nodeFs;

export interface PromptSetupLinksOptions {
  heading?: string;
  intro?: string;
  allowEmpty?: boolean;
  emptyName?: string;
  emptyShort?: string;
  emptyDescription?: string;
  finishName?: string;
  finishShort?: string;
  finishDescription?: string;
}

type LinkPromptAction = 'finish' | 'add';

async function promptExistingPath(message: string, defaultPath?: string): Promise<string> {
  const { input } = await import('@inquirer/prompts');

  const pathInput = await input({
    message,
    default: defaultPath,
    prefill: defaultPath ? 'editable' : undefined,
    required: true,
    theme: workspacePromptTheme,
    validate(value: string) {
      const resolvedPath = path.isAbsolute(value)
        ? path.resolve(value)
        : path.resolve(process.cwd(), value);
      return fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isDirectory()
        ? true
        : '请输入一个现有的仓库或文件夹路径。';
    },
  });

  return resolveExistingDirectory(pathInput);
}

async function promptLinkName(existingLinks: Record<string, string>): Promise<string> {
  const { input } = await import('@inquirer/prompts');

  return input({
    message: '链接名:',
    required: true,
    theme: workspacePromptTheme,
    validate(value: string) {
      try {
        validateLinkNameForCommand(value);
      } catch (error) {
        return asErrorMessage(error);
      }

      if (existingLinks[value]) {
        return `链接名 '${value}' 已链接到 ${existingLinks[value]}。`;
      }

      return true;
    },
  });
}

export async function promptSetupLinks(
  options: PromptSetupLinksOptions = {}
): Promise<Record<string, string>> {
  const { select } = await import('@inquirer/prompts');
  const links: Record<string, string> = {};
  const heading = options.heading ?? '[2/5] 链接仓库或文件夹';
  const intro = options.intro ?? '从当前目录开始，或输入另一个仓库路径。';

  console.log('');
  console.log(chalk.bold(heading));
  console.log(chalk.dim(intro));
  console.log('');

  while (true) {
    const linkCount = Object.keys(links).length;
    if (linkCount === 0 && options.allowEmpty) {
      const firstAction = await select<LinkPromptAction>({
        message: '继续',
        default: 'finish',
        choices: [
          {
            name: options.emptyName ?? options.finishName ?? '创建工作区文件',
            short: options.emptyShort ?? options.finishShort ?? '创建工作区文件',
            value: 'finish',
            description: options.emptyDescription ?? '创建工作区时不链接仓库或文件夹',
          },
          {
            name: '添加仓库或文件夹',
            short: '添加仓库',
            value: 'add',
            description: '将本地实施上下文包含到此工作区',
          },
        ],
        theme: workspaceSelectTheme,
      });

      if (firstAction === 'finish') {
        return links;
      }
    }

    const resolvedPath = await promptExistingPath(
      linkCount === 0 ? '仓库或文件夹路径:' : '另一个仓库或文件夹路径:',
      linkCount === 0 ? '.' : undefined
    );
    let linkName = inferLinkName(resolvedPath);

    try {
      validateLinkNameForCommand(linkName);
    } catch {
      linkName = await promptLinkName(links);
    }

    if (links[linkName]) {
      console.log(`链接名 '${linkName}' 已链接到 ${links[linkName]}。`);
      linkName = await promptLinkName(links);
    }

    links[linkName] = resolvedPath;
    console.log(chalk.green(`已添加链接 '${linkName}'`));
    console.log(chalk.dim(`  ${resolvedPath}`));

    const nextAction = await select<LinkPromptAction>({
      message: '继续',
      default: 'finish',
      choices: [
        {
          name: options.finishName ?? '创建工作区文件',
          short: options.finishShort ?? '创建工作区文件',
          value: 'finish',
          description: options.finishDescription ?? '设置后运行工作区检查',
        },
        {
          name: '添加另一个仓库或文件夹',
          short: '再添加一个',
          value: 'add',
          description: '将此工作区中包含另一个本地目录',
        },
      ],
      theme: workspaceSelectTheme,
    });

    if (nextAction === 'finish') {
      return links;
    }
  }
}

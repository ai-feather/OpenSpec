/**
 * Status 命令
 *
 * 显示变更的制品完成状态。
 */

import ora from 'ora';
import chalk from 'chalk';
import { resolveCurrentPlanningHomeSync, getChangeDir } from '../../core/planning-home.js';
import {
  loadChangeContext,
  formatChangeStatus,
  type ChangeStatus,
} from '../../core/artifact-graph/index.js';
import {
  validateChangeExists,
  validateSchemaExists,
  getAvailableChanges,
  getStatusIndicator,
  getStatusColor,
} from './shared.js';

// -----------------------------------------------------------------------------
// 类型
// -----------------------------------------------------------------------------

export interface StatusOptions {
  change?: string;
  schema?: string;
  json?: boolean;
}

// -----------------------------------------------------------------------------
// 命令实现
// -----------------------------------------------------------------------------

export async function statusCommand(options: StatusOptions): Promise<void> {
  const spinner = options.json ? undefined : ora('正在加载变更状态...').start();

  try {
    const planningHome = resolveCurrentPlanningHomeSync();
    const projectRoot = planningHome.root;

    // 优雅处理无变更情况 — status 是信息展示类命令，
    // 因此"无变更"是有效状态，而非错误。
    if (!options.change) {
      const available = await getAvailableChanges(projectRoot, planningHome.changesDir);
      if (available.length === 0) {
        spinner?.stop();
        if (options.json) {
          console.log(JSON.stringify({ changes: [], message: '无活动的变更。' }, null, 2));
          return;
        }
        console.log('无活动的变更。使用 openspec new change <name> 创建一个。');
        return;
      }
      // 已有变更但未提供 --change
      spinner?.stop();
      throw new Error(
        `缺少必需的 --change 选项。可用的变更：\n  ${available.join('\n  ')}`
      );
    }

    const changeName = await validateChangeExists(
      options.change,
      projectRoot,
      planningHome.changesDir
    );

    // 若显式提供则校验 Schema
    if (options.schema) {
      validateSchemaExists(options.schema, projectRoot);
    }

    // loadChangeContext 会在未提供时从 metadata 自动检测 Schema
    const context = loadChangeContext(projectRoot, changeName, options.schema, {
      changeDir: getChangeDir(planningHome, changeName),
      planningHome,
    });
    const status = formatChangeStatus(context);

    spinner?.stop();

    if (options.json) {
      console.log(JSON.stringify(status, null, 2));
      return;
    }

    printStatusText(status);
  } catch (error) {
    spinner?.stop();
    throw error;
  }
}

export function printStatusText(status: ChangeStatus): void {
  const doneCount = status.artifacts.filter((a) => a.status === 'done').length;
  const total = status.artifacts.length;

  console.log(`变更：${status.changeName}`);
  console.log(`Schema：${status.schemaName}`);
  if (status.initiative) {
    console.log(`计划：${status.initiative.store}/${status.initiative.id}`);
  }
  if (status.planningHome) {
    const label = status.planningHome.kind === 'workspace'
      ? `工作区${status.planningHome.workspaceName ? ` (${status.planningHome.workspaceName})` : ''}`
      : '仓库';
    console.log(`规划归属：${label}`);
    console.log(`变更根目录：${status.changeRoot}`);
  }
  console.log(`进度：${doneCount}/${total} 个制品已完成`);
  console.log();

  for (const artifact of status.artifacts) {
    const indicator = getStatusIndicator(artifact.status);
    const color = getStatusColor(artifact.status);
    let line = `${indicator} ${artifact.id}`;

    if (artifact.status === 'blocked' && artifact.missingDeps && artifact.missingDeps.length > 0) {
      line += color(`（被阻塞，依赖：${artifact.missingDeps.join('、')}）`);
    }

    console.log(line);
  }

  if (status.isComplete) {
    console.log();
    console.log(chalk.green('所有制品已完成！'));
  }
}

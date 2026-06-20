/**
 * Update 命令
 *
 * 刷新已配置工具的 OpenSpec 技能和命令。
 * 支持配置方案感知的更新、交付方式变更、迁移和智能更新检测。
 */

import path from 'path';
import chalk from 'chalk';
import ora from 'ora';
import * as fs from 'fs';
import { createRequire } from 'module';
import { FileSystemUtils } from '../utils/file-system.js';
import { transformToHyphenCommands } from '../utils/command-references.js';
import { AI_TOOLS, OPENSPEC_DIR_NAME } from './config.js';
import {
  generateCommands,
  CommandAdapterRegistry,
} from './command-generation/index.js';
import {
  getToolVersionStatus,
  getSkillTemplates,
  getCommandContents,
  generateSkillContent,
  getToolsWithSkillsDir,
  type ToolVersionStatus,
} from './shared/index.js';
import {
  detectLegacyArtifacts,
  cleanupLegacyArtifacts,
  formatCleanupSummary,
  formatDetectionSummary,
  getToolsFromLegacyArtifacts,
  type LegacyDetectionResult,
} from './legacy-cleanup.js';
import { isInteractive } from '../utils/interactive.js';
import { getGlobalConfig, type Delivery, type Profile } from './global-config.js';
import { getProfileWorkflows, ALL_WORKFLOWS } from './profiles.js';
import { getAvailableTools } from './available-tools.js';
import {
  WORKFLOW_TO_SKILL_DIR,
  getCommandConfiguredTools,
  getConfiguredToolsForProfileSync,
  getToolsNeedingProfileSync,
} from './profile-sync-drift.js';
import {
  scanInstalledWorkflows as scanInstalledWorkflowsShared,
  migrateIfNeeded as migrateIfNeededShared,
} from './migration.js';

const require = createRequire(import.meta.url);
const { version: OPENSPEC_VERSION } = require('../../package.json');
const OLD_CORE_WORKFLOWS = ['propose', 'explore', 'apply', 'archive'] as const;

/**
 * update 命令的选项。
 */
export interface UpdateCommandOptions {
  /** 即使工具已是最新也强制更新 */
  force?: boolean;
}

/**
 * 扫描所有已配置工具中已安装的工作流制品（技能和托管命令）。
 * 返回与 ALL_WORKFLOWS 匹配的检测到的工作流 ID 的并集。
 *
 * 围绕共享迁移模块的 scanInstalledWorkflows 的包装器，接受工具 ID。
 */
export function scanInstalledWorkflows(projectPath: string, toolIds: string[]): string[] {
  const tools = toolIds
    .map((id) => AI_TOOLS.find((t) => t.value === id))
    .filter((t): t is NonNullable<typeof t> => t != null);
  return scanInstalledWorkflowsShared(projectPath, tools);
}

export class UpdateCommand {
  private readonly force: boolean;

  constructor(options: UpdateCommandOptions = {}) {
    this.force = options.force ?? false;
  }

  async execute(projectPath: string): Promise<void> {
    const resolvedProjectPath = path.resolve(projectPath);
    const openspecPath = path.join(resolvedProjectPath, OPENSPEC_DIR_NAME);

    // 1. 检查 openspec 目录是否存在
    if (!await FileSystemUtils.directoryExists(openspecPath)) {
      throw new Error(`未找到 OpenSpec 目录。请先运行 'openspec init'。`);
    }

    // 2. 如需要则在任何遗留升级生成之前执行一次性迁移。
    // 使用检测到的工具目录以保留现有的 opsx 技能/命令。
    const detectedTools = getAvailableTools(resolvedProjectPath);
    migrateIfNeededShared(resolvedProjectPath, detectedTools);

    // 3. 读取全局配置以获取配置方案/交付方式
    const globalConfig = getGlobalConfig();
    const profile = globalConfig.profile ?? 'core';
    const delivery: Delivery = globalConfig.delivery ?? 'both';
    const profileWorkflows = getProfileWorkflows(profile, globalConfig.workflows);
    const desiredWorkflows = profileWorkflows.filter((workflow): workflow is (typeof ALL_WORKFLOWS)[number] =>
      (ALL_WORKFLOWS as readonly string[]).includes(workflow)
    );
    const shouldGenerateSkills = delivery !== 'commands';
    const shouldGenerateCommands = delivery !== 'skills';

    // 4. 检测并处理遗留制品 + 使用有效配置升级遗留工具
    const newlyConfiguredTools = await this.handleLegacyCleanup(
      resolvedProjectPath,
      desiredWorkflows,
      delivery
    );

    // 5. 查找已配置工具
    const configuredTools = getConfiguredToolsForProfileSync(resolvedProjectPath);

    if (configuredTools.length === 0 && newlyConfiguredTools.length === 0) {
      console.log(chalk.yellow('未找到已配置的工具。'));
      console.log(chalk.dim('运行 "openspec init" 以设置工具。'));
      return;
    }

    // 6. 检查所有已配置工具的版本状态
    const commandConfiguredTools = getCommandConfiguredTools(resolvedProjectPath);
    const commandConfiguredSet = new Set(commandConfiguredTools);
    const toolStatuses = configuredTools.map((toolId) => {
      const status = getToolVersionStatus(resolvedProjectPath, toolId, OPENSPEC_VERSION);
      if (!status.configured && commandConfiguredSet.has(toolId)) {
        return { ...status, configured: true };
      }
      return status;
    });
    const statusByTool = new Map(toolStatuses.map((status) => [status.toolId, status] as const));

    // 7. 智能更新检测
    const toolsNeedingVersionUpdate = toolStatuses
      .filter((s) => s.needsUpdate)
      .map((s) => s.toolId);
    const toolsNeedingConfigSync = getToolsNeedingProfileSync(
      resolvedProjectPath,
      desiredWorkflows,
      delivery,
      configuredTools
    );
    const toolsToUpdateSet = new Set<string>([
      ...toolsNeedingVersionUpdate,
      ...toolsNeedingConfigSync,
    ]);
    const toolsUpToDate = toolStatuses.filter((s) => !toolsToUpdateSet.has(s.toolId));

    if (!this.force && toolsToUpdateSet.size === 0) {
      // 所有工具已是最新
      this.displayUpToDateMessage(toolStatuses);

      // 仍然检查新的工具目录和额外工作流
      this.detectNewTools(resolvedProjectPath, configuredTools);
      this.displayExtraWorkflowsNote(resolvedProjectPath, configuredTools, desiredWorkflows);
      this.displayOldCoreCustomProfileNote(profile, globalConfig.workflows);
      return;
    }

    // 8. 显示更新计划
    if (this.force) {
      console.log(`强制更新 ${configuredTools.length} 个工具：${configuredTools.join(', ')}`);
    } else {
      this.displayUpdatePlan([...toolsToUpdateSet], statusByTool, toolsUpToDate);
    }
    console.log();

    // 9. 根据交付方式确定要生成的内容
    const skillTemplates = shouldGenerateSkills ? getSkillTemplates(desiredWorkflows) : [];
    const commandContents = shouldGenerateCommands ? getCommandContents(desiredWorkflows) : [];

    // 10. 更新工具（force 时全部更新，否则仅更新需要更新的）
    const toolsToUpdate = this.force ? configuredTools : [...toolsToUpdateSet];
    const updatedTools: string[] = [];
    const failedTools: Array<{ name: string; error: string }> = [];
    let removedCommandCount = 0;
    let removedSkillCount = 0;
    let removedDeselectedCommandCount = 0;
    let removedDeselectedSkillCount = 0;

    for (const toolId of toolsToUpdate) {
      const tool = AI_TOOLS.find((t) => t.value === toolId);
      if (!tool?.skillsDir) continue;

      const spinner = ora(`正在更新 ${tool.name}...`).start();

      try {
        const skillsDir = path.join(resolvedProjectPath, tool.skillsDir, 'skills');

        // 如果交付方式包含技能则生成技能文件
        if (shouldGenerateSkills) {
          for (const { template, dirName } of skillTemplates) {
            const skillDir = path.join(skillsDir, dirName);
            const skillFile = path.join(skillDir, 'SKILL.md');

            // 对 OpenCode 使用连字符命令引用
            const transformer = (tool.value === 'opencode' || tool.value === 'pi') ? transformToHyphenCommands : undefined;
            const skillContent = generateSkillContent(template, OPENSPEC_VERSION, transformer);
            await FileSystemUtils.writeFile(skillFile, skillContent);
          }

          removedDeselectedSkillCount += await this.removeUnselectedSkillDirs(skillsDir, desiredWorkflows);
        }

        // 如果交付方式为仅命令则删除技能目录
        if (!shouldGenerateSkills) {
          removedSkillCount += await this.removeSkillDirs(skillsDir);
        }

        // 如果交付方式包含命令则生成命令
        if (shouldGenerateCommands) {
          const adapter = CommandAdapterRegistry.get(tool.value);
          if (adapter) {
            const generatedCommands = generateCommands(commandContents, adapter);

            for (const cmd of generatedCommands) {
              const commandFile = path.isAbsolute(cmd.path) ? cmd.path : path.join(resolvedProjectPath, cmd.path);
              await FileSystemUtils.writeFile(commandFile, cmd.fileContent);
            }

            removedDeselectedCommandCount += await this.removeUnselectedCommandFiles(
              resolvedProjectPath,
              toolId,
              desiredWorkflows
            );
          }
        }

        // 如果交付方式为仅技能则删除命令文件
        if (!shouldGenerateCommands) {
          removedCommandCount += await this.removeCommandFiles(resolvedProjectPath, toolId);
        }

        spinner.succeed(`${tool.name} 已更新`);
        updatedTools.push(tool.name);
      } catch (error) {
        spinner.fail(`${tool.name} 更新失败`);
        failedTools.push({
          name: tool.name,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }

    // 11. 摘要
    console.log();
    if (updatedTools.length > 0) {
      console.log(chalk.green(`✓ 已更新：${updatedTools.join(', ')} (v${OPENSPEC_VERSION})`));
    }
    if (failedTools.length > 0) {
      console.log(chalk.red(`✗ 失败：${failedTools.map(f => `${f.name} (${f.error})`).join(', ')}`));
    }
    if (removedCommandCount > 0) {
      console.log(chalk.dim(`已移除：${removedCommandCount} 个命令文件（交付方式：skills）`));
    }
    if (removedSkillCount > 0) {
      console.log(chalk.dim(`已移除：${removedSkillCount} 个技能目录（交付方式：commands）`));
    }
    if (removedDeselectedCommandCount > 0) {
      console.log(chalk.dim(`已移除：${removedDeselectedCommandCount} 个命令文件（已取消选择的工作流）`));
    }
    if (removedDeselectedSkillCount > 0) {
      console.log(chalk.dim(`已移除：${removedDeselectedSkillCount} 个技能目录（已取消选择的工作流）`));
    }

    // 12. 为从遗留升级中新配置的工具显示引导信息
    if (newlyConfiguredTools.length > 0) {
      console.log();
      console.log(chalk.bold('入门指引：'));
      console.log('  /opsx:new       开始新的变更');
      console.log('  /opsx:continue  创建下一个制品');
      console.log('  /opsx:apply     实现任务');
      console.log();
      console.log(`了解更多：${chalk.cyan('https://github.com/Fission-AI/OpenSpec')}`);
    }

    const configuredAndNewTools = [...new Set([...configuredTools, ...newlyConfiguredTools])];

    // 13. 检测当前未配置的新工具目录
    this.detectNewTools(resolvedProjectPath, configuredAndNewTools);

    // 14. 显示不在配置方案中的额外工作流提示
    this.displayExtraWorkflowsNote(resolvedProjectPath, configuredAndNewTools, desiredWorkflows);
    this.displayOldCoreCustomProfileNote(profile, globalConfig.workflows);

    // 15. 列出受影响的工具
    if (updatedTools.length > 0) {
      const toolDisplayNames = updatedTools;
      console.log(chalk.dim(`工具：${toolDisplayNames.join(', ')}`));
    }

    console.log();
    console.log(chalk.dim('请重启您的 IDE 以使更改生效。'));
  }

  /**
   * 显示所有工具已是最新的消息。
   */
  private displayUpToDateMessage(toolStatuses: ToolVersionStatus[]): void {
    const toolNames = toolStatuses.map((s) => s.toolId);
    console.log(chalk.green(`✓ 全部 ${toolStatuses.length} 个工具已是最新 (v${OPENSPEC_VERSION})`));
    console.log(chalk.dim(`  工具：${toolNames.join(', ')}`));
    console.log();
    console.log(chalk.dim('使用 --force 强制刷新文件。'));
  }

  /**
   * 显示更新计划，指示哪些工具需要更新。
   */
  private displayUpdatePlan(
    toolsToUpdate: string[],
    statusByTool: Map<string, ToolVersionStatus>,
    upToDate: ToolVersionStatus[]
  ): void {
    const updates = toolsToUpdate.map((toolId) => {
      const status = statusByTool.get(toolId);
      if (status?.needsUpdate) {
        const fromVersion = status.generatedByVersion ?? 'unknown';
        return `${status.toolId} (${fromVersion} → ${OPENSPEC_VERSION})`;
      }
      return `${toolId}（配置同步）`;
    });

    console.log(`正在更新 ${toolsToUpdate.length} 个工具：${updates.join(', ')}`);

    if (upToDate.length > 0) {
      const upToDateNames = upToDate.map((s) => s.toolId);
      console.log(chalk.dim(`已是最新：${upToDateNames.join(', ')}`));
    }
  }

  /**
   * 检测当前未配置的新工具目录并显示提示。
   */
  private detectNewTools(projectPath: string, configuredTools: string[]): void {
    const availableTools = getAvailableTools(projectPath);
    const configuredSet = new Set(configuredTools);

    const newTools = availableTools.filter((t) => !configuredSet.has(t.value));

    if (newTools.length > 0) {
      const newToolNames = newTools.map((tool) => tool.name);
      const isSingleTool = newToolNames.length === 1;
      const toolNoun = isSingleTool ? '工具' : '工具';
      console.log();
      console.log(
        chalk.yellow(
          `检测到新${toolNoun}：${newToolNames.join(', ')}。运行 'openspec init' 以添加。`
        )
      );
    }
  }

  /**
   * 显示关于不在当前配置方案中的已安装额外工作流的提示。
   */
  private displayExtraWorkflowsNote(
    projectPath: string,
    configuredTools: string[],
    profileWorkflows: readonly string[]
  ): void {
    const installedWorkflows = scanInstalledWorkflows(projectPath, configuredTools);
    const profileSet = new Set(profileWorkflows);
    const extraWorkflows = installedWorkflows.filter((w) => !profileSet.has(w));

    if (extraWorkflows.length > 0) {
      console.log(chalk.dim(`提示：${extraWorkflows.length} 个额外工作流不在配置方案中（使用 \`openspec config profile\` 管理）`));
    }
  }

  /**
   * 当自定义配置方案仍匹配旧的 pre-sync core 集合时，
   * 建议切换回 core。保持自定义配置方案归用户所有；不修改它们。
   */
  private displayOldCoreCustomProfileNote(profile: Profile, workflows?: readonly string[]): void {
    if (profile !== 'custom' || !workflows) {
      return;
    }

    const workflowSet = new Set(workflows);
    const matchesOldCore =
      workflowSet.size === OLD_CORE_WORKFLOWS.length &&
      OLD_CORE_WORKFLOWS.every((workflow) => workflowSet.has(workflow));

    if (!matchesOldCore) {
      return;
    }

    console.log(chalk.dim('提示：core 配置方案现在包含 sync。您的自定义配置方案正在保留旧的 core 工作流集合。'));
    console.log(chalk.dim('运行 `openspec config profile core` 然后运行 `openspec update` 以添加 sync。'));
  }

  /**
   * 当交付方式变更为仅命令时移除技能目录。
   * 返回移除的目录数量。
   */
  private async removeSkillDirs(skillsDir: string): Promise<number> {
    let removed = 0;

    for (const workflow of ALL_WORKFLOWS) {
      const dirName = WORKFLOW_TO_SKILL_DIR[workflow];
      if (!dirName) continue;

      const skillDir = path.join(skillsDir, dirName);
      try {
        if (fs.existsSync(skillDir)) {
          await fs.promises.rm(skillDir, { recursive: true, force: true });
          removed++;
        }
      } catch {
        // 忽略错误
      }
    }

    return removed;
  }

  /**
   * 移除不再在活动配置方案中选择的工作流的技能目录。
   * 返回移除的目录数量。
   */
  private async removeUnselectedSkillDirs(
    skillsDir: string,
    desiredWorkflows: readonly (typeof ALL_WORKFLOWS)[number][]
  ): Promise<number> {
    const desiredSet = new Set(desiredWorkflows);
    let removed = 0;

    for (const workflow of ALL_WORKFLOWS) {
      if (desiredSet.has(workflow)) continue;
      const dirName = WORKFLOW_TO_SKILL_DIR[workflow];
      if (!dirName) continue;

      const skillDir = path.join(skillsDir, dirName);
      try {
        if (fs.existsSync(skillDir)) {
          await fs.promises.rm(skillDir, { recursive: true, force: true });
          removed++;
        }
      } catch {
        // 忽略错误
      }
    }

    return removed;
  }

  /**
   * 当交付方式变更为仅技能时移除工作流的命令文件。
   * 返回移除的文件数量。
   */
  private async removeCommandFiles(
    projectPath: string,
    toolId: string,
  ): Promise<number> {
    let removed = 0;

    const adapter = CommandAdapterRegistry.get(toolId);
    if (!adapter) return 0;

    for (const workflow of ALL_WORKFLOWS) {
      const cmdPath = adapter.getFilePath(workflow);
      const fullPath = path.isAbsolute(cmdPath) ? cmdPath : path.join(projectPath, cmdPath);

      try {
        if (fs.existsSync(fullPath)) {
          await fs.promises.unlink(fullPath);
          removed++;
        }
      } catch {
        // 忽略错误
      }
    }

    return removed;
  }

  /**
   * 移除不再在活动配置方案中选择的工作流的命令文件。
   * 返回移除的文件数量。
   */
  private async removeUnselectedCommandFiles(
    projectPath: string,
    toolId: string,
    desiredWorkflows: readonly (typeof ALL_WORKFLOWS)[number][]
  ): Promise<number> {
    let removed = 0;

    const adapter = CommandAdapterRegistry.get(toolId);
    if (!adapter) return 0;

    const desiredSet = new Set(desiredWorkflows);

    for (const workflow of ALL_WORKFLOWS) {
      if (desiredSet.has(workflow)) continue;
      const cmdPath = adapter.getFilePath(workflow);
      const fullPath = path.isAbsolute(cmdPath) ? cmdPath : path.join(projectPath, cmdPath);

      try {
        if (fs.existsSync(fullPath)) {
          await fs.promises.unlink(fullPath);
          removed++;
        }
      } catch {
        // 忽略错误
      }
    }

    return removed;
  }

  /**
   * 检测并处理遗留 OpenSpec 制品。
   * 与 init 不同，update 在非交互模式下发现遗留文件时会警告但继续。
   * 返回在遗留升级过程中新配置的工具 ID 数组。
   */
  private async handleLegacyCleanup(
    projectPath: string,
    desiredWorkflows: readonly (typeof ALL_WORKFLOWS)[number][],
    delivery: Delivery
  ): Promise<string[]> {
    // 检测遗留制品
    const detection = await detectLegacyArtifacts(projectPath);

    if (!detection.hasLegacyArtifacts) {
      return []; // 未发现遗留制品
    }

    // 显示检测到的内容
    console.log();
    console.log(formatDetectionSummary(detection));
    console.log();

    const canPrompt = isInteractive();

    if (this.force) {
      // --force 标志：自动继续清理
      await this.performLegacyCleanup(projectPath, detection);
      // 然后将遗留工具升级到新技能
      return this.upgradeLegacyTools(projectPath, detection, canPrompt, desiredWorkflows, delivery);
    }

    if (!canPrompt) {
      // 非交互模式且没有 --force：警告并继续
      // （与 init 不同，update 不会中止 — 用户可能只是想更新技能）
      console.log(chalk.yellow('⚠ 使用 --force 运行以自动清理遗留文件，或以交互模式运行。'));
      console.log();
      return [];
    }

    // 交互模式：提示确认
    const { confirm } = await import('@inquirer/prompts');
    const shouldCleanup = await confirm({
      message: '是否升级并清理遗留文件？',
      default: true,
    });

    if (shouldCleanup) {
      await this.performLegacyCleanup(projectPath, detection);
      // 然后将遗留工具升级到新技能
      return this.upgradeLegacyTools(projectPath, detection, canPrompt, desiredWorkflows, delivery);
    } else {
      console.log(chalk.dim('正在跳过遗留清理。继续技能更新...'));
      console.log();
      return [];
    }
  }

  /**
   * 执行遗留制品的清理。
   */
  private async performLegacyCleanup(projectPath: string, detection: LegacyDetectionResult): Promise<void> {
    const spinner = ora('正在清理遗留文件...').start();

    const result = await cleanupLegacyArtifacts(projectPath, detection);

    spinner.succeed('遗留文件已清理');

    const summary = formatCleanupSummary(result);
    if (summary) {
      console.log();
      console.log(summary);
    }

    console.log();
  }

  /**
   * 将遗留工具升级到新技能系统。
   * 返回新配置的工具 ID 数组。
   */
  private async upgradeLegacyTools(
    projectPath: string,
    detection: LegacyDetectionResult,
    canPrompt: boolean,
    desiredWorkflows: readonly (typeof ALL_WORKFLOWS)[number][],
    delivery: Delivery
  ): Promise<string[]> {
    // 获取具有遗留制品的工具
    const legacyTools = getToolsFromLegacyArtifacts(detection);

    if (legacyTools.length === 0) {
      return [];
    }

    // 获取当前已配置的工具
    const configuredTools = getConfiguredToolsForProfileSync(projectPath);
    const configuredSet = new Set(configuredTools);

    // 过滤出尚未配置的工具
    const unconfiguredLegacyTools = legacyTools.filter((t) => !configuredSet.has(t));

    if (unconfiguredLegacyTools.length === 0) {
      return [];
    }

    // 获取有效工具（具有 skillsDir 的工具）
    const validToolIds = new Set(getToolsWithSkillsDir());
    const validUnconfiguredTools = unconfiguredLegacyTools.filter((t) => validToolIds.has(t));

    if (validUnconfiguredTools.length === 0) {
      return [];
    }

    // 显示从遗留制品中检测到的工具
    console.log(chalk.bold('从遗留制品中检测到的工具：'));
    for (const toolId of validUnconfiguredTools) {
      const tool = AI_TOOLS.find((t) => t.value === toolId);
      console.log(`  • ${tool?.name || toolId}`);
    }
    console.log();

    let selectedTools: string[];

    if (this.force || !canPrompt) {
      // 带 --force 的非交互模式：自动选择检测到的工具
      selectedTools = validUnconfiguredTools;
      console.log(`正在为以下工具设置技能：${selectedTools.join(', ')}`);
    } else {
      // 交互模式：提示工具选择，预选检测到的遗留工具
      const { searchableMultiSelect } = await import('../prompts/searchable-multi-select.js');

      const sortedChoices = validUnconfiguredTools.map((toolId) => {
        const tool = AI_TOOLS.find((t) => t.value === toolId);
        return {
          name: tool?.name || toolId,
          value: toolId,
          configured: false,
          preSelected: true, // 预选所有检测到的遗留工具
        };
      });

      selectedTools = await searchableMultiSelect({
        message: '选择要使用新技能系统设置的工具：',
        pageSize: 15,
        choices: sortedChoices,
        validate: (_selected: string[]) => true, // 允许空选择（用户可以跳过）
      });

      if (selectedTools.length === 0) {
        console.log(chalk.dim('正在跳过工具设置。'));
        console.log();
        return [];
      }
    }

    // 使用有效的配置方案+交付方式为选定工具创建技能/命令。
    const newlyConfigured: string[] = [];
    const shouldGenerateSkills = delivery !== 'commands';
    const shouldGenerateCommands = delivery !== 'skills';
    const skillTemplates = shouldGenerateSkills ? getSkillTemplates(desiredWorkflows) : [];
    const commandContents = shouldGenerateCommands ? getCommandContents(desiredWorkflows) : [];

    for (const toolId of selectedTools) {
      const tool = AI_TOOLS.find((t) => t.value === toolId);
      if (!tool?.skillsDir) continue;

      const spinner = ora(`正在设置 ${tool.name}...`).start();

      try {
        const skillsDir = path.join(projectPath, tool.skillsDir, 'skills');

        // 当交付方式包含技能时创建技能文件
        if (shouldGenerateSkills) {
          for (const { template, dirName } of skillTemplates) {
            const skillDir = path.join(skillsDir, dirName);
            const skillFile = path.join(skillDir, 'SKILL.md');

            // 对 OpenCode 使用连字符命令引用
            const transformer = (tool.value === 'opencode' || tool.value === 'pi') ? transformToHyphenCommands : undefined;
            const skillContent = generateSkillContent(template, OPENSPEC_VERSION, transformer);
            await FileSystemUtils.writeFile(skillFile, skillContent);
          }
        }

        // 当交付方式包含命令时创建命令
        if (shouldGenerateCommands) {
          const adapter = CommandAdapterRegistry.get(tool.value);
          if (adapter) {
            const generatedCommands = generateCommands(commandContents, adapter);

            for (const cmd of generatedCommands) {
              const commandFile = path.isAbsolute(cmd.path) ? cmd.path : path.join(projectPath, cmd.path);
              await FileSystemUtils.writeFile(commandFile, cmd.fileContent);
            }
          }
        }

        spinner.succeed(`${tool.name} 设置完成`);
        newlyConfigured.push(toolId);
      } catch (error) {
        spinner.fail(`${tool.name} 设置失败`);
        console.log(chalk.red(`  ${error instanceof Error ? error.message : String(error)}`));
      }
    }

    if (newlyConfigured.length > 0) {
      console.log();
    }

    return newlyConfigured;
  }
}

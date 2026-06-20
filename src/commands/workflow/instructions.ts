/**
 * Instructions 命令
 *
 * 生成用于创建制品或应用任务的增强指令。
 * 包含制品指令和应用指令两部分。
 */

import ora from 'ora';
import path from 'path';
import * as fs from 'fs';
import {
  loadChangeContext,
  generateInstructions,
  resolveSchema,
  resolveArtifactOutputs,
  type ArtifactInstructions,
} from '../../core/artifact-graph/index.js';
import { getChangeDir, resolveCurrentPlanningHomeSync } from '../../core/planning-home.js';
import {
  validateChangeExists,
  validateSchemaExists,
  type TaskItem,
  type ApplyInstructions,
} from './shared.js';

// -----------------------------------------------------------------------------
// 类型
// -----------------------------------------------------------------------------

export interface InstructionsOptions {
  change?: string;
  schema?: string;
  json?: boolean;
}

export interface ApplyInstructionsOptions {
  change?: string;
  schema?: string;
  json?: boolean;
}

// -----------------------------------------------------------------------------
// 制品指令命令
// -----------------------------------------------------------------------------

export async function instructionsCommand(
  artifactId: string | undefined,
  options: InstructionsOptions
): Promise<void> {
  const spinner = options.json ? undefined : ora('正在生成指令...').start();

  try {
    const planningHome = resolveCurrentPlanningHomeSync();
    const projectRoot = planningHome.root;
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

    if (!artifactId) {
      spinner?.stop();
      const validIds = context.graph.getAllArtifacts().map((a) => a.id);
      throw new Error(
        `缺少必需的位置参数 <artifact>。可用的制品：\n  ${validIds.join('\n  ')}`
      );
    }

    const artifact = context.graph.getArtifact(artifactId);

    if (!artifact) {
      spinner?.stop();
      const validIds = context.graph.getAllArtifacts().map((a) => a.id);
      throw new Error(
        `在 Schema '${context.schemaName}' 中未找到制品 '${artifactId}'。可用的制品：\n  ${validIds.join('\n  ')}`
      );
    }

    const instructions = generateInstructions(context, artifactId, projectRoot);
    const isBlocked = instructions.dependencies.some((d) => !d.done);

    spinner?.stop();

    if (options.json) {
      console.log(JSON.stringify(instructions, null, 2));
      return;
    }

    printInstructionsText(instructions, isBlocked);
  } catch (error) {
    spinner?.stop();
    throw error;
  }
}

export function printInstructionsText(instructions: ArtifactInstructions, isBlocked: boolean): void {
  const {
    artifactId,
    changeName,
    schemaName,
    changeDir,
    initiative,
    resolvedOutputPath,
    description,
    instruction,
    context,
    rules,
    template,
    dependencies,
    unlocks,
  } = instructions;

  // 开始标签
  console.log(`<artifact id="${artifactId}" change="${changeName}" schema="${schemaName}">`);
  console.log();

  if (initiative) {
    console.log(`<initiative store="${initiative.store}" id="${initiative.id}" />`);
    console.log();
  }

  // 被阻塞制品的警告
  if (isBlocked) {
    const missing = dependencies.filter((d) => !d.done).map((d) => d.id);
    console.log('<warning>');
    console.log('该制品存在未满足的依赖。请先完成它们，或谨慎继续。');
    console.log(`缺失：${missing.join('、')}`);
    console.log('</warning>');
    console.log();
  }

  // 任务指令
  console.log('<task>');
  console.log(`为变更 "${changeName}" 创建 ${artifactId} 制品。`);
  console.log(description);
  console.log('</task>');
  console.log();

  // 项目上下文（AI 约束 - 不要包含在输出中）
  if (context) {
    console.log('<project_context>');
    console.log('<!-- 这是供你参考的背景信息。请勿将其包含在你的输出中。-->');
    console.log(context);
    console.log('</project_context>');
    console.log();
  }

  // 规则（AI 约束 - 不要包含在输出中）
  if (rules && rules.length > 0) {
    console.log('<rules>');
    console.log('<!-- 这是你需要遵循的约束。请勿将其包含在你的输出中。-->');
    for (const rule of rules) {
      console.log(`- ${rule}`);
    }
    console.log('</rules>');
    console.log();
  }

  // 依赖（用于上下文的待读取文件）
  if (dependencies.length > 0) {
    console.log('<dependencies>');
    console.log('在创建此制品之前，请先阅读以下文件获取上下文：');
    console.log();
    for (const dep of dependencies) {
      const status = dep.done ? 'done' : 'missing';
      const fullPath = path.join(changeDir, dep.path);
      console.log(`<dependency id="${dep.id}" status="${status}">`);
      console.log(`  <path>${fullPath}</path>`);
      console.log(`  <description>${dep.description}</description>`);
      console.log('</dependency>');
    }
    console.log('</dependencies>');
    console.log();
  }

  // 输出位置
  console.log('<output>');
  console.log(`写入到：${resolvedOutputPath}`);
  console.log('</output>');
  console.log();

  // 指令（引导）
  if (instruction) {
    console.log('<instruction>');
    console.log(instruction.trim());
    console.log('</instruction>');
    console.log();
  }

  // 模板
  console.log('<template>');
  console.log('<!-- 将其作为输出文件的结构，填写各部分内容。-->');
  console.log(template.trim());
  console.log('</template>');
  console.log();

  // 成功标准占位
  console.log('<success_criteria>');
  console.log('<!-- 待由 Schema 校验规则定义 -->');
  console.log('</success_criteria>');
  console.log();

  // 解锁
  if (unlocks.length > 0) {
    console.log('<unlocks>');
    console.log(`完成此制品后将启用：${unlocks.join('、')}`);
    console.log('</unlocks>');
    console.log();
  }

  // 结束标签
  console.log('</artifact>');
}

// -----------------------------------------------------------------------------
// 应用指令命令
// -----------------------------------------------------------------------------

/**
 * 解析 tasks.md 内容并提取任务项及其完成状态。
 */
function parseTasksFile(content: string): TaskItem[] {
  const tasks: TaskItem[] = [];
  const lines = content.split('\n');
  let taskIndex = 0;

  for (const line of lines) {
    // 匹配复选框模式：- [ ] 或 - [x] 或 - [X]
    const checkboxMatch = line.match(/^[-*]\s*\[([ xX])\]\s*(.+)\s*$/);
    if (checkboxMatch) {
      taskIndex++;
      const done = checkboxMatch[1].toLowerCase() === 'x';
      const description = checkboxMatch[2].trim();
      tasks.push({
        id: `${taskIndex}`,
        description,
        done,
      });
    }
  }

  return tasks;
}

/**
 * 生成用于实现变更中任务的应用指令。
 * 感知 Schema：从 Schema 中读取 apply 阶段配置，以确定
 * 所需的制品、跟踪文件及指令。
 */
export async function generateApplyInstructions(
  projectRoot: string,
  changeName: string,
  schemaName?: string,
  planningHome = resolveCurrentPlanningHomeSync({ startPath: projectRoot })
): Promise<ApplyInstructions> {
  // loadChangeContext 会在未提供时从 metadata 自动检测 Schema
  const context = loadChangeContext(projectRoot, changeName, schemaName, {
    changeDir: getChangeDir(planningHome, changeName),
    planningHome,
  });
  const changeDir = context.changeDir;

  // 获取完整的 Schema 以访问 apply 阶段配置
  const schema = resolveSchema(context.schemaName, projectRoot);
  const applyConfig = schema.apply;

  // 根据 Schema 确定所需的制品和跟踪文件
  // 回退：若没有 apply 块，则要求所有制品
  const requiredArtifactIds = applyConfig?.requires ?? schema.artifacts.map((a) => a.id);
  const tracksFile = applyConfig?.tracks ?? null;
  const schemaInstruction = applyConfig?.instruction ?? null;

  // 检查哪些所需制品缺失
  const missingArtifacts: string[] = [];
  for (const artifactId of requiredArtifactIds) {
    const artifact = schema.artifacts.find((a) => a.id === artifactId);
    if (artifact && resolveArtifactOutputs(changeDir, artifact.generates).length === 0) {
      missingArtifacts.push(artifactId);
    }
  }

  // 根据 Schema 中所有已存在的制品构建上下文文件
  const contextFiles: Record<string, string[]> = {};
  for (const artifact of schema.artifacts) {
    const outputs = resolveArtifactOutputs(changeDir, artifact.generates);
    if (outputs.length > 0) {
      contextFiles[artifact.id] = outputs;
    }
  }

  // 如果跟踪文件存在，则解析任务
  let tasks: TaskItem[] = [];
  let tracksFileExists = false;
  if (tracksFile) {
    const tracksPath = path.join(changeDir, tracksFile);
    tracksFileExists = fs.existsSync(tracksPath);
    if (tracksFileExists) {
      const tasksContent = await fs.promises.readFile(tracksPath, 'utf-8');
      tasks = parseTasksFile(tasksContent);
    }
  }

  // 计算进度
  const total = tasks.length;
  const complete = tasks.filter((t) => t.done).length;
  const remaining = total - complete;

  // 确定状态和指令
  let state: ApplyInstructions['state'];
  let instruction: string;

  if (missingArtifacts.length > 0) {
    state = 'blocked';
    instruction = `暂时无法应用此变更。缺失的制品：${missingArtifacts.join('、')}。\n请先使用 openspec-continue-change 技能创建缺失的制品。`;
  } else if (tracksFile && !tracksFileExists) {
    // 已配置跟踪文件但尚未存在
    const tracksFilename = path.basename(tracksFile);
    state = 'blocked';
    instruction = `文件 ${tracksFilename} 缺失，需要创建。\n请使用 openspec-continue-change 生成跟踪文件。`;
  } else if (tracksFile && tracksFileExists && total === 0) {
    // 跟踪文件存在但不包含任何任务
    const tracksFilename = path.basename(tracksFile);
    state = 'blocked';
    instruction = `文件 ${tracksFilename} 已存在但不包含任何任务。\n请向 ${tracksFilename} 添加任务，或使用 openspec-continue-change 重新生成。`;
  } else if (tracksFile && remaining === 0 && total > 0) {
    state = 'all_done';
    instruction = '所有任务已完成！此变更可以归档。\n建议在归档前运行测试并复核变更。';
  } else if (!tracksFile) {
    // Schema 中未配置跟踪文件 - 可以应用
    state = 'ready';
    instruction = schemaInstruction?.trim() ?? '所有所需制品已完成。可以继续实现。';
  } else {
    state = 'ready';
    instruction = schemaInstruction?.trim() ?? '阅读上下文文件，逐步完成待办任务，完成后及时标记。\n遇到阻碍或需要澄清时请暂停。';
  }

  return {
    changeName,
    changeDir,
    schemaName: context.schemaName,
    ...(context.initiative ? { initiative: context.initiative } : {}),
    contextFiles,
    progress: { total, complete, remaining },
    tasks,
    state,
    missingArtifacts: missingArtifacts.length > 0 ? missingArtifacts : undefined,
    instruction,
  };
}

export async function applyInstructionsCommand(options: ApplyInstructionsOptions): Promise<void> {
  const spinner = options.json ? undefined : ora('正在生成应用指令...').start();

  try {
    const planningHome = resolveCurrentPlanningHomeSync();
    const projectRoot = planningHome.root;
    const changeName = await validateChangeExists(
      options.change,
      projectRoot,
      planningHome.changesDir
    );

    // 若显式提供则校验 Schema
    if (options.schema) {
      validateSchemaExists(options.schema, projectRoot);
    }

    // generateApplyInstructions 使用 loadChangeContext，会自动检测 Schema
    const instructions = await generateApplyInstructions(
      projectRoot,
      changeName,
      options.schema,
      planningHome
    );

    spinner?.stop();

    if (options.json) {
      console.log(JSON.stringify(instructions, null, 2));
      return;
    }

    printApplyInstructionsText(instructions);
  } catch (error) {
    spinner?.stop();
    throw error;
  }
}

export function printApplyInstructionsText(instructions: ApplyInstructions): void {
  const { changeName, schemaName, initiative, contextFiles, progress, tasks, state, missingArtifacts, instruction } = instructions;

  console.log(`## 应用：${changeName}`);
  console.log(`Schema：${schemaName}`);
  if (initiative) {
    console.log(`计划：${initiative.store}/${initiative.id}`);
  }
  console.log();

  // 被阻塞状态的警告
  if (state === 'blocked' && missingArtifacts) {
    console.log('### ⚠️ 已阻塞');
    console.log();
    console.log(`缺失的制品：${missingArtifacts.join('、')}`);
    console.log('请先使用 openspec-continue-change 技能创建这些制品。');
    console.log();
  }

  // 上下文文件（动态从 Schema 获取）
  const contextFileEntries = Object.entries(contextFiles);
  if (contextFileEntries.length > 0) {
    console.log('### 上下文文件');
    for (const [artifactId, filePaths] of contextFileEntries) {
      for (const filePath of filePaths) {
        console.log(`- ${artifactId}：${filePath}`);
      }
    }
    console.log();
  }

  // 进度（仅在存在跟踪时显示）
  if (progress.total > 0 || tasks.length > 0) {
    console.log('### 进度');
    if (state === 'all_done') {
      console.log(`${progress.complete}/${progress.total} 已完成 ✓`);
    } else {
      console.log(`${progress.complete}/${progress.total} 已完成`);
    }
    console.log();
  }

  // 任务
  if (tasks.length > 0) {
    console.log('### 任务');
    for (const task of tasks) {
      const checkbox = task.done ? '[x]' : '[ ]';
      console.log(`- ${checkbox} ${task.description}`);
    }
    console.log();
  }

  // 指令
  console.log('### 指令');
  console.log(instruction);
}

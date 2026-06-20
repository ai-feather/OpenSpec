import * as fs from 'node:fs';
import * as path from 'node:path';
import { getSchemaDir, resolveSchema } from './resolver.js';
import { ArtifactGraph } from './graph.js';
import { detectCompleted } from './state.js';
import { resolveArtifactOutputs } from './outputs.js';
import { readChangeMetadata, resolveSchemaForChange } from '../../utils/change-metadata.js';
import { FileSystemUtils } from '../../utils/file-system.js';
import {
  buildActionContext,
  buildNextSteps,
  summarizeAffectedAreas,
  summarizePlanningHome,
  type ActionContext,
  type AffectedAreasSummary,
  type PlanningHomeSummary,
} from '../change-status-policy.js';
import { readProjectConfig, validateConfigRules } from '../project-config.js';
import type { PlanningHome } from '../planning-home.js';
import type { ChangeMetadata, InitiativeLink } from '../change-metadata/index.js';
import type { Artifact, CompletedSet } from './types.js';

// 会话级缓存，用于校验警告（避免重复输出相同警告）
const shownWarnings = new Set<string>();

/**
 * 加载模板失败时抛出的错误。
 */
export class TemplateLoadError extends Error {
  constructor(
    message: string,
    public readonly templatePath: string
  ) {
    super(message);
    this.name = 'TemplateLoadError';
  }
}

/**
 * 变更上下文，包含图、完成状态和元数据。
 */
export interface ChangeContext {
  /** 制品依赖图 */
  graph: ArtifactGraph;
  /** 已完成的制品 ID 集合 */
  completed: CompletedSet;
  /** 使用的模式名称 */
  schemaName: string;
  /** 变更名称 */
  changeName: string;
  /** 变更目录路径 */
  changeDir: string;
  /** 项目根目录 */
  projectRoot: string;
  /** 此变更解析出的规划主页 */
  planningHome?: PlanningHome;
  /** 解析出的变更元数据（如果存在） */
  metadata?: ChangeMetadata;
  /** 存储的 initiatives 链接（当此变更关联到共享上下文时） */
  initiative?: InitiativeLink;
}

export interface LoadChangeContextOptions {
  changeDir?: string;
  planningHome?: PlanningHome;
}

/**
 * 创建制品的富化指令。
 */
export interface ArtifactInstructions {
  /** 变更名称 */
  changeName: string;
  /** 制品 ID */
  artifactId: string;
  /** 模式名称 */
  schemaName: string;
  /** 变更目录的完整路径 */
  changeDir: string;
  /** 此变更解析出的规划主页 */
  planningHome?: PlanningHomeSummary;
  /** 存储的 initiatives 链接（当此变更关联到共享上下文时） */
  initiative?: InitiativeLink;
  /** 输出路径模式（例如 "proposal.md"） */
  outputPath: string;
  /** 在变更目录下解析的绝对输出路径或 glob 模式 */
  resolvedOutputPath: string;
  /** 此制品的现有具体输出文件 */
  existingOutputPaths: string[];
  /** 制品描述 */
  description: string;
  /** 如何创建此制品的指导（来自模式 instruction 字段） */
  instruction: string | undefined;
  /** 来自配置的项目上下文（AI 的约束/背景，不应包含在输出中） */
  context: string | undefined;
  /** 来自配置的制品特定规则（AI 的约束，不应包含在输出中） */
  rules: string[] | undefined;
  /** 模板内容（需要遵循的结构 - 这就是输出格式） */
  template: string;
  /** 带有完成状态和路径的依赖信息 */
  dependencies: DependencyInfo[];
  /** 完成此制品后将变为可用的制品 */
  unlocks: string[];
}

/**
 * 依赖信息，包括路径和描述。
 */
export interface DependencyInfo {
  /** 制品 ID */
  id: string;
  /** 依赖是否已完成 */
  done: boolean;
  /** 依赖的相对输出路径（例如 "proposal.md"） */
  path: string;
  /** 依赖制品的描述 */
  description: string;
}

/**
 * 工作流中单个制品的状态。
 */
export interface ArtifactStatus {
  /** 制品 ID */
  id: string;
  /** 输出路径模式 */
  outputPath: string;
  /** 状态：done（完成）、ready（就绪）或 blocked（阻塞） */
  status: 'done' | 'ready' | 'blocked';
  /** 缺失的依赖（仅用于 blocked 状态） */
  missingDeps?: string[];
}

/**
 * 格式化的变更状态。
 */
export interface ChangeStatus {
  /** 变更名称 */
  changeName: string;
  /** 模式名称 */
  schemaName: string;
  /** 此变更解析出的规划主页 */
  planningHome?: PlanningHomeSummary;
  /** 存储的 initiatives 链接（当此变更关联到共享上下文时） */
  initiative?: InitiativeLink;
  /** 变更根目录的完整路径 */
  changeRoot: string;
  /** 按制品 ID 索引的绝对制品路径详情 */
  artifactPaths: Record<string, ArtifactPathSummary>;
  /** 工作区受影响区域摘要（如果可用） */
  affectedAreas?: AffectedAreasSummary;
  /** 给用户和智能体的自然语言下一步步骤 */
  nextSteps: string[];
  /** 给智能体的机器可读操作约束 */
  actionContext: ActionContext;
  /** 所有制品是否已完成 */
  isComplete: boolean;
  /** apply 阶段前需要的制品 ID（来自模式的 apply.requires） */
  applyRequires: string[];
  /** 每个制品的状态 */
  artifacts: ArtifactStatus[];
}

export interface ArtifactPathSummary {
  outputPath: string;
  resolvedOutputPath: string;
  existingOutputPaths: string[];
}

/**
 * 从模式的 templates 目录加载模板。
 *
 * @param schemaName - 模式名称（例如 "spec-driven"）
 * @param templatePath - templates 目录内的相对路径（例如 "proposal.md"）
 * @param projectRoot - 可选的项目根目录，用于项目本地模式解析
 * @returns 模板内容
 * @throws TemplateLoadError 如果模板无法加载
 */
export function loadTemplate(
  schemaName: string,
  templatePath: string,
  projectRoot?: string
): string {
  const schemaDir = getSchemaDir(schemaName, projectRoot);
  if (!schemaDir) {
    throw new TemplateLoadError(
      `未找到模式 '${schemaName}'`,
      templatePath
    );
  }

  const templatePathOnDisk = path.join(schemaDir, 'templates', templatePath);

  if (!fs.existsSync(templatePathOnDisk)) {
    throw new TemplateLoadError(
      `未找到模板: ${templatePathOnDisk}`,
      templatePathOnDisk
    );
  }

  const fullPath = FileSystemUtils.canonicalizeExistingPath(templatePathOnDisk);

  try {
    return fs.readFileSync(fullPath, 'utf-8');
  } catch (err) {
    const ioError = err instanceof Error ? err : new Error(String(err));
    throw new TemplateLoadError(
      `读取模板失败: ${ioError.message}`,
      fullPath
    );
  }
}

/**
 * 加载变更上下文，结合图和完成状态。
 *
 * 模式解析顺序：
 * 1. 显式 schemaName 参数（如果提供）
 * 2. 来自 .openspec.yaml 元数据的模式（如果变更目录中存在）
 * 3. 默认 'spec-driven'
 *
 * @param projectRoot - 项目根目录
 * @param changeName - 变更名称
 * @param schemaName - 可选的模式名称覆盖。如果未提供，从元数据自动检测。
 * @returns 包含图、完成集合和元数据的变更上下文
 */
export function loadChangeContext(
  projectRoot: string,
  changeName: string,
  schemaName?: string,
  options: LoadChangeContextOptions = {}
): ChangeContext {
  const changeDir = FileSystemUtils.canonicalizeExistingPath(
    options.changeDir ?? path.join(projectRoot, 'openspec', 'changes', changeName)
  );

  const metadata = readChangeMetadata(changeDir, projectRoot) ?? undefined;
  const resolvedSchemaName = resolveSchemaForChange(changeDir, schemaName, projectRoot, {
    metadata: metadata ?? null,
  });

  const schema = resolveSchema(resolvedSchemaName, projectRoot);
  const graph = ArtifactGraph.fromSchema(schema);
  const completed = detectCompleted(graph, changeDir);

  return {
    graph,
    completed,
    schemaName: resolvedSchemaName,
    changeName,
    changeDir,
    projectRoot,
    ...(options.planningHome ? { planningHome: options.planningHome } : {}),
    ...(metadata ? { metadata } : {}),
    ...(metadata?.initiative ? { initiative: metadata.initiative } : {}),
  };
}

/**
 * 生成创建制品的富化指令。
 *
 * 指令注入顺序：
 * 1. <context> - 来自配置的项目上下文（如果存在）
 * 2. <rules> - 来自配置的制品特定规则（如果存在）
 * 3. <template> - 模式的模板内容
 *
 * @param context - 变更上下文
 * @param artifactId - 要生成指令的制品 ID
 * @param projectRoot - 项目根目录（用于读取配置）
 * @returns 富化的制品指令
 * @throws Error 如果找不到制品
 */
export function generateInstructions(
  context: ChangeContext,
  artifactId: string,
  projectRoot?: string
): ArtifactInstructions {
  const artifact = context.graph.getArtifact(artifactId);
  if (!artifact) {
    throw new Error(`在模式 '${context.schemaName}' 中未找到制品 '${artifactId}'`);
  }

  const templateContent = loadTemplate(context.schemaName, artifact.template, context.projectRoot);
  const dependencies = getDependencyInfo(artifact, context.graph, context.completed);
  const unlocks = getUnlockedArtifacts(context.graph, artifactId);

  // 如果未显式提供，则使用上下文中的 projectRoot
  const effectiveProjectRoot = projectRoot ?? context.projectRoot;

  // 尝试读取项目配置以获取上下文和规则
  let projectConfig = null;
  if (effectiveProjectRoot) {
    try {
      projectConfig = readProjectConfig(effectiveProjectRoot);
    } catch {
      // 如果配置读取失败，继续不使用配置
    }
  }

  // 如果配置有规则，校验规则中的制品 ID（每个会话仅一次）
  if (projectConfig?.rules) {
    const validArtifactIds = new Set(context.graph.getAllArtifacts().map((a) => a.id));
    const warnings = validateConfigRules(
      projectConfig.rules,
      validArtifactIds,
      context.schemaName
    );

    // 每个唯一警告在每个会话中仅显示一次
    for (const warning of warnings) {
      if (!shownWarnings.has(warning)) {
        console.warn(warning);
        shownWarnings.add(warning);
      }
    }
  }

  // 将上下文和规则提取为独立字段（不附加到模板）
  const configContext = projectConfig?.context?.trim() || undefined;
  const rulesForArtifact = projectConfig?.rules?.[artifactId];
  const configRules = rulesForArtifact && rulesForArtifact.length > 0 ? rulesForArtifact : undefined;

  return {
    changeName: context.changeName,
    artifactId: artifact.id,
    schemaName: context.schemaName,
    changeDir: context.changeDir,
    planningHome: summarizePlanningHome(context.planningHome),
    ...(context.initiative ? { initiative: context.initiative } : {}),
    outputPath: artifact.generates,
    resolvedOutputPath: path.join(context.changeDir, artifact.generates),
    existingOutputPaths: resolveArtifactOutputs(context.changeDir, artifact.generates),
    description: artifact.description,
    instruction: artifact.instruction,
    context: configContext,
    rules: configRules,
    template: templateContent,
    dependencies,
    unlocks,
  };
}

/**
 * 获取依赖信息，包括路径和描述。
 */
function getDependencyInfo(
  artifact: Artifact,
  graph: ArtifactGraph,
  completed: CompletedSet
): DependencyInfo[] {
  return artifact.requires.map(id => {
    const depArtifact = graph.getArtifact(id);
    return {
      id,
      done: completed.has(id),
      path: depArtifact?.generates ?? id,
      description: depArtifact?.description ?? '',
    };
  });
}

/**
 * 获取完成给定制品后将变为可用的制品。
 */
function getUnlockedArtifacts(graph: ArtifactGraph, artifactId: string): string[] {
  const unlocks: string[] = [];

  for (const artifact of graph.getAllArtifacts()) {
    if (artifact.requires.includes(artifactId)) {
      unlocks.push(artifact.id);
    }
  }

  return unlocks.sort();
}

/**
 * 格式化变更中所有制品的状态。
 *
 * @param context - 变更上下文
 * @returns 格式化的变更状态
 */
export function formatChangeStatus(context: ChangeContext): ChangeStatus {
  // 加载模式以获取 apply 阶段配置
  const schema = resolveSchema(context.schemaName, context.projectRoot);
  const applyRequires = schema.apply?.requires ?? schema.artifacts.map(a => a.id);

  const artifacts = context.graph.getAllArtifacts();
  const ready = new Set(context.graph.getNextArtifacts(context.completed));
  const blocked = context.graph.getBlocked(context.completed);

  const artifactPaths: Record<string, ArtifactPathSummary> = {};
  const artifactStatuses: ArtifactStatus[] = artifacts.map(artifact => {
    artifactPaths[artifact.id] = {
      outputPath: artifact.generates,
      resolvedOutputPath: path.join(context.changeDir, artifact.generates),
      existingOutputPaths: resolveArtifactOutputs(context.changeDir, artifact.generates),
    };

    if (context.completed.has(artifact.id)) {
      return {
        id: artifact.id,
        outputPath: artifact.generates,
        status: 'done' as const,
      };
    }

    if (ready.has(artifact.id)) {
      return {
        id: artifact.id,
        outputPath: artifact.generates,
        status: 'ready' as const,
      };
    }

    return {
      id: artifact.id,
      outputPath: artifact.generates,
      status: 'blocked' as const,
      missingDeps: blocked[artifact.id] ?? [],
    };
  });

  // 按构建顺序排序以保持一致的输出
  const buildOrder = context.graph.getBuildOrder();
  const orderMap = new Map(buildOrder.map((id, idx) => [id, idx]));
  artifactStatuses.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
  const affectedAreas = summarizeAffectedAreas({
    planningHome: context.planningHome,
    metadata: context.metadata,
  });
  const isComplete = context.graph.isComplete(context.completed);
  const artifactIds = artifactStatuses.map((artifact) => artifact.id);

  return {
    changeName: context.changeName,
    schemaName: context.schemaName,
    planningHome: summarizePlanningHome(context.planningHome),
    ...(context.initiative ? { initiative: context.initiative } : {}),
    changeRoot: context.changeDir,
    artifactPaths,
    affectedAreas,
    isComplete,
    applyRequires,
    nextSteps: buildNextSteps({
      changeName: context.changeName,
      planningHome: context.planningHome,
      artifactStatuses,
      affectedAreas,
      allArtifactsComplete: isComplete,
    }),
    actionContext: buildActionContext({
      planningHome: context.planningHome,
      projectRoot: context.projectRoot,
      artifactIds,
    }),
    artifacts: artifactStatuses,
  };
}

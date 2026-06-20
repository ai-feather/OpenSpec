import type { ChangeMetadata } from './change-metadata/index.js';
import type { PlanningHome } from './planning-home.js';

export interface PlanningHomeSummary {
  kind: 'repo' | 'workspace';
  root: string;
  changesDir: string;
  defaultSchema: string;
  workspaceName?: string;
}

export interface AffectedAreasSummary {
  known: string[];
  unresolved: boolean;
  invalid: string[];
}

export interface ActionContext {
  mode: 'repo-local' | 'workspace-planning';
  sourceOfTruth: 'repo' | 'workspace-local';
  planningArtifacts: string[];
  linkedContext: Array<{ name: string }>;
  allowedEditRoots: string[];
  requiresAffectedAreaSelection: boolean;
  constraints: string[];
}

export interface ChangeStatusPolicyArtifact {
  id: string;
  status: 'done' | 'ready' | 'blocked';
}

export interface AffectedAreasInput {
  planningHome?: PlanningHome;
  metadata?: ChangeMetadata;
}

export interface ChangeNextStepsInput {
  changeName: string;
  planningHome?: PlanningHome;
  artifactStatuses: ChangeStatusPolicyArtifact[];
  affectedAreas?: AffectedAreasSummary;
  allArtifactsComplete: boolean;
}

export interface ActionContextInput {
  planningHome?: PlanningHome;
  projectRoot: string;
  artifactIds: string[];
}

export function summarizePlanningHome(
  planningHome: PlanningHome | undefined
): PlanningHomeSummary | undefined {
  if (!planningHome) {
    return undefined;
  }

  return {
    kind: planningHome.kind,
    root: planningHome.root,
    changesDir: planningHome.changesDir,
    defaultSchema: planningHome.defaultSchema,
    ...(planningHome.workspace ? { workspaceName: planningHome.workspace.name } : {}),
  };
}

export function summarizeAffectedAreas(input: AffectedAreasInput): AffectedAreasSummary | undefined {
  if (input.planningHome?.kind !== 'workspace') {
    return undefined;
  }

  const known = Array.from(
    new Set(input.metadata?.affected_areas ?? [])
  ).sort((a, b) => a.localeCompare(b));
  const validAreas = new Set(input.planningHome.workspace?.links ?? []);
  const invalid = known.filter((areaName) => validAreas.size > 0 && !validAreas.has(areaName));

  return {
    known,
    unresolved: known.length === 0,
    invalid,
  };
}

export function buildActionContext(input: ActionContextInput): ActionContext {
  if (input.planningHome?.kind === 'workspace') {
    return {
      mode: 'workspace-planning',
      sourceOfTruth: 'workspace-local',
      planningArtifacts: input.artifactIds,
      linkedContext: (input.planningHome.workspace?.links ?? []).map((name) => ({ name })),
      allowedEditRoots: [],
      requiresAffectedAreaSelection: true,
      constraints: [
        '将工作区本地的规划制品视为此本地视图的兼容性上下文。',
        '当存在计划上下文时，使用计划进行持久协调。',
        '在选择明确的编辑根目录之前，将关联的仓库和文件夹视为上下文。',
        '在没有明确允许的编辑根目录时，不要进行实现编辑。',
      ],
    };
  }

  return {
    mode: 'repo-local',
    sourceOfTruth: 'repo',
    planningArtifacts: input.artifactIds,
    linkedContext: [],
    allowedEditRoots: [input.projectRoot],
    requiresAffectedAreaSelection: false,
    constraints: ['仓库本地的变更制品和实现编辑限定在此项目范围内。'],
  };
}

export function buildNextSteps(input: ChangeNextStepsInput): string[] {
  const readyArtifact = input.artifactStatuses.find((artifact) => artifact.status === 'ready');
  const steps: string[] = [];

  if (readyArtifact) {
    steps.push(
      `在编写该制品之前运行 openspec instructions ${readyArtifact.id} --change "${input.changeName}" --json。`
    );
  } else if (input.allArtifactsComplete) {
    steps.push('所有规划制品已完成；在实现之前请审查任务。');
  }

  if (input.planningHome?.kind === 'workspace') {
    if (input.affectedAreas?.unresolved) {
      steps.push('在规划继续时，在变更元数据或协调任务中确定受影响区域。');
    }
    steps.push('在实现编辑之前选择受影响区域和允许的编辑根目录。');
  }

  return steps;
}

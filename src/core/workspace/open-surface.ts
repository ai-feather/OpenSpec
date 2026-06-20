import * as nodeFs from 'node:fs';
import * as path from 'node:path';

import { FileSystemUtils } from '../../utils/file-system.js';
import {
  WorkspaceViewState,
  getWorkspaceContextInitiativeId,
  getWorkspaceCodeWorkspacePath,
  getWorkspaceCodeWorkspaceFileName,
} from './foundation.js';

const fs = nodeFs.promises;

export const WORKSPACE_GUIDANCE_START_MARKER = '<!-- OPENSPEC:WORKSPACE-GUIDANCE:START -->';
export const WORKSPACE_GUIDANCE_END_MARKER = '<!-- OPENSPEC:WORKSPACE-GUIDANCE:END -->';
export const WORKSPACE_OPEN_ROOT_FOLDER_LABEL = 'OpenSpec workspace';
export const WORKSPACE_OPEN_INITIATIVE_FOLDER_LABEL = 'Initiative context';

export const WORKSPACE_GUIDANCE_BODY = `# OpenSpec 工作区指引

此目录是一个 OpenSpec 工作区：基于上下文存储、计划、仓库和文件夹的本地工作视图。

- 使用此工作区打开协同工作的本地视图。
- 使用计划承载跨团队或跨仓库的持久化意图、决策、需求和协同上下文。
- 使用仓库本地的 OpenSpec 变更承载由某个仓库或团队拥有的实施计划。
- 使用链接的仓库和文件夹检查上下文、了解归属关系，并在拥有该工作的位置进行编辑。
- 保持工作区本地文件专注于本地路径、打开方式状态、智能体设置及其他机器相关的视图状态。
- 使用 OpenSpec 工作区命令代替手动编辑 \`.openspec-workspace/view.yaml\`。
- 如果此工作区包含旧版或 Beta 阶段的工作区级规划文件，请将其视为兼容上下文，除非用户明确要求使用该 Beta 流程。`;

export interface WorkspaceOpenResolvedContext {
  contextStore: {
    id: string;
    root: string;
  };
  initiative: {
    id: string;
    title: string;
    root: string;
    metadataPath: string;
    storePath: string;
  };
}

export interface WorkspaceOpenLink {
  name: string;
  path: string;
}

export interface WorkspaceSkippedOpenLink {
  name: string;
  path: string | null;
  reason: 'missing-local-path' | 'path-missing';
}

export interface WorkspaceOpenSurfaceLinks {
  links: WorkspaceOpenLink[];
  skipped: WorkspaceSkippedOpenLink[];
}

export interface WorkspaceOpenSurfaceGeneration {
  agentsPath: string;
  codeWorkspacePath: string;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    return (await fs.stat(filePath)).isFile();
  } catch {
    return false;
  }
}

async function directoryExists(dirPath: string): Promise<boolean> {
  try {
    return (await fs.stat(dirPath)).isDirectory();
  } catch {
    return false;
  }
}

function formatGuidancePathList(items: Array<{ label: string; path: string }>): string {
  if (items.length === 0) {
    return '- 尚未选择。';
  }

  return items.map((item) => `- ${item.label}: ${item.path}`).join('\n');
}

function buildWorkspaceContextGuidance(
  viewState: WorkspaceViewState,
  resolvedContext?: WorkspaceOpenResolvedContext | null
): string {
  const linkedRoots = Object.entries(viewState.links)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, linkPath]) => ({ label: name, path: linkPath }));

  if (!viewState.context) {
    return `## 本地视图

此工作区未绑定到计划。它仍然是所选仓库或文件夹的一等本地视图。

## 链接的实施上下文

${formatGuidancePathList(linkedRoots)}`;
  }

  const storedContextSelector = viewState.context.store.selector;
  const storedContextStore = viewState.context
    ? storedContextSelector?.kind === 'path'
      ? `${viewState.context.store.id} via ${storedContextSelector.path}`
      : viewState.context.store.id
    : null;
  const storedInitiativeId = viewState.context
    ? getWorkspaceContextInitiativeId(viewState.context)
    : null;
  const contextLines = resolvedContext
    ? [
        `- 上下文存储：${resolvedContext.contextStore.id} (${resolvedContext.contextStore.root})`,
        `- 计划：${resolvedContext.initiative.id} (${resolvedContext.initiative.root})`,
        `- 计划标题：${resolvedContext.initiative.title}`,
        `- 计划元数据：${resolvedContext.initiative.metadataPath}`,
        '- 更广泛的上下文可能存在于上下文存储中，但此工作区默认打开所选计划。',
      ].join('\n')
    : [
        `- 上下文存储：${storedContextStore}`,
        `- 计划：${storedInitiativeId}`,
        '- 运行 `openspec workspace open --json` 刷新此视图的已解析本地路径。',
      ].join('\n');

  return `## 所选计划上下文

${contextLines}

## 建议编辑边界

- 将计划和上下文存储文件视为共享协同上下文。
- 当用户已选择链接的仓库和文件夹时，将其视为本地实施上下文。
- 这些边界在当前 OpenSpec 版本中为建议性边界；编辑时请结合判断和仓库归属。

## 链接的实施上下文

${formatGuidancePathList(linkedRoots)}`;
}

export function buildWorkspaceGuidanceBlock(
  viewState?: WorkspaceViewState,
  resolvedContext?: WorkspaceOpenResolvedContext | null
): string {
  const contextGuidance =
    viewState
      ? `\n\n${buildWorkspaceContextGuidance(viewState, resolvedContext)}`
      : '';

  return `${WORKSPACE_GUIDANCE_START_MARKER}
${WORKSPACE_GUIDANCE_BODY}${contextGuidance}
${WORKSPACE_GUIDANCE_END_MARKER}`;
}

export function applyWorkspaceGuidanceBlock(
  existingContent: string,
  viewState?: WorkspaceViewState,
  resolvedContext?: WorkspaceOpenResolvedContext | null
): string {
  const block = buildWorkspaceGuidanceBlock(viewState, resolvedContext);
  const startIndex = existingContent.indexOf(WORKSPACE_GUIDANCE_START_MARKER);
  const endIndex = existingContent.indexOf(WORKSPACE_GUIDANCE_END_MARKER);

  if (startIndex !== -1 || endIndex !== -1) {
    if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) {
      throw new Error('AGENTS.md 中 OpenSpec 工作区指引标记状态无效。');
    }

    const before = existingContent.slice(0, startIndex).trimEnd();
    const after = existingContent
      .slice(endIndex + WORKSPACE_GUIDANCE_END_MARKER.length)
      .trimStart();
    const prefix = before.length > 0 ? `${before}\n\n` : '';
    const suffix = after.length > 0 ? `\n\n${after.trimEnd()}\n` : '\n';
    return `${prefix}${block}${suffix}`;
  }

  if (existingContent.trim().length === 0) {
    return `${block}\n`;
  }

  return `${existingContent.trimEnd()}\n\n${block}\n`;
}

export function buildWorkspaceCodeWorkspaceContent(
  links: WorkspaceOpenLink[],
  resolvedContext?: WorkspaceOpenResolvedContext | null
): string {
  const folders = [
    ...links.map((link) => ({
      name: link.name,
      path: link.path,
    })),
    ...(resolvedContext
      ? [
          {
            name: WORKSPACE_OPEN_INITIATIVE_FOLDER_LABEL,
            path: resolvedContext.initiative.root,
          },
        ]
      : []),
    {
      name: WORKSPACE_OPEN_ROOT_FOLDER_LABEL,
      path: '.',
    },
  ];

  return `${JSON.stringify({ folders }, null, 2)}\n`;
}

export async function writeWorkspaceCodeWorkspaceFile(
  codeWorkspacePath: string,
  links: WorkspaceOpenLink[],
  resolvedContext?: WorkspaceOpenResolvedContext | null
): Promise<void> {
  await FileSystemUtils.writeFile(
    codeWorkspacePath,
    buildWorkspaceCodeWorkspaceContent(links, resolvedContext)
  );
}

export async function resolveWorkspaceOpenLinks(
  viewState: WorkspaceViewState
): Promise<WorkspaceOpenSurfaceLinks> {
  const links: WorkspaceOpenLink[] = [];
  const skipped: WorkspaceSkippedOpenLink[] = [];

  for (const linkName of Object.keys(viewState.links).sort((a, b) => a.localeCompare(b))) {
    const localPath = viewState.links[linkName] ?? null;

    if (!localPath) {
      skipped.push({
        name: linkName,
        path: null,
        reason: 'missing-local-path',
      });
      continue;
    }

    if (!(await directoryExists(localPath))) {
      skipped.push({
        name: linkName,
        path: localPath,
        reason: 'path-missing',
      });
      continue;
    }

    links.push({
      name: linkName,
      path: localPath,
    });
  }

  return { links, skipped };
}

async function syncWorkspaceGuidance(
  workspaceRoot: string,
  viewState: WorkspaceViewState,
  resolvedContext?: WorkspaceOpenResolvedContext | null
): Promise<string> {
  const agentsPath = path.join(workspaceRoot, 'AGENTS.md');
  const existingContent = (await fileExists(agentsPath))
    ? await fs.readFile(agentsPath, 'utf-8')
    : '';

  await FileSystemUtils.writeFile(
    agentsPath,
    applyWorkspaceGuidanceBlock(existingContent, viewState, resolvedContext)
  );

  return agentsPath;
}

async function syncWorkspaceCodeWorkspace(
  workspaceRoot: string,
  viewState: WorkspaceViewState,
  links: WorkspaceOpenLink[],
  resolvedContext?: WorkspaceOpenResolvedContext | null
): Promise<string> {
  const codeWorkspacePath = getWorkspaceCodeWorkspacePath(workspaceRoot, viewState.name);
  await writeWorkspaceCodeWorkspaceFile(codeWorkspacePath, links, resolvedContext);

  return codeWorkspacePath;
}

async function cleanupLegacyWorkspaceIgnoreRules(
  workspaceRoot: string,
  workspaceName: string
): Promise<void> {
  const gitignorePath = path.join(workspaceRoot, '.gitignore');

  if (!(await fileExists(gitignorePath))) {
    return;
  }

  const legacyGeneratedPattern = getWorkspaceCodeWorkspaceFileName(workspaceName);
  const existingContent = await fs.readFile(gitignorePath, 'utf-8');
  const existingLines = existingContent.split(/\r?\n/u);
  const nonEmptyLines = existingLines.filter((line) => line.trim().length > 0);
  const isPureLegacyGeneratedFile =
    nonEmptyLines.length === 1 && nonEmptyLines[0]?.trim() === legacyGeneratedPattern;

  if (!isPureLegacyGeneratedFile) {
    return;
  }

  await fs.rm(gitignorePath, { force: true });
}

export async function syncWorkspaceOpenSurface(
  workspaceRoot: string,
  viewState: WorkspaceViewState,
  resolvedContext?: WorkspaceOpenResolvedContext | null
): Promise<WorkspaceOpenSurfaceLinks & { generated: WorkspaceOpenSurfaceGeneration }> {
  const openLinks = await resolveWorkspaceOpenLinks(viewState);
  const agentsPath = await syncWorkspaceGuidance(
    workspaceRoot,
    viewState,
    resolvedContext
  );
  const codeWorkspacePath = await syncWorkspaceCodeWorkspace(
    workspaceRoot,
    viewState,
    openLinks.links,
    resolvedContext
  );

  await cleanupLegacyWorkspaceIgnoreRules(workspaceRoot, viewState.name);

  return {
    ...openLinks,
    generated: {
      agentsPath,
      codeWorkspacePath,
    },
  };
}

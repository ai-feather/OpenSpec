import * as nodeFs from 'node:fs';
import * as path from 'node:path';

import {
  WorkspacePreferredOpener,
  WorkspaceRegistryEntry,
  WorkspaceContextState,
  WorkspaceViewState,
  getWorkspaceContextInitiativeId,
  getWorkspaceContextStoreId,
  getManagedWorkspaceRoot,
  hasWorkspaceSkillProfileDrift,
  getWorkspaceChangesDir,
  getWorkspaceViewStatePath,
  isWorkspaceRoot,
  listKnownWorkspaceEntries,
  parseWorkspaceSetupLinkInput,
  readWorkspaceViewState,
  syncWorkspaceOpenSurface,
  validateWorkspaceLinkName,
  validateWorkspaceName,
  writeWorkspaceViewState,
} from '../../core/workspace/index.js';
import {
  formatContextStoreBinding,
  sameContextStoreBinding,
} from '../../core/context-store/index.js';
import { FileSystemUtils } from '../../utils/file-system.js';
import {
  SelectedWorkspace,
  WorkspaceCliError,
  WorkspaceContextOutput,
  WorkspaceLinkMutationPayload,
  WorkspaceLinkOutput,
  WorkspaceListOutput,
  WorkspaceOutput,
  WorkspaceStatus,
  asErrorMessage,
  makeStatus,
} from './types.js';
import { collectWorkspaceContextStatuses } from './context-status.js';

const fs = nodeFs.promises;

export async function directoryExists(dirPath: string): Promise<boolean> {
  try {
    return (await fs.stat(dirPath)).isDirectory();
  } catch {
    return false;
  }
}

function normalizeExistingPathForStorage(existingPath: string): string {
  return FileSystemUtils.canonicalizeExistingPath(existingPath);
}

export async function resolveExistingDirectory(
  inputPath: string,
  cwd = process.cwd()
): Promise<string> {
  if (inputPath.length === 0) {
    throw new WorkspaceCliError('仓库或文件夹路径不能为空。', 'linked_path_empty', {
      target: 'link.path',
      fix: '选择一个现有的仓库或文件夹路径。',
    });
  }

  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(cwd, inputPath);

  if (!(await directoryExists(resolvedPath))) {
    throw new WorkspaceCliError(
      `路径 '${inputPath}' 不是现有文件夹。`,
      'linked_path_missing',
      {
        target: 'link.path',
        fix: '选择一个现有的仓库或文件夹路径。',
      }
    );
  }

  return normalizeExistingPathForStorage(resolvedPath);
}

export function inferLinkName(absolutePath: string): string {
  return path.basename(absolutePath);
}

function normalizeLinksForOutput(
  viewState: WorkspaceViewState
): WorkspaceLinkOutput[] {
  return Object.keys(viewState.links)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({
      name,
      path: viewState.links[name] ?? null,
      status: [],
    }));
}

function workspaceContextToOutput(
  context: WorkspaceContextState | null
): WorkspaceContextOutput | null {
  if (!context) {
    return null;
  }

  return {
    store: getWorkspaceContextStoreId(context),
    initiative: getWorkspaceContextInitiativeId(context),
    store_selector: context.store.selector,
  };
}

function formatDuplicateLinkMessage(
  linkName: string,
  existingPath: string | null,
  replacementPath: string
): string {
  return [
    `无法使用链接名 '${linkName}'，因为另一个链接已使用该名称。`,
    '现有链接:',
    `  ${linkName} -> ${existingPath ?? '(无本地路径记录)'}`,
    '',
    '选择一个不同的链接名:',
    `  openspec workspace link archived-${linkName} ${replacementPath}`,
    '',
    '如果您想更改现有链接的路径:',
    `  openspec workspace relink ${linkName} ${replacementPath}`,
  ].join('\n');
}

function duplicateLinkError(
  linkName: string,
  existingPath: string | null,
  replacementPath: string
): WorkspaceCliError {
  return new WorkspaceCliError(
    formatDuplicateLinkMessage(linkName, existingPath, replacementPath),
    'duplicate_link_name',
    {
      target: `links.${linkName}`,
      fix: `选择一个不同的链接名，或运行 'openspec workspace relink ${linkName} ${replacementPath}'。`,
    }
  );
}

function hasWorkspaceLink(
  links: Record<string, string | null>,
  linkName: string
): boolean {
  return Object.prototype.hasOwnProperty.call(links, linkName);
}

function duplicateSetupLinkError(
  linkName: string,
  existingPath: string,
  replacementPath: string
): WorkspaceCliError {
  return new WorkspaceCliError(
    [
      `无法使用链接名 '${linkName}'，因为另一个设置链接已使用该名称。`,
      '现有链接:',
      `  ${linkName} -> ${existingPath}`,
      '',
      '使用显式的 --link <name>=<path> 值并指定不同的名称。',
    ].join('\n'),
    'duplicate_link_name',
    {
      target: `links.${linkName}`,
      fix: `使用显式的 --link ${linkName}-alt=${replacementPath} 并指定不同的链接名。`,
    }
  );
}

export function validateWorkspaceNameForSetup(name: string): string {
  try {
    return validateWorkspaceName(name);
  } catch {
    throw new WorkspaceCliError(
      '工作区名必须为 kebab-case 格式，使用小写字母、数字和单连字符分隔符。',
      'invalid_workspace_name',
      {
        target: 'workspace.name',
      }
    );
  }
}

export function validateLinkNameForCommand(name: string): string {
  try {
    return validateWorkspaceLinkName(name);
  } catch (error) {
    throw new WorkspaceCliError(asErrorMessage(error), 'invalid_link_name', {
      target: 'link.name',
    });
  }
}

function localStateInvalidStatus(error: unknown): WorkspaceStatus {
  return makeStatus(
    'error',
    'workspace_local_state_invalid',
    `机器本地路径无法读取: ${asErrorMessage(error)}`,
    {
      target: 'workspace.local_state',
      fix: '修复 .openspec-workspace/view.yaml，然后对受影响的链接运行 openspec workspace relink <name> <path>。',
    }
  );
}

function workspaceSkillDriftStatus(workspaceName: string): WorkspaceStatus {
  return makeStatus(
    'warning',
    'workspace_skills_out_of_sync',
    '工作区本地智能体技能与活动全局配置方案不同步。',
    {
      target: 'workspace.skills',
      fix: `openspec workspace update --workspace ${workspaceName}`,
    }
  );
}

function appendWorkspaceSkillDriftStatus(
  statuses: WorkspaceStatus[],
  workspaceName: string,
  viewState: WorkspaceViewState | null
): void {
  if (hasWorkspaceSkillProfileDrift(viewState)) {
    statuses.push(workspaceSkillDriftStatus(workspaceName));
  }
}

export async function createManagedWorkspace(
  name: string,
  links: Record<string, string>,
  preferredOpener?: WorkspacePreferredOpener,
  context: WorkspaceContextState | null = null,
  tools?: string[]
): Promise<WorkspaceOutput> {
  const workspaceName = validateWorkspaceNameForSetup(name);
  const targetWorkspaceRoot = getManagedWorkspaceRoot(workspaceName);
  let workspaceRoot = targetWorkspaceRoot;

  if (await directoryExists(targetWorkspaceRoot)) {
    throw new WorkspaceCliError(
      `工作区 '${workspaceName}' 已存在于 ${targetWorkspaceRoot}。`,
      'workspace_already_exists',
      {
        target: 'workspace.name',
      }
    );
  }

  let createdWorkspaceRoot = false;

  try {
    await FileSystemUtils.createDirectory(path.dirname(targetWorkspaceRoot));
    await fs.mkdir(targetWorkspaceRoot);
    createdWorkspaceRoot = true;
    workspaceRoot = FileSystemUtils.canonicalizeExistingPath(targetWorkspaceRoot);
    const viewState: WorkspaceViewState = {
      version: 1,
      name: workspaceName,
      context,
      links,
      ...(preferredOpener ? { preferred_opener: preferredOpener } : {}),
      ...(tools ? { tools } : {}),
    };
    await writeWorkspaceViewState(workspaceRoot, viewState);
    await syncWorkspaceOpenSurface(workspaceRoot, viewState);
  } catch (error) {
    if (createdWorkspaceRoot) {
      try {
        await fs.rm(targetWorkspaceRoot, { recursive: true, force: true });
      } catch {
        // 保留原始创建失败信息；调用方可以重试或检查路径。
      }
    }

    throw new WorkspaceCliError(
      `无法创建工作区 '${workspaceName}': ${asErrorMessage(error)}`,
      'workspace_create_failed',
      {
        target: 'workspace.root',
      }
    );
  }

  return {
    name: workspaceName,
    root: workspaceRoot,
    planning_path: getWorkspaceChangesDir(workspaceRoot),
    state_path: getWorkspaceViewStatePath(workspaceRoot),
    context: workspaceContextToOutput(context),
    links: Object.entries(links)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([linkName, linkPath]) => ({
        name: linkName,
        path: linkPath,
        status: [],
      })),
    status: [],
  };
}

export async function parseSetupLinks(
  linkInputs: string[] | undefined
): Promise<Record<string, string>> {
  const links: Record<string, string> = {};

  for (const rawLink of linkInputs ?? []) {
    const parsed = await parseWorkspaceSetupLinkInput(rawLink);
    const resolvedPath = await resolveExistingDirectory(parsed.pathInput);
    const linkName = validateLinkNameForCommand(parsed.name ?? inferLinkName(resolvedPath));

    if (links[linkName]) {
      throw duplicateSetupLinkError(linkName, links[linkName], resolvedPath);
    }

    links[linkName] = resolvedPath;
  }

  return links;
}

export async function loadWorkspaceForList(
  entry: WorkspaceRegistryEntry
): Promise<WorkspaceListOutput> {
  const workspaceStatus: WorkspaceStatus[] = [];

  if (!(await directoryExists(entry.workspaceRoot)) || !(await isWorkspaceRoot(entry.workspaceRoot))) {
    return {
      name: entry.name,
      root: entry.workspaceRoot,
      context: null,
      links: [],
      status: [
        makeStatus('error', 'workspace_root_missing', '工作区位置不存在。', {
          target: 'workspace.root',
          fix: '移除或修复本地工作区视图。',
        }),
      ],
    };
  }

  let viewState: WorkspaceViewState;

  try {
    viewState = await readWorkspaceViewState(entry.workspaceRoot);
  } catch (error) {
    return {
      name: entry.name,
      root: entry.workspaceRoot,
      context: null,
      links: [],
      status: [
        makeStatus(
          'error',
          'workspace_state_invalid',
          `工作区状态无法读取: ${asErrorMessage(error)}`,
          {
            target: 'workspace.root',
            fix: '在使用此工作区之前修复工作区状态文件。',
          }
        ),
      ],
    };
  }

  appendWorkspaceSkillDriftStatus(workspaceStatus, viewState.name, viewState);
  workspaceStatus.push(...(await collectWorkspaceContextStatuses(viewState.context)));

  return {
    name: viewState.name,
    root: entry.workspaceRoot,
    context: workspaceContextToOutput(viewState.context),
    links: normalizeLinksForOutput(viewState),
    status: workspaceStatus,
  };
}

export async function loadWorkspaceForDoctor(
  selected: SelectedWorkspace
): Promise<{ workspace: WorkspaceOutput; status: WorkspaceStatus[] }> {
  const commandStatus = [...selected.status];
  const workspaceStatus: WorkspaceStatus[] = [];
  const planningPath = getWorkspaceChangesDir(selected.root);

  if (!(await directoryExists(selected.root)) || !(await isWorkspaceRoot(selected.root))) {
    return {
      workspace: {
        name: selected.name,
        root: selected.root,
        planning_path: planningPath,
        state_path: getWorkspaceViewStatePath(selected.root),
        context: null,
        links: [],
        status: [
          makeStatus(
            'error',
            'selected_workspace_root_missing',
            '所选工作区位置不存在或不是有效的工作区。',
            {
              target: 'workspace.root',
              fix: '修复本地工作区视图或选择另一个工作区。',
            }
          ),
        ],
      },
      status: commandStatus,
    };
  }

  let viewState: WorkspaceViewState;

  try {
    viewState = await readWorkspaceViewState(selected.root);
  } catch (error) {
    return {
      workspace: {
        name: selected.name,
        root: selected.root,
        planning_path: planningPath,
        state_path: getWorkspaceViewStatePath(selected.root),
        context: null,
        links: [],
        status: [
          makeStatus(
            'error',
            'workspace_state_invalid',
            `工作区状态无法读取: ${asErrorMessage(error)}`,
            {
              target: 'workspace.root',
              fix: '在使用此工作区之前修复 .openspec-workspace/view.yaml。',
            }
          ),
        ],
      },
      status: commandStatus,
    };
  }

  appendWorkspaceSkillDriftStatus(workspaceStatus, viewState.name, viewState);
  workspaceStatus.push(...(await collectWorkspaceContextStatuses(viewState.context)));

  const linkNames = Object.keys(viewState.links).sort((a, b) => a.localeCompare(b));
  const links: WorkspaceLinkOutput[] = [];

  for (const linkName of linkNames) {
    const linkStatus: WorkspaceStatus[] = [];
    const localPath = viewState.links[linkName] ?? null;
    let repoSpecsPath: string | null = null;

    if (!localPath) {
      linkStatus.push(
        makeStatus(
          'error',
          'linked_path_missing_from_local_state',
          '共享链接在此机器上没有本地路径。',
          {
            target: `links.${linkName}.path`,
            fix: `openspec workspace relink ${linkName} /path/to/${linkName}`,
          }
        )
      );
    }

    if (localPath) {
      if (await directoryExists(localPath)) {
        const candidateSpecsPath = path.join(localPath, 'openspec', 'specs');
        repoSpecsPath = (await directoryExists(candidateSpecsPath)) ? candidateSpecsPath : null;
      } else {
        linkStatus.push(
          makeStatus('error', 'linked_path_missing', '链接路径不存在。', {
            target: `links.${linkName}.path`,
            fix: `openspec workspace relink ${linkName} /path/to/${linkName}`,
          })
        );
      }
    }

    links.push({
      name: linkName,
      path: localPath,
      repo_specs_path: repoSpecsPath,
      status: linkStatus,
    });
  }

  return {
    workspace: {
      name: viewState.name,
      root: selected.root,
      planning_path: planningPath,
      state_path: getWorkspaceViewStatePath(selected.root),
      context: workspaceContextToOutput(viewState.context),
      links,
      status: workspaceStatus,
    },
    status: commandStatus,
  };
}

async function readWorkspaceViewForMutation(selected: SelectedWorkspace): Promise<WorkspaceViewState> {
  if (!(await directoryExists(selected.root)) || !(await isWorkspaceRoot(selected.root))) {
    throw new WorkspaceCliError(
      `工作区位置不存在 '${selected.name}': ${selected.root}`,
      'selected_workspace_root_missing',
      {
        target: 'workspace.root',
        fix: '运行 openspec workspace list 查看已知工作区。',
      }
    );
  }

  try {
    return await readWorkspaceViewState(selected.root);
  } catch (error) {
    throw new WorkspaceCliError(
      `工作区状态无法读取: ${asErrorMessage(error)}`,
      'workspace_state_invalid',
      {
        target: 'workspace.state',
        fix: '在使用此工作区之前修复 .openspec-workspace/view.yaml。',
      }
    );
  }
}

export async function readWorkspaceForMutation(
  selected: SelectedWorkspace
): Promise<WorkspaceViewState> {
  return readWorkspaceViewForMutation(selected);
}

function buildLinkMutationPayload(
  selected: SelectedWorkspace,
  viewState: WorkspaceViewState,
  linkName: string,
  linkPath: string
): WorkspaceLinkMutationPayload {
  return {
    workspace: {
      name: viewState.name,
      root: selected.root,
      planning_path: getWorkspaceChangesDir(selected.root),
      state_path: getWorkspaceViewStatePath(selected.root),
      context: workspaceContextToOutput(viewState.context),
      links: normalizeLinksForOutput(viewState),
      status: [],
    },
    link: {
      name: linkName,
      path: linkPath,
      status: [],
    },
    status: selected.status,
  };
}

export async function addWorkspaceLink(
  selected: SelectedWorkspace,
  nameOrPath: string,
  linkPath?: string
): Promise<WorkspaceLinkMutationPayload> {
  const explicitName = linkPath ? nameOrPath : undefined;
  const pathInput = linkPath ?? nameOrPath;
  const resolvedPath = await resolveExistingDirectory(pathInput);
  const linkName = validateLinkNameForCommand(explicitName ?? inferLinkName(resolvedPath));
  const viewState = await readWorkspaceViewForMutation(selected);

  if (hasWorkspaceLink(viewState.links, linkName)) {
    throw duplicateLinkError(linkName, viewState.links[linkName] ?? null, resolvedPath);
  }

  const updatedViewState: WorkspaceViewState = {
    ...viewState,
    links: {
      ...viewState.links,
      [linkName]: resolvedPath,
    },
  };
  await writeWorkspaceViewState(selected.root, updatedViewState);
  await syncWorkspaceOpenSurface(selected.root, updatedViewState);

  return buildLinkMutationPayload(
    selected,
    updatedViewState,
    linkName,
    resolvedPath
  );
}

export async function updateWorkspaceLink(
  selected: SelectedWorkspace,
  linkNameInput: string,
  linkPath: string
): Promise<WorkspaceLinkMutationPayload> {
  const linkName = validateLinkNameForCommand(linkNameInput);
  const resolvedPath = await resolveExistingDirectory(linkPath);
  const viewState = await readWorkspaceViewForMutation(selected);

  if (!hasWorkspaceLink(viewState.links, linkName)) {
    throw new WorkspaceCliError(`未知的工作区链接 '${linkName}'。`, 'unknown_link_name', {
      target: `links.${linkName}`,
      fix: '运行 openspec workspace doctor 查看链接的仓库或文件夹。',
    });
  }

  const updatedViewState: WorkspaceViewState = {
    ...viewState,
    links: {
      ...viewState.links,
      [linkName]: resolvedPath,
    },
  };
  await writeWorkspaceViewState(selected.root, updatedViewState);
  await syncWorkspaceOpenSurface(selected.root, updatedViewState);

  return buildLinkMutationPayload(selected, updatedViewState, linkName, resolvedPath);
}

function sameWorkspaceContext(
  left: WorkspaceContextState | null,
  right: WorkspaceContextState
): boolean {
  return (
    left !== null &&
    sameContextStoreBinding(left.store, right.store) &&
    getWorkspaceContextInitiativeId(left) === getWorkspaceContextInitiativeId(right)
  );
}

function formatWorkspaceContext(context: WorkspaceContextState | null): string {
  return context
    ? `${formatContextStoreBinding(context.store)}/${getWorkspaceContextInitiativeId(context)}`
    : '无计划上下文';
}

export function deriveWorkspaceNameForInitiative(initiativeId: string): string {
  return validateWorkspaceNameForSetup(initiativeId);
}

async function readExistingManagedWorkspaceView(
  workspaceName: string
): Promise<{ root: string; state: WorkspaceViewState } | null> {
  const workspaceRoot = getManagedWorkspaceRoot(workspaceName);

  if (!(await directoryExists(workspaceRoot))) {
    return null;
  }

  if (!(await isWorkspaceRoot(workspaceRoot))) {
    throw new WorkspaceCliError(
      `工作区名 '${workspaceName}' 与非工作区目录冲突，位于 ${workspaceRoot}。`,
      'workspace_name_collision',
      {
        target: 'workspace.name',
        fix: '选择一个明确的未使用工作区名。',
      }
    );
  }

  return {
    root: workspaceRoot,
    state: await readWorkspaceViewState(workspaceRoot),
  };
}

function selectedWorkspaceFromManagedView(
  root: string,
  state: WorkspaceViewState
): SelectedWorkspace {
  return {
    name: state.name,
    root,
    status: [],
    unregisteredCurrentWorkspace: false,
  };
}

export async function selectOrCreateWorkspaceForInitiativeOpen(input: {
  workspaceName?: string;
  context: WorkspaceContextState;
  preferredOpener?: WorkspacePreferredOpener;
  linksForNewWorkspace?: () => Promise<Record<string, string>>;
}): Promise<{ selected: SelectedWorkspace; created: boolean; state: WorkspaceViewState }> {
  if (input.workspaceName) {
    const workspaceName = validateWorkspaceNameForSetup(input.workspaceName);
    const existing = await readExistingManagedWorkspaceView(workspaceName);

    if (!existing) {
      const links = input.linksForNewWorkspace ? await input.linksForNewWorkspace() : {};
      const workspace = await createManagedWorkspace(
        workspaceName,
        links,
        input.preferredOpener,
        input.context
      );
      return {
        selected: {
          name: workspace.name,
          root: workspace.root,
          status: [],
          unregisteredCurrentWorkspace: false,
        },
        created: true,
        state: await readWorkspaceViewState(workspace.root),
      };
    }

    if (sameWorkspaceContext(existing.state.context, input.context)) {
      return {
        selected: selectedWorkspaceFromManagedView(existing.root, existing.state),
        created: false,
        state: existing.state,
      };
    }

    if (!existing.state.context) {
      throw new WorkspaceCliError(
        `工作区 '${workspaceName}' 未绑定到计划。`,
        'workspace_context_bind_required',
        {
          target: 'workspace.context',
          fix: '为此计划选择一个新的工作区名，或使用未来的工作区重绑/更新界面。',
        }
      );
    }

    throw new WorkspaceCliError(
      `工作区 '${workspaceName}' 已绑定到 ${formatWorkspaceContext(existing.state.context)}。`,
      'workspace_context_conflict',
      {
        target: 'workspace.context',
        fix: '选择不同的工作区名，或打开已绑定到此工作区的计划。',
      }
    );
  }

  const matches: Array<{ root: string; state: WorkspaceViewState }> = [];

  for (const entry of await listKnownWorkspaceEntries()) {
    try {
      const state = await readWorkspaceViewState(entry.workspaceRoot);
      if (sameWorkspaceContext(state.context, input.context)) {
        matches.push({ root: entry.workspaceRoot, state });
      }
    } catch {
      // 损坏的工作区由 list/doctor 暴露；计划打开不应
      // 猜测无法读取的本地视图记录。
    }
  }

  if (matches.length === 1) {
    const [match] = matches;
    return {
      selected: selectedWorkspaceFromManagedView(match.root, match.state),
      created: false,
      state: match.state,
    };
  }

  if (matches.length > 1) {
    const names = matches.map((match) => match.state.name).sort((a, b) => a.localeCompare(b));
    throw new WorkspaceCliError(
      `多个工作区已绑定到 ${formatWorkspaceContext(input.context)}: ${names.join(', ')}。`,
      'workspace_initiative_selection_ambiguous',
      {
        target: 'workspace.name',
        fix: '使用显式的工作区名重试。',
      }
    );
  }

  const derivedName = deriveWorkspaceNameForInitiative(getWorkspaceContextInitiativeId(input.context));
  const existingDerived = await readExistingManagedWorkspaceView(derivedName);

  if (existingDerived) {
    if (sameWorkspaceContext(existingDerived.state.context, input.context)) {
      return {
        selected: selectedWorkspaceFromManagedView(existingDerived.root, existingDerived.state),
        created: false,
        state: existingDerived.state,
      };
    }

    throw new WorkspaceCliError(
      `默认工作区名 '${derivedName}' 已被具有 ${formatWorkspaceContext(existingDerived.state.context)} 的工作区使用。`,
      'workspace_name_collision',
      {
        target: 'workspace.name',
        fix: `使用显式的工作区名重试: openspec workspace open <name> --initiative ${getWorkspaceContextStoreId(input.context)}/${getWorkspaceContextInitiativeId(input.context)}`,
      }
    );
  }

  const workspace = await createManagedWorkspace(
    derivedName,
    input.linksForNewWorkspace ? await input.linksForNewWorkspace() : {},
    input.preferredOpener,
    input.context
  );

  return {
    selected: {
      name: workspace.name,
      root: workspace.root,
      status: [],
      unregisteredCurrentWorkspace: false,
    },
    created: true,
    state: await readWorkspaceViewState(workspace.root),
  };
}

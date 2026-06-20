import {
  InitiativeResolutionError,
  InitiativeViewReference,
  resolveInitiativeViewReference,
  resolveSelectedInitiativeViewReference,
} from '../../core/collections/initiatives/index.js';
import {
  createPathContextStoreBinding,
  createRegisteredContextStoreBinding,
  formatContextStoreBinding,
  resolveContextStoreBinding,
  type ContextStoreBinding,
  type ContextStoreBindingWarning,
} from '../../core/context-store/index.js';
import {
  WorkspaceContextState,
  WorkspacePreferredOpener,
  WorkspaceOpenResolvedContext,
  createWorkspaceInitiativeContext,
  getWorkspaceContextInitiativeId,
  getWorkspaceOpenerLabel,
} from '../../core/workspace/index.js';
import { isInteractive, resolveNoInteractive } from '../../utils/interactive.js';
import {
  assertWorkspaceOpenerAvailable,
  buildWorkspaceOpenCommandForState,
  readWorkspaceOpenState,
  type WorkspaceOpenCommandBuildResult,
} from './open.js';
import {
  selectOrCreateWorkspaceForInitiativeOpen,
} from './operations.js';
import { selectWorkspaceOpenTarget } from './open-target-selection.js';
import {
  SelectedWorkspace,
  WorkspaceCliError,
  WorkspaceOpenOptions,
  WorkspaceStatus,
  asErrorMessage,
} from './types.js';
import {
  resolveWorkspaceOpenOpener,
  resolveWorkspaceOpenOpenerOverride,
} from './opener-selection.js';
import { promptSetupLinks } from './setup-prompts.js';

export interface PreparedWorkspaceOpen extends WorkspaceOpenCommandBuildResult {
  selected: SelectedWorkspace;
  opener: WorkspacePreferredOpener;
  initiative: InitiativeViewReference | null;
  workspaceContext: WorkspaceContextState | null;
  warnings: WorkspaceStatus[];
}

export interface WorkspaceOpenJsonPayload {
  schema_version: 1;
  workspace: {
    name: string;
    root: string;
  };
  context: {
    context_store: {
      id: string;
      root: string;
      selector?: ContextStoreBinding['selector'];
    };
    initiative: {
      id: string;
      title: string;
      root: string;
      metadata_path: string;
      store_path: string;
    };
  } | null;
  generated_files: {
    agents: string;
    code_workspace: string;
  };
  opened_roots: PreparedWorkspaceOpen['openedRoots'];
  skipped_roots: Array<{
    kind: 'link';
    name: string;
    path: string | null;
    reason: PreparedWorkspaceOpen['skipped'][number]['reason'];
  }>;
  advisory_edit_boundaries: {
    allowed_edit_roots: string[];
    coordination_roots: string[];
    enforcement: 'advisory';
  };
  opener: PreparedWorkspaceOpen['opener'] & {
    label: string;
  };
  launch: {
    attempted: true;
    status: 'succeeded';
  };
  warnings: WorkspaceStatus[];
  status: WorkspaceStatus[];
}

export function assertWorkspaceOpenSupportedOptions(options: WorkspaceOpenOptions): void {
  if (!options.initiative && (options.store || options.storePath)) {
    throw new WorkspaceCliError(
      'workspace open 仅在与 --initiative 一起使用时接受 --store 或 --store-path。',
      'workspace_open_store_without_initiative',
      {
        target: 'workspace.initiative',
        fix: '使用 openspec workspace open --initiative <id> --store <store>。',
      }
    );
  }

  if (options.prepareOnly) {
    throw new WorkspaceCliError(
      'workspace open 支持通过选定的启动器启动；预览输出保留给未来的上下文/查询界面。',
      'workspace_open_prepare_only_unsupported',
      {
        target: 'workspace.open',
        fix: '运行 openspec workspace open 并指定 --agent <tool> 或 --editor。',
      }
    );
  }

  if (options.change) {
    throw new WorkspaceCliError(
      'workspace open 目前仅支持根工作区打开；变更范围的打开属于未来的工作区变更规划。',
      'workspace_open_change_unsupported',
      {
        target: 'workspace.change',
        fix: '打开根工作区，然后通过显式的变更工作流开始实施。',
      }
    );
  }
}

function resolveOpenWorkspaceName(
  positionalName: string | undefined,
  options: WorkspaceOpenOptions
): string | undefined {
  if (positionalName && options.workspace && positionalName !== options.workspace) {
    throw new WorkspaceCliError(
      `冲突的工作区选择器：位置参数 '${positionalName}' 和 --workspace '${options.workspace}'。`,
      'workspace_selection_conflict',
      {
        target: 'workspace.name',
        fix: '使用位置参数工作区名或 --workspace 指定相同的值。',
      }
    );
  }

  return positionalName ?? options.workspace;
}

function initiativeErrorAsWorkspaceError(error: unknown): WorkspaceCliError {
  if (error instanceof InitiativeResolutionError) {
    return new WorkspaceCliError(error.message, error.code, {
      target: error.target,
      fix: error.fix,
      details: error.details,
    });
  }

  return new WorkspaceCliError(asErrorMessage(error), 'initiative_error');
}

async function resolveWorkspaceOpenInitiative(
  options: WorkspaceOpenOptions
): Promise<InitiativeViewReference | null> {
  if (!options.initiative) {
    return null;
  }

  try {
    return await resolveInitiativeViewReference(options.initiative, {
      store: options.store,
      storePath: options.storePath,
    });
  } catch (error) {
    throw initiativeErrorAsWorkspaceError(error);
  }
}

async function resolveStoredWorkspaceInitiative(
  context: WorkspaceContextState
): Promise<{ initiative: InitiativeViewReference; warnings: WorkspaceStatus[] }> {
  const initiativeId = getWorkspaceContextInitiativeId(context);

  try {
    const resolvedStore = await resolveContextStoreBinding(context.store);
    const selected = {
      id: resolvedStore.id,
      root: resolvedStore.root,
      source: resolvedStore.source,
    };
    const initiative = await resolveSelectedInitiativeViewReference(selected, initiativeId);

    return {
      initiative,
      warnings: resolvedStore.warnings.map(contextStoreBindingWarningToStatus),
    };
  } catch (error) {
    if (error instanceof InitiativeResolutionError) {
      throw initiativeErrorAsWorkspaceError(error);
    }

    throw new WorkspaceCliError(
      `工作区上下文存储 '${formatContextStoreBinding(context.store)}' 无法读取: ${asErrorMessage(error)}`,
      'workspace_context_store_unavailable',
      {
        target: 'workspace.context.store',
        fix: context.store.selector.kind === 'registry'
          ? 'openspec context-store doctor'
          : '检查 .openspec-workspace/view.yaml 中的路径。',
      }
    );
  }
}

function contextStoreBindingWarningToStatus(
  warning: ContextStoreBindingWarning
): WorkspaceStatus {
  return {
    severity: 'warning',
    code: warning.code,
    message: warning.message,
    target: warning.target ? `workspace.context.store.${warning.target}` : 'workspace.context.store',
    ...(warning.fix ? { fix: warning.fix } : {}),
  };
}

function contextStoreBindingFromInitiative(
  initiative: InitiativeViewReference
): ContextStoreBinding {
  return initiative.storeSource === 'path'
    ? createPathContextStoreBinding({
        id: initiative.store,
        path: initiative.storeRoot,
      })
    : createRegisteredContextStoreBinding(initiative.store);
}

function toWorkspaceOpenResolvedContext(
  initiative: InitiativeViewReference
): WorkspaceOpenResolvedContext {
  return {
    contextStore: {
      id: initiative.store,
      root: initiative.storeRoot,
    },
    initiative: {
      id: initiative.id,
      title: initiative.title,
      root: initiative.root,
      metadataPath: initiative.metadataPath,
      storePath: initiative.storePath,
    },
  };
}

function buildSkippedRootWarnings(
  skipped: PreparedWorkspaceOpen['skipped']
): WorkspaceStatus[] {
  return skipped.map((link) => {
    const location = link.path ?? '(无本地路径记录)';
    return {
      severity: 'warning',
      code: 'workspace_open_link_skipped',
      message: `已跳过链接的仓库或文件夹 '${link.name}'，因为 ${location} 不可用。`,
      target: `links.${link.name}.path`,
      fix: `openspec workspace relink ${link.name} /path/to/${link.name}`,
    };
  });
}

export async function prepareWorkspaceOpen(
  positionalName: string | undefined,
  options: WorkspaceOpenOptions
): Promise<PreparedWorkspaceOpen> {
  assertWorkspaceOpenSupportedOptions(options);

  const workspaceName = resolveOpenWorkspaceName(positionalName, options);
  const openerOverride = resolveWorkspaceOpenOpenerOverride(options);
  const requestedInitiative = await resolveWorkspaceOpenInitiative(options);
  const target = requestedInitiative
    ? { kind: 'initiative' as const, initiative: requestedInitiative, status: [] }
    : await selectWorkspaceOpenTarget(workspaceName, options);
  const interactiveCreate = target.kind === 'initiative'
    && !options.json
    && !resolveNoInteractive(options)
    && isInteractive(options);

  const baseSelected = target.kind === 'initiative'
    ? (
        await selectOrCreateWorkspaceForInitiativeOpen({
          workspaceName,
          context: createWorkspaceInitiativeContext(
            contextStoreBindingFromInitiative(target.initiative),
            target.initiative.id
          ),
          preferredOpener: openerOverride,
          linksForNewWorkspace: interactiveCreate
            ? () => promptSetupLinks({
                heading: '为此工作区链接仓库或文件夹',
                intro: '选择打开此计划时要包含的本地仓库或文件夹，或者暂时创建不带链接的视图。',
                allowEmpty: true,
                emptyName: '不链接仓库直接创建',
                emptyShort: '不链接直接创建',
                emptyDescription: '创建本地工作区视图，稍后再添加仓库或文件夹',
                finishName: '创建并打开工作区',
                finishShort: '创建并打开',
                finishDescription: '创建本地工作区视图并继续打开',
              })
            : undefined,
        })
      ).selected
    : target.selected;
  const selected: SelectedWorkspace = {
    ...baseSelected,
    status: [...baseSelected.status, ...target.status],
  };

  const state = await readWorkspaceOpenState(selected);
  const stored = target.kind === 'workspace' && state.viewState.context
    ? await resolveStoredWorkspaceInitiative(state.viewState.context)
    : null;
  const initiative = target.kind === 'initiative' ? target.initiative : stored?.initiative ?? null;
  const resolvedContext = initiative ? toWorkspaceOpenResolvedContext(initiative) : null;
  const opener = await resolveWorkspaceOpenOpener(state.viewState, options);

  assertWorkspaceOpenerAvailable(opener, state.codeWorkspacePath);

  const buildResult = await buildWorkspaceOpenCommandForState(
    opener,
    selected.root,
    state,
    resolvedContext
  );

  return {
    ...buildResult,
    selected,
    opener,
    initiative,
    workspaceContext: state.viewState.context,
    warnings: [
      ...selected.status,
      ...(stored?.warnings ?? []),
      ...buildSkippedRootWarnings(buildResult.skipped),
    ],
  };
}

export function buildWorkspaceOpenJsonPayload(
  prepared: PreparedWorkspaceOpen
): WorkspaceOpenJsonPayload {
  const linkedEditRoots = prepared.openedRoots
    .filter((root) => root.kind === 'link')
    .map((root) => root.path);

  return {
    schema_version: 1,
    workspace: {
      name: prepared.selected.name,
      root: prepared.selected.root,
    },
    context: prepared.initiative
      ? {
          context_store: {
            id: prepared.initiative.store,
            root: prepared.initiative.storeRoot,
            ...(prepared.workspaceContext
              ? { selector: prepared.workspaceContext.store.selector }
              : {}),
          },
          initiative: {
            id: prepared.initiative.id,
            title: prepared.initiative.title,
            root: prepared.initiative.root,
            metadata_path: prepared.initiative.metadataPath,
            store_path: prepared.initiative.storePath,
          },
        }
      : null,
    generated_files: {
      agents: prepared.generated.agentsPath,
      code_workspace: prepared.generated.codeWorkspacePath,
    },
    opened_roots: prepared.openedRoots,
    skipped_roots: prepared.skipped.map((link) => ({
      kind: 'link',
      name: link.name,
      path: link.path,
      reason: link.reason,
    })),
    advisory_edit_boundaries: {
      allowed_edit_roots: linkedEditRoots,
      coordination_roots: prepared.initiative ? [prepared.initiative.root] : [],
      enforcement: 'advisory',
    },
    opener: {
      ...prepared.opener,
      label: getWorkspaceOpenerLabel(prepared.opener),
    },
    launch: {
      attempted: true,
      status: 'succeeded',
    },
    warnings: prepared.warnings,
    status: [],
  };
}

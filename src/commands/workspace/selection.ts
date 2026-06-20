import {
  findWorkspaceRoot,
  listKnownWorkspaceEntries,
  readWorkspaceViewState,
  type WorkspaceRegistryEntry,
} from '../../core/workspace/index.js';
import { FileSystemUtils } from '../../utils/file-system.js';
import { isInteractive, resolveNoInteractive } from '../../utils/interactive.js';
import { validateWorkspaceNameForSetup } from './operations.js';
import {
  SelectedWorkspace,
  WorkspaceCliError,
  WorkspaceSelectionOptions,
  WorkspaceStatus,
  makeStatus,
} from './types.js';

function normalizeRegistryRootForComparison(workspaceRoot: string): string {
  try {
    return FileSystemUtils.canonicalizeExistingPath(workspaceRoot);
  } catch {
    return workspaceRoot;
  }
}

function workspaceNotInKnownViewsWarning(): WorkspaceStatus {
  return makeStatus(
    'warning',
    'workspace_not_in_known_views',
    '此工作区不在已管理的本地工作区视图列表中。',
    {
      target: 'workspace.root',
      fix: '使用 openspec workspace list 查看已管理的工作区视图。',
    }
  );
}

function sameWorkspaceRoot(
  knownRoot: string | undefined,
  currentWorkspaceRoot: string
): boolean {
  return (
    knownRoot !== undefined &&
    normalizeRegistryRootForComparison(knownRoot) ===
      normalizeRegistryRootForComparison(currentWorkspaceRoot)
  );
}

function findKnownWorkspaceByName(
  entries: WorkspaceRegistryEntry[],
  workspaceName: string
): WorkspaceRegistryEntry | undefined {
  return entries.find((entry) => entry.name === workspaceName);
}

export function selectedWorkspaceFromEntry(entry: WorkspaceRegistryEntry): SelectedWorkspace {
  return {
    name: entry.name,
    root: entry.workspaceRoot,
    status: [],
    unregisteredCurrentWorkspace: false,
  };
}

export async function selectedWorkspaceFromRoot(
  currentWorkspaceRoot: string,
  entries: WorkspaceRegistryEntry[]
): Promise<SelectedWorkspace> {
  const viewState = await readWorkspaceViewState(currentWorkspaceRoot);
  const knownRoot = findKnownWorkspaceByName(entries, viewState.name)?.workspaceRoot;
  const isKnown = sameWorkspaceRoot(knownRoot, currentWorkspaceRoot);

  return {
    name: viewState.name,
    root: currentWorkspaceRoot,
    status: isKnown ? [] : [workspaceNotInKnownViewsWarning()],
    unregisteredCurrentWorkspace: !isKnown,
  };
}

export async function selectWorkspaceForCommand(
  options: WorkspaceSelectionOptions,
  commandName: string,
  selectionOptions: { preferPositionalName?: boolean } = {}
): Promise<SelectedWorkspace> {
  const entries = await listKnownWorkspaceEntries();

  if (options.workspace) {
    const workspaceName = validateWorkspaceNameForSetup(options.workspace);
    const entry = findKnownWorkspaceByName(entries, workspaceName);

    if (!entry) {
      throw new WorkspaceCliError(
        `未知的 OpenSpec 工作区 '${workspaceName}'。`,
        'workspace_not_found',
        {
          target: 'workspace.name',
          fix: '运行 openspec workspace list 查看已知工作区。',
        }
      );
    }

    return selectedWorkspaceFromEntry(entry);
  }

  const currentWorkspaceRoot = await findWorkspaceRoot(process.cwd());

  if (currentWorkspaceRoot) {
    return selectedWorkspaceFromRoot(currentWorkspaceRoot, entries);
  }

  if (entries.length === 0) {
    throw new WorkspaceCliError(
      "没有已知的 OpenSpec 工作区。请先运行 'openspec workspace setup'。\n当本地至少已知一个工作区后，您也可以传递 --workspace <name>。",
      'no_known_workspaces',
      {
        target: 'workspace.name',
        fix: 'openspec workspace setup',
      }
    );
  }

  if (entries.length === 1) {
    const [entry] = entries;

    return selectedWorkspaceFromEntry(entry);
  }

  if (options.json || resolveNoInteractive(options) || !isInteractive(options)) {
    const knownNames = entries.map((entry) => entry.name).join(', ');
    const usesPositionalName = selectionOptions.preferPositionalName;
    const fix = usesPositionalName
      ? `openspec workspace ${commandName} <name>`
      : `openspec workspace ${commandName} --workspace <name>`;

    throw new WorkspaceCliError(
      usesPositionalName
        ? `存在多个已知的 OpenSpec 工作区。已知工作区: ${knownNames}。请传递工作区名。`
        : `存在多个已知的 OpenSpec 工作区。已知工作区: ${knownNames}。请传递 --workspace <name>。`,
      'workspace_selection_ambiguous',
      {
        target: 'workspace.name',
        fix,
      }
    );
  }

  const { select } = await import('@inquirer/prompts');
  const selectedName = await select({
    message: '选择工作区:',
    choices: entries.map((entry) => ({
      name: `${entry.name} (${entry.workspaceRoot})`,
      value: entry.name,
    })),
  });
  const selectedEntry = findKnownWorkspaceByName(entries, selectedName);

  if (!selectedEntry) {
    throw new WorkspaceCliError(
      `未知的 OpenSpec 工作区 '${selectedName}'。`,
      'workspace_not_found',
      {
        target: 'workspace.name',
        fix: '运行 openspec workspace list 查看已知工作区。',
      }
    );
  }

  return selectedWorkspaceFromEntry(selectedEntry);
}

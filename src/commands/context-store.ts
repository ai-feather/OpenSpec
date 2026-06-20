import * as os from 'node:os';
import * as path from 'node:path';
import { Command } from 'commander';

import {
  ContextStoreError,
  doctorContextStores,
  getDefaultContextStoreRoot,
  listContextStores,
  prepareContextStoreSetup,
  prepareContextStoreCleanup,
  registerExistingContextStore,
  removeContextStore,
  setupPreparedContextStore,
  unregisterContextStore,
  validateContextStoreId,
  type ContextStoreCleanupResult,
  type ContextStoreDiagnostic,
  type ContextStoreDoctorResult,
  type ContextStoreInfo,
  type ContextStoreInspection,
  type ContextStoreListResult,
  type ContextStoreMutationResult,
  type SetupContextStoreInput,
} from '../core/context-store/index.js';
import { isInteractive } from '../utils/interactive.js';

interface ContextStoreSetupOptions {
  path?: string;
  initGit?: boolean;
  json?: boolean;
}

interface ContextStoreRegisterOptions {
  id?: string;
  json?: boolean;
}

interface ContextStoreRemoveOptions {
  yes?: boolean;
  json?: boolean;
}

interface ContextStoreJsonOptions {
  json?: boolean;
}

interface ResolvedContextStoreSetupInput extends SetupContextStoreInput {
  id: string;
}

interface ContextStoreOutput {
  id: string;
  root: string;
  metadata_path?: string;
}

interface ContextStoreMutationOutput {
  context_store: ContextStoreOutput | null;
  registry: {
    path: string;
    registered: boolean;
  } | null;
  git: {
    is_repository: boolean;
    initialized: boolean;
  } | null;
  created_files: string[];
  status: ContextStoreDiagnostic[];
}

interface ContextStoreCleanupOutput {
  context_store: ContextStoreOutput | null;
  registry: {
    path: string;
    removed: boolean;
  } | null;
  files: {
    deleted: boolean;
    deleted_path: string | null;
    left_on_disk: string | null;
  } | null;
  status: ContextStoreDiagnostic[];
}

interface ContextStoreListOutput {
  context_stores: ContextStoreOutput[];
  status: ContextStoreDiagnostic[];
}

interface ContextStoreDoctorStoreOutput extends ContextStoreOutput {
  metadata: ContextStoreInspection['metadata'];
  git: {
    is_repository: boolean | null;
  };
  status: ContextStoreDiagnostic[];
}

interface ContextStoreDoctorOutput {
  context_stores: ContextStoreDoctorStoreOutput[];
  status: ContextStoreDiagnostic[];
}

function printJson(payload: unknown): void {
  console.log(JSON.stringify(payload, null, 2));
}

function asErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function appendStatus<T extends { status: ContextStoreDiagnostic[] }>(
  payload: T,
  status: ContextStoreDiagnostic
): T {
  return {
    ...payload,
    status: [...payload.status, status],
  };
}

function toStoreOutput(store: ContextStoreInfo): ContextStoreOutput {
  return {
    id: store.id,
    root: store.root,
    ...(store.metadataPath ? { metadata_path: store.metadataPath } : {}),
  };
}

function toMutationOutput(result: ContextStoreMutationResult): ContextStoreMutationOutput {
  return {
    context_store: toStoreOutput(result.store),
    registry: {
      path: result.registryCommit.path,
      registered: true,
    },
    git: {
      is_repository: result.git.isRepository,
      initialized: result.git.initialized,
    },
    created_files: result.createdArtifacts,
    status: [],
  };
}

function toCleanupOutput(result: ContextStoreCleanupResult): ContextStoreCleanupOutput {
  return {
    context_store: toStoreOutput(result.store),
    registry: {
      path: result.registryCommit.path,
      removed: result.registryCommit.removed,
    },
    files: {
      deleted: result.files.deleted,
      deleted_path: result.files.deletedPath ?? null,
      left_on_disk: result.files.leftOnDisk ?? null,
    },
    status: result.diagnostics,
  };
}

function toListOutput(result: ContextStoreListResult): ContextStoreListOutput {
  return {
    context_stores: result.stores.map(toStoreOutput),
    status: [],
  };
}

function toDoctorStoreOutput(store: ContextStoreInspection): ContextStoreDoctorStoreOutput {
  return {
    ...toStoreOutput(store),
    metadata: store.metadata,
    git: {
      is_repository: store.git.isRepository,
    },
    status: store.diagnostics,
  };
}

function toDoctorOutput(result: ContextStoreDoctorResult): ContextStoreDoctorOutput {
  return {
    context_stores: result.stores.map(toDoctorStoreOutput),
    status: result.diagnostics,
  };
}

function asStatus(error: unknown): ContextStoreDiagnostic {
  if (error instanceof ContextStoreError) {
    return error.diagnostic;
  }

  const message = asErrorMessage(error);

  return {
    severity: 'error',
    code: 'context_store_error',
    message,
  };
}

function isPromptCancellationError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'ExitPromptError' || error.message.includes('force closed the prompt with SIGINT'))
  );
}

async function shouldInitializeGit(options: ContextStoreSetupOptions): Promise<boolean> {
  if (options.initGit !== undefined) {
    return options.initGit;
  }

  if (options.json || !isInteractive()) {
    return false;
  }

  const { confirm } = await import('@inquirer/prompts');
  return confirm({
    message: '是否在此上下文存储中初始化 Git？',
    default: true,
  });
}

function formatPathForHuman(targetPath: string): string {
  const home = os.homedir();
  const normalizedHome = path.resolve(home);
  const normalizedTarget = path.resolve(targetPath);

  if (normalizedTarget === normalizedHome) return '~';
  if (normalizedTarget.startsWith(`${normalizedHome}${path.sep}`)) {
    return `~${path.sep}${path.relative(normalizedHome, normalizedTarget)}`;
  }

  return targetPath;
}

async function promptContextStoreId(): Promise<string> {
  const { input } = await import('@inquirer/prompts');

  return input({
    message: '上下文存储名称',
    required: true,
    validate(value: string) {
      try {
        validateContextStoreId(value);
        return true;
      } catch (error) {
        return asErrorMessage(error);
      }
    },
  });
}

async function promptContextStorePath(id: string): Promise<string> {
  const { input } = await import('@inquirer/prompts');
  const defaultPath = getDefaultContextStoreRoot(id);

  return input({
    message: '此上下文存储应位于何处？',
    default: defaultPath,
    prefill: 'editable',
    required: true,
  });
}

function isSetupInsideGitRepositoryError(error: unknown): boolean {
  return (
    error instanceof ContextStoreError &&
    error.diagnostic.code === 'context_store_setup_inside_git_repo'
  );
}

async function resolveSetupInput(
  id: string | undefined,
  options: ContextStoreSetupOptions
): Promise<ResolvedContextStoreSetupInput> {
  const interactive = !options.json && isInteractive();

  if (!id && !interactive) {
    throw new ContextStoreError(
      '请传递上下文存储名称。',
      'context_store_setup_id_required',
      {
        target: 'context_store.id',
        fix: 'openspec context-store setup <id> --path /path/to/context-store --json',
      }
    );
  }

  const resolvedId = id ? validateContextStoreId(id) : await promptContextStoreId();
  const promptedPath = !id && options.path === undefined
    ? await promptContextStorePath(resolvedId)
    : undefined;

  return {
    id: resolvedId,
    path: options.path ?? promptedPath,
  };
}

async function prepareSetupInput(
  input: ResolvedContextStoreSetupInput,
  options: ContextStoreSetupOptions
) {
  try {
    return await prepareContextStoreSetup(input);
  } catch (error) {
    if (!isSetupInsideGitRepositoryError(error) || options.json || !isInteractive()) {
      throw error;
    }

    const { confirm } = await import('@inquirer/prompts');
    const shouldContinue = await confirm({
      message: `${asErrorMessage(error)}。是否仍使用此位置？`,
      default: false,
    });

    if (!shouldContinue) {
      throw new ContextStoreError(
        '上下文存储设置已取消。',
        'context_store_setup_cancelled',
        {
          target: 'context_store.root',
          fix: '选择其他路径或稍后重新运行设置。',
        }
      );
    }

    return prepareContextStoreSetup({
      ...input,
      allowInsideGitRepository: true,
    });
  }
}

async function confirmSetup(
  prepared: Awaited<ReturnType<typeof prepareContextStoreSetup>>,
  initGit: boolean
): Promise<void> {
  const { confirm } = await import('@inquirer/prompts');

  console.log('');
  console.log('OpenSpec 将创建：');
  console.log('');
  console.log(`  上下文存储：${prepared.id}`);
  console.log(`  位置：${formatPathForHuman(prepared.root)}`);
  console.log(`  Git：${initGit ? '已初始化' : '未初始化'}`);
  console.log('');

  const confirmed = await confirm({
    message: '创建此上下文存储？',
    default: true,
  });

  if (!confirmed) {
    throw new ContextStoreError(
      '上下文存储设置已取消。',
      'context_store_setup_cancelled',
      {
        target: 'context_store.root',
        fix: '准备好后重新运行设置。',
      }
    );
  }
}

async function confirmRemove(id: string, root: string, options: ContextStoreRemoveOptions): Promise<void> {
  if (options.yes) return;

  if (options.json || !isInteractive()) {
    throw new ContextStoreError(
      '传递 --yes 以非交互方式删除上下文存储文件。',
      'context_store_remove_confirmation_required',
      {
        target: 'context_store.root',
        fix: `openspec context-store remove ${id} --yes`,
      }
    );
  }

  const { confirm } = await import('@inquirer/prompts');
  const confirmed = await confirm({
    message: `删除本地上下文存储文件夹 ${formatPathForHuman(root)}？`,
    default: false,
  });

  if (!confirmed) {
    throw new ContextStoreError(
      '上下文存储移除已取消。',
      'context_store_remove_cancelled',
      {
        target: 'context_store.root',
        fix: '如果只想忘记本地注册，请运行 context-store unregister。',
      }
    );
  }
}

function printMutationHuman(title: string, payload: ContextStoreMutationOutput): void {
  if (!payload.context_store || !payload.registry || !payload.git) {
    return;
  }

  console.log(`${title}：${payload.context_store.id}`);
  console.log(`位置：${formatPathForHuman(payload.context_store.root)}`);
  console.log('');
  console.log(`下一步：让你的智能体在 ${payload.context_store.id} 中创建计划。`);
}

function printCleanupHuman(title: string, payload: ContextStoreCleanupOutput): void {
  if (!payload.context_store || !payload.registry || !payload.files) {
    return;
  }

  console.log(`${title}：${payload.context_store.id}`);

  if (payload.files.deleted_path) {
    console.log(`已删除：${formatPathForHuman(payload.files.deleted_path)}`);
  } else if (payload.files.left_on_disk) {
    console.log(`文件保留在：${formatPathForHuman(payload.files.left_on_disk)}`);
  } else if (!payload.files.deleted) {
    console.log(`文件已不存在：${formatPathForHuman(payload.context_store.root)}`);
  }

  for (const status of payload.status) {
    console.log(`${status.severity === 'warning' ? '注意' : '问题'}：${status.message}`);
  }
}

function printListHuman(payload: ContextStoreListOutput): void {
  if (payload.context_stores.length === 0) {
    console.log('未注册任何上下文存储。');
    console.log('');
    console.log('下一步：');
    console.log('  openspec context-store setup team-context');
    console.log('  openspec context-store register /path/to/context-store');
    return;
  }

  console.log(`OpenSpec 上下文存储（${payload.context_stores.length}）`);
  console.log('');
  console.log(`${'ID'.padEnd(16)}位置`);
  for (const store of payload.context_stores) {
    console.log(`${store.id.padEnd(16)}${store.root}`);
  }
}

function formatMetadataHuman(store: ContextStoreDoctorOutput['context_stores'][number]): string {
  if (store.metadata.valid) return '正常';
  if (store.metadata.present === false) return '缺失';
  if (store.metadata.present === null) return '未知';
  return '无效';
}

function formatDoctorGitHuman(store: ContextStoreDoctorOutput['context_stores'][number]): string {
  if (store.git.is_repository === null) return '未知';
  return store.git.is_repository ? '检测到仓库' : '未检测到';
}

function printDoctorHuman(payload: ContextStoreDoctorOutput): void {
  if (payload.context_stores.length === 0) {
    console.log('未注册任何上下文存储。');
    return;
  }

  console.log('上下文存储诊断');
  for (const store of payload.context_stores) {
    console.log('');
    console.log(store.id);
    console.log(`  位置：${store.root}`);
    console.log(`  元数据：${formatMetadataHuman(store)}`);
    console.log(`  Git：${formatDoctorGitHuman(store)}`);

    if (store.status.length === 0) {
      console.log('  问题：无');
      continue;
    }

    console.log('  问题：');
    for (const status of store.status) {
      console.log(`    - ${status.message}`);
      if (status.fix) {
        console.log(`      修复：${status.fix}`);
      }
    }
  }
}

class ContextStoreCommand {
  async setup(id: string | undefined, options: ContextStoreSetupOptions = {}): Promise<void> {
    try {
      const setupInput = await resolveSetupInput(id, options);
      const prepared = await prepareSetupInput(setupInput, options);
      const initGit = await shouldInitializeGit(options);
      if (!options.json && isInteractive()) {
        await confirmSetup(prepared, initGit);
      }
      const payload = toMutationOutput(await setupPreparedContextStore(prepared, {
        initGit,
      }));

      if (options.json) {
        printJson(payload);
        return;
      }

      printMutationHuman('上下文存储已就绪', payload);
    } catch (error) {
      this.handleFailure(
        options.json,
        { context_store: null, registry: null, git: null, created_files: [], status: [] },
        error
      );
    }
  }

  async register(inputPath: string | undefined, options: ContextStoreRegisterOptions = {}): Promise<void> {
    try {
      const payload = toMutationOutput(await registerExistingContextStore({
        path: inputPath,
        id: options.id,
      }));

      if (options.json) {
        printJson(payload);
        return;
      }

      printMutationHuman('上下文存储已注册', payload);
    } catch (error) {
      this.handleFailure(
        options.json,
        { context_store: null, registry: null, git: null, created_files: [], status: [] },
        error
      );
    }
  }

  async unregister(id: string, options: ContextStoreJsonOptions = {}): Promise<void> {
    try {
      const payload = toCleanupOutput(await unregisterContextStore({ id }));

      if (options.json) {
        printJson(payload);
        return;
      }

      printCleanupHuman('已取消注册上下文存储', payload);
    } catch (error) {
      this.handleFailure(
        options.json,
        { context_store: null, registry: null, files: null, status: [] },
        error
      );
    }
  }

  async remove(id: string, options: ContextStoreRemoveOptions = {}): Promise<void> {
    try {
      const target = await prepareContextStoreCleanup({ id });
      await confirmRemove(target.id, target.root, options);
      const payload = toCleanupOutput(await removeContextStore(target));

      if (options.json) {
        printJson(payload);
        return;
      }

      printCleanupHuman('已移除上下文存储', payload);
    } catch (error) {
      this.handleFailure(
        options.json,
        { context_store: null, registry: null, files: null, status: [] },
        error
      );
    }
  }

  async list(options: ContextStoreJsonOptions = {}): Promise<void> {
    try {
      const payload = toListOutput(await listContextStores());

      if (options.json) {
        printJson(payload);
        return;
      }

      printListHuman(payload);
    } catch (error) {
      this.handleFailure(options.json, { context_stores: [], status: [] }, error);
    }
  }

  async doctor(id: string | undefined, options: ContextStoreJsonOptions = {}): Promise<void> {
    try {
      const payload = toDoctorOutput(await doctorContextStores(id));

      if (options.json) {
        printJson(payload);
        return;
      }

      printDoctorHuman(payload);
    } catch (error) {
      this.handleFailure(options.json, { context_stores: [], status: [] }, error);
    }
  }

  private handleFailure<T extends { status: ContextStoreDiagnostic[] }>(
    json: boolean | undefined,
    payload: T,
    error: unknown
  ): void {
    if (!json && isPromptCancellationError(error)) {
      console.error('已取消。');
      process.exitCode = 130;
      return;
    }

    const status = asStatus(error);
    if (json) {
      printJson(appendStatus(payload, status));
      process.exitCode = 1;
      return;
    }

    console.error(`错误：${status.message}`);
    if (status.fix) {
      console.error(`修复：${status.fix}`);
    }
    process.exitCode = 1;
  }
}

export function registerContextStoreCommand(program: Command): void {
  const contextStoreCommand = new ContextStoreCommand();
  const contextStore = program
    .command('context-store')
    .description('设置和检查本地上下文存储');

  contextStore
    .command('setup [id]')
    .description('创建并注册本地上下文存储')
    .option('--path <path>', '上下文存储文件夹路径；默认为 OpenSpec 管理的本地数据目录')
    .option('--init-git', '在上下文存储中初始化 Git 仓库')
    .option('--no-init-git', '不初始化 Git 仓库')
    .option('--json', '以 JSON 格式输出')
    .action(async (id: string | undefined, options: ContextStoreSetupOptions) => {
      await contextStoreCommand.setup(id, options);
    });

  contextStore
    .command('register [path]')
    .description('注册现有的本地上下文存储')
    .option('--id <id>', '上下文存储 ID；默认为元数据或文件夹名称')
    .option('--json', '以 JSON 格式输出')
    .action(async (inputPath: string | undefined, options: ContextStoreRegisterOptions) => {
      await contextStoreCommand.register(inputPath, options);
    });

  contextStore
    .command('unregister <id>')
    .description('忘记本地上下文存储注册而不删除文件')
    .option('--json', '以 JSON 格式输出')
    .action(async (id: string, options: ContextStoreJsonOptions) => {
      await contextStoreCommand.unregister(id, options);
    });

  contextStore
    .command('remove <id>')
    .description('忘记本地上下文存储注册并删除其本地文件夹')
    .option('--yes', '确认删除本地上下文存储文件夹')
    .option('--json', '以 JSON 格式输出')
    .action(async (id: string, options: ContextStoreRemoveOptions) => {
      await contextStoreCommand.remove(id, options);
    });

  contextStore
    .command('list')
    .alias('ls')
    .description('列出本地已注册的上下文存储')
    .option('--json', '以 JSON 格式输出')
    .action(async (options: ContextStoreJsonOptions) => {
      await contextStoreCommand.list(options);
    });

  contextStore
    .command('doctor [id]')
    .description('检查本地上下文存储注册和元数据')
    .option('--json', '以 JSON 格式输出')
    .action(async (id: string | undefined, options: ContextStoreJsonOptions) => {
      await contextStoreCommand.doctor(id, options);
    });
}

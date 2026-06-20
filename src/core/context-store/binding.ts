import {
  getContextStoreMetadataPath,
  readOptionalContextStoreMetadataState,
  resolveGitContextStoreBackendConfig,
  validateContextStoreId,
  type ContextStorePathOptions,
} from './foundation.js';
import { ContextStoreError } from './errors.js';
import {
  resolveRegisteredContextStore,
  type ResolvedContextStore,
} from './registry.js';

export type ContextStoreSelector =
  | {
      kind: 'registry';
      id: string;
    }
  | {
      kind: 'path';
      path: string;
      observed_id?: string;
    };

export type ContextStoreSelectorSource = 'registry' | 'path';

export interface ContextStoreSelectorOptions {
  store?: string;
  storePath?: string;
}

export interface SelectedContextStore {
  id: string;
  root: string;
  source: ContextStoreSelectorSource;
}

export interface ContextStoreBinding {
  id: string;
  selector: ContextStoreSelector;
}

export interface ContextStoreBindingWarning {
  code: string;
  message: string;
  target?: string;
  fix?: string;
}

export interface ResolvedContextStoreBinding {
  binding: ContextStoreBinding;
  id: string;
  root: string;
  source: 'registry' | 'path';
  registered?: ResolvedContextStore;
  warnings: ContextStoreBindingWarning[];
}

export function createRegisteredContextStoreBinding(id: string): ContextStoreBinding {
  const validatedId = validateContextStoreId(id);

  return {
    id: validatedId,
    selector: {
      kind: 'registry',
      id: validatedId,
    },
  };
}

export function createPathContextStoreBinding(input: {
  id: string;
  path: string;
}): ContextStoreBinding {
  const id = validateContextStoreId(input.id);

  if (input.path.length === 0) {
    throw new Error('上下文存储绑定路径不能为空。');
  }

  return {
    id,
    selector: {
      kind: 'path',
      path: input.path,
      observed_id: id,
    },
  };
}

export function normalizeContextStoreBinding(binding: ContextStoreBinding): ContextStoreBinding {
  const id = validateContextStoreId(binding.id);

  if (binding.selector.kind === 'registry') {
    return createRegisteredContextStoreBinding(binding.selector.id);
  }

  if (binding.selector.path.length === 0) {
    throw new Error('上下文存储绑定路径不能为空。');
  }

  return {
    id,
    selector: {
      kind: 'path',
      path: binding.selector.path,
      ...(binding.selector.observed_id
        ? { observed_id: validateContextStoreId(binding.selector.observed_id) }
        : {}),
    },
  };
}

export function sameContextStoreBinding(
  left: ContextStoreBinding,
  right: ContextStoreBinding
): boolean {
  const normalizedLeft = normalizeContextStoreBinding(left);
  const normalizedRight = normalizeContextStoreBinding(right);

  if (normalizedLeft.selector.kind !== normalizedRight.selector.kind) {
    return false;
  }

  if (
    normalizedLeft.selector.kind === 'registry' &&
    normalizedRight.selector.kind === 'registry'
  ) {
    return normalizedLeft.selector.id === normalizedRight.selector.id;
  }

  if (
    normalizedLeft.selector.kind === 'path' &&
    normalizedRight.selector.kind === 'path'
  ) {
    return normalizedLeft.selector.path === normalizedRight.selector.path;
  }

  return false;
}

export function formatContextStoreBinding(binding: ContextStoreBinding): string {
  const normalized = normalizeContextStoreBinding(binding);

  if (normalized.selector.kind === 'registry') {
    return normalized.selector.id;
  }

  return `${normalized.id} via ${normalized.selector.path}`;
}

export function formatContextStoreBindingSelector(binding: ContextStoreBinding): string {
  const normalized = normalizeContextStoreBinding(binding);

  return normalized.selector.kind === 'registry'
    ? `--store ${normalized.selector.id}`
    : `--store-path ${normalized.selector.path}`;
}

export function formatContextStoreSelector(selected: SelectedContextStore): string {
  return selected.source === 'registry'
    ? `--store ${selected.id}`
    : `--store-path ${selected.root}`;
}

export function createContextStoreBindingFromSelected(
  selected: SelectedContextStore
): ContextStoreBinding {
  return selected.source === 'registry'
    ? createRegisteredContextStoreBinding(selected.id)
    : createPathContextStoreBinding({
        id: selected.id,
        path: selected.root,
      });
}

function validateSelectorConflict(
  options: ContextStoreSelectorOptions,
  commandName: string
): void {
  if (options.store !== undefined && options.storePath !== undefined) {
    throw new ContextStoreError(
      '请传递 --store <id> 或 --store-path <path>，不要同时传递两者。',
      'context_store_selector_conflict',
      {
        target: 'context_store',
        fix: `openspec ${commandName} --store <id>`,
      }
    );
  }
}

export function requireContextStoreSelector(
  options: ContextStoreSelectorOptions,
  commandName: string
): void {
  validateSelectorConflict(options, commandName);

  if (options.store === undefined && options.storePath === undefined) {
    throw new ContextStoreError(
      '请传递 --store <id> 或 --store-path <path>。',
      'context_store_required',
      {
        target: 'context_store',
        fix: `openspec ${commandName} --store <id>`,
      }
    );
  }
}

export async function resolveSelectedContextStore(
  options: ContextStoreSelectorOptions,
  commandName: string,
  pathOptions: ContextStorePathOptions = {}
): Promise<SelectedContextStore> {
  requireContextStoreSelector(options, commandName);

  if (options.store !== undefined) {
    const resolved = await resolveRegisteredContextStore({
      id: options.store,
      globalDataDir: pathOptions.globalDataDir,
    });

    return {
      id: resolved.id,
      root: resolved.storeRoot,
      source: 'registry',
    };
  }

  const storePath = options.storePath ?? '';
  let root: string;

  try {
    const backend = await resolveGitContextStoreBackendConfig({
      localPath: storePath,
    });
    root = backend.local_path;
  } catch (error) {
    throw new ContextStoreError(
      error instanceof Error ? error.message : String(error),
      'invalid_context_store_path',
      {
        target: 'context_store.path',
        fix: '请传递一个已存在的上下文存储根目录。',
      }
    );
  }

  let metadata: Awaited<ReturnType<typeof readOptionalContextStoreMetadataState>>;

  try {
    metadata = await readOptionalContextStoreMetadataState(root);
  } catch (error) {
    throw new ContextStoreError(
      error instanceof Error ? error.message : String(error),
      'invalid_context_store_metadata',
      {
        target: 'context_store.metadata',
        fix: `在使用此存储之前，请先修复 ${getContextStoreMetadataPath(root)}。`,
      }
    );
  }

  if (!metadata) {
    throw new ContextStoreError(
      `未在 ${getContextStoreMetadataPath(root)} 找到上下文存储元数据`,
      'context_store_metadata_not_found',
      {
        target: 'context_store.metadata',
        fix: '请传递一个包含 .openspec-store/store.yaml 的上下文存储根目录。',
      }
    );
  }

  return {
    id: metadata.id,
    root,
    source: 'path',
  };
}

export async function resolveContextStoreBinding(
  binding: ContextStoreBinding,
  options: ContextStorePathOptions = {}
): Promise<ResolvedContextStoreBinding> {
  const normalized = normalizeContextStoreBinding(binding);

  if (normalized.selector.kind === 'registry') {
    const registered = await resolveRegisteredContextStore({
      id: normalized.selector.id,
      globalDataDir: options.globalDataDir,
    });

    return {
      binding: normalized,
      id: registered.id,
      root: registered.storeRoot,
      source: 'registry',
      registered,
      warnings: [],
    };
  }

  const backend = await resolveGitContextStoreBackendConfig({
    localPath: normalized.selector.path,
  });
  const root = backend.local_path;
  const metadata = await readOptionalContextStoreMetadataState(root);

  if (!metadata) {
    throw new Error(`未在 ${getContextStoreMetadataPath(root)} 找到上下文存储元数据`);
  }

  const warnings: ContextStoreBindingWarning[] = [];
  const observedId = normalized.selector.observed_id ?? normalized.id;

  if (metadata.id !== observedId) {
    warnings.push({
      code: 'context_store_binding_id_changed',
      message: `${root} 处的上下文存储现在报告的 ID 为 '${metadata.id}'，而非 '${observedId}'。`,
      target: 'metadata.id',
      fix: `请检查 ${getContextStoreMetadataPath(root)} 或使用目标上下文存储重新打开工作区。`,
    });
  }

  return {
    binding: normalized,
    id: metadata.id,
    root,
    source: 'path',
    warnings,
  };
}

import * as nodeFs from 'node:fs';
import * as path from 'node:path';

import {
  WorkspacePreferredOpener,
  WorkspaceSupportedOpenerValue,
  parseWorkspacePreferredOpenerValue,
} from './foundation.js';

const fs = nodeFs;

export interface WorkspaceOpenerChoice {
  value: WorkspaceSupportedOpenerValue;
  label: string;
  opener: WorkspacePreferredOpener;
  executable: string;
  available: boolean;
  unavailableNote: string | null;
}

const WORKSPACE_OPENER_CHOICE_DEFINITIONS: Array<{
  value: WorkspaceSupportedOpenerValue;
  label: string;
  executable: string;
}> = [
  {
    value: 'editor',
    label: 'VS Code 编辑器',
    executable: 'code',
  },
  {
    value: 'codex-cli',
    label: 'codex-cli',
    executable: 'codex',
  },
  {
    value: 'claude',
    label: 'Claude',
    executable: 'claude',
  },
  {
    value: 'github-copilot',
    label: 'VS Code 中的 GitHub Copilot',
    executable: 'code',
  },
];

function getPathValue(env: NodeJS.ProcessEnv): string {
  return env.PATH ?? env.Path ?? env.path ?? '';
}

function getPathExts(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  if (platform !== 'win32') {
    return [''];
  }

  const pathExt = env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD';
  return pathExt
    .split(';')
    .map((extension) => extension.trim())
    .filter((extension) => extension.length > 0);
}

function isExecutableFile(candidatePath: string, platform: NodeJS.Platform): boolean {
  try {
    const stats = fs.statSync(candidatePath);
    if (!stats.isFile()) {
      return false;
    }

    if (platform === 'win32') {
      return true;
    }

    fs.accessSync(candidatePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function isWorkspaceExecutableAvailable(
  executable: string,
  options: { env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform } = {}
): boolean {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;

  if (executable.includes('/') || executable.includes('\\')) {
    return isExecutableFile(executable, platform);
  }

  const pathEntries = getPathValue(env)
    .split(path.delimiter)
    .filter((entry) => entry.length > 0);
  const pathExts = getPathExts(env, platform);

  for (const entry of pathEntries) {
    for (const extension of pathExts) {
      const candidate = path.join(entry, executable + extension);
      if (isExecutableFile(candidate, platform)) {
        return true;
      }
    }
  }

  return false;
}

export function getWorkspaceOpenerExecutable(opener: WorkspacePreferredOpener): string {
  const openerId = opener.id as string;
  if (opener.kind === 'editor') {
    return 'code';
  }

  if (openerId === 'github-copilot') {
    return 'code';
  }

  if (openerId === 'codex-cli' || openerId === 'codex') {
    return 'codex';
  }

  return opener.id;
}

export function getWorkspaceOpenerLabel(opener: WorkspacePreferredOpener): string {
  const openerId = opener.id as string;
  if (opener.kind === 'editor') {
    return 'VS Code 编辑器';
  }

  if (openerId === 'github-copilot') {
    return 'VS Code 中的 GitHub Copilot';
  }

  if (openerId === 'codex-cli' || openerId === 'codex') {
    return 'codex-cli';
  }

  return 'Claude';
}

export function listWorkspaceOpenerChoices(
  options: { env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform } = {}
): WorkspaceOpenerChoice[] {
  const choices = WORKSPACE_OPENER_CHOICE_DEFINITIONS.map((definition) => {
    const available = isWorkspaceExecutableAvailable(definition.executable, options);
    return {
      value: definition.value,
      label: definition.label,
      opener: parseWorkspacePreferredOpenerValue(definition.value),
      executable: definition.executable,
      available,
      unavailableNote: available ? null : `在 PATH 中未找到 ${definition.executable}`,
    };
  });

  return choices.sort((a, b) => {
    if (a.available !== b.available) {
      return a.available ? -1 : 1;
    }

    return 0;
  });
}

export function getDefaultWorkspaceOpenerChoiceValue(
  choices: WorkspaceOpenerChoice[]
): WorkspaceSupportedOpenerValue {
  return choices.find((choice) => choice.available)?.value ?? 'editor';
}

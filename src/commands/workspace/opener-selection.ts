import {
  WorkspacePreferredOpener,
  getDefaultWorkspaceOpenerChoiceValue,
  getWorkspaceSkillToolIds,
  listWorkspaceOpenerChoices,
  parseWorkspacePreferredOpenerValue,
} from '../../core/workspace/index.js';
import { isInteractive, resolveNoInteractive } from '../../utils/interactive.js';
import { WorkspaceCliError, WorkspaceOpenOptions, asErrorMessage } from './types.js';
import { workspaceSelectTheme } from './prompt-theme.js';

function formatOpenerChoiceName(choice: ReturnType<typeof listWorkspaceOpenerChoices>[number]): string {
  return choice.unavailableNote ? `${choice.label} (${choice.unavailableNote})` : choice.label;
}

export async function promptPreferredOpener(
  message: string,
  openerChoices = listWorkspaceOpenerChoices()
): Promise<WorkspacePreferredOpener> {
  const { select } = await import('@inquirer/prompts');
  const selectedValue = await select({
    message,
    default: getDefaultWorkspaceOpenerChoiceValue(openerChoices),
    choices: openerChoices.map((choice) => ({
      name: formatOpenerChoiceName(choice),
      short: choice.label,
      value: choice.value,
      description: choice.unavailableNote ?? `使用 ${choice.label}`,
    })),
    theme: workspaceSelectTheme,
  });

  return parseWorkspacePreferredOpenerValue(selectedValue);
}

export function parseSetupOpenerOption(
  opener: string | undefined
): WorkspacePreferredOpener | undefined {
  if (!opener) {
    return undefined;
  }

  try {
    return parseWorkspacePreferredOpenerValue(opener);
  } catch (error) {
    throw new WorkspaceCliError(asErrorMessage(error), 'unsupported_workspace_opener', {
      target: 'workspace.opener',
      fix: '使用 --opener codex-cli、--opener claude、--opener github-copilot 或 --opener editor。',
    });
  }
}

export function parseWorkspaceAgentOverride(agent: string): WorkspacePreferredOpener {
  let opener: WorkspacePreferredOpener | null = null;
  try {
    opener = parseWorkspacePreferredOpenerValue(agent);
  } catch {
    opener = null;
  }

  if (!opener || opener.kind !== 'agent') {
    throw new WorkspaceCliError(
      `不支持的工作区智能体 '${agent}'。支持的智能体: codex-cli、claude、github-copilot。`,
      'unsupported_workspace_agent',
      {
        target: 'workspace.opener',
        fix: '使用 --agent codex-cli、--agent claude 或 --agent github-copilot。',
      }
    );
  }

  return opener;
}

export function getPreferredWorkspaceSkillAgentId(
  preferredOpener: WorkspacePreferredOpener | undefined
): string | null {
  if (!preferredOpener || preferredOpener.kind !== 'agent') {
    return null;
  }

  const toolId = preferredOpener.id === 'codex-cli' ? 'codex' : preferredOpener.id;
  return getWorkspaceSkillToolIds().includes(toolId) ? toolId : null;
}

export function resolveWorkspaceOpenOpenerOverride(
  options: WorkspaceOpenOptions
): WorkspacePreferredOpener | undefined {
  if (options.agent && options.editor) {
    throw new WorkspaceCliError(
      'workspace open 接受 --agent <tool> 或 --editor，但不能同时使用两者。',
      'workspace_opener_conflict',
      {
        target: 'workspace.opener',
        fix: '选择一个启动器覆盖。',
      }
    );
  }

  if (options.agent) {
    return parseWorkspaceAgentOverride(options.agent);
  }

  if (options.editor) {
    return parseWorkspacePreferredOpenerValue('editor');
  }

  return undefined;
}

export async function resolveWorkspaceOpenOpener(
  localState: { preferred_opener?: WorkspacePreferredOpener },
  options: WorkspaceOpenOptions
): Promise<WorkspacePreferredOpener> {
  const override = resolveWorkspaceOpenOpenerOverride(options);
  if (override) {
    return override;
  }

  if (localState.preferred_opener) {
    return localState.preferred_opener;
  }

  if (!resolveNoInteractive(options) && isInteractive(options)) {
    const openerChoices = listWorkspaceOpenerChoices().filter((choice) => choice.available);
    if (openerChoices.length === 0) {
      throw new WorkspaceCliError(
        'PATH 中没有可用的受支持工作区启动器。',
        'workspace_no_available_openers',
        {
          target: 'workspace.opener',
          fix: "安装 VS Code ('code')、codex-cli ('codex') 或 Claude ('claude')，然后重试。",
        }
      );
    }

    return promptPreferredOpener('打开方式:', openerChoices);
  }

  throw new WorkspaceCliError(
    '此工作区尚未设置首选启动器。',
    'workspace_opener_unset',
    {
      target: 'workspace.opener',
      fix: '传递 --agent <tool> 或 --editor，或以交互方式运行 workspace setup 来选择默认启动器。',
    }
  );
}

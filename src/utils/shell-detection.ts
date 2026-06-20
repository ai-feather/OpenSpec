/**
 * 支持的 Shell 类型，用于自动补全生成
 */
export type SupportedShell = 'zsh' | 'bash' | 'fish' | 'powershell';

/**
 * Shell 检测的结果
 */
export interface ShellDetectionResult {
  /** 如果支持则检测到的 Shell，否则为 undefined */
  shell: SupportedShell | undefined;
  /** 检测到的原始 Shell 名称（即使不支持），如果未检测到则为 undefined */
  detected: string | undefined;
}

/**
 * 基于环境变量检测当前用户的 Shell
 *
 * @returns 包含支持的 Shell 和原始检测名称的检测结果
 */
export function detectShell(): ShellDetectionResult {
  // 首先尝试 SHELL 环境变量（类 Unix 系统）
  const shellPath = process.env.SHELL;

  if (shellPath) {
    const shellName = shellPath.toLowerCase();

    if (shellName.includes('zsh')) {
      return { shell: 'zsh', detected: 'zsh' };
    }
    if (shellName.includes('bash')) {
      return { shell: 'bash', detected: 'bash' };
    }
    if (shellName.includes('fish')) {
      return { shell: 'fish', detected: 'fish' };
    }

    // 检测到 Shell 但不支持
    // 从路径中提取 Shell 名称（例如，/bin/tcsh -> tcsh）
    const match = shellPath.match(/\/([^/]+)$/);
    const detectedName = match ? match[1] : shellPath;
    return { shell: undefined, detected: detectedName };
  }

  // 检查 Windows 上的 PowerShell
  // PSModulePath 是一个可靠的 PowerShell 特定环境变量
  if (process.env.PSModulePath || process.platform === 'win32') {
    const comspec = process.env.COMSPEC?.toLowerCase();

    // 如果 PSModulePath 存在，我们肯定在 PowerShell 中
    if (process.env.PSModulePath) {
      return { shell: 'powershell', detected: 'powershell' };
    }

    // 在 Windows 上没有 PSModulePath，我们可能在 cmd.exe 中
    if (comspec?.includes('cmd.exe')) {
      return { shell: undefined, detected: 'cmd.exe' };
    }
  }

  return { shell: undefined, detected: undefined };
}

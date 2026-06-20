import { CompletionGenerator } from './types.js';
import { ZshGenerator } from './generators/zsh-generator.js';
import { BashGenerator } from './generators/bash-generator.js';
import { FishGenerator } from './generators/fish-generator.js';
import { PowerShellGenerator } from './generators/powershell-generator.js';
import { ZshInstaller } from './installers/zsh-installer.js';
import { BashInstaller } from './installers/bash-installer.js';
import { FishInstaller } from './installers/fish-installer.js';
import { PowerShellInstaller } from './installers/powershell-installer.js';
import { SupportedShell } from '../../utils/shell-detection.js';

/**
 * 通用安装结果接口
 */
export interface InstallationResult {
  success: boolean;
  installedPath?: string;
  backupPath?: string;
  message: string;
  instructions?: string[];
  warnings?: string[];
  // Shell 特定的可选字段
  isOhMyZsh?: boolean;
  zshrcConfigured?: boolean;
  bashrcConfigured?: boolean;
  profileConfigured?: boolean;
}

/**
 * 自动补全安装程序接口
 */
export interface CompletionInstaller {
  install(script: string): Promise<InstallationResult>;
  uninstall(): Promise<{ success: boolean; message: string }>;
}

/**
 * 用于创建自动补全生成器和安装程序的工厂
 * 这种设计使得添加对其他 shell 的支持变得容易
 */
export class CompletionFactory {
  private static readonly SUPPORTED_SHELLS: SupportedShell[] = ['zsh', 'bash', 'fish', 'powershell'];

  /**
   * 为指定的 shell 创建自动补全生成器
   *
   * @param shell - 目标 shell
   * @returns CompletionGenerator 实例
   * @throws Error 如果 shell 不受支持
   */
  static createGenerator(shell: SupportedShell): CompletionGenerator {
    switch (shell) {
      case 'zsh':
        return new ZshGenerator();
      case 'bash':
        return new BashGenerator();
      case 'fish':
        return new FishGenerator();
      case 'powershell':
        return new PowerShellGenerator();
      default:
        throw new Error(`不支持的 shell: ${shell}`);
    }
  }

  /**
   * 为指定的 shell 创建自动补全安装程序
   *
   * @param shell - 目标 shell
   * @returns CompletionInstaller 实例
   * @throws Error 如果 shell 不受支持
   */
  static createInstaller(shell: SupportedShell): CompletionInstaller {
    switch (shell) {
      case 'zsh':
        return new ZshInstaller();
      case 'bash':
        return new BashInstaller();
      case 'fish':
        return new FishInstaller();
      case 'powershell':
        return new PowerShellInstaller();
      default:
        throw new Error(`不支持的 shell: ${shell}`);
    }
  }

  /**
   * 检查 shell 是否受支持
   *
   * @param shell - 要检查的 shell
   * @returns 如果 shell 受支持则返回 true
   */
  static isSupported(shell: string): shell is SupportedShell {
    return this.SUPPORTED_SHELLS.includes(shell as SupportedShell);
  }

  /**
   * 获取所有受支持的 shell 列表
   *
   * @returns 受支持的 shell 名称数组
   */
  static getSupportedShells(): SupportedShell[] {
    return [...this.SUPPORTED_SHELLS];
  }
}

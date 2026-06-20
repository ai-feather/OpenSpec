import { promises as fs } from 'fs';
import path from 'path';
import os from 'os';
import { FileSystemUtils } from '../../../utils/file-system.js';
import { InstallationResult } from '../factory.js';

/**
 * PowerShell 自动补全脚本安装程序。
 * 适用于 Windows PowerShell 5.1 和 PowerShell Core 7+
 */
export class PowerShellInstaller {
  private readonly homeDir: string;

  /**
   * PowerShell 配置方案配置管理标记
   */
  private readonly PROFILE_MARKERS = {
    start: '# OPENSPEC:START',
    end: '# OPENSPEC:END',
  };

  constructor(homeDir: string = os.homedir()) {
    this.homeDir = homeDir;
  }

  /**
   * 通过检查文件的 BOM（字节顺序标记）来检测编码。
   * 返回 Node.js BufferEncoding 和要在写入时保留的原始 BOM 字节。
   */
  private detectEncoding(buffer: Buffer): { encoding: BufferEncoding; bom: Buffer } {
    // UTF-16 LE BOM: FF FE
    if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
      return { encoding: 'utf16le', bom: Buffer.from([0xff, 0xfe]) };
    }
    // UTF-16 BE BOM: FE FF — Node 原生不支持
    if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
      throw new Error(
        '文件编码为 UTF-16 BE，不受支持。' +
          '请重新保存为 UTF-8 或 UTF-16 LE，然后重试。',
      );
    }
    // UTF-8 BOM: EF BB BF
    if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
      return { encoding: 'utf-8', bom: Buffer.from([0xef, 0xbb, 0xbf]) };
    }
    // 无 BOM → 默认 UTF-8
    return { encoding: 'utf-8', bom: Buffer.alloc(0) };
  }

  /**
   * 读取配置方案文件，保留其编码元数据以进行往返写入。
   * 如果文件使用 UTF-16 BE（Node 不支持），则抛出错误。
   */
  private async readProfileFile(filePath: string): Promise<{ content: string; encoding: BufferEncoding; bom: Buffer }> {
    const raw = await fs.readFile(filePath);
    const { encoding, bom } = this.detectEncoding(raw);
    const content = raw.subarray(bom.length).toString(encoding);
    return { content, encoding, bom };
  }

  /**
   * 写入配置方案文件，保留原始 BOM 和编码。
   */
  private async writeProfileFile(filePath: string, content: string, encoding: BufferEncoding, bom: Buffer): Promise<void> {
    const body = Buffer.from(content, encoding);
    await fs.writeFile(filePath, Buffer.concat([bom, body]));
  }

  /**
   * 获取 PowerShell 配置方案路径
   * 优先使用 $PROFILE 环境变量，回退到平台默认值
   *
   * @returns 配置方案路径
   */
  getProfilePath(): string {
    // 检查 $PROFILE 环境变量（在 PowerShell 中运行时设置）
    if (process.env.PROFILE) {
      return process.env.PROFILE;
    }

    // 回退到平台特定的默认值
    if (process.platform === 'win32') {
      // Windows: Documents/PowerShell/Microsoft.PowerShell_profile.ps1
      return path.join(this.homeDir, 'Documents', 'PowerShell', 'Microsoft.PowerShell_profile.ps1');
    } else {
      // macOS/Linux: .config/powershell/Microsoft.PowerShell_profile.ps1
      return path.join(this.homeDir, '.config', 'powershell', 'Microsoft.PowerShell_profile.ps1');
    }
  }

  /**
   * 获取要配置的所有 PowerShell 配置方案路径。
   * 在 Windows 上，返回 PowerShell Core 和 Windows PowerShell 5.1 路径。
   * 在 Unix 上，仅返回 PowerShell Core 路径。
   */
  private getAllProfilePaths(): string[] {
    // 如果设置了 PROFILE 环境变量，仅使用该路径
    if (process.env.PROFILE) {
      return [process.env.PROFILE];
    }

    if (process.platform === 'win32') {
      return [
        // PowerShell Core 6+（跨平台）
        path.join(this.homeDir, 'Documents', 'PowerShell', 'Microsoft.PowerShell_profile.ps1'),
        // Windows PowerShell 5.1（仅 Windows）
        path.join(this.homeDir, 'Documents', 'WindowsPowerShell', 'Microsoft.PowerShell_profile.ps1'),
      ];
    } else {
      // Unix 系统: 仅 PowerShell Core
      return [path.join(this.homeDir, '.config', 'powershell', 'Microsoft.PowerShell_profile.ps1')];
    }
  }

  /**
   * 获取自动补全脚本的安装路径
   *
   * @returns 安装路径
   */
  getInstallationPath(): string {
    const profilePath = this.getProfilePath();
    const profileDir = path.dirname(profilePath);
    return path.join(profileDir, 'OpenSpecCompletion.ps1');
  }

  /**
   * 如果存在，备份现有的自动补全文件
   *
   * @param targetPath - 要备份的文件路径
   * @returns 备份文件路径，如果不需要备份则返回 undefined
   */
  async backupExistingFile(targetPath: string): Promise<string | undefined> {
    try {
      await fs.access(targetPath);
      // 文件存在，创建备份
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = `${targetPath}.backup-${timestamp}`;
      await fs.copyFile(targetPath, backupPath);
      return backupPath;
    } catch {
      // 文件不存在，无需备份
      return undefined;
    }
  }

  /**
   * 生成 PowerShell 配置方案配置内容
   *
   * @param scriptPath - 自动补全脚本路径
   * @returns 配置内容
   */
  private generateProfileConfig(scriptPath: string): string {
    return [
      '# OpenSpec shell completions configuration',
      `if (Test-Path "${scriptPath}") {`,
      `    . "${scriptPath}"`,
      '}',
    ].join('\n');
  }

  /**
   * 配置 PowerShell 配置方案以加载自动补全脚本
   *
   * @param scriptPath - 自动补全脚本路径
   * @returns 如果配置成功则返回 true，否则返回 false
   */
  async configureProfile(scriptPath: string): Promise<boolean> {
    const profilePaths = this.getAllProfilePaths();
    let anyConfigured = false;

    for (const profilePath of profilePaths) {
      try {
        // 如果配置方案文件不存在，创建它
        const profileDir = path.dirname(profilePath);
        await fs.mkdir(profileDir, { recursive: true });

        let profileContent = '';
        let fileEncoding: BufferEncoding = 'utf-8';
        let fileBom: Buffer = Buffer.alloc(0);
        try {
          const file = await this.readProfileFile(profilePath);
          profileContent = file.content;
          fileEncoding = file.encoding;
          fileBom = file.bom;
        } catch (err: any) {
          // 如果文件不存在则没问题 — 我们将创建为 UTF-8。
          // 任何其他读取错误（权限、不支持的编码等）→ 跳过此配置方案。
          if (err?.code === 'ENOENT') {
            // 保持默认值
          } else {
            console.warn(`警告: 跳过 ${profilePath}: ${err?.message ?? String(err)}`);
            continue;
          }
        }

        // 检查是否已配置
        const scriptLine = `. "${scriptPath}"`;
        if (profileContent.includes(scriptLine)) {
          continue; // 已配置，跳过
        }

        // 添加带有标记的 OpenSpec 自动补全配置
        const openspecBlock = [
          '',
          '# OPENSPEC:START - OpenSpec completion (managed block, do not edit manually)',
          scriptLine,
          '# OPENSPEC:END',
          '',
        ].join('\n');

        const newContent = profileContent + openspecBlock;
        await this.writeProfileFile(profilePath, newContent, fileEncoding, fileBom);
        anyConfigured = true;
      } catch (error) {
        // 如果此配置方案失败，继续下一个
        console.warn(`警告: 无法配置 ${profilePath}: ${error}`);
      }
    }

    return anyConfigured;
  }

  /**
   * 移除 PowerShell 配置方案配置
   * 在卸载期间使用
   *
   * @returns 如果移除成功则返回 true，否则返回 false
   */
  async removeProfileConfig(): Promise<boolean> {
    const profilePaths = this.getAllProfilePaths();
    let anyRemoved = false;

    for (const profilePath of profilePaths) {
      try {
        // 使用编码检测读取配置方案内容
        let profileContent: string;
        let fileEncoding: BufferEncoding = 'utf-8';
        let fileBom: Buffer = Buffer.alloc(0);
        try {
          const file = await this.readProfileFile(profilePath);
          profileContent = file.content;
          fileEncoding = file.encoding;
          fileBom = file.bom;
        } catch (err: any) {
          if (err?.code === 'ENOENT') {
            continue; // 配置方案不存在，无需移除
          }
          console.warn(`警告: 无法读取 ${profilePath}: ${err?.message ?? String(err)}`);
          continue;
        }

        // 移除 OPENSPEC:START -> OPENSPEC:END 块
        const startMarker = '# OPENSPEC:START';
        const endMarker = '# OPENSPEC:END';
        const startIndex = profileContent.indexOf(startMarker);

        if (startIndex === -1) {
          continue; // 未找到 OpenSpec 块
        }

        const endIndex = profileContent.indexOf(endMarker, startIndex);
        if (endIndex === -1) {
          console.warn(`警告: 在 ${profilePath} 中找到开始标记但未找到结束标记`);
          continue;
        }

        // 移除块（包括标记和周围的换行符）
        const beforeBlock = profileContent.substring(0, startIndex);
        const afterBlock = profileContent.substring(endIndex + endMarker.length);

        // 清理多余的换行符
        const newContent = (beforeBlock.trimEnd() + '\n' + afterBlock.trimStart()).trim() + '\n';

        await this.writeProfileFile(profilePath, newContent, fileEncoding, fileBom);
        anyRemoved = true;
      } catch (error) {
        console.warn(`警告: 无法清理 ${profilePath}: ${error}`);
      }
    }

    return anyRemoved;
  }

  /**
   * 安装自动补全脚本
   *
   * @param completionScript - 要安装的自动补全脚本内容
   * @returns 包含状态和说明的安装结果
   */
  async install(completionScript: string): Promise<InstallationResult> {
    try {
      const targetPath = this.getInstallationPath();

      // 检查是否已安装且内容相同
      let isUpdate = false;
      try {
        const existingContent = await fs.readFile(targetPath, 'utf-8');
        if (existingContent === completionScript) {
          // 已安装且是最新
          return {
            success: true,
            installedPath: targetPath,
            message: '自动补全脚本已安装（已是最新）',
            instructions: [
              '自动补全脚本已安装且已是最新。',
              '如果自动补全不起作用，请尝试重启 PowerShell 或运行: . $PROFILE',
            ],
          };
        }
        // 文件存在但内容不同 - 这是更新
        isUpdate = true;
      } catch (error: any) {
        // 文件不存在或无法读取，继续安装
        console.debug(`无法读取位于 ${targetPath} 的现有自动补全文件: ${error.message}`);
      }

      // 确保目录存在
      const targetDir = path.dirname(targetPath);
      await fs.mkdir(targetDir, { recursive: true });

      // 如果正在更新，备份现有文件
      const backupPath = isUpdate ? await this.backupExistingFile(targetPath) : undefined;

      // 写入自动补全脚本
      await fs.writeFile(targetPath, completionScript, 'utf-8');

      // 自动配置 PowerShell 配置方案
      const profileConfigured = await this.configureProfile(targetPath);

      // 如果配置方案未自动配置，生成说明
      const instructions = profileConfigured ? undefined : this.generateInstructions(targetPath);

      // 确定合适的消息
      let message: string;
      if (isUpdate) {
        message = backupPath
          ? '自动补全脚本更新成功（已备份上一版本）'
          : '自动补全脚本更新成功';
      } else {
        message = profileConfigured
          ? '自动补全脚本安装成功且 PowerShell 配置方案配置成功'
          : '自动补全脚本为 PowerShell 安装成功';
      }

      return {
        success: true,
        installedPath: targetPath,
        backupPath,
        profileConfigured,
        message,
        instructions,
      };
    } catch (error) {
      return {
        success: false,
        message: `安装自动补全脚本失败: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * 生成启用自动补全的用户说明
   *
   * @param installedPath - 脚本安装的路径
   * @returns 说明字符串数组
   */
  private generateInstructions(installedPath: string): string[] {
    const profilePath = this.getProfilePath();

    return [
      '自动补全脚本安装成功。',
      '',
      `要启用自动补全，请将以下内容添加到您的 PowerShell 配置方案 (${profilePath}):`,
      '',
      '  # Source OpenSpec completions',
      `  if (Test-Path "${installedPath}") {`,
      `      . "${installedPath}"`,
      '  }',
      '',
      '然后重启 PowerShell 或运行: . $PROFILE',
    ];
  }

  /**
   * 卸载自动补全脚本
   *
   * @param options - 可选的卸载选项
   * @param options.yes - 跳过确认提示（由命令层处理）
   * @returns 卸载结果
   */
  async uninstall(options?: { yes?: boolean }): Promise<{ success: boolean; message: string }> {
    try {
      const targetPath = this.getInstallationPath();

      // 检查是否已安装
      try {
        await fs.access(targetPath);
      } catch {
        return {
          success: false,
          message: '自动补全脚本未安装',
        };
      }

      // 移除自动补全脚本
      await fs.unlink(targetPath);

      // 移除配置方案配置
      await this.removeProfileConfig();

      return {
        success: true,
        message: '自动补全脚本卸载成功',
      };
    } catch (error) {
      return {
        success: false,
        message: `卸载自动补全脚本失败: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
}

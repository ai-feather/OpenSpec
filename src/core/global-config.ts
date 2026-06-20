import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

// 常量
export const GLOBAL_CONFIG_DIR_NAME = 'openspec';
export const GLOBAL_CONFIG_FILE_NAME = 'config.json';
export const GLOBAL_DATA_DIR_NAME = 'openspec';

// TypeScript 类型
export type Profile = 'core' | 'custom';
export type Delivery = 'both' | 'skills' | 'commands';

// TypeScript 接口
export interface GlobalConfig {
  featureFlags?: Record<string, boolean>;
  profile?: Profile;
  delivery?: Delivery;
  workflows?: string[];
}

const DEFAULT_CONFIG: GlobalConfig = {
  featureFlags: {},
  profile: 'core',
  delivery: 'both',
};

/**
 * 获取全局配置目录路径，遵循 XDG 基础目录规范。
 *
 * - 所有平台: 如果设置了 XDG_CONFIG_HOME 则为 $XDG_CONFIG_HOME/openspec/
 * - Unix/macOS 回退: ~/.config/openspec/
 * - Windows 回退: %APPDATA%/openspec/
 */
export function getGlobalConfigDir(): string {
  // 当显式设置时，XDG_CONFIG_HOME 在所有平台上优先
  const xdgConfigHome = process.env.XDG_CONFIG_HOME;
  if (xdgConfigHome) {
    return path.join(xdgConfigHome, GLOBAL_CONFIG_DIR_NAME);
  }

  const platform = os.platform();

  if (platform === 'win32') {
    // Windows: 使用 %APPDATA%
    const appData = process.env.APPDATA;
    if (appData) {
      return path.join(appData, GLOBAL_CONFIG_DIR_NAME);
    }
    // 如果 APPDATA 未设置，Windows 的回退路径
    return path.join(os.homedir(), 'AppData', 'Roaming', GLOBAL_CONFIG_DIR_NAME);
  }

  // Unix/macOS 回退: ~/.config
  return path.join(os.homedir(), '.config', GLOBAL_CONFIG_DIR_NAME);
}

/**
 * 获取全局数据目录路径，遵循 XDG 基础目录规范。
 * 用于用户数据，如模式覆盖。
 *
 * - 所有平台: 如果设置了 XDG_DATA_HOME 则为 $XDG_DATA_HOME/openspec/
 * - Unix/macOS 回退: ~/.local/share/openspec/
 * - Windows 回退: %LOCALAPPDATA%/openspec/
 */
export interface GlobalDataDirOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  homedir?: string;
}

function joinGlobalDataPath(platform: NodeJS.Platform, ...segments: string[]): string {
  return platform === 'win32'
    ? path.win32.join(...segments)
    : path.posix.join(...segments);
}

export function getGlobalDataDir(options: GlobalDataDirOptions = {}): string {
  const env = options.env ?? process.env;
  const platform = options.platform ?? os.platform();

  // 当显式设置时，XDG_DATA_HOME 在所有平台上优先
  const xdgDataHome = env.XDG_DATA_HOME;
  if (xdgDataHome) {
    return joinGlobalDataPath(platform, xdgDataHome, GLOBAL_DATA_DIR_NAME);
  }

  const homedir = options.homedir ?? os.homedir();

  if (platform === 'win32') {
    // Windows: 使用 %LOCALAPPDATA%
    const localAppData = env.LOCALAPPDATA;
    if (localAppData) {
      return joinGlobalDataPath(platform, localAppData, GLOBAL_DATA_DIR_NAME);
    }
    // 如果 LOCALAPPDATA 未设置，Windows 的回退路径
    return joinGlobalDataPath(platform, homedir, 'AppData', 'Local', GLOBAL_DATA_DIR_NAME);
  }

  // Unix/macOS 回退: ~/.local/share
  return joinGlobalDataPath(platform, homedir, '.local', 'share', GLOBAL_DATA_DIR_NAME);
}

/**
 * 获取全局配置文件的路径。
 */
export function getGlobalConfigPath(): string {
  return path.join(getGlobalConfigDir(), GLOBAL_CONFIG_FILE_NAME);
}

/**
 * 从磁盘加载全局配置。
 * 如果文件不存在或无效，返回默认配置。
 * 将加载的配置与默认值合并，以确保新字段可用。
 */
export function getGlobalConfig(): GlobalConfig {
  const configPath = getGlobalConfigPath();

  try {
    if (!fs.existsSync(configPath)) {
      return { ...DEFAULT_CONFIG };
    }

    const content = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(content);

    // 与默认值合并（加载的值优先）
    const merged: GlobalConfig = {
      ...DEFAULT_CONFIG,
      ...parsed,
      // 深度合并 featureFlags
      featureFlags: {
        ...DEFAULT_CONFIG.featureFlags,
        ...(parsed.featureFlags || {})
      }
    };

    // 模式演进: 如果加载的配置中不存在新字段，则应用默认值
    if (parsed.profile === undefined) {
      merged.profile = DEFAULT_CONFIG.profile;
    }
    if (parsed.delivery === undefined) {
      merged.delivery = DEFAULT_CONFIG.delivery;
    }

    return merged;
  } catch (error) {
    // 对解析错误记录警告，但不记录缺失文件
    if (error instanceof SyntaxError) {
      console.error(`警告: ${configPath} 中的 JSON 无效，使用默认值`);
    }
    return { ...DEFAULT_CONFIG };
  }
}

/**
 * 将全局配置保存到磁盘。
 * 如果配置目录不存在则创建。
 */
export function saveGlobalConfig(config: GlobalConfig): void {
  const configDir = getGlobalConfigDir();
  const configPath = getGlobalConfigPath();

  // 如果目录不存在则创建
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }

  fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf-8');
}

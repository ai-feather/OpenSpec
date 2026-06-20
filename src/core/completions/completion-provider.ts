import { getActiveChangeIds, getSpecIds } from '../../utils/item-discovery.js';
import { listSchemas } from '../artifact-graph/index.js';

/**
 * 补全数据的缓存条目
 */
interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

/**
 * 为 OpenSpec 项目（变更和规格）提供动态补全建议。
 * 实现 2 秒缓存以避免在 Tab 补全期间过度文件系统操作。
 */
export class CompletionProvider {
  private readonly cacheTTL: number;
  private changeCache: CacheEntry<string[]> | null = null;
  private specCache: CacheEntry<string[]> | null = null;
  private schemaCache: CacheEntry<string[]> | null = null;

  /**
   * 创建新的补全提供程序
   *
   * @param cacheTTLMs - 缓存生存时间（毫秒）（默认：2000ms）
   * @param projectRoot - 项目根目录（默认：process.cwd()）
   */
  constructor(
    private readonly cacheTTLMs: number = 2000,
    private readonly projectRoot: string = process.cwd()
  ) {
    this.cacheTTL = cacheTTLMs;
  }

  /**
   * 获取所有活动变更 ID 用于补全
   *
   * @returns 变更 ID 数组
   */
  async getChangeIds(): Promise<string[]> {
    const now = Date.now();

    // 检查缓存是否有效
    if (this.changeCache && now - this.changeCache.timestamp < this.cacheTTL) {
      return this.changeCache.data;
    }

    // 获取新数据
    const changeIds = await getActiveChangeIds(this.projectRoot);

    // 更新缓存
    this.changeCache = {
      data: changeIds,
      timestamp: now,
    };

    return changeIds;
  }

  /**
   * 获取所有规格 ID 用于补全
   *
   * @returns 规格 ID 数组
   */
  async getSpecIds(): Promise<string[]> {
    const now = Date.now();

    // 检查缓存是否有效
    if (this.specCache && now - this.specCache.timestamp < this.cacheTTL) {
      return this.specCache.data;
    }

    // 获取新数据
    const specIds = await getSpecIds(this.projectRoot);

    // 更新缓存
    this.specCache = {
      data: specIds,
      timestamp: now,
    };

    return specIds;
  }

  /**
   * 获取所有模式名称用于补全
   *
   * @returns 模式名称数组
   */
  async getSchemaNames(): Promise<string[]> {
    const now = Date.now();

    // 检查缓存是否有效
    if (this.schemaCache && now - this.schemaCache.timestamp < this.cacheTTL) {
      return this.schemaCache.data;
    }

    // 获取新数据
    const schemaNames = listSchemas(this.projectRoot);

    // 更新缓存
    this.schemaCache = {
      data: schemaNames,
      timestamp: now,
    };

    return schemaNames;
  }

  /**
   * 获取变更和规格 ID 用于补全
   *
   * @returns 包含 changeIds 和 specIds 数组的对象
   */
  async getAllIds(): Promise<{ changeIds: string[]; specIds: string[] }> {
    const [changeIds, specIds] = await Promise.all([
      this.getChangeIds(),
      this.getSpecIds(),
    ]);

    return { changeIds, specIds };
  }

  /**
   * 清除所有缓存数据
   */
  clearCache(): void {
    this.changeCache = null;
    this.specCache = null;
    this.schemaCache = null;
  }

  /**
   * 获取缓存统计信息用于调试
   *
   * @returns 缓存状态信息
   */
  getCacheStats(): {
    changeCache: { valid: boolean; age?: number };
    specCache: { valid: boolean; age?: number };
    schemaCache: { valid: boolean; age?: number };
  } {
    const now = Date.now();

    return {
      changeCache: {
        valid: this.changeCache !== null && now - this.changeCache.timestamp < this.cacheTTL,
        age: this.changeCache ? now - this.changeCache.timestamp : undefined,
      },
      specCache: {
        valid: this.specCache !== null && now - this.specCache.timestamp < this.cacheTTL,
        age: this.specCache ? now - this.specCache.timestamp : undefined,
      },
      schemaCache: {
        valid: this.schemaCache !== null && now - this.schemaCache.timestamp < this.cacheTTL,
        age: this.schemaCache ? now - this.schemaCache.timestamp : undefined,
      },
    };
  }
}

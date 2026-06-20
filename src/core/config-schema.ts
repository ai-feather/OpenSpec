import { z } from 'zod';

/**
 * OpenSpec 全局配置的 Zod 模式。
 * 使用 passthrough() 保留未知字段以确保向前兼容。
 */
export const GlobalConfigSchema = z
  .object({
    featureFlags: z
      .record(z.string(), z.boolean())
      .optional()
      .default({}),
    profile: z
      .enum(['core', 'custom'])
      .optional()
      .default('core'),
    delivery: z
      .enum(['both', 'skills', 'commands'])
      .optional()
      .default('both'),
    workflows: z
      .array(z.string())
      .optional(),
  })
  .passthrough();

export type GlobalConfigType = z.infer<typeof GlobalConfigSchema>;

/**
 * 默认配置值。
 */
export const DEFAULT_CONFIG: GlobalConfigType = {
  featureFlags: {},
  profile: 'core',
  delivery: 'both',
};

const KNOWN_TOP_LEVEL_KEYS = new Set([...Object.keys(DEFAULT_CONFIG), 'workflows']);

/**
 * 校验 CLI set 操作的配置键路径。
 * 除非调用方显式允许，否则拒绝未知的顶级键。
 */
export function validateConfigKeyPath(path: string): { valid: boolean; reason?: string } {
  const rawKeys = path.split('.');

  if (rawKeys.length === 0 || rawKeys.some((key) => key.trim() === '')) {
    return { valid: false, reason: '键路径不能为空' };
  }

  const rootKey = rawKeys[0];
  if (!KNOWN_TOP_LEVEL_KEYS.has(rootKey)) {
    return { valid: false, reason: `未知的顶级键 "${rootKey}"` };
  }

  if (rootKey === 'featureFlags') {
    if (rawKeys.length > 2) {
      return { valid: false, reason: 'featureFlags 值为布尔值，不支持嵌套键' };
    }
    return { valid: true };
  }

  if (rawKeys.length > 1) {
    return { valid: false, reason: `"${rootKey}" 不支持嵌套键` };
  }

  return { valid: true };
}

/**
 * 使用点表示法从对象中获取嵌套值。
 *
 * @param obj - 要访问的对象
 * @param path - 点分隔的路径（例如 "featureFlags.someFlag"）
 * @returns 路径处的值，如果未找到则返回 undefined
 */
export function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const keys = path.split('.');
  let current: unknown = obj;

  for (const key of keys) {
    if (current === null || current === undefined) {
      return undefined;
    }
    if (typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }

  return current;
}

/**
 * 使用点表示法在对象中设置嵌套值。
 * 根据需要创建中间对象。
 *
 * @param obj - 要修改的对象（原地修改）
 * @param path - 点分隔的路径（例如 "featureFlags.someFlag"）
 * @param value - 要设置的值
 */
export function setNestedValue(obj: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.');
  let current: Record<string, unknown> = obj;

  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (current[key] === undefined || current[key] === null || typeof current[key] !== 'object') {
      current[key] = {};
    }
    current = current[key] as Record<string, unknown>;
  }

  const lastKey = keys[keys.length - 1];
  current[lastKey] = value;
}

/**
 * 使用点表示法从对象中删除嵌套值。
 *
 * @param obj - 要修改的对象（原地修改）
 * @param path - 点分隔的路径（例如 "featureFlags.someFlag"）
 * @returns 如果键存在并被删除则返回 true，否则返回 false
 */
export function deleteNestedValue(obj: Record<string, unknown>, path: string): boolean {
  const keys = path.split('.');
  let current: Record<string, unknown> = obj;

  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (current[key] === undefined || current[key] === null || typeof current[key] !== 'object') {
      return false;
    }
    current = current[key] as Record<string, unknown>;
  }

  const lastKey = keys[keys.length - 1];
  if (lastKey in current) {
    delete current[lastKey];
    return true;
  }
  return false;
}

/**
 * 将字符串值强制转换为其适当的类型。
 * - "true" / "false" -> 布尔值
 * - 数字字符串 -> 数字
 * - 其他 -> 字符串
 *
 * @param value - 要强制转换的字符串值
 * @param forceString - 如果为 true，则始终以字符串形式返回值
 * @returns 强制转换后的值
 */
export function coerceValue(value: string, forceString: boolean = false): string | number | boolean {
  if (forceString) {
    return value;
  }

  // 布尔值强制转换
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }

  // 数字强制转换 - 必须是有效的有限数字
  const num = Number(value);
  if (!isNaN(num) && isFinite(num) && value.trim() !== '') {
    return num;
  }

  return value;
}

/**
 * 为类 YAML 显示格式化值。
 *
 * @param value - 要格式化的值
 * @param indent - 当前缩进级别
 * @returns 格式化后的字符串
 */
export function formatValueYaml(value: unknown, indent: number = 0): string {
  const indentStr = '  '.repeat(indent);

  if (value === null || value === undefined) {
    return 'null';
  }

  if (typeof value === 'boolean' || typeof value === 'number') {
    return String(value);
  }

  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return '[]';
    }
    return value.map((item) => `${indentStr}- ${formatValueYaml(item, indent + 1)}`).join('\n');
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) {
      return '{}';
    }
    return entries
      .map(([key, val]) => {
        const formattedVal = formatValueYaml(val, indent + 1);
        if (typeof val === 'object' && val !== null && Object.keys(val).length > 0) {
          return `${indentStr}${key}:\n${formattedVal}`;
        }
        return `${indentStr}${key}: ${formattedVal}`;
      })
      .join('\n');
  }

  return String(value);
}

/**
 * 根据模式校验配置对象。
 *
 * @param config - 要校验的配置
 * @returns 校验结果，包含成功状态和可选的错误消息
 */
export function validateConfig(config: unknown): { success: boolean; error?: string } {
  try {
    GlobalConfigSchema.parse(config);
    return { success: true };
  } catch (error) {
    if (error instanceof z.ZodError) {
      const zodError = error as z.ZodError;
      const messages = zodError.issues.map((e) => `${e.path.join('.')}: ${e.message}`);
      return { success: false, error: messages.join('; ') };
    }
    return { success: false, error: '未知的校验错误' };
  }
}

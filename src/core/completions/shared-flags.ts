import type { FlagDefinition } from './types.js';

/**
 * 跨多个命令使用的通用标志。
 */
export const COMMON_FLAGS = {
  json: {
    name: 'json',
    description: '以 JSON 格式输出',
  } as FlagDefinition,
  jsonValidation: {
    name: 'json',
    description: '以 JSON 格式输出校验结果',
  } as FlagDefinition,
  strict: {
    name: 'strict',
    description: '启用严格校验模式',
  } as FlagDefinition,
  noInteractive: {
    name: 'no-interactive',
    description: '禁用交互式提示',
  } as FlagDefinition,
  type: {
    name: 'type',
    description: '当有歧义时指定项目类型',
    takesValue: true,
    values: ['change', 'spec'],
  } as FlagDefinition,
} as const;

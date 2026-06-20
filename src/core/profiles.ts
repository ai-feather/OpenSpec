/**
 * 配置方案系统
 *
 * 定义工作流配置方案，控制安装哪些工作流。
 * 配置方案决定哪些工作流；delivery（在全局配置中）决定如何交付。
 */

import type { Profile } from './global-config.js';

/**
 * 'core' 配置方案中包含的核心工作流。
 * 这些为新用户提供精简的体验。
 */
export const CORE_WORKFLOWS = ['propose', 'explore', 'apply', 'sync', 'archive'] as const;

/**
 * 系统中所有可用的工作流。
 */
export const ALL_WORKFLOWS = [
  'propose',
  'explore',
  'new',
  'continue',
  'apply',
  'ff',
  'sync',
  'archive',
  'bulk-archive',
  'verify',
  'onboard',
] as const;

export type WorkflowId = (typeof ALL_WORKFLOWS)[number];
export type CoreWorkflowId = (typeof CORE_WORKFLOWS)[number];

/**
 * 解析给定配置方案应激活哪些工作流。
 *
 * - 'core' 配置方案始终返回 CORE_WORKFLOWS
 * - 'custom' 配置方案返回提供的 customWorkflows，如果未提供则返回空数组
 */
export function getProfileWorkflows(
  profile: Profile,
  customWorkflows?: string[]
): readonly string[] {
  if (profile === 'custom') {
    return customWorkflows ?? [];
  }
  return CORE_WORKFLOWS;
}

import {
  INITIATIVE_DECISIONS_FILE_NAME,
  INITIATIVE_DESIGN_FILE_NAME,
  INITIATIVE_MARKDOWN_FILE_NAMES,
  INITIATIVE_QUESTIONS_FILE_NAME,
  INITIATIVE_REQUIREMENTS_FILE_NAME,
  INITIATIVE_TASKS_FILE_NAME,
  type InitiativeMarkdownFileName,
  type InitiativeState,
} from './schema.js';

export interface InitiativeTemplateFile {
  fileName: InitiativeMarkdownFileName;
  content: string;
}

function withTrailingNewline(content: string): string {
  return content.endsWith('\n') ? content : `${content}\n`;
}

export function buildInitiativeRequirementsTemplate(state: InitiativeState): string {
  return withTrailingNewline(`# 需求

## 产品意图

${state.summary}

## 已接受需求

- 待定

## 不在范围内

- 待定
`);
}

export function buildInitiativeDesignTemplate(state: InitiativeState): string {
  return withTrailingNewline(`# 设计

## 背景

${state.summary}

## 方案

待定

## 影响范围

- 待定

## 依赖

- 待定

## 风险

- 待定
`);
}

export function buildInitiativeDecisionsTemplate(state: InitiativeState): string {
  return withTrailingNewline(`# 决策

## 已接受决策

### ${state.created}: ${state.title}

- 决策：待定
- 原因：待定
- 影响：待定
`);
}

export function buildInitiativeQuestionsTemplate(): string {
  return withTrailingNewline(`# 问题

## 开放问题

- 待定

## 已解决问题

- 待定
`);
}

export function buildInitiativeTasksTemplate(): string {
  return withTrailingNewline(`# 任务

## 协调任务

- [ ] 待定
`);
}

export function buildDefaultInitiativeFiles(state: InitiativeState): InitiativeTemplateFile[] {
  const templates: Record<InitiativeMarkdownFileName, string> = {
    [INITIATIVE_REQUIREMENTS_FILE_NAME]: buildInitiativeRequirementsTemplate(state),
    [INITIATIVE_DESIGN_FILE_NAME]: buildInitiativeDesignTemplate(state),
    [INITIATIVE_DECISIONS_FILE_NAME]: buildInitiativeDecisionsTemplate(state),
    [INITIATIVE_QUESTIONS_FILE_NAME]: buildInitiativeQuestionsTemplate(),
    [INITIATIVE_TASKS_FILE_NAME]: buildInitiativeTasksTemplate(),
  };

  return INITIATIVE_MARKDOWN_FILE_NAMES.map((fileName) => ({
    fileName,
    content: templates[fileName],
  }));
}

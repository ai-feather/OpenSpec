/**
 * Zsh 自动补全脚本的静态模板字符串。
 * 这些是 Zsh 特定的辅助函数，永远不会改变。
 */

export const ZSH_DYNAMIC_HELPERS = `# 动态补全辅助函数

# 使用 openspec __complete 获取可用的变更
_openspec_complete_changes() {
  local -a changes
  while IFS=$'\\t' read -r id desc; do
    changes+=("$id:$desc")
  done < <(openspec __complete changes 2>/dev/null)
  _describe "change" changes
}

# 使用 openspec __complete 获取可用的规格
_openspec_complete_specs() {
  local -a specs
  while IFS=$'\\t' read -r id desc; do
    specs+=("$id:$desc")
  done < <(openspec __complete specs 2>/dev/null)
  _describe "spec" specs
}

# 获取变更和规格
_openspec_complete_items() {
  local -a items
  while IFS=$'\\t' read -r id desc; do
    items+=("$id:$desc")
  done < <(openspec __complete changes 2>/dev/null)
  while IFS=$'\\t' read -r id desc; do
    items+=("$id:$desc")
  done < <(openspec __complete specs 2>/dev/null)
  _describe "item" items
}

# 使用 openspec __complete 获取可用的模式
_openspec_complete_schemas() {
  local -a schemas
  while IFS=$'\\t' read -r id desc; do
    schemas+=("$id:$desc")
  done < <(openspec __complete schemas 2>/dev/null)
  _describe "schema" schemas
}`;

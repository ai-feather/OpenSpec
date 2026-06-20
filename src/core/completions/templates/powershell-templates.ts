/**
 * PowerShell 自动补全脚本的静态模板字符串。
 * 这些是 PowerShell 特定的辅助函数，永远不会改变。
 */

export const POWERSHELL_DYNAMIC_HELPERS = `# 动态补全辅助函数

function Get-OpenSpecChanges {
    $output = openspec __complete changes 2>$null
    if ($output) {
        $output | ForEach-Object {
            ($_ -split "\\t")[0]
        }
    }
}

function Get-OpenSpecSpecs {
    $output = openspec __complete specs 2>$null
    if ($output) {
        $output | ForEach-Object {
            ($_ -split "\\t")[0]
        }
    }
}

function Get-OpenSpecSchemas {
    $output = openspec __complete schemas 2>$null
    if ($output) {
        $output | ForEach-Object {
            ($_ -split "\\t")[0]
        }
    }
}
`;

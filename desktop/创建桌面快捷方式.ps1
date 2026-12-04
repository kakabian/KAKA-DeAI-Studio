$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $root 'KAKA消痕工坊.exe'
if (-not (Test-Path -LiteralPath $target)) { throw '请先完整解压Windows便携包，再创建快捷方式。' }
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'KAKA 消痕工坊.lnk'))
$shortcut.TargetPath = $target
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = (Join-Path $PSScriptRoot 'kaka.ico')
$shortcut.Description = 'KAKA 消痕工坊 · 去AI味与朱雀检测工作台'
$shortcut.Save()

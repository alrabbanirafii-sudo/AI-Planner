param(
  [string]$TargetDir = (Split-Path -Parent $PSScriptRoot),
  [string]$ShortcutName = "AI-Planner"
)

$ErrorActionPreference = "Stop"

$vbsPath = Join-Path $TargetDir "scripts\launch-ai-planner.vbs"
$iconPath = Join-Path $TargetDir "public\ai-planner.ico"

if (-not (Test-Path $vbsPath)) {
  throw "Launcher VBS tidak ditemukan di: $vbsPath"
}
if (-not (Test-Path $iconPath)) {
  throw "Ikon tidak ditemukan di: $iconPath"
}

$desktopDir = [Environment]::GetFolderPath("Desktop")
$shortcutPath = Join-Path $desktopDir "$ShortcutName.lnk"

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = "wscript.exe"
$shortcut.Arguments = "//B //Nologo `"$vbsPath`""
$shortcut.WorkingDirectory = $TargetDir
$shortcut.IconLocation = "$iconPath,0"
$shortcut.Description = "AI-Planner (Localhost:3100)"
$shortcut.Save()

Write-Output "Shortcut berhasil dibuat: $shortcutPath"

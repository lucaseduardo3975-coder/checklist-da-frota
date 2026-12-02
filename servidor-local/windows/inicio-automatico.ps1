$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$startup = [Environment]::GetFolderPath('Startup')
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut((Join-Path $startup 'Checklist da Frota.lnk'))
$shortcut.TargetPath = Join-Path $root '2-INICIAR-SERVIDOR.cmd'
$shortcut.WorkingDirectory = $root
$shortcut.WindowStyle = 7
$shortcut.Description = 'Servidor local do Checklist da Frota'
$shortcut.Save()
Write-Host 'O servidor iniciara minimizado quando este usuario entrar no Windows.'
Write-Host 'Mantenha a sessao aberta, o notebook ligado e a internet conectada.'

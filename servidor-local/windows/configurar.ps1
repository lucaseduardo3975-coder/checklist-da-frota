$ErrorActionPreference = 'Stop'
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Set-Location (Split-Path $PSScriptRoot -Parent)
try {
  if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) {
    throw 'Instale primeiro o Node.js LTS pelo site https://nodejs.org/en/download e reabra este arquivo.'
  }
  $nodeVersion = (& node.exe --version | Select-Object -Last 1)
  $major = [int](($nodeVersion -replace '^v','').Split('.')[0])
  if ($major -lt 22) { throw 'Instale Node.js 22 ou mais recente (LTS).' }
  $pgBin = Get-ChildItem "$env:ProgramFiles\PostgreSQL" -Directory -ErrorAction SilentlyContinue | Sort-Object { [int]($_.Name -replace '\D','') } -Descending | ForEach-Object { Join-Path $_.FullName 'bin' } | Where-Object { Test-Path (Join-Path $_ 'pg_dump.exe') } | Select-Object -First 1
  if (-not $pgBin) {
    $pgBin = Read-Host 'Pasta bin do PostgreSQL (exemplo C:\Program Files\PostgreSQL\18\bin)'
  }
  if (-not (Test-Path (Join-Path $pgBin 'pg_dump.exe'))) { throw 'Instale o PostgreSQL pelo site https://www.postgresql.org/download/windows/ e tente novamente.' }
  $configDir = Join-Path $env:LOCALAPPDATA 'ChecklistFrota'
  if (Test-Path (Join-Path $configDir 'config.json')) { throw 'Ja configurado. Use 2-INICIAR-SERVIDOR.cmd. Os dados existentes foram preservados.' }
  New-Item -ItemType Directory -Force -Path $configDir | Out-Null
  $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
  $acl = New-Object System.Security.AccessControl.DirectorySecurity
  $acl.SetAccessRuleProtection($true,$false)
  $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($identity,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))
  $systemIdentity = New-Object System.Security.Principal.SecurityIdentifier('S-1-5-18')
  $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($systemIdentity,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))
  # Windows PowerShell 5.1: persist only the modified DACL, without requesting SACL privileges.
  [System.IO.Directory]::SetAccessControl($configDir, $acl)
  Write-Host 'Instalando os componentes do servidor...'
  & npm.cmd ci --omit=dev --ignore-scripts --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel instalar os componentes. Confira a internet.' }
  $empresa = Read-Host 'Nome da empresa'
  $nome = Read-Host 'Nome do administrador'
  $email = Read-Host 'E-mail de acesso do administrador'
  $adminSecure = Read-Host 'Crie a senha do administrador (minimo 12 caracteres)' -AsSecureString
  $confirmSecure = Read-Host 'Repita a senha do administrador' -AsSecureString
  $adminPassword = (New-Object System.Net.NetworkCredential('', $adminSecure)).Password
  $confirm = (New-Object System.Net.NetworkCredential('', $confirmSecure)).Password
  if ($adminPassword -cne $confirm) { throw 'As senhas nao coincidem.' }
  $pgSecure = Read-Host 'Senha postgres criada ao instalar o PostgreSQL' -AsSecureString
  $pgPassword = (New-Object System.Net.NetworkCredential('', $pgSecure)).Password
  $port = Read-Host 'Porta do PostgreSQL (Enter para 5432)'
  if (-not $port) { $port = '5432' }
  $backupDir = Read-Host 'Pasta de backup (Enter para usar a pasta local do aplicativo)'
  $values = @{empresa=$empresa;adminName=$nome;adminEmail=$email;adminPassword=$adminPassword;pgPassword=$pgPassword;pgPort=[int]$port;pgBin=$pgBin;backupDir=$backupDir;siteUrl='https://checklist.example.invalid'}
  $values | ConvertTo-Json -Depth 4 -Compress | & node.exe configure.mjs
  if ($LASTEXITCODE -ne 0) { throw 'A configuracao nao foi concluida. Leia o erro acima.' }
  Write-Host 'Pronto. Inicie o servidor e abra http://127.0.0.1:3210/health para conferir.'
} catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
finally { $pgPassword='';$adminPassword='';$confirm='';$values=$null }

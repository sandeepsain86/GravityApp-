$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo
node scripts/backup_restore.js backup
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

<#
.SYNOPSIS
  Configures restricted `linkedin_mcp_app` runtime role on the existing Neon PostgreSQL database (`linkedin_mcp`),
  runs `npx prisma migrate deploy` via the direct `linkedin_mcp_migrator` connection, and writes a gitignored
  `.env.neon` (or prints safe non-secret summary) without exposing passwords in logs or chat.
#>
$ErrorActionPreference = "Stop"

$psqlCmd = Get-Command psql -ErrorAction SilentlyContinue
if ($psqlCmd) {
  $psql = $psqlCmd.Source
} else {
  $psql = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending |
    Select-Object -First 1 -ExpandProperty FullName
  if (-not $psql) {
    throw "psql.exe not found. Ensure PostgreSQL bin directory is on PATH."
  }
}

function Read-SecretPlain([string]$prompt) {
  $sec = Read-Host $prompt -AsSecureString
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try {
    return [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  } finally {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

function New-RandomPassword {
  $chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
  $bytes = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

$directMigratorUrl = Read-SecretPlain "Paste your Neon DIRECT connection string for linkedin_mcp_migrator (ep-... with sslmode=require)"
$pooledHost = Read-Host "Enter your Neon POOLED host (e.g. ep-...-pooler.ap-southeast-1.aws.neon.tech)"

$appPass = New-RandomPassword

$sql = @"
DO `$`$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'linkedin_mcp_app') THEN
    CREATE ROLE linkedin_mcp_app WITH LOGIN PASSWORD '$appPass';
  ELSE
    ALTER ROLE linkedin_mcp_app WITH PASSWORD '$appPass';
  END IF;
END
`$`$;

REVOKE ALL ON DATABASE linkedin_mcp FROM PUBLIC;
GRANT CONNECT ON DATABASE linkedin_mcp TO linkedin_mcp_migrator;
GRANT CONNECT ON DATABASE linkedin_mcp TO linkedin_mcp_app;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO linkedin_mcp_migrator;
GRANT USAGE ON SCHEMA public TO linkedin_mcp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE linkedin_mcp_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO linkedin_mcp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE linkedin_mcp_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO linkedin_mcp_app;
"@

$sql | & $psql $directMigratorUrl -v ON_ERROR_STOP=1 | Out-Null

$env:MIGRATE_DATABASE_URL = $directMigratorUrl
npx prisma migrate deploy

$grantExistingSql = @"
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO linkedin_mcp_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO linkedin_mcp_app;
"@
$grantExistingSql | & $psql $directMigratorUrl -v ON_ERROR_STOP=1 | Out-Null

$pooledRuntimeUrl = "postgresql://linkedin_mcp_app:${appPass}@${pooledHost}/linkedin_mcp?sslmode=require&connection_limit=10&pool_timeout=15"
$envProdLocal = Join-Path (Split-Path -Parent $PSScriptRoot) ".env.production.local"
@"
# Generated locally (gitignored). Copy values into your cloud host secrets UI.
DATABASE_URL=$pooledRuntimeUrl
MIGRATE_DATABASE_URL=$directMigratorUrl
"@ | Set-Content -Path $envProdLocal -Encoding UTF8

Write-Host "[PASS] Neon roles configured, migrations deployed, and pooled/direct URLs saved to .env.production.local (gitignored)."

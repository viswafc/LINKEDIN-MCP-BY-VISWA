<#
.SYNOPSIS
  Creates isolated PostgreSQL databases and non-superuser roles for LINKEDIN MCP BY VISWA,
  and writes a gitignored .env file without printing passwords to terminal logs.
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
    throw "psql.exe not found. Ensure PostgreSQL bin directory is installed and on PATH."
  }
}

function New-RandomPassword {
  $chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
  $bytes = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $result = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
  return $result
}

$securePgPass = Read-Host "Enter your PostgreSQL 'postgres' superuser password" -AsSecureString
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePgPass)
try {
  $pgPassPlain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
} finally {
  [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

$migratorPass = New-RandomPassword
$appPass = New-RandomPassword

$env:PGPASSWORD = $pgPassPlain

try {
  $rolesSql = @"
DO `$`$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'linkedin_mcp_migrator') THEN
    CREATE ROLE linkedin_mcp_migrator WITH LOGIN PASSWORD '$migratorPass';
  ELSE
    ALTER ROLE linkedin_mcp_migrator WITH PASSWORD '$migratorPass';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'linkedin_mcp_app') THEN
    CREATE ROLE linkedin_mcp_app WITH LOGIN PASSWORD '$appPass';
  ELSE
    ALTER ROLE linkedin_mcp_app WITH PASSWORD '$appPass';
  END IF;
END
`$`$;
"@

  $rolesSql | & $psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -v ON_ERROR_STOP=1 | Out-Null

  foreach ($db in @("linkedin_mcp_dev", "linkedin_mcp_test")) {
    $exists = & $psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$db';"
    if ($exists -ne "1") {
      & $psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $db OWNER linkedin_mcp_migrator;" | Out-Null
    }

    $privSql = @"
REVOKE ALL ON DATABASE $db FROM PUBLIC;
GRANT CONNECT ON DATABASE $db TO linkedin_mcp_migrator;
GRANT CONNECT ON DATABASE $db TO linkedin_mcp_app;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO linkedin_mcp_migrator;
GRANT USAGE ON SCHEMA public TO linkedin_mcp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO linkedin_mcp_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO linkedin_mcp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE linkedin_mcp_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO linkedin_mcp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE linkedin_mcp_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO linkedin_mcp_app;
"@
    $privSql | & $psql -h 127.0.0.1 -p 5432 -U postgres -d $db -v ON_ERROR_STOP=1 | Out-Null
  }

  $repoRoot = Split-Path -Parent $PSScriptRoot
  $envPath = Join-Path $repoRoot ".env"
  $envContent = @"
# Local Development Environment (Generated locally; gitignored)
NODE_ENV=development
HOST=127.0.0.1
PORT=3000

APP_BASE_URL=http://127.0.0.1:3000
WEB_BASE_URL=http://127.0.0.1:5173
CORS_ALLOWED_ORIGINS=http://127.0.0.1:5173,http://localhost:5173
TRUST_PROXY=false

# Runtime application role (non-superuser)
DATABASE_URL=postgresql://linkedin_mcp_app:${appPass}@127.0.0.1:5432/linkedin_mcp_dev?schema=public
TEST_DATABASE_URL=postgresql://linkedin_mcp_app:${appPass}@127.0.0.1:5432/linkedin_mcp_test?schema=public

# Migration role (used by prisma migrate deploy / dev)
MIGRATE_DATABASE_URL=postgresql://linkedin_mcp_migrator:${migratorPass}@127.0.0.1:5432/linkedin_mcp_dev?schema=public
TEST_MIGRATE_DATABASE_URL=postgresql://linkedin_mcp_migrator:${migratorPass}@127.0.0.1:5432/linkedin_mcp_test?schema=public

LOG_LEVEL=debug
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=120
BODY_SIZE_LIMIT=100kb

MCP_ENABLED=true
MCP_ALLOWED_HOSTS=127.0.0.1:3000,localhost:3000
"@
  Set-Content -Path $envPath -Value $envContent -Encoding UTF8

  Write-Host "PostgreSQL roles, databases (linkedin_mcp_dev, linkedin_mcp_test), privileges, and .env configured successfully."
} finally {
  $env:PGPASSWORD = $null
  $pgPassPlain = $null
  $migratorPass = $null
  $appPass = $null
}

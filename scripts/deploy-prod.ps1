# Production deploy script for Windows / PowerShell
# Usage: .\scripts\deploy-prod.ps1 -Domain "yourdomain.com" -JwtSecret "your-secret"

param(
    [Parameter(Mandatory = $true)]
    [string]$Domain,

    [Parameter(Mandatory = $true)]
    [string]$JwtSecret
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

Set-Location $root

Write-Host "Building frontend..." -ForegroundColor Cyan
Set-Location frontend
npm ci
npm run build
Set-Location $root

$caddyPath = Join-Path $root "deploy\Caddyfile"
$caddyContent = @"
$Domain {
    handle /api/* {
        reverse_proxy backend:8000
    }
    handle /ws {
        reverse_proxy backend:8000
    }
    handle /health {
        reverse_proxy backend:8000
    }

    handle {
        root * /srv/frontend
        file_server
        try_files {path} /index.html
    }
}
"@
Set-Content -Path $caddyPath -Value $caddyContent -Encoding UTF8

$env:JWT_SECRET_KEY = $JwtSecret
$env:CORS_ORIGINS = "[`"https://$Domain`"]"

Write-Host "Starting Docker Compose (production)..." -ForegroundColor Cyan
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build

Write-Host ""
Write-Host "Deployed! Open https://$Domain" -ForegroundColor Green
Write-Host "Ensure DNS points to this server and ports 80/443 are open." -ForegroundColor Yellow

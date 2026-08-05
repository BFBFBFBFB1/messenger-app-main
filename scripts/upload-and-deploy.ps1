# Upload project to VPS and start (run from Windows PowerShell)
# Usage: .\scripts\upload-and-deploy.ps1 -ServerIp "161.104.17.181"
#
# Requires: SSH password or key for root@ServerIp
# Builds frontend locally, keeps a stable JWT_SECRET on the server.

param(
    [Parameter(Mandatory = $true)]
    [string]$ServerIp,

    [string]$RemotePath = "/opt/messenger"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$archive = Join-Path $env:TEMP "messenger-deploy.tgz"

$env:Path = "C:\Program Files\nodejs;" + $env:Path

Write-Host "Building frontend..." -ForegroundColor Cyan
Push-Location (Join-Path $root "frontend")
npm install --no-fund --no-audit
npm run build
Pop-Location

Write-Host "Packing project (with frontend/dist)..." -ForegroundColor Cyan
Set-Location $root

if (-not (Get-Command tar -ErrorAction SilentlyContinue)) {
    throw "tar not found. Install Git for Windows or use WSL."
}

tar -czf $archive --exclude=node_modules --exclude=.git --exclude=backend/.venv --exclude=backend/__pycache__ --exclude="*.db" --exclude=frontend/node_modules .

Write-Host "Uploading to root@${ServerIp}:${RemotePath} ..." -ForegroundColor Cyan
Write-Host "You will be asked for the SSH password (several times)." -ForegroundColor Yellow

ssh "root@$ServerIp" "mkdir -p $RemotePath"
scp $archive "root@${ServerIp}:/tmp/messenger-deploy.tgz"

$remoteScript = @"
#!/bin/bash
set -e
mkdir -p $RemotePath
cd $RemotePath
tar -xzf /tmp/messenger-deploy.tgz
rm -f /tmp/messenger-deploy.tgz

# Persist JWT across deploys (do NOT regenerate each time — that kills sessions/WS)
if [ ! -f .env ]; then
  echo "JWT_SECRET_KEY=`$(openssl rand -hex 32)" > .env
  echo "Created .env with stable JWT_SECRET_KEY"
fi
set -a
. ./.env
set +a

# Drop heavy Node frontend container if present
docker rm -f messenger-frontend-1 2>/dev/null || true

docker compose -f docker-compose.yml -f docker-compose.server.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.server.yml ps
curl -sS http://127.0.0.1:8000/health || true
curl -sS -I http://127.0.0.1/ | head -n 5 || true
echo DONE: open http://$ServerIp
"@
$remoteScript = $remoteScript -replace "`r`n", "`n" -replace "`r", "`n"
$localSh = Join-Path $env:TEMP "messenger-remote-deploy.sh"
[System.IO.File]::WriteAllText($localSh, $remoteScript, [System.Text.UTF8Encoding]::new($false))

scp $localSh "root@${ServerIp}:/tmp/messenger-remote-deploy.sh"
ssh "root@$ServerIp" "bash /tmp/messenger-remote-deploy.sh && rm -f /tmp/messenger-remote-deploy.sh"

Write-Host "Done. Open http://$ServerIp" -ForegroundColor Green

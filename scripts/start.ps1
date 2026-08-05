# Запуск мессенджера через Docker Compose
# Требования: Docker Desktop установлен и запущен

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot

function Find-Docker {
    $candidates = @(
        "docker",
        "$env:ProgramFiles\Docker\Docker\resources\bin\docker.exe",
        "$env:ProgramFiles\Docker\Docker\resources\docker.exe"
    )
    foreach ($path in $candidates) {
        if (Get-Command $path -ErrorAction SilentlyContinue) {
            return (Get-Command $path).Source
        }
        if (Test-Path $path) { return $path }
    }
    return $null
}

$docker = Find-Docker
if (-not $docker) {
    Write-Host ""
    Write-Host "Docker не найден в PATH." -ForegroundColor Red
    Write-Host ""
    Write-Host "1. Установите Docker Desktop: https://www.docker.com/products/docker-desktop/"
    Write-Host "2. Запустите Docker Desktop и дождитесь статуса 'Docker Desktop is running'"
    Write-Host "3. Перезапустите терминал и снова выполните: .\scripts\start.ps1"
    Write-Host ""
    exit 1
}

Write-Host "Используется: $docker" -ForegroundColor Cyan

& $docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "Docker установлен, но не запущен." -ForegroundColor Yellow
    Write-Host "Откройте Docker Desktop из меню Пуск и подождите ~1 минуту."
    Write-Host ""
    exit 1
}

Set-Location $ProjectRoot
Write-Host "Запуск docker compose up --build ..." -ForegroundColor Green
& $docker compose up --build

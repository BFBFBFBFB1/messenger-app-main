# Локальный запуск FastAPI + Swagger (без Docker)
$ErrorActionPreference = "Stop"
$Backend = Join-Path (Split-Path $PSScriptRoot -Parent) "backend"

Set-Location $Backend

if (-not (Test-Path ".venv")) {
    Write-Host "Создаю виртуальное окружение..." -ForegroundColor Cyan
    python -m venv .venv
}

& .\.venv\Scripts\Activate.ps1
pip install -q -r requirements.txt

Write-Host "Применяю миграции..." -ForegroundColor Cyan
alembic upgrade head

Write-Host ""
Write-Host "Swagger UI: http://localhost:8000/docs" -ForegroundColor Green
Write-Host "Health:     http://localhost:8000/health" -ForegroundColor Green
Write-Host ""

uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

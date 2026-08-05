# Запуск backend (FastAPI)
$ErrorActionPreference = "Stop"
$Backend = Join-Path (Split-Path $PSScriptRoot -Parent) "backend"

Set-Location $Backend

Write-Host "Backend: http://localhost:8001" -ForegroundColor Green
Write-Host "Swagger: http://localhost:8001/docs" -ForegroundColor Green
Write-Host ""

python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
